"""
Build the "before scans" CAD model: 9 everyday inputs, no cholesterol, no scan results.

    python scripts/research/build_before_scans_model.py            # score only
    python scripts/research/build_before_scans_model.py --write    # score, fit on all 736 patients, write the package

The recipe is Candidate B of experiments/phase17_multicenter_validation.py, unchanged: median imputation, scaling,
L2 logistic regression (C=1.0) and 5-fold sigmoid calibration. One input is corrected. Cleveland's heart.csv stores
restecg in its own order (0 = LVH, 1 = normal, 2 = ST-T abnormality), while the Hungary and Long Beach files use the
UCI order (0 = normal, 1 = ST-T, 2 = LVH). Phase 17 translated chest pain but not restecg, so it mixed the two.

Scores are leave-one-hospital-out: each hospital is scored by a model that never saw it. They describe the recipe.
The packaged model is then fitted on all three hospitals. The 61 locked Cleveland rows are never used.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import accuracy_score, brier_score_loss, recall_score, roc_auc_score
from sklearn.model_selection import StratifiedKFold

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from experiments.phase17_multicenter_validation import (  # noqa: E402
    CANDIDATE_B_CLINICAL_9,
    build_candidate_b_pipeline,
    prepare_multicenter_research_data,
)

VERSION = "1.0.0"
OUT = ROOT / "artifacts" / "before-scans" / VERSION
REPORT = ROOT / "experiments" / "results" / "before_scans_loco.json"
CENTRES = ("hungary", "long_beach", "cleveland")
CP_TO_UCI = {0: 4, 1: 2, 2: 3, 3: 1}
RESTECG_TO_UCI = {0: 2, 1: 0, 2: 1}


def fit(X, y):
    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    return CalibratedClassifierCV(build_candidate_b_pipeline(), method="sigmoid", cv=folds).fit(X, y)


def interval(y, p, metric, n=1000):
    rng = np.random.default_rng(42)
    pos, neg = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
    draws = []
    for _ in range(n):
        i = np.concatenate([rng.choice(pos, len(pos)), rng.choice(neg, len(neg))])
        draws.append(metric(y[i], p[i]))
    return [round(float(v), 4) for v in np.percentile(draws, [2.5, 97.5])]


def score(data):
    out = {}
    for held in CENTRES:
        train = [c for c in CENTRES if c != held]

        X = pd.concat([data[c]["X_9"] for c in train], ignore_index=True)
        y = np.concatenate([data[c]["y"] for c in train])
        yt = data[held]["y"]
        p = fit(X, y).predict_proba(data[held]["X_9"])[:, 1]
        out[held] = {
            "n": int(len(yt)), "with_disease": int(yt.sum()),
            "roc_auc": round(float(roc_auc_score(yt, p)), 4), "roc_auc_ci95": interval(yt, p, roc_auc_score),
            "accuracy_at_0_5": round(float(accuracy_score(yt, p >= 0.5)), 4),
            "sensitivity_at_0_5": round(float(recall_score(yt, p >= 0.5)), 4),
            "specificity_at_0_5": round(float(recall_score(1 - yt, p < 0.5)), 4),
            "brier": round(float(brier_score_loss(yt, p)), 4),
            "mean_predicted": round(float(p.mean()), 4), "observed_rate": round(float(yt.mean()), 4),
        }
    return out


def export(model) -> dict:
    members = []
    for cc in model.calibrated_classifiers_:
        scaler, lr, cal = cc.estimator.named_steps["scaler"], cc.estimator.named_steps["model"], cc.calibrators[0]
        members.append({
            "mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist(), "coef": lr.coef_[0].tolist(),
            "intercept": float(lr.intercept_[0]), "a": float(cal.a_), "b": float(cal.b_),
        })
    return {"format": "cardiovanta.before_scans.v1", "features": list(CANDIDATE_B_CLINICAL_9),
            "input_codes": {"cp": CP_TO_UCI, "restecg": RESTECG_TO_UCI}, "members": members}


def write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((json.dumps(obj, indent=2) + "\n").encode("utf-8"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    data = prepare_multicenter_research_data(apply_cleveland_cp_adapter=True)
    as_published = score(data)
    cle = data["cleveland"]["X_9"]
    cle["restecg"] = cle["restecg"].map(RESTECG_TO_UCI)
    assert cle["restecg"].notna().all()
    corrected = score(data)
    for name, res in (("restecg as in phase 17", as_published), ("restecg corrected", corrected)):
        for centre, m in res.items():
            print(f"{name:24} {centre:11} AUC {m['roc_auc']} {m['roc_auc_ci95']} acc {m['accuracy_at_0_5']} "
                  f"sens {m['sensitivity_at_0_5']} spec {m['specificity_at_0_5']} brier {m['brier']} "
                  f"predicted {m['mean_predicted']} observed {m['observed_rate']}")
    if not args.write:
        return 0

    X = pd.concat([data[c]["X_9"] for c in CENTRES], ignore_index=True)
    y = np.concatenate([data[c]["y"] for c in CENTRES])
    model = fit(X, y)
    doc = export(model)
    from cardiovanta_ml.inference.before_scans import BeforeScansModel
    served = BeforeScansModel(doc)
    complete = X.dropna()
    ours = np.array([served.probability_uci(row) for row in complete.to_dict("records")])
    gap = float(np.abs(ours - model.predict_proba(complete)[:, 1]).max())
    print(f"served model vs scikit-learn on {len(complete)} complete rows: max difference {gap:.2e}")
    assert gap < 1e-12
    doc["development_range"] = {f: [float(X[f].min()), float(X[f].max())] for f in ("age", "trestbps", "thalach", "oldpeak")}
    write(OUT / "model.json", doc)
    write(OUT / "metadata.json", {
        "model_id": "cardiovanta-before-scans", "version": VERSION, "patients": int(len(y)),
        "with_disease": int(y.sum()), "hospitals": list(CENTRES), "algorithm": "L2 logistic regression (C=1.0)",
        "calibration": "sigmoid, 5 folds, averaged", "model_sha256": hashlib.sha256((OUT / "model.json").read_bytes()).hexdigest(),
        "outcome": "significant obstructive CAD present (more than 50% narrowing)", "leave_one_hospital_out": corrected,
    })
    write(REPORT, {"recipe": "phase 17 candidate B", "restecg_corrected": corrected, "restecg_as_published": as_published})
    print("wrote", OUT.relative_to(ROOT), "and", REPORT.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
