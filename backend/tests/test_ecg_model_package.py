"""The ECG model file, its metadata and its one-time test result must describe the same model. Reads no ECG data."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = ROOT / "public" / "models" / "ecg" / "1.0.0"
META = json.loads((PACKAGE / "metadata.json").read_text(encoding="utf-8"))
TEST = json.loads((ROOT / "experiments" / "results" / "ecg_infarct_test.json").read_text(encoding="utf-8"))


def test_model_file_matches_metadata_and_test_result():
    digest = hashlib.sha256((PACKAGE / "model.onnx").read_bytes()).hexdigest()
    assert digest == META["model_sha256"] == TEST["model_sha256"]
    assert META["cutoffs"] == TEST["cutoffs"]


def test_only_walls_that_passed_the_validation_gate_are_shown():
    walls = [o for o in META["outputs"] if o != "any"]
    assert META["shown_on_heart"] == [w for w in walls if META["validation_auc"][w] >= 0.85]


def test_model_card_states_the_recorded_scores():
    card = (PACKAGE / "MODEL_CARD.md").read_text(encoding="utf-8")
    for r in TEST["results"].values():
        low, high = r["roc_auc_ci95"]
        assert f"{r['roc_auc']:.3f} ({low:.3f}-{high:.3f})" in card
        assert f"{r['roc_auc_every_mention']:.3f} |" in card
