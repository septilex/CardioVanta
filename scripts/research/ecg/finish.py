"""
Freeze the chosen model, then score the official test fold once. See PROTOCOL.md.

    .venv-ecg/Scripts/python scripts/research/ecg/finish.py freeze   # pick on fold 9, set cut-offs, export ONNX
    .venv-ecg/Scripts/python scripts/research/ecg/finish.py test     # fold 10, one time only

"freeze" uses fold 9 only. "test" scores the exported file, the one visitors run, and refuses to run a second time.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score, roc_curve
from torch import nn

from train import DATA, OUTPUTS, EcgNet, aucs, load

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "public" / "models" / "ecg" / "1.0.0"
RESULT = ROOT / "experiments" / "results" / "ecg_infarct_test.json"
GATE = 0.85


class Exported(nn.Module):
    """Microvolts in, probabilities out, so the browser does no preprocessing."""

    def __init__(self, net: EcgNet):
        super().__init__()
        self.net = net

    def forward(self, ecg):
        return torch.sigmoid(self.net(ecg / 1000))


def run(path: Path, x: np.ndarray) -> np.ndarray:
    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    return np.concatenate([session.run(None, {"ecg": x[i:i + 256].astype(np.float32)})[0] for i in range(0, len(x), 256)])


def freeze() -> None:
    if RESULT.exists():
        raise SystemExit("The test fold has been scored. The model is fixed.")
    runs = {p.parent.name: json.loads(p.read_text()) for p in sorted((DATA / "runs").glob("*/summary.json"))}
    sizes = sorted({r["width"] for r in runs.values()})
    by_size = {w: float(np.mean([r["mean_wall_auc"] for r in runs.values() if r["width"] == w])) for w in sizes}
    # The smallest model within 0.003 of the best size: visitors download it.
    width = next(w for w in sizes if by_size[w] >= max(by_size.values()) - 0.003)
    name = max((n for n, r in runs.items() if r["width"] == width), key=lambda n: runs[n]["mean_wall_auc"])
    saved = torch.load(DATA / "runs" / name / "model.pt", map_location="cpu")
    net = EcgNet(saved["width"])
    net.load_state_dict(saved["state"])
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "model.onnx"
    torch.onnx.export(Exported(net.eval()).eval(), (torch.zeros(1, 12, 1000),), str(path), input_names=["ecg"], output_names=["probability"],
                      dynamic_shapes={"ecg": {0: torch.export.Dim("batch")}}, opset_version=18, external_data=False, dynamo=True, verbose=False)
    x, y, _ = load([9])
    y, p = y.numpy(), run(path, x.numpy())
    gap = float(np.abs(p - np.load(DATA / "runs" / name / "validation.npy")).max())
    print("chosen", name, by_size, f"exported file vs PyTorch: {gap:.1e}, {path.stat().st_size / 1e6:.2f} MB")
    assert gap < 1e-3
    auc, cut = aucs(y, p), {}
    for j, o in enumerate(OUTPUTS):
        known = ~np.isnan(y[:, j])
        fpr, tpr, t = roc_curve(y[known, j], p[known, j])
        cut[o] = round(float(t[np.argmax(tpr - fpr)]), 4)  # best sum of sensitivity and specificity
    (OUT / "metadata.json").write_text(json.dumps({
        "model_id": "cardiovanta-ecg-infarct", "version": "1.0.0", "outputs": OUTPUTS, "input": "12 leads x 1000 samples, 100 Hz, microvolts",
        "leads": ["I", "II", "III", "aVR", "aVL", "aVF", "V1", "V2", "V3", "V4", "V5", "V6"],
        "model_sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "parameters": runs[name]["parameters"], "chosen_run": name,
        "mean_wall_auc_by_width": {str(k): round(v, 4) for k, v in by_size.items()}, "validation_auc": auc, "cutoffs": cut,
        "shown_on_heart": [o for o in OUTPUTS[1:] if auc[o] >= GATE], "data": "PTB-XL 1.0.3, CC BY 4.0, folds 1-8 train, 9 validation, 10 test",
    }, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("validation", auc, "cut-offs", cut)


def test() -> None:
    if RESULT.exists():
        raise SystemExit(f"Already scored once: {RESULT.relative_to(ROOT)}")
    meta = json.loads((OUT / "metadata.json").read_text())
    path = OUT / "model.onnx"
    assert hashlib.sha256(path.read_bytes()).hexdigest() == meta["model_sha256"]
    x, y, mention = load([10])
    y, p, rng = y.numpy(), run(path, x.numpy()), np.random.default_rng(42)
    result = {}
    for j, o in enumerate(OUTPUTS):
        known = ~np.isnan(y[:, j])
        t, q = y[known, j].astype(int), p[known, j]
        pos, neg = np.flatnonzero(t == 1), np.flatnonzero(t == 0)
        draws = [roc_auc_score(t[i], q[i]) for i in (np.r_[rng.choice(pos, len(pos)), rng.choice(neg, len(neg))] for _ in range(1000))]
        said = q >= meta["cutoffs"][o]
        result[o] = {
            "present": len(pos), "absent": len(neg), "uncertain_left_out": int((~known).sum()),
            "roc_auc": round(float(roc_auc_score(t, q)), 4), "roc_auc_ci95": [round(float(v), 4) for v in np.percentile(draws, [2.5, 97.5])],
            "average_precision": round(float(average_precision_score(t, q)), 4), "brier": round(float(brier_score_loss(t, q)), 4),
            "sensitivity": round(float(said[t == 1].mean()), 4), "specificity": round(float((~said)[t == 0].mean()), 4),
            "precision": round(float(t[said].mean()), 4),
            "roc_auc_every_mention": round(float(roc_auc_score(mention[:, j], p[:, j])), 4),
        }
    RESULT.write_text(json.dumps({"model": f"{meta['model_id']}@{meta['version']}", "model_sha256": meta["model_sha256"],
                                  "fold": 10, "ecgs": len(y), "cutoffs": meta["cutoffs"], "results": result}, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    {"freeze": freeze, "test": test}[sys.argv[1]]()
