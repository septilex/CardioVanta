"""
Health contract consumed by /platform-status (src/lib/platformStatus.ts), Docker HEALTHCHECK and the smoke tests.

* 200 {"status": "ok", "service": "CardioVanta"}: the API answered and the model package is loaded. This body is
  unchanged byte for byte because Docker, Compose and the CI smoke checks depend on it.
* 503 with service="CardioVanta", status="model_unavailable": the API answered but the model is not loaded, so the
  status page can report the backend as available and the model as unavailable instead of guessing.
"""
from fastapi.testclient import TestClient

from backend.app import main


def test_ready_body_is_unchanged():
    with TestClient(main.app) as client:
        response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.content == b'{"status":"ok","service":"CardioVanta"}'


def test_model_not_loaded_is_reported_explicitly(monkeypatch):
    with TestClient(main.app) as client:
        monkeypatch.setattr(main, "model_package", None)
        response = client.get("/api/v1/health")
    assert response.status_code == 503
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {
        "detail": "Service Unavailable: Model package not loaded",  # kept for existing readers of `detail`
        "service": "CardioVanta",
        "status": "model_unavailable",
    }


def test_health_exposes_no_model_or_configuration_detail():
    with TestClient(main.app) as client:
        body = client.get("/api/v1/health").text.lower()
    for leak in ("version", "lr13", "artifact", "path", "secret", "database", "redis"):
        assert leak not in body
