"""
Run HeartPy's code over the test pieces (rules: BEATS-PROTOCOL.md), then: node scripts/score-beats.ts

    .venv/Scripts/python -m scripts.research.ecg.heartpy_run
"""
import json
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from backend.app.services.heartpy_beats import read_ecg

DATA = Path(__file__).resolve().parents[3] / "data"


def one(leads):
    warnings.simplefilter("ignore")
    np.seterr(all="ignore")
    found = read_ecg(leads, 100)
    return found and {"rate": found[0], "at": found[1]}


if __name__ == "__main__":
    with ProcessPoolExecutor(4) as pool:
        for name in ("mitdb", "ludb"):
            count = json.loads((DATA / name / "pieces.json").read_text())["leads"]
            pieces = np.fromfile(DATA / name / "pieces.bin", "<i2").reshape(-1, count, 1000)
            found = list(pool.map(one, pieces, chunksize=50))
            (DATA / name / "heartpy.json").write_text(json.dumps(found))
            print(name, len(found), "pieces,", sum(f is not None for f in found), "with a rate")
