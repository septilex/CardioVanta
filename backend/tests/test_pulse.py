"""The pulse endpoint runs webcam-pulse-detector's own calculation: the same answers as their untouched file."""
import importlib.util
import sys
from pathlib import Path
from unittest import mock

import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.webcam_pulse_detector import findFaceGetPulse

THEIRS = Path(__file__).resolve().parents[2] / "third_party" / "webcam-pulse-detector" / "lib" / "processors.py"
client = TestClient(app)


def forehead(bpm, fps=30, seed=0, beat=0.006, count=600):
    rng = np.random.default_rng(seed)
    times = np.cumsum(rng.normal(1 / fps, 0.002, count))
    pulse = beat * np.sin(2 * np.pi * bpm / 60 * times)
    colours = np.array([185, 138, 118]) * (1 - pulse[:, None] * np.array([0.33, 0.77, 0.53])) + rng.normal(0, 0.05, (count, 3))
    return times.round(3).tolist(), colours.round(3).tolist()


@pytest.mark.skipif(not THEIRS.exists(), reason="their repository is not cloned")
@pytest.mark.parametrize("bpm,seed", [(60, 1), (78, 2), (110, 3), (150, 4), (0, 5)])
@pytest.mark.parametrize("size", [250, 600])  # their setting, and 20 seconds
def test_same_answer_as_their_untouched_file(size, bpm, seed):
    # cv2 and pylab only draw on the picture or load the face finder, so stand-ins do for them here.
    with mock.patch.dict(sys.modules, {"cv2": mock.MagicMock(), "pylab": mock.MagicMock()}):
        spec = importlib.util.spec_from_file_location("theirs", THEIRS)
        theirs = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(theirs)
        times, colours = forehead(bpm, seed=seed)
        original = theirs.findFaceGetPulse()
        original.find_faces = False
        assert original.buffer_size == findFaceGetPulse().buffer_size == 250
        original.buffer_size = size
        original.face_rect = [0, 0, 40, 40]
        original.gray = np.zeros((40, 40))
        original.t0 = 0
        ours = findFaceGetPulse(size)
        for t, c in zip(times, colours):
            original.frame_in = np.ones((40, 40, 3)) * c
            theirs.cv2.equalizeHist.return_value = np.zeros((40, 40))
            theirs.cv2.merge.side_effect = lambda parts: np.stack(parts, axis=2)
            with mock.patch.object(theirs.time, "time", return_value=t):
                original.run(0)
            ours.run(c, t)
    assert original.bpm > 0
    assert ours.bpm == pytest.approx(original.bpm, abs=1e-6)


@pytest.mark.parametrize("fps", [12, 15, 30, 60])
def test_endpoint_reads_a_pulse_from_20_seconds(fps):
    times, colours = forehead(78, fps=fps, count=20 * fps)
    r = client.post("/api/v1/pulse", json={"times": times, "colours": colours})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert abs(r.json()["bpm"] - 78) < 3  # the steps are 3 beats a minute wide over 20 seconds


def test_endpoint_refuses_wrong_input():
    times, colours = forehead(78)
    for bad in ({"times": times[:20], "colours": colours[:20]}, {"times": times[::-1], "colours": colours}, {"times": times[:-1], "colours": colours},
                {"times": times, "colours": [[300, 0, 0]] * 600}, {"times": times, "colours": colours, "name": "x"}):
        assert client.post("/api/v1/pulse", json=bad).status_code == 422
    assert client.post("/api/v1/pulse", content=b"x" * 70000).status_code == 413
