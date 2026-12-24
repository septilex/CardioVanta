"""
Write the sample ECGs shown in Case Studio.

    .venv-ecg/Scripts/python scripts/research/ecg/samples.py

All come from fold 9 (validation), never from fold 10. They were picked by hand to show right and wrong answers, so they
say nothing about how often the model is right. "reference" is what onnxruntime gives for each; a test compares the
website's own code with it.
"""
from __future__ import annotations

import csv
import json

import numpy as np
import onnxruntime as ort

from finish import OUT, ROOT
from train import DATA

# file name, PTB-XL record, lead set to zero by us (or None)
SAMPLES = [("normal", 293, None), ("inferior", 627, None), ("front", 7976, None), ("two-walls", 12138, None),
           ("false-alarm", 14901, None), ("missed", 7183, None), ("loose-lead", 293, 8)]


def main() -> None:
    lab = np.load(DATA / "labels.npz")
    signals = np.load(DATA / "signals.npy", mmap_mode="r")
    with open(DATA / "ptbxl_database.csv", encoding="utf-8") as f:
        table = {int(float(r["ecg_id"])): r for r in csv.DictReader(f)}
    session = ort.InferenceSession(str(OUT / "model.onnx"), providers=["CPUExecutionProvider"])
    folder, rows = ROOT / "public" / "ecg", {}
    folder.mkdir(exist_ok=True)
    for name, record, dropped in SAMPLES:
        i = int(np.flatnonzero(lab["ecg_id"] == record)[0])
        assert lab["fold"][i] == 9 and table[record]["validated_by_human"] == "True"
        x = np.array(signals[i], dtype="<i2")
        if dropped is not None:
            x[dropped] = 0
        (folder / f"{name}.bin").write_bytes(x.tobytes())
        p = session.run(None, {"ecg": x[None].astype(np.float32)})[0][0]
        rows[name] = {"record": record, "age": int(float(table[record]["age"])), "sex": ["male", "female"][int(table[record]["sex"])],
                      "statements": table[record]["scp_codes"], "reference": [round(float(v), 6) for v in p]}
        print(name, rows[name])
    (ROOT / "src" / "content" / "ecg-samples.json").write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
