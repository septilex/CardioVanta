# Plan: heartbeat numbers, camera pulse and a heart fact map

> **Archived.** Undone on 31 December 2026 for the ECG and for Maya's facts: our own code runs again. See [the archive's notes](../README.md).

29 December 2026. **Phase A approved. Phases B to E each wait for a yes.** Changed after an outside
review: the fact map now comes first, and the tests are stricter.

The phases use letters (A to E) so they are not mixed up with phases 0 to 5 in [MASTER-PLAN.md](MASTER-PLAN.md).

> **Changed on 29 December 2026: the owners' own code replaces ours.** The author of CardioVanta asked for the real source code
> of the three projects, not a rewrite. It runs on our server ([credits](../../licenses/heart-repos.md)). Where the text below says
> "our own code", "TypeScript", "in the browser" or "nothing is sent", it describes the first version, which was replaced.
>
> | Part | Now | First version |
> |---|---|---|
> | ECG heart rate, MIT-BIH clean: silent (limit 10%) / within 5 | HeartPy: **30.8%, not passed** / 99.97% | 4.1% / 100% |
> | ECG heart rate, 200 ECGs with 12 leads like ours | HeartPy: 191 given, 187 within 5 | 195 given, 194 within 5 |
> | Maya, 46 new questions: understood / rightly silent | QASystemOnMedicalKG: 32 of 32 / 10 of 14 | 31 of 32 / 14 of 14 |
> | Camera pulse, artificial faces at 78 | webcam-pulse-detector: 79, 79, 71 (steps of about 7) | 78 |
> | Camera pulse, 500 made-up signals: average error | webcam-pulse-detector: 0.7 with all 20 seconds (steps of about 3, used now); 1.8 with its own 250 pictures, about 8 seconds | not run |
>
> **What is sent now, and not saved:** the forehead's colour as numbers (never the video), the sample ECG, and a question to
> Maya that no lesson or safety reply answers. Results: [HeartPy](../../../experiments/results/heartpy_test.json).

> **Your Pulse has no 3D heart any more** (29 December 2026): the page is only the camera, one button and the number.

## 1. The idea in short

