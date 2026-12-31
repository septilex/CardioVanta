<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/CardioVanta_logo_cardio_tagline_white.png">
  <img src="public/brand/cardiovanta-horizontal-transparent.png" alt="CardioVanta" width="560">
</picture>

### Explainable cardiovascular intelligence, taught on a living 3D heart

Calibrated risk models, ECG interpretation, an anatomical 3D explorer, camera-based pulse estimation<br>and Maya, a talking heart guide, in one web application.

[![CI](https://img.shields.io/github/actions/workflow/status/septilex/CardioVanta/verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/septilex/CardioVanta/actions/workflows/verify.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-12100F?style=flat-square)
![React 19](https://img.shields.io/badge/React-19-12100F?style=flat-square)
![three.js](https://img.shields.io/badge/three.js-0.187-12100F?style=flat-square)
![FastAPI](https://img.shields.io/badge/FastAPI-0.141-12100F?style=flat-square)
![Python 3.12](https://img.shields.io/badge/Python-3.12-12100F?style=flat-square)

[**Live application**](https://cardio-vanta-prod.vercel.app/) · [Features](#features) · [Models](#models-and-results) · [Datasets](#datasets-and-knowledge-sources) · [Architecture](#architecture) · [Getting started](#getting-started)

</div>

<img src="docs/assets/readme/home.webp" alt="The CardioVanta home page" width="100%">

> [!IMPORTANT]
> CardioVanta is a research and educational project. It is not a medical device, it has not been clinically validated, and it must not be used for diagnosis, treatment or emergency decisions. Do not enter real patient data. Every patient shown below is fictional; the sample ECGs come from a public research archive.

## Contents

- [Overview](#overview)
- [Features](#features): [Case Studio](#case-studio) · [ECG reading](#ecg-reading) · [Maya](#maya-the-heart-guide) · [Heart Explorer](#3d-heart-explorer) · [Assessment](#cardiovascular-assessment) · [Pulse experiment](#pulse-experiment) · [Knowledge Centre](#knowledge-centre) · [Research](#research-and-evidence) · [Mobile](#on-a-phone)
- [Models and results](#models-and-results)
- [Datasets and knowledge sources](#datasets-and-knowledge-sources)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Quality assurance](#quality-assurance)
- [Privacy and safety](#privacy-and-safety)
- [Limitations](#limitations)
- [Credits and licences](#credits-and-licences)

## Overview

Most heart-disease models end in a single accuracy figure and a yes-or-no answer. CardioVanta takes the opposite approach. It reports a **calibrated probability**, shows **which measurements moved it**, links each measurement to **the relevant part of a 3D heart**, and states plainly **where the evidence stops**.

| Module | Purpose | Route |
|---|---|---|
| **Case Studio** | Follow a teaching patient from everyday measurements to scans and an ECG, beside a 3D heart | `/case` |
| **Maya** | Ask a question about the heart and receive a spoken, illustrated and sourced lesson | `/chat` |
| **Assessment** | Enter 13 clinical measurements and inspect the estimate, its reasons and a technical audit | `/assessment` |
| **3D Heart Explorer** | Rotate, open, cut and animate an anatomical heart | `/explorer` |
| **Pulse experiment** | Estimate a pulse from the colour of the forehead, using a camera. Never compared with a pulse meter | `/pulse` |
| **Knowledge Centre** | Learn what each measurement means and how to read a result | `/knowledge` |
| **Research & Evidence** | Review how the models were built, tested and corrected | `/research` |

<img src="docs/assets/readme/home-how-it-works.webp" alt="Home page section: structured inputs, calibrated probability, transparent explanation" width="100%">

## Features

### Case Studio

Six fictional patients, one clear path. The first estimate uses only what is known before any scan. Adding the scans switches to the 13-input model. The two models learned from different patients, so the page shows both results and says that the difference is not the effect of the scans alone. Selecting a reason turns the heart to the place where that measurement is taken.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/case-choose.webp" alt="Case Studio: choosing one of six teaching patients"></td>
    <td width="50%"><img src="docs/assets/readme/case-result.webp" alt="Case Studio: an estimate, its strongest reasons and the related heart region"></td>
  </tr>
  <tr>
    <td align="center"><sub>Choose a teaching patient</sub></td>
    <td align="center"><sub>The estimate, its reasons and the related region</sub></td>
  </tr>
</table>

### ECG reading

A neural network reads a 12-lead ECG **inside the browser** and looks for signs of a heart attack in three walls of the heart. A flagged wall is lit in blue on the 3D heart, the matching leads are highlighted, and the heart beats at the measured rate.

<img src="docs/assets/readme/ecg-front-wall.webp" alt="An ECG with signs of an infarct in the front wall, lit in blue on the 3D heart" width="100%">

The samples deliberately include the model's failures: a false alarm, an infarct it misses, and a disconnected electrode that it refuses to read.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/ecg-two-walls.webp" alt="An ECG with signs in two walls"></td>
    <td width="50%"><img src="docs/assets/readme/ecg-refused.webp" alt="An ECG that is refused because lead V3 has no signal"></td>
  </tr>
  <tr>
    <td align="center"><sub>Signs in two walls, each with its reliability</sub></td>
    <td align="center"><sub>A missing lead: no answer is given</sub></td>
  </tr>
</table>

### Maya, the heart guide

Maya is a 3D character who teaches in short, spoken steps. The heart beside her changes with each step: an artery narrows, a clot blocks it, the affected muscle turns blue.

<img src="docs/assets/readme/maya-home.webp" alt="Maya's welcome screen" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/maya-step-1.webp" alt="Maya's heart attack lesson, step 1: it starts in an artery"></td>
    <td width="50%"><img src="docs/assets/readme/maya-step-3.webp" alt="Step 3: the artery gets blocked, with an example blockage on the heart"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/maya-step-4.webp" alt="Step 4: the muscle loses oxygen, with the region marked in blue"></td>
    <td width="50%"><img src="docs/assets/readme/maya-emergency.webp" alt="Maya's emergency reply, asking the visitor to call the emergency number"></td>
  </tr>
  <tr>
    <td align="center"><sub>One idea and one colour per step</sub></td>
    <td align="center"><sub>Urgent symptoms are sent to emergency services</sub></td>
  </tr>
</table>

**How an answer is chosen**

1. **Safety first.** Fixed rules catch emergencies and personal medical questions. Maya does not diagnose and gives no doses.
2. **Lessons.** 78 written lessons with 364 illustrated steps, each with its sources.
3. **Linked facts.** 479 statements taken from MedlinePlus connect conditions, signs, tests and treatments. She answers from them only when she understands every word of the question.
4. **The heart library.** Semantic search over 36,871 passages from 1,239 sources, including 999 open research papers.
5. **A small local language model** can write a short answer from the passages found. The answer is checked against them and dropped if it fails. When nothing suitable is found, Maya says so.

Maya also controls the heart. "Show the left ventricle" works from the small window on any page with a 3D heart.

<img src="docs/assets/readme/maya-window.webp" alt="Maya's window in the Heart Explorer, responding to a request to show the left ventricle" width="100%">

> [!NOTE]
> Steps 4 and 5, voice input and live speech run on the developer's own computer. The public site has the lessons with recorded speech, the linked facts and a smaller built-in library. No paid AI service or API key is used by Maya, and no doctor has reviewed the lessons yet.

### 3D Heart Explorer

An anatomical heart with chambers, valves, coronary arteries, veins and great vessels. View it from outside, look inside a chamber, or cut it along three planes. The beat can be slowed to a quarter of its speed, with illustrative blood flow through the chambers. Each structure has a name and a place; most have a short description with its sources.

<img src="docs/assets/readme/explorer-cut.webp" alt="A four-chamber cut of the beating heart with blood flow" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/explorer-outside.webp" alt="The whole heart from outside"></td>
    <td width="50%"><img src="docs/assets/readme/explorer-inside.webp" alt="Inside the left ventricle"></td>
  </tr>
  <tr>
    <td align="center"><sub>Outside</sub></td>
    <td align="center"><sub>Inside the left ventricle</sub></td>
  </tr>
</table>

### Cardiovascular Assessment

A guided form collects 13 measurements in four stages and returns the modelled probability of significant obstructive coronary artery disease (CAD). The result has three views: the estimate, the reasons, and a technical audit of the model's arithmetic.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/assessment-start.webp" alt="The Assessment start page"></td>
    <td width="50%"><img src="docs/assets/readme/assessment-form.webp" alt="The guided form, filled with sample values"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/assessment-result.webp" alt="A calibrated probability for the synthetic sample"></td>
    <td width="50%"><img src="docs/assets/readme/assessment-why.webp" alt="The factors that pushed the estimate up or down"></td>
  </tr>
</table>

<img src="docs/assets/readme/assessment-audit.webp" alt="The technical audit of the logistic regression" width="100%">

### Pulse experiment

Each heartbeat slightly changes the colour of the skin. This experiment follows that change on the forehead for 20 seconds and estimates the pulse. It gives no number when the light is poor, the person moves or no clear rhythm is present. The video never leaves the browser; only average colour values are sent.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/pulse-reading.webp" alt="A reading in progress, with a synthetic test face"></td>
    <td width="50%"><img src="docs/assets/readme/pulse-result.webp" alt="The estimated pulse, 78 beats a minute"></td>
  </tr>
  <tr>
    <td align="center"><sub>Reading a synthetic test face with a pulse of 78</sub></td>
    <td align="center"><sub>The estimate</sub></td>
  </tr>
</table>

### Knowledge Centre

Short, interactive explanations of every measurement the Assessment asks for, and of what a probability can and cannot say.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/knowledge.webp" alt="The Knowledge Centre"></td>
    <td width="50%"><img src="docs/assets/readme/knowledge-topic.webp" alt="An interactive topic: reading your result"></td>
  </tr>
</table>

### Research and evidence

The record of how the main model was built, including ideas that were rejected and mistakes that were found and corrected.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/research.webp" alt="Research and Evidence"></td>
    <td width="50%"><img src="docs/assets/readme/research-timeline.webp" alt="The timeline of studies and decisions"></td>
  </tr>
</table>

### On a phone

<table>
  <tr>
    <td width="25%"><img src="docs/assets/readme/phone-case.webp" alt="Case Studio on a phone"></td>
    <td width="25%"><img src="docs/assets/readme/phone-maya.webp" alt="Maya on a phone"></td>
    <td width="25%"><img src="docs/assets/readme/phone-explorer.webp" alt="Heart Explorer on a phone"></td>
    <td width="25%"><img src="docs/assets/readme/phone-pulse.webp" alt="Your Pulse on a phone"></td>
  </tr>
</table>

## Models and results

### At a glance

| Model | Task | Method | Runs on |
|---|---|---|---|
| `cardiovanta-lr13` 1.1.1 | Probability of obstructive CAD from 13 measurements | L2 logistic regression with sigmoid calibration | Server, NumPy only |
| `cardiovanta-before-scans` 1.0.0 | The same outcome from 9 measurements known before scans | L2 logistic regression with sigmoid calibration | Server |
| `cardiovanta-ecg-infarct` 1.0.0 | Signs of a heart attack, by wall, in a 12-lead ECG | 1D residual network, 205,476 parameters | Browser |
| Heartbeat finder | Heartbeats and heart rate in an ECG | Signal processing, our own code | Browser |
| webcam-pulse-detector | Pulse from forehead colour | Open-source frequency analysis | Server |
| bge-small-en-v1.5 | Semantic search of Maya's library | Text embeddings | Local |
| Granite 4.2 3B, through Ollama | Short answers from the passages found | Language model | Local |
| Kokoro-82M and Whisper base.en | Maya's voice and hearing | Speech synthesis and recognition | Local |

ROC-AUC measures ranking: 1 is perfect and 0.5 is chance. Brackets show 95% intervals.

### Coronary artery disease, 13 inputs

Repeated nested cross-validation on 242 development patients ([report](reports/h2_1_calibration_confirmation.md)).

| Measure | Result | Ideal |
|---|---:|---:|
| ROC-AUC | 0.911 (0.903–0.917) | 1 |
| Calibration slope | 1.003 (0.910–1.086) | 1 |
| Brier score | 0.116 | 0 |
| Expected calibration error | 0.040 | 0 |

This model has not been tested at another hospital, because three of its inputs are mostly missing there.

### Coronary artery disease, 9 inputs before scans

Trained on 736 patients from three hospitals. For the test, each hospital was left out of training in turn ([results](experiments/results/before_scans_loco.json)).

| Hospital left out | Patients | ROC-AUC |
|---|---:|---:|
| Hungary | 294 | 0.889 (0.846–0.928) |
| Cleveland | 242 | 0.865 (0.819–0.909) |
| Long Beach VA | 200 | 0.744 (0.665–0.822) |

### Infarct signs in a 12-lead ECG

Official PTB-XL test fold, scored once after the rules were fixed ([model card](public/models/ecg/1.0.0/MODEL_CARD.md)).

| Output | ROC-AUC | Sensitivity | Specificity | Precision |
|---|---:|---:|---:|---:|
| Any sign | 0.948 (0.935–0.958) | 83% | 92% | 71% |
| Inferior wall | 0.949 (0.934–0.963) | 88% | 87% | 45% |
| Front wall and septum | 0.974 (0.966–0.982) | 90% | 93% | 61% |
| Lateral wall | 0.935 (0.912–0.956) | 85% | 86% | 21% |

Precision is how often a flag is right. A lateral flag is right about one time in five, and the interface says so. These scores leave out ECGs with only an uncertain label; the model card also reports the lower scores that include them.

### Heart rate, Maya and pulse

| Component | Test | Result |
|---|---|---|
| Heartbeat finder | 200 twelve-lead ECGs (LUDB) | 195 given a heart rate; 194 within 5 beats a minute |
| Heartbeat finder | Clean two-lead recordings (MIT-BIH) | 4.1% refused, against a limit of 10%; all accepted readings within 5 beats. An open-source finder tried beside it refused 30.8% and was not kept |
| Maya, commands and answers | [38 fixed questions](experiments/results/assistant_questions.json) | 36 handled as intended |
| Maya, choice of lesson, **with the full library** (developer's computer) | [153 questions that have a lesson](experiments/results/lesson_questions.json) | 142 right, 6 wrong, 5 not found |
| Maya, choice of lesson, **on the public site** | The same 153 questions, without the library | 97 right |
| Pulse | 500 synthetic low-noise signals | Average error 0.7 beats a minute; **not yet tested on people** |

The public site is weaker because the library's semantic search does not run there. Maya's questions were written by the project itself, so they are a check and not independent proof.

### How an estimate is explained

For each measurement, the site shows how far it moved the model's score away from an average development patient. For a linear model this is an exact calculation, equivalent to SHAP values. The contributions describe the model before calibration, on the log-odds scale. They are not percentage points, and they are not causes. See [Explainability](docs/explainability.md).

## Datasets and knowledge sources

| Source | Used for | Size | Licence |
|---|---|---|---|
| [UCI Heart Disease](https://doi.org/10.24432/C52P4X) | Both CAD models | Cleveland (303 patients: 242 for development, 61 set aside), Hungary (294), Long Beach VA (200) | CC BY 4.0 |
| [PTB-XL 1.0.3](https://physionet.org/content/ptb-xl/1.0.3/) | ECG model and sample ECGs | 21,799 ECGs from 18,869 patients | CC BY 4.0 |
| [MIT-BIH Arrhythmia Database](https://physionet.org/content/mitdb/1.0.0/) | Testing heartbeat detection | 48 half-hour recordings | ODC-BY 1.0 |
| [LUDB 1.0.1](https://physionet.org/content/ludb/1.0.1/) | Testing heartbeat detection | 200 twelve-lead ECGs | ODC-BY 1.0 |
| [MedlinePlus](https://medlineplus.gov/) and [NHLBI](https://www.nhlbi.nih.gov/) | Maya's lessons, facts and library | Public health pages, text only | US public domain |
| PubMed Central | Maya's local library | 999 open research papers | Listed per paper in [papers.csv](docs/library/papers.csv) |
| [BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) | Shape of the 3D heart | Heart and great vessels | CC BY 4.0 |

**The 13 measurements:** age, sex, chest pain type, resting blood pressure, cholesterol, fasting blood sugar, resting ECG, maximum heart rate, exercise-induced angina, ST depression, ST slope, major vessels seen on fluoroscopy, and thallium stress test. Their names, codes and ranges come from [one contract](cardiovanta_ml/contracts/feature_schema.v2.json); a [generator](contracts/codegen/generate.py) writes the validation code for the server and the site from it.

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI[Next.js pages]
        HEART[3D heart<br/>three.js]
        ECG[ECG model<br/>and heartbeat finder]
        FACTS[Maya's rules, lessons<br/>and linked facts]
        CAM[Camera colour reader]
    end
    subgraph Server[FastAPI]
        PRED[CAD prediction<br/>and explanation]
        PULSE[Pulse<br/>webcam-pulse-detector]
    end
    subgraph Local[Developer's computer only]
        LIB[Library search]
        LLM[Granite through Ollama]
        VOICE[Kokoro and Whisper]
    end
    REG[(Model registry<br/>JSON and SHA-256)] --> PRED
    UI --> HEART
    UI --> ECG
    UI --> PRED
    CAM --> PULSE
    UI --> FACTS
    UI -.-> LIB
    LIB -.-> LLM
    UI -.-> VOICE
```

- **Verified models.** Model files are plain JSON with SHA-256 checksums. If one does not match, the server refuses to start.
- **A light server.** The served CAD model needs only NumPy, not the training libraries.
- **No database needed.** Prediction, the 3D heart, the ECG model and Maya's lessons work without one.
- **A frozen research platform:** accounts, stored evaluations, CSV imports and feedback are finished coursework. They run with Docker Compose and are switched off on the public site.

| Layer | Technology |
|---|---|
| Interface | Next.js 16, React 19, TypeScript, Framer Motion |
| 3D | three.js with custom beat, valve and blood-flow animation |
| Server | Python 3.12, FastAPI, Pydantic |
| Machine learning | scikit-learn and PyTorch for training; NumPy and an in-browser ONNX model for serving |
| Maya, local | SQLite, ONNX Runtime, Ollama |
| Research platform (frozen) | PostgreSQL, MongoDB, Redis |
| Delivery | GitHub Actions, Vercel, Docker Compose |

<details>
<summary><b>Main API routes</b></summary>

| Method and route | Purpose |
|---|---|
| `POST /api/v1/predict` | CAD probability and explanation |
| `POST /api/v1/predict/before-scans` | CAD probability from the nine measurements known before scans |
| `POST /api/v1/pulse` | Pulse from forehead colour values |

Full reference: [docs/api.md](docs/api.md)
</details>

<details>
<summary><b>Repository layout</b></summary>

```text
src/              Pages, components, 3D engine and Maya
backend/          FastAPI application and its tests
api/              Vercel entry point for the server
cardiovanta_ml/   Python package: model registry, prediction and explanation
artifacts/        Registered model versions with checksums
contracts/        Code generator for the input and outcome contract
public/           3D heart, ECG model, sample ECGs and recorded speech
experiments/      Studies and their results
reports/          Written research reports
scripts/          Training, library, evaluation and CI scripts
docs/             Design, methods, privacy and licences
```
</details>

Further reading: [Architecture](docs/architecture.md) · [Machine-learning methodology](docs/ml-methodology.md) · [Calibration](docs/calibration.md) · [Deployment](docs/deployment.md)

## Getting started

**Requirements:** Node.js 24 and Python 3.12. No account, API key or database is needed.

```powershell
git clone https://github.com/septilex/CardioVanta.git
cd CardioVanta
npm ci
npx prisma generate
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r backend/requirements.txt -r backend/requirements-test.txt
```

Start the server:

```powershell
.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, start the website and open <http://localhost:3000>:

```powershell
npm run dev
```

Maya's lessons work straight away. Her full library, written answers and live voice need extra downloads that are not part of this repository. Settings are listed in [.env.example](.env.example).

## Quality assurance

```powershell
npm test
npm run lint
npx tsc --noEmit
.venv\Scripts\python -m pytest backend/tests
```

More than 1,600 automated tests cover the interface and the server. Every push to `main` also checks types, model checksums, generated code, a production build and known security issues in dependencies, and walks through the main pages in a real browser ([browser-journeys.mjs](scripts/browser-journeys.mjs)). A new version first runs at its own address; it gets the public address only after it passes the [release check](docs/deployment.md).

Research data is protected separately: CI blocks any attempt to read the patients that were set aside.

## Privacy and safety

- **Assessment:** values go to the prediction service. They are not stored, and the server's logs contain neither values nor results.
- **ECG:** the infarct model and the heartbeat count run in the browser. Nothing is sent.
- **Camera:** video is processed in memory and never uploaded. Only average forehead colours are sent, and they are not saved.
- **Maya:** she cannot see Assessment answers. On the public site your question stays in your browser and is not saved.
- **Emergencies:** fixed rules look for urgent symptoms and answer with a message to call the local emergency number. They cannot know every wording, so the page also always says so.

Details: [Privacy](docs/privacy.md)

## Limitations

- The CAD data is small and dates from the 1980s. Performance drops at Long Beach, so results should not be assumed to hold for other populations.
- The 61 patients that were set aside were scored in several early experiments. They are no longer an independent test, and no headline result relies on them.
- The ECG model learned from one German archive recorded between 1989 and 1996. It does not cover the posterior wall and cannot tell a new infarct from an old one.
- The pulse page has never been compared with a pulse meter on real people. Movement, weak light and darker skin are known to make this method less reliable.
- The 3D heart is an educational composite. It is not a scan of any person.
- No clinician has reviewed the content.

Full list: [docs/limitations.md](docs/limitations.md)

## Credits and licences

**Data and anatomy**

- Janosi, A., Steinbrunn, W., Pfisterer, M. and Detrano, R. *Heart Disease*. UCI Machine Learning Repository. [doi.org/10.24432/C52P4X](https://doi.org/10.24432/C52P4X)
- Wagner, P., Strodthoff, N., Bousseljot, R., Samek, W. and Schaeffter, T. *PTB-XL, a large publicly available electrocardiography dataset* (1.0.3). PhysioNet, 2022. [doi.org/10.13026/kfzx-aw45](https://doi.org/10.13026/kfzx-aw45)
- BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. All 3D sources: [SOURCES.md](docs/heart-anatomy-v3/SOURCES.md)

**Open-source projects whose code runs in CardioVanta**

- [webcam-pulse-detector](https://github.com/thearn/webcam-pulse-detector) by thearn (Apache 2.0): pulse estimation, changed

**Projects that gave ideas, not code:** [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) by Paul van Gent and [QASystemOnMedicalKG](https://github.com/liuhuanyong/QASystemOnMedicalKG) by Liu Huanyong

What was used and changed: [docs/licenses/heart-repos.md](docs/licenses/heart-repos.md)

**CardioVanta's own code and texts:** all rights reserved. You may read the code; to reuse it, ask first. See [LICENSE.md](LICENSE.md). Third-party material keeps its own licence.
