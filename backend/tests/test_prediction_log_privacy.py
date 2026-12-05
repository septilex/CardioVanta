"""
CV-05: prediction logs carry operational facts only.

Captures the JSON lines the production formatter actually writes and proves that no probability, outcome, threshold
status, health measurement or health-related field name is emitted, that the opt-in drift sample cannot be linked to
a request, and that exception messages (which can quote request values) are never written.
"""
import io
import json
import logging

import pytest
from fastapi.testclient import TestClient

from backend.app.core.config import settings
from backend.app.core.logging import JSONFormatter
from backend.app.main import app

# Distinctive synthetic values: if any of them reaches a log line, the test fails.
PAYLOAD = dict(age=63.4375, sex=1, cp=0, trestbps=151.5625, chol=287.8125, fbs=0, restecg=0,
               thalach=118.0, exang=1, oldpeak=2.25, slope=1, ca=2, thal=2)
# Out of the development range on purpose, so the range warning (and its field names) is triggered.
OUT_OF_RANGE = dict(PAYLOAD, age=82.0625)
HEALTH_FIELDS = ("age", "trestbps", "chol", "thalach", "oldpeak", "cp", "exang", "thal", "slope")


@pytest.fixture
def json_log():
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JSONFormatter())
    root = logging.getLogger()
    root.addHandler(handler)
    previous = root.level
    root.setLevel(logging.DEBUG)
    yield stream
    root.removeHandler(handler)
    root.setLevel(previous)


def _records(stream):
    return [json.loads(line) for line in stream.getvalue().splitlines() if line.strip()]


def test_operational_event_has_no_result_or_health_detail(json_log):
    with TestClient(app) as client:
        response = client.post("/api/v1/predict", json=OUT_OF_RANGE)
    assert response.status_code == 200
    body = response.json()
    assert body["development_range_warning"]["outside_development_range"] is True  # the warning really fired

    records = _records(json_log)
    events = [r for r in records if r.get("event_type") == "prediction_event"]
    assert len(events) == 1
    event = events[0]
    assert event["request_id"] and event["status_code"] == 200 and "latency_ms" in event  # still operable
    for key in ("prediction_probability", "prediction_outcome", "threshold_status",
                "outside_development_range", "out_of_range_features"):
        assert key not in event, key

    text = json_log.getvalue()
    probability = body["prediction"]["probability"]
    for value in ("63.4375", "82.0625", "151.5625", "287.8125", repr(probability), f"{probability:.3f}"):
        assert value not in text, value
    for field in HEALTH_FIELDS:
        assert f'"{field}"' not in text, field  # no health field names as keys or values


def test_no_drift_sample_unless_explicitly_enabled(json_log, monkeypatch):
    monkeypatch.setattr(settings, "PREDICTION_DRIFT_TELEMETRY", False)
    with TestClient(app) as client:
        client.post("/api/v1/predict", json=PAYLOAD)
    assert not [r for r in _records(json_log) if r.get("event_type") == "prediction_drift_sample"]


def test_opt_in_drift_sample_is_unlinkable_and_minimal(json_log, monkeypatch):
    monkeypatch.setattr(settings, "PREDICTION_DRIFT_TELEMETRY", True)
    with TestClient(app) as client:
        body = client.post("/api/v1/predict", json=OUT_OF_RANGE).json()
    samples = [r for r in _records(json_log) if r.get("event_type") == "prediction_drift_sample"]
    assert len(samples) == 1
    sample = samples[0]
    allowed = {"timestamp", "level", "message", "logger_name", "event_type", "package_version", "model_type",
               "prediction_probability", "outside_development_range"}
    assert set(sample) <= allowed, set(sample) - allowed
    assert "request_id" not in sample and "prediction_outcome" not in sample and "out_of_range_features" not in sample
    assert sample["prediction_probability"] == round(body["prediction"]["probability"], 3)


def test_drift_detector_reads_the_opt_in_sample(tmp_path):
    from scripts.detect_drift import parse_production_logs
    log = tmp_path / "telemetry.jsonl"
    log.write_text("\n".join(json.dumps(r) for r in [
        {"event_type": "prediction_drift_sample", "package_version": "1.1.1", "model_type": "LR",
         "prediction_probability": 0.25, "outside_development_range": False},
        {"event_type": "prediction_event", "package_version": "1.1.1", "model_type": "LR"},  # operational only
    ]), encoding="utf-8")
    probs, violations, rejections = parse_production_logs(log, "1.1.1", "LR")
    assert list(probs) == [0.25] and list(violations) == [False] and rejections["invalid_json"] == 0


def test_exception_messages_are_never_written(json_log):
    logger = logging.getLogger("cardiovanta.privacy-test")
    try:
        try:
            raise ValueError("chol=287.8125 token=eyJsecret")
        except ValueError as inner:
            raise RuntimeError("wrapped age=63.4375") from inner
    except RuntimeError:
        logger.error("Something failed", exc_info=True)
    record = _records(json_log)[-1]
    assert "RuntimeError" in record["exception"] and "ValueError" in record["exception"]  # still diagnosable
    assert 'line ' in record["exception"]
    for secret in ("287.8125", "eyJsecret", "63.4375", "chol=", "token="):
        assert secret not in json_log.getvalue(), secret


def test_telemetry_failure_logs_only_the_error_type(json_log, monkeypatch):
    from backend.app.api.endpoints import predict

    def explode(*args, **kwargs):
        raise RuntimeError("probability=0.8123 should never appear")

    monkeypatch.setattr(predict.logger, "info", explode)
    with TestClient(app) as client:
        assert client.post("/api/v1/predict", json=PAYLOAD).status_code == 200
    assert "0.8123" not in json_log.getvalue()
    assert any("Telemetry logging failed (RuntimeError)" in r.get("message", "") for r in _records(json_log))