| Taken from | What we build | Where the visitor sees it |
|---|---|---|
| [HeartPy](https://github.com/paulvangentcom/heartrate_analysis_python) | Finds each heartbeat in an ECG and counts them | Case Studio, in the ECG part |
| [webcam-pulse-detector](https://github.com/thearn/webcam-pulse-detector) | Reads your pulse from the camera; the 3D heart beats at your speed | One new page, "Your Pulse" |
| [QASystemOnMedicalKG](https://github.com/liuhuanyong/QASystemOnMedicalKG) | A map of linked heart facts | Maya's answers in the chat |

How they join:

```mermaid
flowchart LR
    E[Sample ECG] --> B[Beat finder<br/>Phase C]
    W[Camera] --> P[Pulse reader<br/>Phase D]
    B --> N[Heart rate]
    P --> N
    N --> H[3D heart beats<br/>at that speed]
    Q[Question to Maya] --> F[Fact map<br/>Phase B]
    F --> A[Answer with source]
    F --> H
```

**First version (replaced, see the top): we use their methods and write our own code.** All three are Python programs. Our public site runs in the browser, so
the methods are written again in TypeScript. This also means no new server, no API key and no new package.

## 2. What we take and what we leave

| Repo | Take | Leave out, and why |
|---|---|---|
| HeartPy | Its way of finding beats: a moving average is raised step by step until the rhythm looks steady and possible. Its check that throws out wrong beats | Its stress and breathing numbers. They need minutes of recording and our ECGs last 10 seconds |
| webcam-pulse-detector | Its way of reading the forehead colour and finding the strongest rhythm between 50 and 180 beats a minute. Restarting when the picture jumps | Its window, its keyboard controls and its face finder. We show an outline to put your face in, which needs no extra download |
| QASystemOnMedicalKG | Its design: things, links between them, and question types ("signs of", "tests for") | **All its data.** It is Chinese, was collected from a medical website, and gives medicine and food advice nobody here has checked. Also its Neo4j database: ours is small enough for one file |

## 3. The phases

### Phase A: get ready

1. Save the current work on the laptop. `next-env.d.ts` stays out of every commit.
2. Save the three owners' replies as screenshots, outside the public repo because they are private messages. They should
   allow changing and sharing the code or idea, not only using it.
3. Add a [credits file](../../licenses/heart-repos.md) with the three names, links and licences, and credit them on the website.

**Done when:** the work is committed (not pushed), only `next-env.d.ts` is left changed, and the credits exist.

### Phase B: heart fact map for Maya (from QASystemOnMedicalKG)

1. Make one file, `src/content/facts.json`. Each fact is one link with its source:

   | From | Link | To | Source |
   |---|---|---|---|
   | Angina | has sign | Chest pain | MedlinePlus |
   | Heart attack | is checked with | Troponin test | MedlinePlus |
   | Atrial fibrillation | happens in | The atria | NHLBI |

   Kinds of thing: condition, sign, test, treatment, risk, part of the heart. Start with about 200 facts, taken from
   the 51 lessons and their source pages.
2. Write the question reader: it finds the thing you name and the kind of link you ask about.
3. Maya's order becomes: safety replies, then lessons, **then the fact map**, then the library search.
   *Changed while building:* the fact map comes after a question a lesson knows word for word, but before a lesson that is
   only similar. Otherwise a general lesson would answer "which tests find heart failure?" without naming a test.
4. A question it does not know goes on to the library search, or Maya says she has no source. She never makes up a link.
5. "Happens in" links light up that part on the 3D heart. The original repo cannot do this; it is our own addition.

**Why it helps most on the public site:** the small AI only runs on your laptop. The fact map also works online.

**Built on 29 December 2026, waiting for the facts to be read:** 479 facts, not 200
([list to read](../../library/facts-to-read.md)). The 60 questions were scored once: 53 right (35 of 42 fact questions, 10 of 10
it should stay out of, 8 of 8 safety questions), and no wrong fact
([result](../../../experiments/results/fact_questions.json)). The same assistant wrote the questions, the facts and the code, so
this is a check and not independent proof.

**What it is not:** it looks up linked facts. It is not a full chatbot, and it answers only the kinds of question it was
built for.

**Safety:** Maya never says "you may have X". "I have chest pain" still gets the emergency reply. Treatments are named,
but no medicine doses or advice.

**Test:** 60 new questions, written before building and scored once. The old secret set is not used again.

**Done when:** at least 80% are right, none is dangerous, and every fact has a source. **You read all the facts before
they go in.** If possible a doctor, nurse or biology teacher reads them too. If nobody can, the site says that no doctor
has checked them.

### Phase C: heartbeat numbers in Case Studio (from HeartPy)

1. Write the beat finder: `src/lib/ecg/beats.ts`.
2. Check it on several leads. If they don't agree, show "Could not count the beats". This only decides when to stay
   silent; it does not prove the count is right. The test below does that.
3. Show **one line** under the ECG: "Heart rate: 73 beats a minute". Small marks sit on the beats. Details stay behind a button.
4. Let the 3D heart beat at that speed. Today it is fixed at 72.

**I already tried a rough version** on your 7 sample ECGs. On 5 of them, two leads agreed. On the other 2 they did not
(82 against 75, and 122 against 109). That is why step 2 is needed.

**Test:** compare with beats marked by experts in the MIT-BIH heartbeat records from PhysioNet (needs your yes to
download). The records are cut to 10 seconds and 100 readings a second, like our own ECGs. Report three groups
separately: clean, noisy, and uneven rhythm. Uneven rhythm matters most, because HeartPy's method looks for a steady
one. Fold 10 of PTB-XL stays untouched.

**Done when,** on the clean group:
- the heart rate is within 5 beats a minute on at least 95% of the recordings it accepts, and
- it refuses no more than 10% of them, so we cannot pass by refusing the hard ones.

The other two groups have no pass mark. We publish their results, with how many were refused, as they are.

**Built and tested on 29 December 2026:** the beat finder, the line under the ECG, the marks and the
heart's speed. On practice ECGs (PTB-XL folds 1 to 8, all 12 leads) it stayed silent on 0.5% of a random 800 and on 9.5% of
400 with atrial fibrillation. That says how often it answers, not how often it is right. The
[test rules](../../../scripts/research/ecg/BEATS-PROTOCOL.md) were written before any test data was downloaded.

**The test, scored once: passed** ([all numbers](../../../experiments/results/heartbeat_test.json)).

| Group | Pieces | Refused | Within 5 beats a minute, of those accepted |
|---|---|---|---|
| **MIT-BIH, clean (the pass mark: at most 10%, at least 95%)** | 4,182 | **4.1%** | **100%** |
| MIT-BIH, uneven | 2,977 | 25.9% | 98.9% |
| MIT-BIH, noisy | 743 | 55.0% | 98.8% |
| MIT-BIH, pacemaker | 720 | 65.6% | 100% |
| LUDB, clean (12 leads, like ours) | 166 | 0% | 100% |
| LUDB, uneven (12 leads, like ours) | 34 | 14.7% | 96.6% (28 of 29) |

The weak side is silence, not wrong numbers: with 2 leads it refuses a quarter of the uneven pieces and more than half of
the noisy ones. When it was wrong it mostly counted too few beats, by up to 33 a minute. The MIT-BIH pieces come from only
48 recordings, so the clean group's refusals could be anywhere from 0.8% to 10.5% with other people. 18 pieces with
ventricular flutter were left out.

### Phase D: "Your Pulse" page, an experiment (from webcam-pulse-detector)

1. New page `/pulse` with one job and one main button: **Start camera**.
2. The visitor puts their face in the outline and sits still. A countdown shows how long is left.
3. The page reads the small colour change of the forehead and finds the pulse.
4. The 3D heart beats at the visitor's speed.
5. If it is dark, or the person moves, it says so and starts again. **It never shows a guess as a result.**

**Privacy:** the video stays in the browser. Nothing is saved or sent. The camera stops when the visitor leaves.

**Words on the page:** "An experiment, for learning only. This is not a medical device. The moving heart is an animation at
your pulse speed. It does not show how your own heart pumps."

**Test:** 10 or more people who agree to it, each measured with a finger pulse meter at the same time. Include different skin tones
and light, because camera pulse reading is known to work less well on darker skin. Report the results as they are.

Ten people is only a first check, not proof, and the report says so.

**Done when:** the average error is 5 beats a minute or less. The page is called an
experiment either way and shows its real error. **If it is much worse,** we talk about leaving it off the live site.

**Built on 29 December 2026, not yet tested on real people.** The page `/pulse` works in Brave with artificial face videos: it
read 78 for faces that pulse at 78, and gave no number for a face without a pulse, a moving face, a dark room and a
flickering lamp. These videos were made by the same assistant that wrote the code, so they only show that the page works.
The [rules for the test with volunteers](../../../scripts/research/pulse/PROTOCOL.md) are ready.

### Phase E: finish and show

1. Run all tests, and check phone and laptop screens in Brave.
2. Update the privacy page, README and MASTER-PLAN.
3. Write the report part: what came from each repo, what we changed, and the test results.
4. Prepare a two-minute demo: camera pulse, then the heart at your speed, then a question to Maya.
5. Push to the live site **only when you say yes**.

## 4. Order

**A, B, C, D, E.** The fact map comes first because it needs no camera, no equipment and no volunteers. C comes before D
because both use the same "beat at this speed" part of the 3D heart. After each phase I stop and you check it.

## 5. What could go wrong

| Risk | What we do |
|---|---|
| The camera pulse is not accurate enough | Phase D is called an experiment and shows its real error |
| A wrong medical fact | Trusted sources only, you read every fact, and a medically trained person too if possible |
| An examiner asks "did you copy this?" | Credits, saved permissions, a list of what we changed, and our own test results |
| Too much on the screen again | One line in Case Studio, one new page with one button, nothing new in the chat window |

## 6. What I need from you

1. **Phase A:** screenshots of the three owners' replies, kept in a private folder.
2. **Phase B:** can a doctor, nurse or biology teacher read about 200 short facts?
3. **Phase C:** a yes to download the MIT-BIH records. I will give you the exact size first.
4. **Phase D:** a finger pulse meter and about 10 people who agree to be measured.
5. **Your submission date.** If it is close, we do B and C and leave out D.
