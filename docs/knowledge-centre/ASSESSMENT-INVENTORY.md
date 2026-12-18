# Assessment inventory (Knowledge Centre, Phase 0)

What the live Assessment asks for, what its result screen shows, and what already exists to explain it. Everything here was read from the code; the app was not run and no test or training was run.

| Source | Value |
|---|---|
| Folder | `CardioVanta-knowledge-centre`, a separate worktree of the main app. No Explorer worktree was used. |
| Branch read | `origin/main` |
| Latest commit | `e079c6b` (2026-12-18), "feat: 3D Heart Explorer and Assessment Studio redesign" |
| Live address | `https://cardio-vanta-prod.vercel.app` (`docs/deployment.md:43`) |

**Not confirmed from the repo:** that Vercel deploys from `main`. `vercel.json` names no branch, and the setting lives in Vercel. `main` is used because earlier releases went live from it.

Short names used in the tables:

| Short name | File |
|---|---|
| page.tsx | `src/app/assessment/page.tsx` |
| fields.ts | `src/app/assessment/studio/fields.ts` |
| contract | `cardiovanta_ml/contracts/feature_schema.v2.json` (version 2.1.0) |

The same data is in [`assessment-fields.json`](assessment-fields.json), generated from these files.

## 1. Inputs

There are 13 inputs. All are required, and each is one model feature with the same internal name. The API uses that name too.

| # | Label on screen | Internal / API name | Type | Unit | Allowed values (choices in form order, with code) | Form opens with | Help text | "Comes from" | Transformation | Source lines |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Age | `age` | Number | years | Greater than 0; development data 29–77 | 58 | Age in years when the measurements were taken. | Patient record | Standardised: (x − 54.289) / 9.134 | page.tsx:74; fields.ts:100; contract:89-101 |
| 2 | Sex | `sex` | Choice | – | Female = 0; Male = 1 | Male (1) | Sex as recorded at baseline. The training data records it as female or male. | Patient record | Passed through as 0/1 | page.tsx:75; fields.ts:101; contract:102-115 |
| 3 | Resting Blood Pressure | `trestbps` | Number | mm Hg | Greater than 0; development data 94–200 | 140 | The upper (systolic) number of a blood pressure reading taken at rest, in mm Hg. | Blood pressure cuff | Standardised: (x − 131.707) / 17.957 | page.tsx:76; fields.ts:102-105; contract:132-144 |
| 4 | Serum Cholesterol | `chol` | Number | mg/dl | Greater than 0; development data 126–564 | 260 | Total serum cholesterol in mg/dl. To convert from mmol/L, multiply by 38.67. | Blood test | Standardised: (x − 244.884) / 47.748 | page.tsx:77; fields.ts:106-109; contract:145-157 |
| 5 | Fasting Blood Sugar \> 120 mg/dl | `fbs` | Choice | – | False = 0; True = 1 | False (0) | Whether fasting blood glucose was above 120 mg/dl (about 6.7 mmol/L). | Fasting blood test | Passed through as 0/1 | page.tsx:78; fields.ts:110-113; contract:158-171 |
| 6 | Resting ECG Results | `restecg` | Choice | – | Normal = 1; ST-T Wave Abnormality = 2; Left Ventricular Hypertrophy = 0 | ST-T Wave Abnormality (2) | The finding of a resting 12-lead electrocardiogram, as read by a clinician. | Resting ECG | One-hot, 3 columns | page.tsx:79; fields.ts:114; contract:172-186 |
| 7 | Maximum Heart Rate Achieved | `thalach` | Number | bpm | Greater than 0; development data 71–202 | 132 | The highest heart rate reached during the exercise test, in beats per minute. | Exercise stress test (specialist) | Standardised: (x − 150.124) / 21.932 | page.tsx:80; fields.ts:115-119; contract:187-199 |
| 8 | Exercise Induced Angina | `exang` | Choice | – | No = 0; Yes = 1 | Yes (1) | Whether chest pain (angina) was brought on during the exercise test. | Exercise stress test (specialist) | Passed through as 0/1 | page.tsx:81; fields.ts:120-124; contract:200-213 |
| 9 | ST Depression Induced by Exercise | `oldpeak` | Number | mm | Any finite number; development data 0–6.2 | 1.8 | How far the ST segment fell during exercise compared with rest, in millimetres. 0 means no depression. | Exercise ECG (specialist) | Standardised: (x − 1.072) / 1.204 | page.tsx:82; fields.ts:125-129; contract:214-226 |
| 10 | Slope of Peak Exercise ST Segment | `slope` | Choice | – | Upsloping = 2; Flat = 1; Downsloping = 0 | Flat (1) | The shape of the ST segment at peak exercise: upsloping, flat or downsloping. | Exercise ECG (specialist) | One-hot, 3 columns | page.tsx:83; fields.ts:130-134; contract:227-241 |
| 11 | Chest Pain Type | `cp` | Choice | – | Asymptomatic = 0; Atypical Angina = 1; Non-anginal Pain = 2; Typical Angina = 3 | Asymptomatic (0) | The type of chest pain reported, as classified by a clinician. Asymptomatic means no chest pain. | Clinical history | One-hot, 4 columns | page.tsx:84; fields.ts:135-138; contract:116-131 |
| 12 | Number of Major Vessels | `ca` | Choice | – | 0 = 0; 1 = 1; 2 = 2; 3 = 3 | 2 (2) | How many of the major coronary vessels (0 to 3) were coloured by fluoroscopy. | Coronary fluoroscopy (specialist) | One-hot, 5 columns | page.tsx:85; fields.ts:139-143; contract:242-258 |
| 13 | Thallium Stress Test | `thal` | Choice | – | Normal = 2; Fixed Defect = 1; Reversible Defect = 3 | Reversible Defect (3) | The result of a thallium myocardial perfusion scan: normal, a fixed defect or a reversible defect. | Thallium perfusion scan (specialist) | One-hot, 4 columns | page.tsx:86; fields.ts:144-148; contract:259-274 |

