"""
CV-06: anonymous feedback abuse protection and retention.

Always run (no database): per-client write limits through the shared Redis limiter (including concurrency),
fail-closed behaviour without the limiter, body-size cap before parsing, edit-token length cap, expiry on every
vote and audit event, monitoring logs without identifiers. An in-memory stand-in replaces the Mongo collection.

With TEST_MONGODB_URI (CI provides a replica set): the TTL indexes, backfilling records written before retention
existed, re-deriving expiry when the policy changes, and MongoDB's TTL monitor actually deleting expired records.
"""
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse, urlunparse
import uuid

import fakeredis
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from pydantic import SecretStr

from backend.app.api.body_limit import FEEDBACK_MAX_BYTES
from backend.app.core.config import settings
from backend.app.db import mongo
from backend.app.main import app
from backend.app.services import shared
from backend.tests.ci_env import needs_database, require_database_url

VALID = {"helpful": True, "section": "why", "model_version": "1.1.1"}


class _FakeCollection:
    """Just enough of a pymongo collection for the feedback write paths."""

    def __init__(self, db, name):
        self.database, self.name, self.docs = db, name, []

    def insert_one(self, doc, session=None):
        doc = dict(doc)
        doc.setdefault("_id", ObjectId())
        self.docs.append(doc)
        return type("Result", (), {"inserted_id": doc["_id"]})()

    def find_one(self, query):
        return next((d for d in self.docs if all(d.get(k) == v for k, v in query.items())), None)

    def find_one_and_update(self, query, update, return_document=True, session=None):
        doc = self.find_one(query)
        if doc is not None:
            doc.update(update["$set"])
        return doc

    def delete_one(self, query, session=None):
        doc = self.find_one(query)
        if doc is not None:
            self.docs.remove(doc)

    def delete_many(self, query, session=None):
        self.docs[:] = [d for d in self.docs if not all(d.get(k) == v for k, v in query.items())]


class _FakeDatabase:
    def __init__(self):
        self.collections = {}
        self.client = self

    def __getitem__(self, name):
        return self.collections.setdefault(name, _FakeCollection(self, name))

    @contextmanager
    def start_session(self):
        class _Session:
            @contextmanager
            def start_transaction(self):
                yield
        yield _Session()


@pytest.fixture
def fake_store(monkeypatch):
    db = _FakeDatabase()
    col = db[mongo.COLLECTION]
    monkeypatch.setattr(mongo, "collection", lambda cfg=None: col)
    limiter = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(shared, "redis", lambda: limiter)
    monkeypatch.setattr(settings, "CLIENT_IP_HEADER", None)
    return col


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


# --- limits -------------------------------------------------------------------------------------------------

def test_legitimate_feedback_is_created_with_an_expiry(client, fake_store):
    r = client.post("/api/v1/feedback", json=VALID)
    assert r.status_code == 201 and "edit_token" in r.json()
    assert "expires_at" not in r.json()  # the public contract is unchanged
    doc = fake_store.docs[0]
    assert doc["expires_at"] - doc["created_at"] == timedelta(days=settings.FEEDBACK_RETENTION_DAYS)
    event = fake_store.database[mongo_events()].docs[0]
    assert event["expires_at"] == doc["expires_at"]


def mongo_events():
    from backend.app.db.mongo_setup import EVENTS
    return EVENTS


def test_burst_of_creations_is_limited_per_client(client, fake_store, caplog):
    statuses = [client.post("/api/v1/feedback", json=VALID).status_code for _ in range(settings.FEEDBACK_CREATE_PER_MINUTE + 3)]
    assert statuses.count(201) == settings.FEEDBACK_CREATE_PER_MINUTE
    assert statuses[-1] == 429
    refused = client.post("/api/v1/feedback", json=VALID)
    assert refused.status_code == 429 and int(refused.headers["retry-after"]) >= 1
    assert len(fake_store.docs) == settings.FEEDBACK_CREATE_PER_MINUTE  # refused requests store nothing
    events = [r for r in caplog.records if getattr(r, "event_type", None) == "feedback_rate_limited"]
    assert events and all(getattr(r, "operation") == "create" for r in events)
    log_text = "\n".join(str(r.__dict__) for r in events)
    assert "testclient" not in log_text and "edit_token" not in log_text  # no client identity or token


def test_hourly_limit_applies_after_the_minute_window(client, fake_store, monkeypatch):
    monkeypatch.setattr(settings, "FEEDBACK_CREATE_PER_MINUTE", 100)
    monkeypatch.setattr(settings, "FEEDBACK_CREATE_PER_HOUR", 4)
    statuses = [client.post("/api/v1/feedback", json=VALID).status_code for _ in range(6)]
    assert statuses == [201, 201, 201, 201, 429, 429]


