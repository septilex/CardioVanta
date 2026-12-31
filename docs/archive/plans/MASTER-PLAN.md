# CardioVanta: audit and master plan

> **Archived.** This plan is finished. The 61 patients below were not "checked once": several experiments scored them. See [the archive's notes](../README.md).

23 December 2026. Phases 0 to 4 are built on the laptop and not yet pushed. Phase 4 has layers 1 and 2; layer 3 changed on 24 December 2026 (see the assistant section).

## 1. The short version

**You have strong parts and no product.** The prediction works, the 3D heart is excellent and the model research is
more careful than most student projects. But they sit on separate pages and never use each other. That is why it feels
stuck: every new sidebar section adds another separate page.

**New direction: stop building a website about hearts. Build one workspace where a heart case is examined.**

> Open a case. The CAD model gives a probability. The ECG model says where the heart muscle looks damaged. That wall
> lights up on the 3D heart. The assistant explains it using sources. You print a report.

Everything you wanted (CAD prediction, 3D heart, AI assistant) becomes one story you can show in five minutes.

**Reuse the code; do not restart from an empty folder.** That was tried on 5 December (116 files changed) and undone
the next day. The parts are good. What changes is how they are joined.

## 2. What the audit found

### Works well: keep

| Part | State |
|---|---|
| CAD model | Runs live. ROC-AUC 0.911 in repeated cross-validation on 242 patients. On 61 held-back patients, checked once: 86.9% accuracy, ROC-AUC 0.905 |
| Model research | 97 configurations compared, calibration fixed and confirmed, a reversed-label bug found and corrected |
| Related 9-input model | Tested on hospitals it never trained on: ROC-AUC 0.89 (Hungary), 0.74 (Long Beach; first published as 0.76, before an ECG coding error was corrected) |
| 3D heart | 103 named structures, including every main coronary artery and its branches, with cuts, blood flow and valve motion |
| Assessment form and result page | Clear, honest and validated |
| Knowledge Centre | 3 good topics with sources |
| Frontend tests | 601 pass, 2 fail (both outdated) |

### Broken or missing

| Problem | Why it matters |
|---|---|
| **The live site is the old version.** The newest build was refused, and `/knowledge` gives "not found" | Nobody can see your recent work |
| **Three build jobs fail, not one.** Two outdated heart tests, plus a Python check in two jobs. The likely Python cause is one out-of-date coursework report | Every future deploy is blocked until this is fixed |
| **The prediction and the 3D heart are not connected** | Your two best parts ignore each other |
| **The "AI assistant" is not AI.** It is a mascot with about 10 fixed messages and nowhere to type | An examiner will ask it a question |
| **7 "Coming Soon" items** in the sidebar | They make the project look unfinished |
| **Database, feedback, AI explanation and payments are all off** on the live site | The code exists, but visitors see empty or unavailable pages |
| **The backend does not start on this laptop.** Python packages are missing | You could not demo without internet |
| **The README says parts of your own project are "not verified"** (8 lines) | It is the first thing an examiner reads |

### The hardest question an examiner can ask

*"Your model predicts blocked arteries, but one of its inputs is the number of vessels seen on an angiography-type
scan. If I already have that scan, why do I need your model?"*

Today there is no good answer. Two of the 13 inputs (`ca` and `thal`) come from hospital scans. Section 3 fixes this.

### An idea I tested and rejected

The obvious way to join the model and the heart is to colour each artery by its predicted risk. I found several student
projects on GitHub that already do this, using a different public dataset. I checked it on the Hungary and Long Beach
records in your repository, which do record which arteries were narrowed.

Among patients who have the disease, everyday clinical inputs could barely tell **which** artery was narrowed: ROC-AUC
0.49 to 0.65, where 0.50 is guessing. Colouring arteries that way would look impressive and mean almost nothing.

This was a quick exploratory check, not a full study. In Hungary I counted unrecorded arteries as not narrowed. It is
still worth half a page in your report.

## 3. The new product

### One screen: the Case Studio

```mermaid
flowchart LR
    C[Case<br/>prepared or your own values] --> M1[CAD model<br/>probability + reasons]
    C --> M2[ECG model<br/>infarct signs + wall]
    M2 --> H[3D heart<br/>wall highlighted]
    M1 --> A[Assistant<br/>explains, cites, moves the heart]
    M2 --> A
    A --> H
    M1 --> R[Case report]
    M2 --> R
```

The heart is in the centre, results are on the right, and the assistant is beside them. Nothing important needs a page change.

### Model 1: CAD probability, in two steps

| Step | Inputs | Answers |
|---|---|---|
| **Before scans** | 9 everyday inputs | "Is further testing worth discussing?" Already tested on two outside hospitals |
| **After scans** | All 13 | "How does the estimate change once scan results are in?" Today's live model |

This answers the hard question above, and most of the research is already done. The 9-input model still has to be
packaged and served.

### Model 2: ECG (new, the main technical addition)

- **Data:** PTB-XL, 21,799 real 12-lead ECGs from 18,869 patients, licensed CC BY 4.0. That is about 90 times more
  patients than the CAD model has.
- **Task:** find signs of a heart attack and say which wall: inferior (about 3,200 labels), front/septal (about 3,000)
  or lateral (about 1,000). The posterior wall has only about 100, so it is left out.
- **Method:** a small 1D neural network. Published models reach about 0.93 ROC-AUC on this dataset's broad diagnostic
  groups. We report our own number on the official test split, whatever it is.
- **Running it:** inside the visitor's browser, so there is no server cost and no ECG leaves their computer.
- **Training:** your RTX 3050 should handle the low-resolution version. If not, a free online notebook is the backup.

**Why this is the right link to the 3D heart:** an ECG really does carry information about *where* the damage is. The
highlighted wall is a real model output, not decoration. The usual supplying artery is shown as anatomy teaching and
labelled that way.

### The assistant: real, free and controlled

| Layer | What it does | Cost |
|---|---|---|
| 1. Actions | "Show the inferior wall", "start blood flow", "what if blood pressure were 120?" These run real functions | Free, always works |
| 2. Cited answers | Finds the answer in your knowledge pages and model documents, and shows the source | Free, always works |
| 3. Our own library and model | A large, licensed heart library with search by meaning (RAG), then a small open model run on our own computer and trained to speak simple English | Free, no API key |

No outside AI service is used. The small model is Granite 4.2 3B (Apache 2.0), picked on 26 December 2026 from three ([all their answers](../../library/model-comparison.html)). Its answers are checked against the passages, and one that fails is replaced by the passage. It cannot run on Vercel, so layers 1 and 2 must work alone.
The assistant never diagnoses and says "I don't have a source for that" when it
doesn't. We score it on a fixed list of questions and publish the score.

### Rules that keep it serious

1. The two models are shown **separately**. They were trained on different people, so no combined "heart score".
2. Prepared cases that pair clinical values with an ECG are labelled **"teaching case, combined from different patients"**.
3. Every number links to its evidence.
4. Not a diagnosis, and no real patient data.

## 4. The new site

| Menu item | Contains |
|---|---|
| **Case Studio** | The workspace above. Replaces Assessment as the main entry |
| **Heart Explorer** | As it is now. The outside stays frozen |
| **Learn** | The Knowledge Centre, growing to about 8 topics |
| **Evidence** | One page replacing Research Studio, Research & Evidence, Model Evaluations and How the Estimate Works |

**Off the menu:** all "Coming Soon" items, Global Cardiovascular Intelligence, Support and Research Workspace.

**Nothing used for your Kalvium concepts is deleted.** 53 concepts are linked to exact files, and an automatic check fails
if one disappears. Better still, those parts can get real jobs:

| Already built | Real job in the new product |
|---|---|
| Login and PostgreSQL | Save "My cases" |
| MongoDB | "Was this answer helpful?" on assistant replies |
| Redis | Limits on assistant use |
| WebSocket | Stays in the research import demo |
| Stripe test payment | Stays as a coursework demo at its own address |

## 5. How it is built

```mermaid
flowchart TB
    subgraph Browser
        UI[Case Studio - Next.js]
        STORE[Case state - one shared record]
        HEART[Heart engine - existing]
        ECG[ECG model - runs in browser]
    end
    subgraph Vercel
        API[FastAPI - existing]
        CAD[CAD models - 9 and 13 inputs]
        AST[Assistant - actions, search, safety]
    end
    LLM[Our own small model - on our computer]
    DB[(PostgreSQL / MongoDB / Redis - optional)]
    UI <--> STORE
    STORE <--> HEART
    STORE <--> ECG
    STORE <--> API
    API --> CAD
    API --> AST
    AST -.-> LLM
    API -.-> DB
```

The key new piece is the **shared case record**: the values, both results, the selected heart part and the chat. Every
panel reads from it, which is what finally joins the parts.

Anything with a dotted line can fail and the demo still works.

## 6. Build order

Each phase ends with something you can show. We don't start the next one until the last one works.

| # | Phase | Finished when |
|---|---|---|
| **0** | **Get healthy.** Fix the three failing jobs, make the backend run on the laptop, rewrite the README, remove "Coming Soon" | The live site shows today's work |
| **1** | **Case Studio.** Shared case record, 6 prepared cases, heart and CAD result on one screen, two-step CAD model | A case runs from start to result without leaving the screen |
| **2** | **ECG model.** Train, test once on the official split, write the model card | The score is recorded, good or bad |
| **3** | **ECG on the heart.** ECG viewer, wall regions on the left ventricle, highlight | Choosing a sample ECG lights the predicted wall |
| **4** | **Assistant.** Actions, cited answers, then our own library (RAG) and trained character | It passes the fixed question list, and layers 1 and 2 work with the language model off |
| **5** | **Finish.** Report, Evidence page, saved cases, offline demo, slides and viva answers | You can present it with the internet unplugged |

**Go/no-go check in Phase 2:** the target is a ROC-AUC of at least 0.85 for each wall on the *validation* data. A wall
that misses it is not shown on the heart.

**If time runs short, cut in this order:** saved cases, extra Learn topics, the trained character (layers 1 and 2 stay), the
lateral wall. **Never cut:** Phases 0 and 1, or the Evidence page.

## 7. What makes it a strong final year project

1. Two models of different kinds: interpretable statistics and deep learning.
2. Testing on outside hospitals, which many student projects skip.
3. A 3D heart driven by a real model output.
4. An assistant whose answers can be checked and scored.
5. Honest negative results: the reversed-label bug you caught, and the per-artery idea that failed.

**Suggested title:** *CardioVanta: An Explainable Cardiac Case Workspace Combining Clinical CAD Risk Estimation, ECG
Infarct Localisation and an Interactive 3D Heart*

## 8. What I need from you

| Needed | When |
|---|---|
| Your submission and viva dates, and any format your college requires | Before Phase 1 |
| Whether your guide must approve a change of scope | Before Phase 1 |
| A yes to each push, because it updates the live site | End of each phase |
| A yes to download PTB-XL (1.7 GB from PhysioNet) | Phase 2 |
| Approval of the library list and its download sizes | Phase 4, layer 3 |

## 9. What I could not check

- The exact error text of the two failing Python jobs, because GitHub hides it without a login. One failing check
  reproduces on this laptop. Most backend tests cannot run here until the missing packages are installed, so there may be more.
- Whether the ECG model will reach its target. Phase 2 exists to find out.

## Sources

- PTB-XL data and licence: https://physionet.org/content/ptb-xl/1.0.3/
- Published PTB-XL benchmark: https://arxiv.org/pdf/2004.13701
- Infarct location from PTB-XL, earlier work: https://pmc.ncbi.nlm.nih.gov/articles/PMC8273385
- Similar projects that colour arteries: https://github.com/amantebriwal4321/cardiolens, https://github.com/NoahMenezes/VesselVision, https://github.com/victrvondoom/CARDIOTWIN
- In this repository: `reports/advanced_ml_performance_investigation.md`, `reports/h2_1_calibration_confirmation.md`,
  `reports/phase17_loco_metrics.md`, `reports/r7_unverified_feature_ablation.md`
