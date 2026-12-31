# Credits: three heart projects

Three open projects gave CardioVanta ideas. The code of one of them runs here today.

| Project | Owner | Licence | In CardioVanta today |
|---|---|---|---|
| [webcam-pulse-detector](https://github.com/thearn/webcam-pulse-detector) (`031b9d0`) | thearn | [Apache 2.0](webcam-pulse-detector-LICENSE.txt) | **Its code**, changed: `backend/app/services/webcam_pulse_detector.py` works out the pulse in the camera experiment. The file says at its top what was changed |
| [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) (`ef48d23`) | Paul van Gent | MIT | The idea only: a moving average is raised until the beats look steady. The beat finder, `src/lib/ecg/beats.ts`, is our own code |
| [QASystemOnMedicalKG](https://github.com/liuhuanyong/QASystemOnMedicalKG) (`643eccb`) | Liu Huanyong | **No licence file** | The idea only: linked facts and question types. The fact map, `src/features/heart-chat/engine/facts.ts` and `src/content/facts.json`, is our own code with facts from MedlinePlus |

`src/lib/pulse/`, the camera page's own checks, uses the published "plane orthogonal to skin" method (Wang and others, 2017,
doi 10.1109/TBME.2016.2609282).

## What changed on 31 December 2026

From 29 to 31 December 2026, changed copies of HeartPy and QASystemOnMedicalKG ran on our server. Both were removed:

- **QASystemOnMedicalKG** has no licence, and no written permission to change and share its code is on file. A project without
  a licence may not be copied into another one.
- **HeartPy** may be used (MIT), but it missed the pass mark that was fixed before it was tested
  ([rules and scores](../../scripts/research/ecg/BEATS-PROTOCOL.md)). Our own finder had passed.

Both copies can still be seen in the public Git history from commit `7767326` on. Removing them from there would mean rewriting
published history, which has not been done.
