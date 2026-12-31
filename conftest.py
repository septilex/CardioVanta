"""
Shared pytest configuration.

Prediction containment (Phase 10). The shipped switch ``configs/prediction_service.json`` makes
``POST /api/v1/predict`` return 503. The existing serving tests verify prediction behaviour itself
(golden values, outcome orientation, validation, explanations, telemetry), so they run with the gate
opened in-process only; their assertions are unchanged. Tests marked ``prediction_containment``
(``backend/tests/test_prediction_containment.py``) see the real, shipped switch.

No setting can open the gate outside a test process.
"""
import os

import pytest


def pytest_configure(config):
    config.addinivalue_line(
        "markers",
        "prediction_containment: use the real, shipped prediction-availability switch (gate not opened)",
    )


@pytest.fixture(autouse=True)
def _open_prediction_gate_for_serving_tests(request, monkeypatch):
    if request.node.get_closest_marker("prediction_containment") is None:
        from backend.app.core import prediction_availability as pa

        monkeypatch.setattr(
            pa, "current_availability", lambda: pa.PredictionAvailability(enabled=True, notice=pa.DEFAULT_NOTICE)
        )
    from backend.app.api import request_limit

    request_limit.reset()  # every test starts as a new visitor
    yield


def pytest_terminal_summary(terminalreporter):
    """On GitHub, show the names of failed tests on the run's page too, which can be read without signing in."""
    if os.environ.get("GITHUB_ACTIONS") == "true":
        for report in (terminalreporter.stats.get("failed", []) + terminalreporter.stats.get("error", []))[:8]:
            reason = getattr(getattr(report.longrepr, "reprcrash", None), "message", "").split("\n")[0][:300]
            terminalreporter.write_line(f"::error title=Failed test::{report.nodeid} - {reason}")
