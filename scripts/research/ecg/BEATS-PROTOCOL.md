# Heartbeat finder: test rules fixed before the test data was downloaded

Written 29 December 2026. `src/lib/ecg/beats.ts` was tried out only on PTB-XL folds 1 to 8 and the 7 sample ECGs. Those
have no marked beats, so they show how often it stays silent, not how often it is right. Fold 10 was not used.

**Test data.**

1. MIT-BIH Arrhythmia Database 1.0.0 (PhysioNet, ODC-BY 1.0): 48 half-hour recordings with 2 leads. This is the test in the plan.
2. LUDB 1.0.1 (PhysioNet, ODC-BY 1.0): 200 ten-second recordings with 12 leads, like ours. Added because MIT-BIH has only 2 leads.

**Preparation.** MIT-BIH is cut into 10-second pieces that do not overlap. Both sets are brought to 100 readings a second.

**True heart rate.** From the first to the last beat marked by the experts inside the piece. A piece with fewer than 4
marked beats, or with ventricular flutter, has no rate to compare: it is counted and left out.

**Groups,** decided from the experts' marks only, in this order:

| Group | Rule |
|---|---|
| Pacemaker | recordings 102, 104, 107 and 217 of MIT-BIH, usually kept apart |
| Noisy | the experts marked noise in either lead, or an artifact, during the piece |
| Uneven | a gap between two beats is more than 15% away from the usual (median) gap |
| Clean | all others |

**Pass mark,** on the MIT-BIH clean group: within 5 beats a minute on at least 95% of the pieces it accepts, **and** at most
10% refused. The other groups and LUDB have no pass mark and are reported as they are. The range (95%) is found by
drawing whole recordings again and again, because pieces from one person are alike.

**Also reported:** how often "evenly" or "unevenly spaced" is the same as the experts' beats give by the 15% rule.

**Once only.** The finder is not changed after its score is seen. If it is changed later, the report says so and gives both scores.

**Added after download, before scoring:** LUDB's experts marked every lead separately; the marks of lead II are used.
No LUDB recording has noise marks, so its groups are only clean and uneven.

## Second finder: HeartPy's own code

Written 29 December 2026, before HeartPy was scored. `backend/app/services/heartpy_beats.py` replaces our own finder on the
ECG page. It is scored on the same pieces, groups and pass mark, by the same script. Its settings are HeartPy's own guide for
ECGs (remove the slow drift, 4 times more points, scale, count). 4 times instead of 2, and "more than half of the leads
within 5 beats a minute", were chosen on 240 practice ECGs from PTB-XL folds 1 to 8. It is not changed after its score is
seen, and both scores are reported. Our own finder was scored first, so this is the second use of these recordings.

**After the scores:** HeartPy did not pass (clean group: 30.8% refused, limit 10%; 99.97% within 5). It was used on the ECG page
from 29 to 31 December 2026.

**Decision, 31 December 2026:** our own finder, which passed, is back and HeartPy's code is removed. Nothing was scored again.
`src/lib/ecg/beats.ts` is the exact file that was scored: its SHA-256 is the `finder_sha256` in
`experiments/results/heartbeat_test.json`. HeartPy's score stays in `experiments/results/heartpy_test.json`, and its code
and `heartpy_run.py` are in the Git tag `coursework-final`.