**Defaults.** The form opens filled with a synthetic sample, shown above (page.tsx:654-659; fields.ts:171-179). "Start Blank Assessment", "Exit sample mode" and "Reset" empty all 13 (page.tsx:881-922; fields.ts:18). No choice is pre-selected in blank mode.

**Validation**

| Rule | Source |
|---|---|
| Age, blood pressure, cholesterol and maximum heart rate must be above 0. Decimals are allowed and there is no upper limit. | `cardiovanta_ml/contracts/physical_input_policy.json:4-8` |
| ST depression accepts any finite number, including negatives. | `cardiovanta_ml/contracts/physical_input_policy.json:4-8` |
| Messages: "Enter a value.", "Enter a number.", "Enter a value greater than 0.", "Choose one of the listed options." | `src/lib/assessmentValidation.ts:29-48` |
| A value outside the development range is accepted and flagged. Field note: "Seen in development data: 29–77 years. Values outside are accepted and flagged." | fields.ts:157-162; page.tsx:426-432 |
| The server checks again, rejects unknown fields and rejects missing values. | `backend/app/schemas/predict.py:14-25`; `cardiovanta_ml/contracts/physical_input.py:13-27`; `cardiovanta_ml/inference/predict.py:52-93` |

**Codes the form hides.** The API still accepts `ca` = 4 and `thal` = 0. Both mean "missing in the source data", so the form does not offer them (page.tsx:101-114; contract:242-274).

**Where help appears.** Each field has a disclosure titled "Why do we ask?" (guided mode) or "Details" (advanced mode), with the help text, its source and the range note (`src/app/assessment/studio/components/FieldDetails.tsx:18-52`). Six inputs are marked "(a specialist investigation)": maximum heart rate, exercise angina, ST depression, ST slope, major vessels and thallium test (fields.ts:99-149).

**Transformation.** Numbers are standardised, yes/no inputs and sex pass through as 0 or 1, and the other choices become one column per code. That gives 27 columns (`cardiovanta_ml/inference/portable.py:83-93`; values in `artifacts/model-1.1.1/model.json`). No unit conversion happens in code; the cholesterol help text only tells visitors how to convert.

## 2. Result screen

### Probability

| Item | What the code does | Source |
|---|---|---|
| Label | "Modelled probability of significant obstructive CAD" | page.tsx:361 |
| Value | Percentage with one decimal, on a scale marked 0, 50 and 100 | page.tsx:383-392; `src/lib/clinicalFormat.ts:26-45` |
| Risk wording | **None.** There are no low, medium or high bands. | page.tsx:347-500 |
| Threshold | Always shows "No validated decision threshold is configured. Probability only." The API accepts an optional threshold, but the site never sends one. | page.tsx:151-165, 394; `src/lib/api.ts:57`; `backend/app/api/endpoints/predict.py:29,50-53` |
| Evidence list | Model output, calibration evidence (242 patients, internal), external validation (not established), clinical validity | page.tsx:397-423 |

### Factors

There are 13 result factors, one per input, with the same names as the inputs (page.tsx:73-87, looked up at page.tsx:180).

