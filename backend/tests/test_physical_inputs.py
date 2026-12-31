"""Synthetic requests prove the public API and package enforce physical validity."""
import pytest
import json
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.schemas.predict import PredictRequest
from cardiovanta_ml.contracts.physical_input import validate, policy
from cardiovanta_ml.contracts.generated_features import FEATURES

LOW = {"age": 45, "sex": 1, "cp": 0, "trestbps": 120, "chol": 200,
       "fbs": 0, "restecg": 1, "thalach": 150, "exang": 0,
       "oldpeak": 0, "slope": 2, "ca": 0, "thal": 2}


def test_physical_policy_covers_continuous_contract_separately_from_development_ranges():
    assert set(policy()) == {name for name, meta in FEATURES.items() if meta["type"] == "continuous"}
    assert FEATURES["age"]["development_range"]["min"] == 29
    assert policy()["age"]["min_exclusive"] == 0
    for name, rule in policy().items():  # a value the model learned from is never refused
        learned = FEATURES[name]["development_range"]
        assert rule["min_exclusive"] < learned["min"] and learned["max"] < rule["max"] and rule["basis"], name


def test_the_estimate_before_scans_has_the_same_limits():
    nine = {k: LOW[k] for k in ("age", "sex", "cp", "trestbps", "fbs", "restecg", "thalach", "exang", "oldpeak")}
    with TestClient(app) as client:
        assert client.post("/api/v1/predict/before-scans", json=nine).status_code == 200
        assert client.post("/api/v1/predict/before-scans", json={**nine, "thalach": 400}).status_code == 422


@pytest.mark.parametrize("field,value", [
    ("age", -1), ("age", 0),
    ("trestbps", 0), ("chol", -1), ("thalach", 0),
    ("age", 150), ("trestbps", 351), ("trestbps", 12), ("chol", 5.2), ("chol", 2500), ("thalach", 301), ("oldpeak", 21), ("oldpeak", -20),
    ("age", float("nan")), ("chol", float("inf")), ("oldpeak", float("-inf")),
    ("cp", 99),
])
def test_direct_request_rejects_invalid_before_inference(field, value, monkeypatch):
    from cardiovanta_ml.inference.predict import InferenceEngine
    called = []
    monkeypatch.setattr(InferenceEngine, "predict", lambda *args, **kwargs: called.append(True))
    with TestClient(app) as client:
        response = client.post("/api/v1/predict", content=json.dumps({**LOW, field: value}),
                               headers={"Content-Type": "application/json"})
    assert response.status_code == 422
    assert not called
    assert "input" not in str(response.json())


def test_extra_field_rejected():
    with TestClient(app) as client:
        assert client.post("/api/v1/predict", json={**LOW, "unknown": 1}).status_code == 422


def test_physical_boundary_and_development_warning():
    assert PredictRequest.model_validate({**LOW, "age": 1}).age == 1
    assert PredictRequest.model_validate({**LOW, "age": 111}).age == 111
    assert PredictRequest.model_validate({**LOW, "chol": 900}).chol == 900
    with TestClient(app) as client:
        response = client.post("/api/v1/predict", json={**LOW, "chol": 900})
    assert response.status_code == 200
    assert response.json()["development_range_warning"]["outside_development_range"] is True


def test_package_entry_rejects_impossible_measurement():
    with pytest.raises(ValueError, match="age"):
        validate({**LOW, "age": -1})
    with TestClient(app):
        with pytest.raises(ValueError, match="age"):
            app.state.inference_engine.predict({**LOW, "age": -1})
