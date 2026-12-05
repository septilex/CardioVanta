# 02 · Product vision, users and journeys

## Vision

CardioVanta is a cardiovascular research platform built around one principle: every number it shows can be
checked. It starts with a single instrument (a calibrated, explained estimate of existing significant obstructive
coronary artery disease) and is designed to grow into anatomy education, global cardiovascular intelligence and an
evidence-grounded research assistant, without ever presenting an unbuilt capability as working.

## Scope of V2

| In V2 | Status |
|---|---|
| Platform home with an honest capability map and roadmap | Implemented in V2 |
| Guided assessment: empty start, synthetic sample, four input steps, review, result | Implemented in V2 (prediction API preserved) |
| Result: probability on a continuous scale, why, technical audit, inputs sent | Implemented in V2 |
| Model intelligence page generated from the artifact and contract | Implemented in V2 |
| Learn: coronary anatomy, obstructive CAD, how it is confirmed, the 13 measurements | Implemented in V2 |
| Research hub: evaluation, cohorts, milestones, database, limits, sources | Existing, preserved (corrected and redesigned) |
| Researcher workspace and test support checkout | Existing, preserved (switched on per deployment) |
| Platform status, privacy, 404, error and loading states | Status preserved; others implemented in V2 |
| 3D anatomy, global intelligence, research assistant | Prepared for later (route-free, documented) |

Out of scope by instruction: retraining or changing the model, calibration or outcome; clinical thresholds; enabling
AI, accounts, OAuth or payments in production; RAG or data ingestion.

## Target users

| User | Needs | Served by |
|---|---|---|
| Student or curious reader | Understand what CAD is and what the model can and cannot say | Home, Learn, Assessment with synthetic sample |
| ML researcher or reviewer | Inspect calibration, evaluation, provenance and failures | Model, Research, sources on GitHub |
| Clinician reviewing the tool | See exactly what is estimated, from whom it learned, and its limits | Model, Result views, intended-use statements |
| Project researcher (accounts enabled) | Import evaluation metrics, review feedback | Researcher workspace |
| Operator | Check service health | Platform status |

Not a target user: a person seeking a diagnosis or reassurance. Every route carries the intended-use statement, and
emergency guidance appears wherever symptoms are discussed.

## Key journeys

1. **Understand, then try.** Home → "How the model works" (Model) → Assessment → "Use synthetic sample" → Review →
   Result. The result says the inputs were synthetic.
2. **Enter real measurements.** Assessment → four steps with source and help per field → Review shows each value,
   its origin and any out-of-range value → Generate → Result → Inputs tab shows exactly what was sent.
3. **Audit the model.** Model (identity, inputs table, pipeline, explanations, limits) → Research (H2.1 table,
   cohorts, milestones) → source reports on GitHub.
4. **Learn the clinical background.** Learn (anatomy schematic, what "significant obstructive" means, how it is
   confirmed, every measurement) → Assessment.
5. **Researcher work** (where enabled). Research → Researcher workspace → sign in → import → live status.
