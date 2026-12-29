<div align="center">

<h1>
  <img src="public/brand/CardioVanta%20Heartwave%20Logo%20(1).png" alt="CardioVanta" width="720">
</h1>

### A calibrated coronary artery disease model, a 3D heart explorer and a guided assistant, in one web application.

[Live application](https://cardio-vanta-prod.vercel.app/) · [Verification runs](https://github.com/septilex/CardioVanta/actions/workflows/verify.yml)

[![Verify](https://img.shields.io/github/actions/workflow/status/septilex/CardioVanta/verify.yml?style=flat-square&label=verify)](https://github.com/septilex/CardioVanta/actions/workflows/verify.yml)

</div>

> [!IMPORTANT]
> CardioVanta is a student engineering and research project. It is not a medical device, it has not been clinically validated, and it must not be used for diagnosis or treatment. Do not enter real patient data.

## What it does

| Part | What you can do | Where |
|---|---|---|
| **Assessment** | Enter 13 clinical measurements and get a calibrated probability of significant obstructive coronary artery disease (CAD), with the measurements that moved it up or down | `/assessment` |
| **Heart Explorer** | Turn, select, inspect and cut open an anatomical 3D heart | `/explorer` |
| **Maya, the heart guide** | Type a question. It moves the heart and changes the open case in Case Studio, or answers from the site's own cited pages and shows the source. It refuses to diagnose, and says so when it has no source. It cannot see your Assessment answers. It uses no outside AI service and answers [36 of 38 fixed questions](experiments/results/assistant_questions.json) as intended. The questions were written alongside the assistant, so this is a check, not independent proof | every page |
| **Knowledge Centre** | Read what each measurement means and how to read a result | `/knowledge` |
| **Research** | See how the model was built, how it was tested and where the evidence stops | `/research` |

<p align="center">
  <img src="docs/assets/readme/explorer.webp" alt="The Heart Explorer showing the 3D heart" width="100%">
</p>
<p align="center">
  <img src="docs/assets/readme/assessment-result.webp" alt="An assessment result for the built-in sample values" width="100%">
</p>

## The model

The served model is `cardiovanta-lr13` version `1.1.1`: a standard scaler and one-hot encoder, an L2 logistic regression (`C=0.1`, balanced class weights) and sigmoid calibration. It was trained on 242 patients from the UCI Cleveland data.

**Input.** All 13 measurements are required: `age`, `sex`, `cp` (chest pain type), `trestbps` (resting blood pressure), `chol` (cholesterol), `fbs` (fasting blood sugar), `restecg` (resting ECG), `thalach` (maximum heart rate), `exang` (exercise angina), `oldpeak` (ST depression), `slope` (ST slope), `ca` (vessels seen on fluoroscopy) and `thal` (thallium test). Names, codes and ranges come from one contract in [`contracts/`](contracts/), which generates the backend schema.

**Output.** The probability that significant obstructive CAD is present. The API returns no yes/no answer unless the caller supplies a cut-off, because no cut-off has been validated.

### How well it works

Repeated nested cross-validation on the 242 development patients ([report](reports/h2_1_calibration_confirmation.md)):

| Measure | Result | Meaning |
|---|---:|---|
| ROC-AUC | 0.911 | 1 is perfect ranking, 0.5 is chance |
| Calibration slope | 1.003 | 1 is ideal |
| Brier score | 0.116 | lower is better |
| Expected calibration error | 0.040 | lower is better |

The 13-input model has **not** been tested on another hospital: `slope`, `ca` and `thal` are mostly missing there. The Case Studio's "before scans" model uses 9 everyday inputs, and was ([results](experiments/results/before_scans_loco.json)):

| Hospital, never seen in training | Patients | ROC-AUC (95% interval) |
|---|---:|---:|
| Hungary | 294 | 0.889 (0.846–0.928) |
| Long Beach VA | 200 | 0.744 (0.665–0.822) |

These replace the earlier figures (0.890 and 0.760) in the [Phase 17 report](reports/phase17_loco_metrics.md). That study mixed two numbering orders for the resting ECG. [The build script](scripts/research/build_before_scans_model.py) corrects it and changes nothing else.

### ECG model

A second model reads a 12-lead ECG for signs of a heart attack and says which wall. It was trained on [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/) and runs in the browser in Case Studio, where a flagged wall lights up on the 3D heart. An ECG with a missing or dead lead is refused. Official test fold, scored once ([model card](public/models/ecg/1.0.0/MODEL_CARD.md)):

| Wall | ROC-AUC (95% interval) | How often a "yes" is right |
|---|---:|---:|
| Inferior | 0.949 (0.934–0.963) | 45% |
| Front/septal | 0.974 (0.966–0.982) | 61% |
| Lateral | 0.935 (0.912–0.956) | 21% |

### How an estimate is explained

For each measurement the page shows how far it moved the logistic regression score from a fixed background of development patients. These contributions are on the log-odds scale and describe the uncalibrated model. They are not percentage points, and they are not causes. More in [docs/explainability.md](docs/explainability.md).

### Limits

- The training data is small, dates from the 1980s and comes from one hospital.
- Performance drops at Long Beach, so results should not be assumed to carry over to other populations.
- 61 Cleveland patients were set aside as a test set, but they were scored in several early experiments. They are no longer an independent test, so their figures are not used as headline results. Automated checks keep them away from CI.

See [docs/limitations.md](docs/limitations.md) and the [model card](artifacts/models/cardiovanta-lr13/1.1.0/model_card.md).

## How it is built

```mermaid
flowchart LR
    U[Browser] --> N[Next.js pages]
    N -->|/api/v1/predict| F[FastAPI]
    F --> V[Validate against the contract]
    V --> P[cardiovanta_ml<br/>probability and explanation]
    R[(Model registry<br/>JSON + SHA-256)] --> P
    F -. optional .-> D[(PostgreSQL · MongoDB · Redis)]
```

- **Prediction needs no database.** The model is stored as JSON and computed with NumPy. Its checksums are verified at startup, and the server refuses to start if they do not match.
- **Optional services are off by default:** accounts, saved research evaluations, feedback, the language-model explanation and payments. Their pages say when a service is not configured.
- **Privacy.** Operational prediction logs carry no health values and no result. See [docs/privacy.md](docs/privacy.md).

| Area | Technology |
|---|---|
| Web | Next.js 16, React 19, TypeScript, three.js |
| API | Python 3.12, FastAPI, Pydantic |
| Model | NumPy for serving; scikit-learn for training and research |
| Data (optional) | PostgreSQL with SQLAlchemy and Prisma, MongoDB, Redis |
| Delivery | GitHub Actions, Vercel, Docker Compose |

```text
src/              Next.js pages, components and the 3D engine
backend/          FastAPI application and its tests
api/              Vercel entry point for the backend
cardiovanta_ml/   Installable package: registry, prediction, explanation
artifacts/        Registered model versions, checksums and model cards
contracts/        The input and outcome contract, and its code generator
experiments/      Research studies            reports/   Their results
tests/            Python tests               __tests__/ Frontend tests
docs/             Design, evidence and viva documents
```

More in [docs/architecture.md](docs/architecture.md), [docs/api.md](docs/api.md) and [docs/deployment.md](docs/deployment.md).

## Run it on your computer

You need Node.js 24 and Python 3.12. No keys, accounts or databases are needed.

```powershell
git clone https://github.com/septilex/CardioVanta.git
cd CardioVanta
npm ci
npx prisma generate
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r backend/requirements.txt -r backend/requirements-test.txt
```

Start the API in one terminal:

```powershell
.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Start the site in another, then open <http://localhost:3000>:

```powershell
npm run dev
```

In development the site calls `http://127.0.0.1:8000` unless `NEXT_PUBLIC_API_BASE_URL` is set. [.env.example](.env.example) lists every setting. To run the databases as well, use Docker Compose as described in [docs/deployment.md](docs/deployment.md).

## Checks

```powershell
npm test
npm run lint
npx tsc --noEmit
.venv\Scripts\python -m pytest backend/tests
.venv\Scripts\python scripts/ci/verify_kalvium_evidence.py
```

Tests that need PostgreSQL, MongoDB or Redis are skipped locally when no test database is configured; CI provides them. Every push to `main` runs [verify.yml](.github/workflows/verify.yml): tests, types, lint, model checksums, contract and evidence checks, a production build and dependency audits. The site is deployed only if they all pass.

## Kalvium Concept Evidence

Each assessed concept maps to the code that implements it and the tests that check it.

- [KALVIUM_CONCEPT_TRACEABILITY.md](docs/viva/KALVIUM_CONCEPT_TRACEABILITY.md): every concept with its code, tests and status
- [KALVIUM_17_CONCEPT_AUDIT.md](docs/viva/KALVIUM_17_CONCEPT_AUDIT.md): the 17 checklist concepts and their limits
- [KALVIUM_FIVE_MANDATORY_EVIDENCE.md](docs/viva/KALVIUM_FIVE_MANDATORY_EVIDENCE.md): the five priority concepts
- [ASSESSOR_EVIDENCE_MAP.md](docs/viva/ASSESSOR_EVIDENCE_MAP.md): files, symbols and named tests per concept
- [VIVA_DEMONSTRATION_GUIDE.md](docs/viva/VIVA_DEMONSTRATION_GUIDE.md): how to demonstrate each one
- [53-concept-implementation-matrix.md](docs/viva/53-concept-implementation-matrix.md): the full overview
- [KALVIUM_ASSESSOR_SYNC_AUDIT.md](docs/viva/KALVIUM_ASSESSOR_SYNC_AUDIT.md): differences from the assessor portal
- Machine-readable: [kalvium_checklist.json](docs/viva/kalvium_checklist.json), [concepts.json](docs/viva/concepts.json), [kalvium_validation_report.json](docs/viva/kalvium_validation_report.json)

## Data and licences

- **Heart Disease dataset:** Janosi, A., Steinbrunn, W., Pfisterer, M. and Detrano, R., UCI Machine Learning Repository, [doi.org/10.24432/C52P4X](https://doi.org/10.24432/C52P4X), CC BY 4.0.
- **Credits for the three heart projects whose code we use:** [docs/licenses/heart-repos.md](docs/licenses/heart-repos.md).
- **3D heart sources:** [docs/heart-realism/SOURCES.md](docs/heart-realism/SOURCES.md) and [docs/licenses/](docs/licenses/).
- **Code:** no licence has been chosen yet, so no permission to reuse it is given.
