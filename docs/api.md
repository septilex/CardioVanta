# API

All routes start with `/api/v1`. Nothing sent to them is stored ([privacy](privacy.md)).

## `POST /predict`

The 13 measurements of the contract in [`contracts/`](../contracts/), as JSON. An optional `threshold` between 0 and 1 can be
added to the address; no validated threshold exists.

| Part of the answer | Meaning |
|---|---|
| `prediction` | The calibrated `probability`, and `class` only when a threshold was given |
| `development_range_warning` | Values outside the range the model learned from |
| `explanation`, `shap_equivalent_explanation` | How far each value moved the uncalibrated score (log-odds, not percentage points) |
| `metadata` | Model version, type and calibration |

## `POST /predict/before-scans`

The nine measurements known before scans. Answers with a `probability`, the reasons, warnings and the model's name.

## `POST /pulse`

Average forehead colours and their times, never a picture. Answers with beats a minute, or 422 when no pulse can be worked out.

## `GET /health`

200 when the model is loaded, 503 when it is not.

## Refusals

| Status | When |
|---|---|
| 413 | The message is too large (4 KB for an estimate) |
| 422 | A value is missing, is the wrong kind, or is one no living person can have |
| 429 | More than 120 estimates or 60 pulse readings in a minute; `Retry-After` says when to try again |
| 503 | Predictions are paused, or the model is not loaded |

The routes of the research platform (accounts, evaluations, imports, feedback) are switched off on the public site.