The weights below come from `artifacts/model-1.1.1/model.json:133-168`. The stored model predicts *absence* of disease, so signs are reversed here: **positive means toward disease**. "SD" is one standard deviation in the development data. Importance is the drop in ROC-AUC when the input is shuffled (`artifacts/model-1.1.1/metadata.json:51` onward).

| # | Factor name on screen | Weight toward disease (by code for choices) | Importance rank (drop) | Name source |
|---|---|---|---|---|
| 1 | Age | per 1 SD +0.009 | 10 (+0.0006) | page.tsx:74 |
| 2 | Sex | sex +0.433 | 5 (+0.0135) | page.tsx:75 |
| 3 | Resting Blood Pressure | per 1 SD +0.112 | 13 (-0.0013) | page.tsx:76 |
| 4 | Serum Cholesterol | per 1 SD +0.271 | 6 (+0.0084) | page.tsx:77 |
| 5 | Fasting Blood Sugar \> 120 mg/dl | fbs +0.014 | 11 (-0.0006) | page.tsx:78 |
| 6 | Resting ECG Results | restecg_0 +0.121; restecg_1 -0.137; restecg_2 +0.016 | 9 (+0.0014) | page.tsx:79 |
| 7 | Maximum Heart Rate Achieved | per 1 SD -0.294 | 8 (+0.0021) | page.tsx:80 |
| 8 | Exercise Induced Angina | exang +0.433 | 12 (-0.0008) | page.tsx:81 |
| 9 | ST Depression Induced by Exercise | per 1 SD +0.410 | 4 (+0.0169) | page.tsx:82 |
| 10 | Slope of Peak Exercise ST Segment | slope_0 +0.003; slope_1 +0.253; slope_2 -0.256 | 7 (+0.0023) | page.tsx:83 |
| 11 | Chest Pain Type | cp_0 +0.672; cp_1 -0.087; cp_2 -0.400; cp_3 -0.186 | 2 (+0.0319) | page.tsx:84 |
| 12 | Number of Major Vessels | ca_0 -0.555; ca_1 +0.271; ca_2 +0.250; ca_3 +0.098; ca_4 -0.064 | 3 (+0.0211) | page.tsx:85 |
| 13 | Thallium Stress Test | thal_0 -0.016; thal_1 +0.042; thal_2 -0.571; thal_3 +0.545 | 1 (+0.0468) | page.tsx:86 |

| Where shown | What it shows | Calculation | Source |
|---|---|---|---|
| Result tab, "What moved this estimate" | Up to 3 factors each way: "Toward a higher estimate" and "Toward a lower estimate" | SHAP-equivalent | page.tsx:337-345, 453-470 |
| Why tab | Signed bars for all 13 | SHAP-equivalent: weight × (value − development average) | page.tsx:534-567; `cardiovanta_ml/inference/explain.py:72-95` |
| Technical audit tab | All 13, the intercept and the log-odds total | Linear: weight × value | page.tsx:569-591; `cardiovanta_ml/inference/explain.py:48-69` |

The columns of a choice input are added together into one factor (`cardiovanta_ml/inference/explain.py:35-45`). The signs are turned toward disease in `cardiovanta_ml/inference/outcome.py:117-123`.

**Important for any explainer:** the bars explain the uncalibrated model's log-odds. They do not add up to the percentage shown (`cardiovanta_ml/inference/explain.py:22-32`).

### Advice, disclaimers and links

| Item | Text or purpose | Source |
|---|---|---|
| "What this number means" | Plain-language card | page.tsx:436-451 |
| "What to do with it" | Talk to a doctor; it cannot confirm or rule out heart disease; call the local emergency number for current symptoms | page.tsx:471-480 |
| Attribution notice | "These are model attributions… not what causes heart disease" | page.tsx:466-469; Why tab, page.tsx:534-567 |
| Sample and stale-result notices | Say when values are synthetic or have changed since the result | page.tsx:194-248 |
| Footer | Disclaimer, with links to `/research` and `/about` | page.tsx:1383-1391 |
| Opening notice | Shown before starting | `src/app/assessment/studio/DiscoverScreen.tsx:173-181` |
| Optional AI explanation | OpenAI-generated, on request. The section always shows; its button is off and reads "AI explanations are currently unavailable." unless the server enables it. Its live state was not checked. | page.tsx:291; `src/app/assessment/AIExplanation.tsx:35-48`; `backend/app/ai/client.py:55` |

## 3. Model

