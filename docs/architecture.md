# Architecture

CardioVanta is one repository with two programs: a Next.js website and a small FastAPI server. On Vercel both run in one
project (`vercel.json`); requests to `/api/v1/*` go to the Python function in `api/index.py`.

## What runs where

| Part | Where | Main files |
|---|---|---|
| Pages | Browser and Next.js | `src/app/` |
| 3D heart (103 parts, cuts, beat, blood flow) | Browser, three.js | `src/lib/explorer/engine/`, `public/models/explorer/` |
| ECG infarct model and heartbeat count | Browser | `src/lib/ecg/`, `public/models/ecg/` |
| Maya: safety rules, lessons, linked facts | Browser | `src/features/heart-chat/`, `src/content/` |
| Two CAD models with their explanations | Server, NumPy only | `cardiovanta_ml/`, `artifacts/`, `backend/app/api/endpoints/predict.py` |
| Pulse from forehead colours (experiment) | Server | `backend/app/api/endpoints/pulse.py` |
| Maya's full library, written answers, live voice | The developer's computer only | `scripts/library/` |

## Rules the code keeps

- **One contract for the inputs.** `contracts/` holds the names, codes, ranges and limits of the 13 measurements.
  Generated code and tests keep the form, the server and the model in step.
- **Checked model files.** A model is a JSON file with a SHA-256 checksum. If it does not match, the server does not start.
- **Safety before answers.** Maya's fixed emergency and crisis rules read a message before anything else does.
- **No answer rather than a guess.** An ECG with a missing lead, an unclear pulse and an unknown question get no number.
- **Nothing about health is stored or logged** ([privacy](privacy.md)).

## The research platform (frozen)

Accounts, stored evaluations, CSV imports, feedback and live updates use PostgreSQL, MongoDB and Redis. This is finished
coursework: it still runs with Docker Compose and its tests run in CI, but it is switched off on the public site, its pages
do not exist there, and nothing new will be built on it. The design documents are in [archive/coursework](archive/coursework/).

More: [API](api.md) · [Deployment](deployment.md) · [Limitations](limitations.md) · [Older documents](archive/README.md)
