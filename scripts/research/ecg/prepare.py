"""
Turn the PTB-XL zip into two arrays for training. See PROTOCOL.md for the label rules.

    python scripts/research/ecg/prepare.py

Reads the 100 Hz records straight from data/ptbxl/ptb-xl-1.0.3.zip and checks each against PhysioNet's SHA-256 list.
Writes data/ptbxl/signals.npy (ECGs x 12 leads x 1000 samples, int16 microvolts) and data/ptbxl/labels.npz.
"""
from __future__ import annotations

import ast
import hashlib
import sys
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

DATA = Path(__file__).resolve().parents[3] / "data" / "ptbxl"
LEADS = ["I", "II", "III", "AVR", "AVL", "AVF", "V1", "V2", "V3", "V4", "V5", "V6"]
OUTPUTS = ["any", "inferior", "front_septal", "lateral"]
WALLS = {
    "inferior": {"IMI", "ILMI", "IPLMI", "IPMI", "INJIN", "INJIL"},
    "front_septal": {"ASMI", "AMI", "ALMI", "INJAS", "INJAL"},
    "lateral": {"LMI", "ALMI", "ILMI", "IPLMI", "INJAL", "INJLA", "INJIL"},
}
CERTAIN = 50


def label(codes: dict, statements: set) -> tuple[float, float]:
    """(main label, every-mention label). The main label is NaN when the only mention is an uncertain one."""
    found = [v for k, v in codes.items() if k in statements]
    if not found:
        return 0.0, 0.0
    return (1.0 if max(found) >= CERTAIN else np.nan), 1.0


def read_record(header: str, raw: bytes) -> np.ndarray:
    """One WFDB format-16 record as 12 x 1000 int16 microvolts."""
    lines = header.split("\n")
    _, leads, rate, samples = lines[0].split()[:4]
    rows = [line.split() for line in lines[1:13]]
    if (int(leads), int(float(rate)), int(samples)) != (12, 100, 1000) or [r[-1].upper() for r in rows] != LEADS:
        raise ValueError(f"unexpected record layout: {lines[0]}")
    if any(r[1] != "16" or not r[2].startswith("1000.0(0)/mV") for r in rows):
        raise ValueError(f"unexpected gain or format: {rows[0]}")
    return np.frombuffer(raw, dtype="<i2").reshape(1000, 12).T


def main() -> int:
    table = pd.read_csv(DATA / "ptbxl_database.csv", index_col="ecg_id")
    statements = pd.read_csv(DATA / "scp_statements.csv", index_col=0)
    groups = {"any": set(statements.index[statements.diagnostic_class == "MI"]), **WALLS}
    codes = table.scp_codes.map(ast.literal_eval)
    pairs = np.array([[label(c, groups[o]) for o in OUTPUTS] for c in codes])
    main_labels, mention_labels = pairs[..., 0], pairs[..., 1]

    sums = dict(reversed(line.split(maxsplit=1)) for line in (DATA / "SHA256SUMS.txt").read_text().splitlines() if line)
    signals = np.lib.format.open_memmap(DATA / "signals.npy", mode="w+", dtype=np.int16, shape=(len(table), 12, 1000))
    with zipfile.ZipFile(DATA / "ptb-xl-1.0.3.zip") as z:
        root = z.namelist()[0].split("/")[0]
        for i, name in enumerate(table.filename_lr):
            raw = z.read(f"{root}/{name}.dat")
            if hashlib.sha256(raw).hexdigest() != sums[f"{name}.dat"]:
                raise ValueError(f"{name}.dat does not match its published checksum")
            signals[i] = read_record(z.read(f"{root}/{name}.hea").decode(), raw)
    signals.flush()
    np.savez(DATA / "labels.npz", main=main_labels, mention=mention_labels, fold=table.strat_fold.to_numpy(),
             patient=table.patient_id.to_numpy(), ecg_id=table.index.to_numpy())
    for j, o in enumerate(OUTPUTS):
        for part, folds in (("train", range(1, 9)), ("validation", [9]), ("test", [10])):
            y = main_labels[table.strat_fold.isin(folds).to_numpy(), j]
            print(f"{o:13}{part:11} present {int(np.nansum(y)):5}  absent {int((y == 0).sum()):6}  uncertain {int(np.isnan(y).sum())}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