def test_clients_have_separate_buckets_only_through_a_trusted_header(client, fake_store, monkeypatch):
    monkeypatch.setattr(settings, "FEEDBACK_CREATE_PER_MINUTE", 1)
    # Without a configured trusted header, a client cannot pick a fresh bucket by sending X-Forwarded-For.
    assert client.post("/api/v1/feedback", json=VALID, headers={"X-Forwarded-For": "203.0.113.1"}).status_code == 201
    assert client.post("/api/v1/feedback", json=VALID, headers={"X-Forwarded-For": "203.0.113.2"}).status_code == 429
    # With the edge-overwritten header configured, different clients are counted separately.
    monkeypatch.setattr(settings, "CLIENT_IP_HEADER", "x-real-ip")
    assert client.post("/api/v1/feedback", json=VALID, headers={"X-Real-IP": "198.51.100.7"}).status_code == 201
    assert client.post("/api/v1/feedback", json=VALID, headers={"X-Real-IP": "198.51.100.8"}).status_code == 201
    assert client.post("/api/v1/feedback", json=VALID, headers={"X-Real-IP": "198.51.100.7"}).status_code == 429


def test_concurrent_creations_never_exceed_the_limit(client, fake_store):
    with ThreadPoolExecutor(max_workers=12) as pool:
        statuses = list(pool.map(lambda _: client.post("/api/v1/feedback", json=VALID).status_code, range(24)))
    assert statuses.count(201) == settings.FEEDBACK_CREATE_PER_MINUTE
    assert statuses.count(429) == 24 - settings.FEEDBACK_CREATE_PER_MINUTE


def test_edits_and_deletes_are_limited_and_keep_working_below_the_limit(client, fake_store, monkeypatch):
    created = client.post("/api/v1/feedback", json=VALID).json()
    headers = {"X-Edit-Token": created["edit_token"]}
    url = f"/api/v1/feedback/{created['id']}"
    assert client.patch(url, json={"helpful": False}, headers=headers).status_code == 200
    parent = fake_store.docs[0]
    updated_event = [e for e in fake_store.database[mongo_events()].docs if e["action"] == "updated"][0]
    assert updated_event["expires_at"] == parent["expires_at"]  # an edit never extends retention
    monkeypatch.setattr(settings, "FEEDBACK_CHANGE_PER_HOUR", 2)
    assert client.patch(url, json={"helpful": True}, headers=headers).status_code == 200
    assert client.delete(url, headers=headers).status_code == 429


def test_limits_fail_closed_without_the_shared_limiter(client, fake_store, monkeypatch):
    def unavailable():
        raise ConnectionError("redis down")
    monkeypatch.setattr(shared, "redis", unavailable)
    r = client.post("/api/v1/feedback", json=VALID)
    assert r.status_code == 503 and r.headers["retry-after"] == "60"
    assert fake_store.docs == []


def test_reads_are_not_rate_limited(client, fake_store, monkeypatch):
    monkeypatch.setattr(settings, "FEEDBACK_CREATE_PER_MINUTE", 1)
    created = client.post("/api/v1/feedback", json=VALID).json()
    assert all(client.get(f"/api/v1/feedback/{created['id']}").status_code == 200 for _ in range(10))


# --- size and input -----------------------------------------------------------------------------------------

