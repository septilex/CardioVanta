"""Route-level verification of HTTP status codes across CardioVanta FastAPI endpoints."""
import uuid
from unittest.mock import AsyncMock

import fakeredis
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.app.ai import client as ai_client
from backend.app.ai import security as ai_security
from backend.app.ai.schemas import ExplanationRequest
from backend.app.core.config import settings
from backend.app.db import mongo
from backend.app.db.orm import Base, Role, User, session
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


def test_status_200_201_204_success_paths(status_client):
    client, _ = status_client

    # 200: healthy service
    health = client.get("/api/v1/health")
    assert health.status_code == 200 and health.json()["status"] == "ok"

    # 201: resource creation (account registration)
    reg = client.post("/api/v1/auth/register", json={"email": "success@example.test", "password": "synthetic-password-123"})
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 200: authenticated profile read
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

    # 204: logout succeeds with no response body
    out = client.post("/api/v1/auth/logout", headers=headers)
    assert out.status_code == 204 and out.content == b""


def test_status_400_401_403_404_409_client_errors(status_client, monkeypatch):
    client, engine = status_client

    # 401: missing bearer token
    assert client.get("/api/v1/auth/me").status_code == 401

    # 201 -> 409: duplicate account conflict
    assert client.post("/api/v1/auth/register", json={"email": "client-err@example.test", "password": "synthetic-password-123"}).status_code == 201
    reg = client.post("/api/v1/auth/login", json={"email": "client-err@example.test", "password": "synthetic-password-123"})
    assert reg.status_code == 200
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    dup = client.post("/api/v1/auth/register", json={"email": "client-err@example.test", "password": "synthetic-password-123"})
    assert dup.status_code == 409

    # 403: authenticated viewer denied admin route
    assert client.get("/api/v1/admin/users", headers=headers).status_code == 403

    # 404: unknown import resource (after granting researcher role)
    with Session(engine) as db:
        user = db.scalar(select(User))
        user.roles = [db.get(Role, "researcher")]
        db.commit()
    assert client.get(f"/api/v1/research/imports/{uuid.uuid4()}", headers=headers).status_code == 404

    # 400: invalid Stripe webhook signature
    monkeypatch.setattr(settings, "PAYMENTS_ENABLED", True)
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", SecretStr("sk_test_synthetic_only"))
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", SecretStr("whsec_synthetic_only"))
    assert client.post("/api/v1/support/webhook", content=b"{}", headers={"stripe-signature": "bad"}).status_code == 400


def test_status_413_422_429_503_504_limits_validation_and_upstream(status_client, monkeypatch, tmp_path):
    client, _ = status_client

    # 413: oversized body rejected before parsing
    assert client.post("/api/v1/auth/login", content=b"x" * 65537).status_code == 413

    # 422: schema validation failure
    assert client.post("/api/v1/predict", json={"age": "not-a-number"}).status_code == 422

    # 503: unconfigured optional feedback store & unconfigured cron secret
    assert client.get("/api/v1/feedback/summary").status_code == 503
    monkeypatch.setattr(settings, "CRON_SECRET", None)
    assert client.get("/api/v1/maintenance/daily").status_code == 503

    # 504: upstream AI timeout mapped safely
    monkeypatch.setattr(settings, "AI_SIGNING_KEY", SecretStr("x" * 32))
    monkeypatch.setattr(settings, "AI_USAGE_DB", str(tmp_path / "ai.db"))
    monkeypatch.setattr(ai_client, "available", lambda: True)
    monkeypatch.setattr(ai_client, "explain", AsyncMock(side_effect=ai_client.ExplanationError(504, "AI_TIMEOUT")))
    ai_tok = ai_security.issue(
        ExplanationRequest(
            probability=0.4,
            outcome="significant_obstructive_cad_present",
            contributing_factors=[{"feature_name": "age", "contribution_direction": "increases"}],
        )
    )
    assert client.post("/api/v1/ai/explanation", json={"token": ai_tok}).status_code == 504

    # 429: rate limit exceeded
    statuses = [
        client.post("/api/v1/auth/login", json={"email": f"lim{i}@example.test", "password": "wrong-password-123"}).status_code
        for i in range(11)
    ]
    assert 429 in statuses


def test_error_responses_never_leak_secrets_or_clinical_inputs(status_client, monkeypatch):
    client, _ = status_client
    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr("postgresql://u:never-leak-db-secret@127.0.0.1:1/x"))
    r_db = client.get("/api/v1/research/evaluations")
    assert r_db.status_code == 503 and "never-leak-db-secret" not in r_db.text

    r_val = client.post("/api/v1/predict", json={"age": "clinical-marker-991"})
    assert r_val.status_code == 422 and "clinical-marker-991" not in r_val.text
