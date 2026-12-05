"""Run the offline AI explanation safety evaluation (CV-09). Never calls a model provider.

    python scripts/evaluate_ai_explanations.py [--json report.json]

Exits 1 if any case's verdict or expected rules do not match. See docs/ai-safety.md.
"""
from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.app.ai.evaluation import run, summary  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", type=Path, help="also write the full results to this file")
    args = parser.parse_args()
    outcomes = run()
    for o in outcomes:
        mark = "PASS" if o.passed else "FAIL"
        print(f"{mark}  {o.layer:<10} {o.category:<20} {o.id:<34} expected={o.expected:<6} actual={o.actual:<6} rules={','.join(o.fired_rules) or '-'}")
    result = summary(outcomes)
    print(json.dumps(result, indent=2))
    if args.json:
        args.json.write_text(json.dumps({"summary": result, "cases": [asdict(o) | {"passed": o.passed} for o in outcomes]}, indent=2) + "\n",
                             encoding="utf-8")
    return 0 if not result["failures"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
