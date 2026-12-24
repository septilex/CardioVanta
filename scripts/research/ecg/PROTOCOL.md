# ECG infarct model: rules fixed before training

Written 23 December 2026, before any model was trained.

**Data.** PTB-XL 1.0.3 (PhysioNet, CC BY 4.0): 21,799 ten-second 12-lead ECGs from 18,869 patients, 100 Hz version.

**Split.** The dataset's own folds, which keep each patient in one fold: 1-8 train, 9 validation, 10 test.

**Outputs.** Four yes/no answers. An ECG can have more than one wall.

| Output | PTB-XL statements |
|---|---|
| Any | every statement in the MI class |
| Inferior | IMI, ILMI, IPLMI, IPMI, INJIN, INJIL |
| Front/septal | ASMI, AMI, ALMI, INJAS, INJAL |
| Lateral | LMI, ALMI, ILMI, IPLMI, INJAL, INJLA, INJIL |

The posterior wall alone (PMI) has 17 ECGs, too few to learn. PTB-XL's MI class also includes "subendocardial injury", so
the outputs mean "signs of infarct or injury".

**Uncertain labels.** A statement counts as present at a likelihood of 50 or more. Below 50 the reader could not rule it
out, so that ECG is left out for that output only. Main scores use this rule. Scores with every mention counted as present
are reported beside them, because that is how published benchmarks count.

**Choices.** Model size, training length and the decision cut-offs are chosen on fold 9 only.

**Go/no-go.** A wall is shown on the heart only if its validation ROC-AUC is at least 0.85.

**Test.** Fold 10 is scored once, after everything else is fixed, and reported whatever it is, with 95% intervals.
