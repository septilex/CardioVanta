"""The 9-input model: package integrity, input codes, explanation and HTTP contract. Synthetic profiles only."""
import json
import math
import shutil

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from cardiovanta_ml.inference.before_scans import PACKAGE_DIR, load_before_scans

URL = "/api/v1/predict/before-scans"
SAMPLE = {"age": 58, "sex": 1, "cp": 0, "trestbps": 140, "fbs": 0, "restecg": 2, "thalach": 132, "exang": 1, "oldpeak": 1.8}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_codes_are_translated_to_the_uci_order():
    uci = load_before_scans().to_uci({**SAMPLE, "cp": 0, "restecg": 0})
    assert (uci["cp"], uci["restecg"]) == (4, 2)  # asymptomatic, left ventricular hypertrophy
    assert load_before_scans().to_uci({**SAMPLE, "restecg": 1})["restecg"] == 0  # normal


def test_a_changed_model_file_is_refused(tmp_path):
    copy = tmp_path / "m"
    shutil.copytree(PACKAGE_DIR, copy)
    doc = json.loads((copy / "model.json").read_text())
    doc["members"][0]["coef"][0] += 0.1
    (copy / "model.json").write_text(json.dumps(doc))
    with pytest.raises(ValueError, match="SHA-256"):
        load_before_scans(copy)


def test_endpoint_returns_a_probability_and_nine_contributions(client):
    r = client.post(URL, json=SAMPLE)
    assert r.status_code == 200
    body = r.json()
    assert 0.5 < body["probability"] < 1
    assert set(body["contributions"]) == set(SAMPLE)
    assert body["outside_development_range"] == []


def test_a_contribution_moves_the_estimate_in_its_own_direction():
    m = load_before_scans()
    low, high = m.predict({**SAMPLE, "oldpeak": 0}), m.predict({**SAMPLE, "oldpeak": 3})
    assert high["contributions"]["oldpeak"] > low["contributions"]["oldpeak"]
    assert high["probability"] > low["probability"]


def test_values_outside_the_data_are_flagged(client):
    assert client.post(URL, json={**SAMPLE, "age": 95}).json()["outside_development_range"] == ["age"]


@pytest.mark.parametrize("change", [{"chol": 260}, {"age": -1}, {"cp": 9}, {"sex": None}])
def test_bad_requests_are_rejected(client, change):
    assert client.post(URL, json={**SAMPLE, **change}).status_code == 422


def test_extreme_values_stay_finite():
    p = load_before_scans().predict({**SAMPLE, "oldpeak": 1e9})["probability"]
    assert math.isfinite(p) and 0 <= p <= 1
