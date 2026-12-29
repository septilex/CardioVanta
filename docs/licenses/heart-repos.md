# Credits: three heart projects whose code CardioVanta uses

Thank you to the three owners. Their code runs on our server. Each file says at its top what we changed.

| Project | Owner | Licence | Their code in CardioVanta | What it does here |
|---|---|---|---|---|
| [webcam-pulse-detector](https://github.com/thearn/webcam-pulse-detector) (`031b9d0`) | thearn | [Apache 2.0](webcam-pulse-detector-LICENSE.txt) | `backend/app/services/webcam_pulse_detector.py` | Works out the pulse on the page Your Pulse |
| [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) (`ef48d23`) | Paul van Gent | [MIT](HeartPy-LICENSE.txt) | `backend/app/services/heartpy_beats.py` | Finds the heartbeats of an ECG in Case Studio |
| [QASystemOnMedicalKG](https://github.com/liuhuanyong/QASystemOnMedicalKG) (`643eccb`) | Liu Huanyong | **No licence file** | `backend/app/services/medical_qa.py` | Understands a question to Maya and finds the linked facts |

## What is ours

- The pages, the 3D heart and the server addresses that call their code.
- `src/lib/pulse/`: the camera page's checks. It decides whether there is a clear pulse at all, because
  webcam-pulse-detector always gives a number. It uses the published "plane orthogonal to skin" method (Wang and others,
  2017, doi 10.1109/TBME.2016.2609282). The number shown is webcam-pulse-detector's.
- The rule that a heart rate is shown only when more than half of the ECG leads agree.
- `src/content/facts.json`: 479 facts from MedlinePlus. None of QASystemOnMedicalKG's medical data is used.

## Permission

The author of CardioVanta reports that all three owners said yes to this use. Their replies are private and are not kept in
this public repository. The third project has no licence, so its owner's reply is the only permission for it. **Before this
code is made public, that reply should say in writing that changing and sharing the code is allowed.**
