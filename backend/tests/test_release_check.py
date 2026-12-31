"""The release check (audit_tests.py) passes on a working server and fails on a broken one. Also: request limits."""
import fnmatch
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import audit_tests
from backend.app.api import request_limit
from backend.app.core.config import settings
from backend.app.main import app

ROOT = Path(__file__).resolve().parents[2]

ESTIMATE = audit_tests.canonical_payload


@pytest.fixture
def server(monkeypatch):
    with TestClient(app) as client:
        monkeypatch.setattr(audit_tests, "request", lambda method, url, **kw: client.request(method, url.replace("http://check", ""), **{("content" if k == "data" else k): v for k, v in kw.items()}))
        monkeypatch.setenv("CARDIO_VANTA_AUDIT_URL", "http://check")
        monkeypatch.setenv("CARDIO_VANTA_AUDIT_PART", "api")
        monkeypatch.delenv("VERCEL_AUTOMATION_BYPASS_SECRET", raising=False)
        yield client


def test_a_working_server_passes(server, capsys):
    audit_tests.main()
    failed = [line for line in capsys.readouterr().out.splitlines() if line.startswith("FAIL")]
    # A developer may open the API console on this computer (ENABLE_DOCS in .env); a release may not.
    assert failed == (["FAIL  no public API console (wrong answer)"] if settings.ENABLE_DOCS else [])


def test_the_website_image_gets_every_file_the_website_imports():
    """docker build leaves out what .dockerignore names; a page may import a result or a model file from there."""
    outside = set()
    for file in [*(ROOT / "src").rglob("*.ts"), *(ROOT / "src").rglob("*.tsx")]:
        for target in re.findall(r"""(?:from|import)\s*\(?\s*["'](\.[^"']+)["']""", file.read_text(encoding="utf-8")):
            path = (file.parent / target).resolve().relative_to(ROOT).as_posix()
            if not path.startswith("src/"):
                outside.add(path)
    assert "experiments/results/ecg_infarct_test.json" in outside
    rules = [line.strip().rstrip("/") for line in (ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines() if line.strip()]
    for path in outside:
        parts = path.split("/")
        parents = ["/".join(parts[:i]) for i in range(1, len(parts) + 1)]
        left_out = False
        for rule in rules:  # the last rule that fits decides
            if any(fnmatch.fnmatch(p, rule.lstrip("!")) for p in parents):
                left_out = not rule.startswith("!")
        assert not left_out, f"{path} is missing from the Docker image"


def test_a_wrong_estimate_or_a_dead_endpoint_fails_the_release(server, monkeypatch, capsys):
    monkeypatch.setattr(audit_tests, "CANONICAL_PROBABILITY", 0.5)
    assert audit_tests.main() == 1
    assert "FAIL  estimate is the known one" in capsys.readouterr().out
    monkeypatch.undo()


def test_the_website_is_part_of_the_check_unless_only_the_api_is_asked_for(server, monkeypatch, capsys):
    monkeypatch.setenv("CARDIO_VANTA_AUDIT_PART", "all")
    assert audit_tests.main() == 1  # this test server has no website
    assert "FAIL  page /case" in capsys.readouterr().out


def test_a_protected_version_is_not_taken_for_a_working_one(server, monkeypatch, capsys):
    class Closed:
        status_code = 401
    monkeypatch.setattr(audit_tests, "request", lambda *a, **kw: Closed())
    assert audit_tests.main() == 1
    assert "VERCEL_AUTOMATION_BYPASS_SECRET" in capsys.readouterr().out


def test_a_visitor_who_floods_the_server_has_to_wait_and_others_do_not(server, monkeypatch):
    monkeypatch.setitem(request_limit.LIMITS, "/api/v1/predict", 5)
    now = [1000.0]
    monkeypatch.setattr(request_limit.time, "monotonic", lambda: now[0])
    who = ["203.0.113.1"]
    monkeypatch.setattr(request_limit, "anonymous_id", lambda request: who[0])
    post = lambda: server.post("/api/v1/predict", json=ESTIMATE)
    assert [post().status_code for _ in range(5)] == [200] * 5
    refused = post()
    assert refused.status_code == 429 and 1 <= int(refused.headers["Retry-After"]) <= 61
    assert "wait a minute" in refused.json()["detail"]
    who[0] = "203.0.113.2"
    assert post().status_code == 200
    who[0] = "203.0.113.1"
    now[0] += 61
    assert post().status_code == 200


def test_the_limit_never_fills_the_memory(monkeypatch):
    monkeypatch.setattr(request_limit, "MOST_VISITORS", 50)
    for i in range(500):
        request_limit.seconds_to_wait(f"visitor {i}", 5, 1000.0)
        assert len(request_limit._counts) <= 50


def test_health_and_reading_are_never_limited(server):
    assert {server.get("/api/v1/health").status_code for _ in range(200)} == {200}
