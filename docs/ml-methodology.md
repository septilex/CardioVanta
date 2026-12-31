# ML Methodology

How the first 13-input model (1.0.0) was chosen. The served version, 1.1.1, keeps the algorithm and changes the calibration ([H2.1](../reports/h2_1_calibration_confirmation.md)). The 9-input model is described in its [results](../experiments/results/before_scans_loco.json).

## Dataset & Split
- **Source:** `heart.csv` (SHA-256: `7c3014365675306819510a49ff289efbec1d1a6a666a2dc7652f1547b383d859`)
- **Development Sample Count:** 242
- **Set-aside Sample Count:** 61 (20% of data). They were never used for training, calibration or threshold selection. **Several early experiments scored them**, so they are not an independent test ([model card](../artifacts/models/cardiovanta-lr13/1.0.0/model_card.md), section 7).
- **Feature Schema:** 13 features (continuous, binary, categorical). Target is binary.

## Preprocessing
- Continuous features: `StandardScaler`
- Categorical features: `OneHotEncoder(handle_unknown="ignore")`
- Binary features: `passthrough`

## Model Selection & Nested CV
- The methodology utilized nested Cross-Validation to evaluate algorithms.
- **Selected Algorithm:** Logistic Regression
- **Hyperparameters:** `C=0.1`, `class_weight="balanced"`, `solver="lbfgs"`, `random_state=42`