def test_oversized_bodies_are_refused_before_parsing(client, fake_store):
    padding = "x" * (FEEDBACK_MAX_BYTES + 1)
    body = ('{"helpful": true, "section": "why", "model_version": "1.1.1", "pad": "' + padding + '"}').encode()
    r = client.post("/api/v1/feedback", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == 413
    r = client.patch("/api/v1/feedback/65a000000000000000000000", content=body,
                     headers={"Content-Type": "application/json", "X-Edit-Token": "t"})
    assert r.status_code == 413
    assert fake_store.docs == []


def test_an_overlong_edit_token_is_refused_without_hashing_it(client, fake_store, monkeypatch):
    created = client.post("/api/v1/feedback", json=VALID).json()
    calls = []
    monkeypatch.setattr(mongo, "token_matches", lambda token, digest: calls.append(token) or False)
    r = client.patch(f"/api/v1/feedback/{created['id']}", json={"helpful": False},
                     headers={"X-Edit-Token": "a" * 4000})
    assert r.status_code == 403 and calls == []


# --- retention against a real MongoDB -----------------------------------------------------------------------

needs_mongo = needs_database("TEST_MONGODB_URI")


@pytest.fixture
def real_db(monkeypatch):
    require_database_url("TEST_MONGODB_URI")
    parsed = urlparse(os.environ["TEST_MONGODB_URI"])
    uri = urlunparse(parsed._replace(path="/cv_" + uuid.uuid4().hex + "_test"))
    monkeypatch.setattr(settings, "MONGODB_URI", SecretStr(uri))
    mongo.reset_clients()
    col = mongo.collection()
    try:
        yield col.database
    finally:
        col.database.client.drop_database(col.database.name)
        mongo.reset_clients()


@needs_mongo
def test_setup_creates_ttl_indexes_and_backfills_existing_records(real_db, monkeypatch):
    from backend.app.db.mongo_setup import EVENTS, TTL_INDEX, setup
    created = datetime(2026, 1, 10, tzinfo=timezone.utc)
    # Records written before retention existed (no expires_at), including an orphaned event.
    legacy = real_db[mongo.COLLECTION].insert_one({
        "helpful": True, "section": "why", "model_version": "1.1.1", "created_at": created, "updated_at": created,
        "edit_token_hash": "a" * 64}).inserted_id
    real_db[EVENTS].insert_one({"feedback_id": legacy, "action": "created", "fields": [], "created_at": created})
    real_db[EVENTS].insert_one({"feedback_id": legacy, "action": "updated", "fields": ["helpful"],
                                "created_at": created + timedelta(days=100)})
    orphan_time = created + timedelta(days=5)
    real_db[EVENTS].insert_one({"feedback_id": ObjectId(), "action": "created", "fields": [], "created_at": orphan_time})

    monkeypatch.setattr(settings, "FEEDBACK_RETENTION_DAYS", 180)
    setup(); setup()  # idempotent

    for name in (mongo.COLLECTION, EVENTS):
        ttl = real_db[name].index_information()[TTL_INDEX]
        assert ttl["key"] == [("expires_at", 1)] and ttl["expireAfterSeconds"] == 0
    parent = real_db[mongo.COLLECTION].find_one({"_id": legacy})
    expected = created + timedelta(days=180)
    assert parent["expires_at"].replace(tzinfo=timezone.utc) == expected
    for event in real_db[EVENTS].find({"feedback_id": legacy}):
        assert event["expires_at"].replace(tzinfo=timezone.utc) == expected  # including the later 'updated' event
    orphan = real_db[EVENTS].find_one({"created_at": orphan_time})
    assert orphan["expires_at"].replace(tzinfo=timezone.utc) == orphan_time + timedelta(days=180)

    # A changed policy is applied to existing records when setup runs again.
    monkeypatch.setattr(settings, "FEEDBACK_RETENTION_DAYS", 30)
    setup()
    parent = real_db[mongo.COLLECTION].find_one({"_id": legacy})
    assert parent["expires_at"].replace(tzinfo=timezone.utc) == created + timedelta(days=30)


@needs_mongo
def test_ttl_monitor_deletes_expired_votes_and_their_events(real_db, monkeypatch):
    from backend.app.db.mongo_setup import EVENTS, setup
    setup()
    admin = real_db.client.admin
    previous = admin.command("getParameter", 1, ttlMonitorSleepSecs=1)["ttlMonitorSleepSecs"]
    admin.command("setParameter", 1, ttlMonitorSleepSecs=1)  # test database only: run the TTL pass every second
    try:
        now = datetime.now(timezone.utc)
        expired = real_db[mongo.COLLECTION].insert_one({
            "helpful": True, "section": "why", "model_version": "1.1.1", "created_at": now, "updated_at": now,
            "edit_token_hash": "b" * 64, "metadata": {"surface": "assessment", "schema_version": 1},
            "expires_at": now - timedelta(seconds=1)}).inserted_id
        real_db[EVENTS].insert_one({"feedback_id": expired, "action": "created", "fields": [], "created_at": now,
                                    "expires_at": now - timedelta(seconds=1)})
        kept = real_db[mongo.COLLECTION].insert_one({
            "helpful": False, "section": "summary", "model_version": "1.1.1", "created_at": now, "updated_at": now,
            "edit_token_hash": "c" * 64, "metadata": {"surface": "assessment", "schema_version": 1},
            "expires_at": now + timedelta(days=180)}).inserted_id
        deadline = time.monotonic() + 90  # TTL deletion is asynchronous; poll, never assume an exact second
        while time.monotonic() < deadline and (real_db[mongo.COLLECTION].find_one({"_id": expired})
                                               or real_db[EVENTS].find_one({"feedback_id": expired})):
            time.sleep(0.5)
        assert real_db[mongo.COLLECTION].find_one({"_id": expired}) is None
        assert real_db[EVENTS].find_one({"feedback_id": expired}) is None
        assert real_db[mongo.COLLECTION].find_one({"_id": kept}) is not None
    finally:
        admin.command("setParameter", 1, ttlMonitorSleepSecs=previous)
