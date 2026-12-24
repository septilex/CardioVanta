# ECG infarct model 1.0.0

Reads a 12-lead ECG and gives four probabilities: any sign of a heart attack, and signs in the inferior, front/septal and
lateral wall. For teaching and research. It does not diagnose, and a normal answer does not rule out a heart attack.

**Model.** A small 1D residual network, 205,476 parameters, 0.9 MB. It runs in the browser.
Input: 12 leads x 1000 samples at 100 Hz, in microvolts, in the order I, II, III, aVR, aVL, aVF, V1-V6.

**Data.** PTB-XL 1.0.3: 21,799 ECGs from 18,869 patients. Folds 1-8 train, 9 validation, 10 test. No patient is in two folds.
The rules were [written before training](../../../../scripts/research/ecg/PROTOCOL.md).

## Test result: fold 10, scored once

| Output | Present / absent | ROC-AUC (95% interval) | Sensitivity | Specificity | Precision | ROC-AUC, uncertain labels counted |
|---|---:|---:|---:|---:|---:|---:|
| Any | 415 / 1,648 | 0.948 (0.935-0.958) | 83% | 92% | 71% | 0.920 |
| Inferior | 224 / 1,871 | 0.949 (0.934-0.963) | 88% | 87% | 45% | 0.922 |
| Front/septal | 246 / 1,892 | 0.974 (0.966-0.982) | 90% | 93% | 61% | 0.960 |
| Lateral | 89 / 2,081 | 0.935 (0.912-0.956) | 85% | 86% | 21% | 0.907 |

Precision is how often a "yes" is right. **When it says "lateral", it is right about 1 time in 5**, because lateral
infarcts are rare here and the cut-off favours finding them. Show the probability, not only the yes or no.

The main scores leave out ECGs whose only label is uncertain (likelihood under 50). Those are the hard cases, so the main
scores are flattering. The last column counts them as present. The intervals resample ECGs, not patients.

## Limits

- All ECGs come from one German archive, recorded 1989-1996. It has not been tested on another hospital.
- Labels are readings of the ECG, not scans of the heart. The model learns what readers see, and can repeat their mistakes.
- The labels include old infarcts and "subendocardial injury". The model cannot tell new from old.
- The posterior wall is not covered: only 17 ECGs are labelled with it alone.
- It always gives an answer. A flat line gets 63% for "any", so the page refuses flat or missing leads first
  (`src/lib/ecg/quality.ts`). That check does not catch heavy noise or swapped electrodes.

## Data credit

Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T. PTB-XL, a large publicly available electrocardiography dataset
(version 1.0.3). PhysioNet, 2022. https://doi.org/10.13026/kfzx-aw45. Licence: CC BY 4.0. The model is a derived work.
The website includes six of the ECGs as samples (`public/ecg`), one of them also with lead V3 removed.
