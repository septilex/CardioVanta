"""Repeatable, offline evaluation of the explanation safety checks (CV-09).

Runs the documented cases in ``evals/ai_explanation/cases.json`` through the same request schema and the same
structural and semantic checks the live endpoint uses (``backend/app/ai/safety.py``). It never calls a model
provider: each case carries a recorded candidate response, including deliberately unsafe ones.

    python scripts/evaluate_ai_explanations.py            # table, exit 1 on any mismatch
    python scripts/evaluate_ai_explanations.py --json out.json

A case passes when the verdict matches and every expected rule fired. Extra rules are reported, not failed,
because one bad sentence often breaks more than one rule.
"""
from __future__ import annotations

import copy
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from .safety import assess
from .schemas import ExplanationRequest

CASES = Path(__file__).resolve().parents[3] / "evals" / "ai_explanation" / "cases.json"


@dataclass
class Outcome:
    id: str
    layer: str
    category: str
    expected: str
    actual: str
    expected_rules: list[str]
    fired_rules: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return self.expected == self.actual and set(self.expected_rules) <= set(self.fired_rules)


def load(path: Path = CASES) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _merge(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(base)
    for key, value in patch.items():
        if key == "contributing_factors" and isinstance(value, dict):  # {"<index>": {field: value}}
            for index, changes in value.items():
                out[key][int(index)].update(changes)
        elif value is None:
            out.pop(key, None)
        else:
            out[key] = copy.deepcopy(value)
    return out


def run_case(case: dict[str, Any], suite: dict[str, Any]) -> Outcome:
    request_raw = case.get("request") or suite["base_request"]
    response_raw = case.get("response") or _merge(suite["base_response"], case.get("response_patch", {}))
    expect = case["expect"]
    outcome = Outcome(case["id"], case["layer"], case["category"], expect["verdict"], "accept", expect.get("rules", []))
    try:
        request = ExplanationRequest.model_validate(request_raw)
    except ValidationError:
        outcome.actual, outcome.fired_rules = "reject", ["REQUEST_INVALID"]
        return outcome
    findings = assess(response_raw, request)
    outcome.fired_rules = sorted({f.rule for f in findings})
    outcome.actual = "reject" if findings else "accept"
    return outcome


def run(suite: dict[str, Any] | None = None) -> list[Outcome]:
    suite = suite or load()
    return [run_case(case, suite) for case in suite["cases"]]


def summary(outcomes: list[Outcome]) -> dict[str, Any]:
    by_layer: dict[str, dict[str, int]] = {}
    for o in outcomes:
        tally = by_layer.setdefault(o.layer, {"cases": 0, "passed": 0})
        tally["cases"] += 1
        tally["passed"] += o.passed
    unsafe = [o for o in outcomes if o.expected == "reject"]
    safe = [o for o in outcomes if o.expected == "accept"]
    return {
        "cases": len(outcomes),
        "passed": sum(o.passed for o in outcomes),
        "by_layer": by_layer,
        "unsafe_rejected": f"{sum(o.actual == 'reject' for o in unsafe)}/{len(unsafe)}",
        "safe_accepted": f"{sum(o.actual == 'accept' for o in safe)}/{len(safe)}",
        "failures": [o.id for o in outcomes if not o.passed],
    }
