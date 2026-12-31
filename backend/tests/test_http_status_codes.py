"""Route-level verification of HTTP status codes across CardioVanta FastAPI endpoints."""
import uuid

import fakeredis
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.app.core.config import settings
from backend.app.db import mongo
from backend.app.db.orm import Role, User, Base, session
from backend.app.main import app
from backend.app.services import shared


@pytest.fixture
def status_client(monkeypatch):
    store = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(shared, "redis", lambda: store)
    monkeypatch.setattr(settings, "REDIS_URL", SecretStr("redis://localhost:6379/15"))
    monkeypatch.setattr(settings, "AUTH_ENABLED", True)
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    monkeypatch.setattr(settings, "APP_ORIGIN", "http://testserver")
    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr("postgresql://test:test@localhost/cv_test"))
    monkeypatch.setattr(settings, "JWT_SIGNING_KEY", SecretStr("synthetic-signing-key-" * 3))
    monkeypatch.setattr(settings, "MONGODB_URI", None)
    mongo.reset_clients()

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add_all([Role(name=n) for n in ("viewer", "researcher", "admin")])
        db.commit()

    def override_session():
        with Session(engine, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[session] = override_session
    try:
        with TestClient(app, headers={"Origin": "http://testserver"}) as client:
            yield client, engine
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _register(client, email="status@example.test"):
    return client.post("/api/v1/auth/register", json={"email": email, "password": "synthetic-password-123"})


def test_status_200_201_204_success_paths_headers_and_bodies(status_client):
    client, _ = status_client

    health = client.get("/api/v1/health")
    assert health.status_code == 200 and health.json()["status"] == "ok"

    reg = _register(client, "success@example.test")
    assert reg.status_code == 201 and "access_token" in reg.json()
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200 and me.json()["email"] == "success@example.test"

    out = client.post("/api/v1/auth/logout", headers=headers)
    assert out.status_code == 204 and out.content == b""
    assert "cv_refresh=" in out.headers.get("set-cookie", "")


def test_status_400_bad_request_malformed_json(status_client):
    client, _ = status_client

    malformed = client.post("/api/v1/predict", content=b"{bad", headers={"Content-Type": "application/json"})
    assert malformed.status_code in (400, 422)


def test_status_401_403_authentication_and_authorization(status_client):
    client, _ = status_client

    assert client.get("/api/v1/auth/me").status_code == 401
    reg = _register(client, "viewer@example.test")
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    bad_login = client.post("/api/v1/auth/login", json={"email": "viewer@example.test", "password": "wrong-password-123"})
    assert bad_login.status_code == 401

    assert client.get("/api/v1/admin/users", headers=headers).status_code == 403


def test_status_404_missing_resource_and_409_conflict(status_client):
    client, engine = status_client

    reg = _register(client, "conflict@example.test")
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    assert _register(client, "conflict@example.test").status_code == 409

    with Session(engine) as db:
        user = db.scalar(select(User))
        user.roles = [db.get(Role, "researcher"), db.get(Role, "admin")]
        user_id = user.id
        db.commit()
    assert client.get(f"/api/v1/research/imports/{uuid.uuid4()}", headers=headers).status_code == 404
    assert client.patch(f"/api/v1/admin/users/{user_id}/role", json={"role": "viewer"}, headers=headers).status_code == 409


def test_status_413_422_429_limits_validation_and_rate_limit(status_client):
    client, _ = status_client

    too_big = client.post("/api/v1/auth/login", content=b"x" * 65537)
    assert too_big.status_code == 413

    invalid = client.post("/api/v1/predict", json={"age": "not-a-number"})
    assert invalid.status_code == 422 and isinstance(invalid.json()["detail"], list)

    responses = [
        client.post("/api/v1/auth/login", json={"email": f"lim{i}@example.test", "password": "wrong-password-123"})
        for i in range(11)
    ]
    limited = [r for r in responses if r.status_code == 429]
    assert limited and int(limited[-1].headers["retry-after"]) >= 1


def test_status_503_unavailable_services(status_client, monkeypatch):
    client, _ = status_client

    fb = client.get("/api/v1/feedback/summary")
    assert fb.status_code == 503
    assert fb.json()["code"] == "feedback_store_not_configured"
    assert fb.headers["retry-after"] == "60"
    assert fb.headers["cache-control"] == "no-store"

    monkeypatch.setattr(settings, "CRON_SECRET", None)
    assert client.get("/api/v1/maintenance/daily").status_code == 503


def test_error_responses_never_leak_secrets_or_clinical_inputs(status_client, monkeypatch):
    client, _ = status_client
    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr("postgresql://u:never-leak-db-secret@127.0.0.1:1/x"))
    r_db = client.get("/api/v1/research/evaluations")
    assert r_db.status_code == 503 and "never-leak-db-secret" not in r_db.text

    r_val = client.post("/api/v1/predict", json={"age": "clinical-marker-991"})
    assert r_val.status_code == 422 and "clinical-marker-991" not in r_val.text