| Item | Finding | Source |
|---|---|---|
| Name and version | `cardiovanta-lr13` 1.1.1 | `backend/app/core/config.py:100-101` |
| Type | Logistic regression (L2, C = 0.1, balanced classes) with sigmoid (Platt) calibration | `artifacts/model-1.1.1/metadata.json:24-39` |
| Library | Trained with scikit-learn 1.9.1; served with NumPy only | `artifacts/model-1.1.1/metadata.json:21`; `cardiovanta_ml/inference/portable.py:83-93` |
| Trained in | `src/experiment/phase5.py` | lines 49-92 |
| Exported by | `scripts/research/export_portable_model.py` | lines 89-100 |
| Saved in | `artifacts/model-1.1.1/` | `model.json`, `explanation_model.json`, `shap_background.json`, `metadata.json`, `feature_schema.json`, `reference_predictions.csv` |
| Served by | `POST /api/v1/predict` (FastAPI on Vercel) | `backend/app/api/endpoints/predict.py:19-152`; `backend/app/main.py:33-34`; `api/index.py` |

### Dataset

| Item | Finding | Source |
|---|---|---|
| Name | UCI Heart Disease, Cleveland records, from a Kaggle copy | `README.md:156-158`; `reports/r6_feature_codebook_resolution.md:57-70` |
| File and rows | `data/raw/heart.csv`: 303 rows (1 duplicate), split into 242 development and 61 locked test rows | `data/raw/heart.csv:1-304`; `artifacts/model-1.1.1/metadata.json:8-9` |
| Target | More than 50% narrowing in a major vessel. The file's codes are inverted: **0 = disease present (138), 1 = absent (165)** | contract:29, 43, 47-75; counts from `data/raw/heart.csv`; `data/external/raw/heart-disease.names:214-217` |
| Citation | DOI 10.24432/C52P4X, CC BY 4.0; Detrano et al., 1989 | `README.md:157-158, 464-466` |
| Kaggle page | Returned 404 on 2026-10-31 | `reports/r6_feature_codebook_resolution.md:57-70` |

### Evaluation

| Test | Result | Source |
|---|---|---|
| Current recipe: 5-fold nested cross-validation, 20 repeats, 242 rows | ROC-AUC 0.911, PR-AUC 0.901, Brier 0.116, log loss 0.374, calibration error (ECE) 0.040, calibration slope 1.00 | `reports/h2_1_calibration_confirmation.md:35-45` |
| Earlier uncalibrated model on the 61 locked rows | ROC-AUC 0.907, accuracy 0.852 | `reports/phase2c_final_evaluation.json:22-27` |
| Version 1.0.0 on the same 61 rows | Accuracy 0.869 | `reports/cardio_vanta_master_audit.md:24` |
| External hospitals | Only tested on different models with 9 to 11 inputs | `reports/phase17_multicenter_validation.md:20, 45`; `experiments/results/phase17_loco_metrics.csv` |

The 61 locked rows have been reused in several experiments, so they are no longer an independent test (`artifacts/models/cardiovanta-lr13/1.0.0/model_card.md:66`).

### Reusable for an "Inside the model" page

| Artefact | Where |
|---|---|
| Exact weights, averages and calibration values (enough to calculate a live demo) | `artifacts/model-1.1.1/model.json`, `shap_background.json` |
| Permutation importance | `reports/phase3_global_importance.csv`; `reports/figures/global_feature_importance.png` |
| ROC, precision-recall, confusion matrix and calibration images | `reports/figures/phase4a_*.png`, `reports/figures/calibration_curves.png` |
| The same plots for other algorithms | `reports/phase13/*.png` |
| Cross-validated predictions for 242 rows (older model) | `reports/phase4a_oof_predictions.csv` |
| Effect of removing `ca`, `thal` and `slope`: ROC-AUC 0.913 to 0.877 | `reports/r7_unverified_feature_ablation.md:44-48` |

### Missing for that page

- A ROC curve and confusion matrix for the served model with disease as the positive class. **Older reports count "disease absent" as positive**, so their recall, precision, specificity and confusion matrices cannot be reused as they are (`artifacts/models/cardiovanta-lr13/1.0.0/model_card.md:64`).
- A locked-test result for version 1.1.1: not found.
- External validation of the 13-input model: not done.
- A global SHAP summary for the served model: not found.
- Notebooks: none in the repo.
- Web-ready figures: the existing ones are report PNGs.

## 4. Existing explanations

