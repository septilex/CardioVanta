# Knowledge Centre, Phase 1

The first release: a hub, a topic-page template, a small widget kit and three interactive topics. It is on the local branch `feature/knowledge-centre`, created from `origin/main` at `e079c6b`. Nothing has been pushed, merged or deployed.

| Page | Address |
|---|---|
| Hub | `/knowledge` |
| The exercise stress test | `/knowledge/exercise-stress-test` |
| Thallium stress test | `/knowledge/thallium-stress-test` |
| Reading your result | `/knowledge/reading-your-result` |

To add a topic, write one file in `src/content/knowledge/`, list it in `index.ts`, and link it in `hub.ts`. A new kind of interactive diagram also needs a component in `src/components/knowledge/`.

## Screenshots

Full pages, taken in Brave. The second widget state is after using its controls.

| Page | 1440 × 900 | 390 × 844 | Widget, state 1 | Widget, state 2 |
|---|---|---|---|---|
| Hub | [desktop](phase-1/hub-1440x900.png) | [phone](phase-1/hub-390x844.png) | – | – |
| Exercise | [desktop](phase-1/exercise-1440x900.png) | [phone](phase-1/exercise-390x844.png) | [desktop](phase-1/exercise-widget-1-1440x900.png), [phone](phase-1/exercise-widget-1-390x844.png) | [desktop](phase-1/exercise-widget-2-1440x900.png), [phone](phase-1/exercise-widget-2-390x844.png) |
| Thallium | [desktop](phase-1/thallium-1440x900.png) | [phone](phase-1/thallium-390x844.png) | [desktop](phase-1/thallium-widget-1-1440x900.png), [phone](phase-1/thallium-widget-1-390x844.png) | [desktop](phase-1/thallium-widget-2-1440x900.png), [phone](phase-1/thallium-widget-2-390x844.png) |
| Result | [desktop](phase-1/result-1440x900.png) | [phone](phase-1/result-390x844.png) | [desktop](phase-1/result-widget-1-1440x900.png), [phone](phase-1/result-widget-1-390x844.png) | [desktop](phase-1/result-widget-2-1440x900.png), [phone](phase-1/result-widget-2-390x844.png) |

### Differences from the design

- The pages use the app's existing shell, so they have its side menu and breadcrumb in place of the plain top bar.
- Colours are the app's own tokens, which are close to the design's but not identical.
- The hub's result preview shows three real bars from a saved model answer, so its labels differ from the design.
- Inputs without a topic open in place on the hub, marked with a "+".

## Sources

All were opened on 18 December 2026. Papers were read in full text through the US National Library of Medicine's service, and their public pages were then opened and checked for the passages used.

