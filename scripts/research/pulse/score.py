"""Score the camera pulse readings of volunteers (rules: PROTOCOL.md). Once only.

    .venv-ecg/Scripts/python -I scripts/research/pulse/score.py            # writes experiments/results/pulse_test.json
    .venv-ecg/Scripts/python -I scripts/research/pulse/score.py FILE.csv   # practice: prints, writes nothing
"""
from __future__ import annotations

import csv
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RESULT = ROOT / "experiments" / "results" / "pulse_test.json"
FEWEST_PEOPLE = 10
LARGEST_ERROR = 5


def summary(rows: list[dict]) -> dict:
    errors = [abs(r["camera"] - r["true"]) for r in rows if r["camera"] is not None]
    return {
        "readings": len(rows),
        "people": len({r["person"] for r in rows}),
        "no_number": len(rows) - len(errors),
        "average_error": round(sum(errors) / len(errors), 2) if errors else None,
        "largest_error": max(errors, default=None),
        "within_5": sum(e <= 5 for e in errors),
    }


def main() -> None:
    practice = len(sys.argv) > 1
    if not practice and RESULT.exists():
        raise SystemExit("Already scored once.")
    file = Path(sys.argv[1]) if practice else ROOT / "data" / "pulse-test" / "readings.csv"
    rows = []
    with open(file, encoding="utf-8-sig", newline="") as f:
        for n, r in enumerate(csv.DictReader(f), 2):
            skin, meter = int(r["skin"]), [float(r["meter_15"]), float(r["meter_5"])]
            if not (1 <= skin <= 10 and r["light"] in ("bright", "room") and all(30 <= m <= 220 for m in meter)):
                raise SystemExit(f"Line {n} has a value that cannot be right.")
            camera = r["camera"].strip()
            rows.append({"person": r["person"], "skin": "1-4" if skin <= 4 else "5-7" if skin <= 7 else "8-10", "light": r["light"],
                         "true": sum(meter) / 2, "camera": float(camera) if camera else None})
    everyone = summary(rows)
    error = everyone["average_error"]
    files = ("src/lib/pulse/camera.ts", "src/lib/pulse/look.ts", "src/lib/pulse/read.ts", "backend/app/services/webcam_pulse_detector.py")
    code = "".join((ROOT / name).read_text(encoding="utf-8") for name in files)
    result = {
        "passed": everyone["people"] >= FEWEST_PEOPLE and error is not None and error <= LARGEST_ERROR,
        "all": everyone,
        "skin": {k: summary([r for r in rows if r["skin"] == k]) for k in ("1-4", "5-7", "8-10")},
        "light": {k: summary([r for r in rows if r["light"] == k]) for k in ("bright", "room")},
        "reader_sha256": hashlib.sha256(code.encode()).hexdigest(),
    }
    print(json.dumps(result, indent=2))
    if not practice:
        RESULT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
