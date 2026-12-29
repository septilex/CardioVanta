"""The ECG beat endpoint runs HeartPy's own code: the same answers as the untouched library with SciPy."""
import sys
import warnings
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import heartpy_beats

ROOT = Path(__file__).resolve().parents[2]
THEIRS = ROOT / "third_party" / "heartrate_analysis_python"
SAMPLES = ["normal", "inferior", "front", "two-walls", "false-alarm", "missed", "loose-lead"]
client = TestClient(app)


def ecg(name):
    return np.fromfile(ROOT / "public" / "ecg" / f"{name}.bin", "<i2").reshape(12, 1000)


@pytest.mark.skipif(not THEIRS.exists(), reason="HeartPy is not cloned")
@pytest.mark.parametrize("name", SAMPLES)
def test_same_answer_as_the_untouched_library(name, monkeypatch):
    signal = pytest.importorskip("scipy.signal")
    monkeypatch.syspath_prepend(str(THEIRS))
    monkeypatch.setattr(sys, "dont_write_bytecode", True)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        import heartpy
        compared = 0
        for lead in ecg(name).astype(float):
            ours = heartpy_beats.read_lead(lead, 100)
            if not np.ptp(lead):
                assert ours is None
                continue
            filtered = heartpy.remove_baseline_wander(lead, 100.0)
            try:
                work, measures = heartpy.process(heartpy.scale_data(signal.resample(filtered, 4000)), 400.0)
            except heartpy.exceptions.BadSignalWarning:
                assert ours is None
                continue
            if ours is None:
                assert not np.isfinite(measures["bpm"])
                continue
            assert ours[0] == pytest.approx(measures["bpm"], abs=1e-6)
            assert ours[1] == pytest.approx(list(work["peaklist"][work["binary_peaklist"] == 1] / 4))
            compared += 1
    assert compared >= 6


def test_endpoint_counts_the_normal_sample():
    r = client.post("/api/v1/ecg/beats", json={"hz": 100, "leads": ecg("normal").tolist()})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert abs(r.json()["rate"] - 73) < 3 and 9 <= len(r.json()["at"]) <= 12


def test_endpoint_is_silent_without_beats_and_refuses_wrong_input():
    flat = [[0] * 1000] * 12
    assert client.post("/api/v1/ecg/beats", json={"hz": 100, "leads": flat}).json() == {"rate": None, "at": []}
    assert client.post("/api/v1/ecg/beats", json={"hz": 100, "leads": flat[:3]}).status_code == 422
    assert client.post("/api/v1/ecg/beats", content=b"x" * 120000).status_code == 413
