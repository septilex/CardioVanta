# Credits: three heart projects we learn from

CardioVanta plans to use the methods of these three projects (see [the plan](../PLAN-pulse-and-facts.md)). We write our own
code. This file is updated when a phase is built.

- Built on 29 December 2026: Maya's fact map (`src/content/facts.json`, `src/features/heart-chat/engine/facts.ts`). It follows
  the design of QASystemOnMedicalKG. The facts come from MedlinePlus pages. No code or data was copied.
- Built and tested: the beat finder, `src/lib/ecg/beats.ts` (idea from HeartPy, our own code).
- Not built yet: the idea from webcam-pulse-detector.

| Project | Owner on GitHub | Licence | What we use |
|---|---|---|---|
| [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) | paulvangentcom (Paul van Gent) | MIT, copyright (c) 2021 Paul van Gent | Its way of finding heartbeats in a signal |
| [webcam-pulse-detector](https://github.com/thearn/webcam-pulse-detector) | thearn | Apache 2.0 (`LICENSE.txt`) | Its way of reading a pulse from forehead colour |
| [QASystemOnMedicalKG](https://github.com/liuhuanyong/QASystemOnMedicalKG) | liuhuanyong | **No licence file** | Only its design: linked facts and question types. None of its code or data |

Licences were checked on 29 December 2026.

## Permission

The author of CardioVanta reports that all three owners said yes to this use. Their replies are private and are not kept in
this public repository. The third project has no licence, so that reply is the only permission for it.

## If we ever copy code

- HeartPy: keep its copyright line and the MIT text with the copied part.
- webcam-pulse-detector: keep the Apache 2.0 text and say what we changed.
- QASystemOnMedicalKG: do not copy code or data without written permission that covers changing and sharing it.