| Source | Used for |
|---|---|
| [Nuclear stress test](https://medlineplus.gov/ency/article/007201.htm), MedlinePlus | Thallium |
| [Exercise stress test](https://medlineplus.gov/ency/article/003878.htm), MedlinePlus | Exercise |
| [Stress Tests](https://medlineplus.gov/lab-tests/stress-tests/), MedlinePlus | Thallium, Exercise |
| [Stable angina](https://medlineplus.gov/ency/article/000198.htm), MedlinePlus | Exercise |
| [Coronary heart disease](https://medlineplus.gov/ency/article/007115.htm), MedlinePlus | Result |
| [Heart Tests](https://www.nhlbi.nih.gov/health/heart-tests), NHLBI | All three |
| [Angina](https://www.nhlbi.nih.gov/health/angina), NHLBI | Exercise, Result |
| [How Blood Flows through the Heart](https://www.nhlbi.nih.gov/health/heart/blood-flow), NHLBI | Thallium |
| [SPECT perfusion imaging consensus statement](https://pmc.ncbi.nlm.nih.gov/articles/PMC12096082/), European Association of Cardiovascular Imaging, 2025 | Thallium |
| [Myocardial perfusion scintigraphy: the evidence](https://pmc.ncbi.nlm.nih.gov/articles/PMC2562441/), 2004 | Thallium |
| [Brazilian Guideline on Nuclear Cardiology](https://pmc.ncbi.nlm.nih.gov/articles/PMC7077582/), 2020 | Thallium (layout of the map) |
| [Radionuclide Imaging of Viable Myocardium](https://pmc.ncbi.nlm.nih.gov/articles/PMC3085107/), 2011 | Thallium (tracer uptake) |
| [Exercise Stress Testing in Clinical Cardiology](https://pmc.ncbi.nlm.nih.gov/articles/PMC12942606/), 2026 | Exercise |
| [Application of exercise ECG stress test](https://pmc.ncbi.nlm.nih.gov/articles/PMC5560878/), 2017 | Exercise |
| [J wave syndrome: Benign or malignant?](https://pmc.ncbi.nlm.nih.gov/articles/PMC9137236/), 2021 | Exercise (J point definition) |

Eight CardioVanta files on GitHub support the facts about the model and the Assessment. They are listed in `src/content/knowledge/sources.ts`.

**Not used:**

- StatPearls and the American Heart Association block automated reading, so nothing cites them.
- The American Society of Nuclear Cardiology page that was opened announces a guideline but contains no definitions.
- PubMed's page for the original 1989 dataset paper returned a bot check, so it is not cited.

No clinician has reviewed the text.

## Cut or changed for lack of a source

- "Most people won't know it unless they've had one" became "you need a scan report to answer it".
- "Or all the time", about an area short of blood, became "or looks the same in both", because a fixed defect usually points to scarring.
- "Inputs marked specialist come from hospital tests" became "come from specialist investigations", the Assessment's own term.
- "Hurts the model's accuracy" became "hurts the model's ranking score", because the measurement is ROC-AUC, not accuracy.

Two facts were added because the sources raised them: thallium is no longer advised for routine use, and a fixed defect can be a false shadow.

## The model's numbers

"Reading your result" never calculates a probability or a bar. It asks the live `POST /api/v1/predict` for three made-up patients when the widget comes near the screen. Until that answers, or if it fails, it shows responses saved from the same API in `sample-results.json`. The page says which one is on screen.

| Patient | Change | Probability |
|---|---|---|
| A | The Assessment's own sample | 97.9% |
| B | Thallium: Reversible Defect to Normal | 90.9% |
| C | Also major vessels: 2 to 0 | 76.8% |

If a new model version is released, save these responses again so the fallback matches.

## Dataset DOI

| DOI | Opened 18 December 2026 | Decision |
|---|---|---|
| 10.24432/C52P4X | Resolves to UCI dataset 45, Heart Disease | Kept |
| 10.24432/C56327 | "DOI Not Found" (404) | Replaced in the reports and the archived design document |

**Still wrong in code:** `src/cardiovanta/data/external_loader.py` has the dead DOI in four places, and `tests/test_external_provenance.py:57` requires it. They must change together, and Phase 1 allowed only the navigation test to change. Until then, running `scripts/profile_external_data.py` would write the dead DOI back into the reports.

## About, Research and README

| Page | Change |
|---|---|
| About | Model 1.0.0 is now 1.1.1; "five calibrated members averaged" is now one sigmoid calibration |
| Research | The same two corrections in the header, modelling approach and explanation cards |
| Research | Predictions are no longer described as paused. The 3 November problem is marked "Since resolved", and the 11 November re-enabling is added to the timeline. |
| Research | The calibration fix is described as served since 1.1.0 |
| Research | Notes on three document links updated |
| README | `ca` = 4 and `thal` "Unknown" removed from the choices |

README line 195 still says the live page shows v1.0.0. It was outside the request, so it is unchanged.

## Checks

| Check | Result |
|---|---|
| `node scripts/check-knowledge-content.ts` | 68 passages, 23 sources, no problems |
| `__tests__/navigation.test.tsx` | 23 of 23 passed |
| Typecheck, lint on the changed files, production build | Clean |
| In Brave, both sizes | No page errors and no sideways scrolling |
| Also tried in Brave | Quiz, links from a topic to a hub input, the Explorer link, reduced motion, 404 for an unknown topic |

The full test suite was not run, as asked. Keyboard use relies on standard buttons, links and a slider; it was not tested by hand.

No new dependencies were added.