| Place | What it covers | Source |
|---|---|---|
| Field help | One or two sentences for each of the 13 inputs; the best starting text | fields.ts:99-149 |
| "How the Estimate Works" (`/about`) | The steps from inputs to probability | `src/app/about/page.tsx:23-69` |
| "Research & Evidence" (`/research`) | Metrics, calibration, reading explanations, limits, links to reports | `src/app/research/page.tsx:226-279, 357-511` |
| README | Input table, dataset, explainability, references | `README.md:150-187, 234-274, 462-466` |
| Technical docs | Explainability and evaluation | `docs/explainability.md`; `docs/model-evaluation.md` |
| Code meanings | Evidence for what each choice code means | `docs/reports/CATEGORICAL_ENCODING_VERIFICATION_2026-11-15.md` |
| Home page sample card | An example "What shaped this result" card; it names two factors differently from the Assessment ("Systolic blood pressure", "Max heart rate") | `src/app/page.tsx:403-436` |
| FAQ or visitor glossary | Not found in `src/` | – |

No field help text cites a medical source. The citations found cover the dataset and its codebook.

### Conflicts to settle before reusing text

| Conflict | Source |
|---|---|
| `/about`, `/research` and the README still describe model 1.0.0; the first two also describe five averaged models. The app serves 1.1.1, which uses one model. | `src/app/about/page.tsx:46, 55`; `src/app/research/page.tsx:286, 317, 427-428`; `README.md:195` |
| `/research` says predictions are paused and the calibration fix is unreleased. Predictions are enabled and the fix is in the served model. | `src/app/research/page.tsx:211, 481-489`; `configs/prediction_service.json` |
| README lists `ca` = 4 and `thal` "Unknown" as choices. The form does not offer them. | `README.md:186-187` |
| Two DOIs for the same dataset: C52P4X and C56327. Neither was checked online. | `README.md:157`; `reports/external_data_profiling.md:6`; `src/cardiovanta/data/external_loader.py:11` |
| The result screen mentions an unresolved count difference (164 or 165 patients without disease). | page.tsx:168-178 |

## 5. Shared pieces

| Piece | Where |
|---|---|
| Navigation item "Heart Health Knowledge Centre" | `src/components/shell/navigation.ts:36`. It has no links, which is why it shows "Coming Soon" (`navigation.ts:57`; `src/components/shell/AppNav.tsx:74-105`). |
| Tests that expect "Coming Soon" | `__tests__/navigation.test.tsx:22, 56-80, 135`. Adding a link will mean updating them. |
| Page shell | `AppShell` in `src/components/shell/AppNav.tsx:253-301` |
| Reading-page layout | `src/components/shell/DocShell.tsx:9-24`, styles in `src/app/doc-page.css` |
| Colours, spacing, shadows | `src/app/app-shell.css:6-51`; `src/app/globals.css:1-16`; `src/app/doc-page.css:9-19` |
| Assessment styles | `src/app/assessment/studio/studio.css:7-29, 229-250` |
| Fonts | Playfair Display, Inter and Syne: `src/app/layout.tsx:8-35`. Source Serif 4: `src/app/assessment/studio/DiscoverScreen.tsx:20-26`. |
| Motion | `src/lib/motion.ts:22-148`; components in `src/components/motion/` |

## Candidate first topics

Ranked by how hard the term is for a visitor, how much it moves the estimate, and how well it suits interaction. The ranking is a judgement; the importance figures are from section 2.

1. **Thallium Stress Test** (`thal`): the most important input, and "fixed" versus "reversible defect" means little without a picture.
2. **ST depression and ST slope** (`oldpeak`, `slope`): two unfamiliar terms about the same ECG trace, which a visitor could change directly.
3. **Number of Major Vessels** (`ca`): third in importance, and the label does not say what is being counted.
4. **Chest Pain Type** (`cp`): second in importance, and surprising because "Asymptomatic" raises the estimate; less visual than the top three.
5. **What moved this estimate** (result factors): every visitor sees it, and it is easily misread as a list of causes.
6. **The probability itself**: every visitor sees it, but `/research` already explains part of it.
7. **Maximum heart rate and exercise angina** (`thalach`, `exang`): one exercise test explains both, and a higher heart rate lowers the estimate.
8. **Resting ECG Results** (`restecg`): difficult terms, but little effect on the estimate.
9. **Serum Cholesterol** (`chol`): familiar, with moderate importance; units are the main confusion.
10. **Resting Blood Pressure** (`trestbps`): familiar to most people, with no measurable importance here.
11. **Fasting Blood Sugar** (`fbs`): a simple yes or no with almost no effect.
12. **Age and Sex** (`age`, `sex`): need no explanation as terms, although sex ranks fifth in importance.
