"""
The "before scans" CAD model: 9 everyday inputs, served without scikit-learn.

Built by scripts/research/build_before_scans_model.py. Five calibrated logistic regressions are averaged, exactly as
scikit-learn's CalibratedClassifierCV does. Inputs use the same codes as the 13-input model; the UCI codes this model
was trained on are looked up here, so callers never handle two encodings.
"""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Mapping

FORMAT = "cardiovanta.before_scans.v1"
PACKAGE_DIR = Path(__file__).resolve().parents[2] / "artifacts" / "before-scans" / "1.0.0"


class BeforeScansModel:
    def __init__(self, document: Mapping[str, Any], metadata: Mapping[str, Any] | None = None):
        if document.get("format") != FORMAT:
            raise ValueError("unsupported before-scans model format")
        self.features: List[str] = list(document["features"])
        self.members = document["members"]
        width = len(self.features)
        if not self.members or any(len(m[k]) != width for m in self.members for k in ("mean", "scale", "coef")):
            raise ValueError("before-scans model members do not match its features")
        self.codes = {f: {int(k): v for k, v in table.items()} for f, table in document["input_codes"].items()}
        self.ranges: Dict[str, List[float]] = document.get("development_range", {})
        self.metadata = dict(metadata or {})

    def to_uci(self, values: Mapping[str, float]) -> Dict[str, float]:
        return {f: self.codes[f][int(values[f])] if f in self.codes else values[f] for f in self.features}

    def _terms(self, uci: Mapping[str, float], member: Mapping[str, Any]) -> List[float]:
        return [c * (float(uci[f]) - m) / s for f, c, m, s in zip(self.features, member["coef"], member["mean"], member["scale"])]

    def probability_uci(self, uci: Mapping[str, float]) -> float:
        total = 0.0
        for m in self.members:
            score = sum(self._terms(uci, m)) + m["intercept"]
            total += 1.0 / (1.0 + math.exp(max(-700.0, min(700.0, m["a"] * score + m["b"]))))
        return total / len(self.members)

    def predict(self, values: Mapping[str, float]) -> Dict[str, Any]:
        """Probability, each input's push away from an average patient (log-odds), and values outside the data."""
        uci = self.to_uci(values)
        n = len(self.members)
        pushes = [0.0] * len(self.features)
        for m in self.members:
            for i, term in enumerate(self._terms(uci, m)):
                pushes[i] += -m["a"] * term / n
        return {
            "probability": self.probability_uci(uci),
            "contributions": dict(zip(self.features, pushes)),
            "outside_development_range": [f for f, (low, high) in self.ranges.items() if not low <= values[f] <= high],
        }


def load_before_scans(directory: Path = PACKAGE_DIR) -> BeforeScansModel:
    """Load the package after checking the model file against the SHA-256 in its metadata."""
    raw = (directory / "model.json").read_bytes()
    metadata = json.loads((directory / "metadata.json").read_text(encoding="utf-8"))
    if hashlib.sha256(raw).hexdigest() != metadata["model_sha256"]:
        raise ValueError("before-scans model file does not match its recorded SHA-256")
    return BeforeScansModel(json.loads(raw), metadata)
