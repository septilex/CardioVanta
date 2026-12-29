"""
Cut MIT-BIH and LUDB into the 10-second pieces that test the heartbeat finder (rules: BEATS-PROTOCOL.md).

    .venv-ecg/Scripts/python -I scripts/research/ecg/beats_prepare.py

Reads the two PhysioNet zips in data/ and writes pieces.bin (int16 microvolts, 100 readings a second) and pieces.json
beside each. It never runs the finder, so it can be run as often as needed.
"""
from __future__ import annotations

import collections
import hashlib
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly

DATA = Path(__file__).resolve().parents[3] / "data"
HZ, SECONDS = 100, 10
BEATS = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 25, 30, 34, 35, 38, 41}  # WFDB codes of heartbeats
NOISE, ARTIFACT, FLUTTER_ON, FLUTTER_OFF = 14, 16, 32, 33
PACED = {"102", "104", "107", "217"}
LEADS = ["i", "ii", "iii", "avr", "avl", "avf", "v1", "v2", "v3", "v4", "v5", "v6"]


class Archive:
    """The files of a PhysioNet zip, each checked against the publisher's SHA-256."""

    def __init__(self, path: Path):
        self.zip = zipfile.ZipFile(path)
        self.top = self.zip.namelist()[0].split("/")[0] + "/"
        rows = (line.split(maxsplit=1) for line in self.zip.read(self.top + "SHA256SUMS.txt").decode().splitlines() if line.strip())
        self.sums = {name.strip(): digest for digest, name in rows}

    def read(self, name: str) -> bytes:
        data = self.zip.read(self.top + name)
        assert hashlib.sha256(data).hexdigest() == self.sums[name], name
        return data


def marks(raw: bytes) -> list[tuple[int, int, int]]:
    """A WFDB annotation file as (sample, code, subtype)."""
    words, out, i, now = np.frombuffer(raw[: len(raw) // 2 * 2], "<u2").tolist(), [], 0, 0
    while i < len(words) and words[i]:
        code, value = words[i] >> 10, words[i] & 1023
        i += 1
        if code == 59:  # a long wait, in the next two words
            wait = (words[i] << 16) | words[i + 1]
            now += wait - (1 << 32) if wait >= 1 << 31 else wait
            i += 2
        elif code == 61:
            out[-1] = (*out[-1][:2], value)
        elif code == 63:  # text
            i += (value + 1) // 2
        elif code not in (60, 62):
            now += value
            out.append((now, code, 0))
    return out


def unpack212(raw: bytes) -> np.ndarray:
    b = np.frombuffer(raw, np.uint8).astype(np.int32).reshape(-1, 3)
    pair = np.stack([b[:, 0] | (b[:, 1] & 15) << 8, b[:, 2] | (b[:, 1] >> 4) << 8])
    return np.where(pair > 2047, pair - 4096, pair)


def group(at: list[float], noisy: bool, paced: bool) -> str:
    gaps = np.diff(at)
    usual = np.median(gaps)
    if paced:
        return "pacemaker"
    if noisy:
        return "noisy"
    return "uneven" if (np.abs(gaps - usual) > 0.15 * usual).any() else "clean"


def write(name: str, pieces: list[np.ndarray], rows: list[dict], left_out: dict) -> None:
    signal = np.clip(np.round(np.stack(pieces)), -32768, 32767).astype("<i2")
    signal.tofile(DATA / name / "pieces.bin")
    (DATA / name / "pieces.json").write_text(json.dumps({"leads": signal.shape[1], "left_out": left_out, "rows": rows}))
    print(name, signal.shape, dict(collections.Counter(r["group"] for r in rows)), "left out:", left_out)


def mitdb() -> None:
    files = Archive(DATA / "mitdb" / "mitdb-1.0.0.zip")
    pieces, rows, left_out, total = [], [], collections.Counter(), 0
    for record in files.read("RECORDS").decode().split():
        head = files.read(f"{record}.hea").decode().splitlines()
        assert head[0].split()[1:4] == ["2", "360", "650000"], head[0]
        assert all(h.split()[1] == "212" and h.split()[2] == "200" and h.split()[4] == "1024" for h in head[1:3]), head[1:3]
        signal = resample_poly((unpack212(files.read(f"{record}.dat")) - 1024) * 5.0, 5, 18, axis=1)  # 200 steps a millivolt
        notes = marks(files.read(f"{record}.atr"))
        beats = [t / 360 for t, code, _ in notes if code in BEATS]
        total += len(beats)
        if record == "100":
            assert collections.Counter(c for _, c, _ in notes if c in BEATS) == {1: 2239, 8: 33, 5: 1}  # as published
        # Noise lasts until the next noise mark says the leads are clean; flutter until its end mark.
        bad: list[tuple[float, float]] = [(t / 360, t / 360) for t, code, _ in notes if code == ARTIFACT]
        changes = [(t / 360, sub) for t, code, sub in notes if code == NOISE]
        bad += [(t, changes[i + 1][0] if i + 1 < len(changes) else 1e9) for i, (t, sub) in enumerate(changes) if sub]
        starts = [t / 360 for t, code, _ in notes if code == FLUTTER_ON]
        flutter = [(s, next((t / 360 for t, code, _ in notes if code == FLUTTER_OFF and t / 360 > s), 1e9)) for s in starts]
        for n in range(650000 // 360 // SECONDS):
            a, b = n * SECONDS, (n + 1) * SECONDS
            at = [t for t in beats if a <= t < b]
            during = lambda spans: any(s < b and e >= a for s, e in spans)  # noqa: E731
            if during(flutter):
                left_out["ventricular flutter"] += 1
            elif len(at) < 4:
                left_out["fewer than 4 marked beats"] += 1
            else:
                pieces.append(signal[:, a * HZ : b * HZ])
                rows.append({"record": record, "group": group(at, during(bad), record in PACED), "beats": [round((t - a) * HZ, 2) for t in at]})
    print("MIT-BIH beats marked:", total)
    write("mitdb", pieces, rows, left_out)


def ludb() -> None:
    files = Archive(DATA / "ludb" / "ludb-1.0.1.zip")
    pieces, rows, left_out = [], [], collections.Counter()
    for name in files.read("RECORDS").decode().split():
        head = files.read(f"{name}.hea").decode().splitlines()
        assert head[0].split()[1:4] == ["12", "500", "5000"], head[0]
        lines = [h.split() for h in head[1:13]]
        assert [x[8].lower() for x in lines] == LEADS and all(x[1] == "16" for x in lines), lines
        gain = np.array([[float(x[2].split("(")[0].split("/")[0])] for x in lines])
        zero = np.array([[float(x[4])] for x in lines])
        raw = np.frombuffer(files.read(f"{name}.dat"), "<i2").reshape(-1, 12).T
        signal = resample_poly((raw - zero) / gain * 1000, 1, 5, axis=1)
        at = [t / 5 for t, code, _ in marks(files.read(f"{name}.ii")) if code in BEATS]
        if len(at) < 4:
            left_out["fewer than 4 marked beats"] += 1
            continue
        pieces.append(signal)
        rows.append({"record": name.split("/")[-1], "group": group(at, False, False), "beats": at})
    write("ludb", pieces, rows, left_out)


if __name__ == "__main__":
    {"mitdb": mitdb, "ludb": ludb}[sys.argv[1]]() if len(sys.argv) > 1 else (mitdb(), ludb())
