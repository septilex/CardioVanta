# 01 · Repository and product audit (V1 baseline)

Audited on 2026-12-05 against `main` at `cf750560a9270c2d433005d10f554a07bc382205` (PR #16 merged), before any V2
change. Every statement below was checked in the code, the artifacts or the live deployment (read-only).

## What CardioVanta actually is today

* **One working clinical instrument.** `POST /api/v1/predict` returns the calibrated probability that significant
  obstructive coronary artery disease is *present* (angiographic >50% narrowing, UCI `num > 0`), plus two additive
  explanations of a separate, uncalibrated explanation model and a development-range warning.
* **Served model:** `cardiovanta-lr13` **1.1.1** (`backend/app/core/config.py`), a NumPy-only export of 1.1.0 with one
  sigmoid calibrator fitted on pooled out-of-fold predictions (H2.1). Feature contract
  `cardiovanta.clinical_feature_and_outcome_contract` **2.1.0**. No validated decision threshold.
* **Live production (checked 2026-12-05):** `https://cardio-vanta-prod.vercel.app` returns 200 and
  `/api/v1/health` returns `{"status":"ok"}`. `configs/prediction_service.json` has `predictions_enabled: true`.
  Accounts, the feedback store, payments and the AI explanation layer are switched off in production.

## Inventory and status

| Area | Where | Status | Notes |
|---|---|---|---|
| Prediction API, model registry, contract | `backend/app`, `cardiovanta_ml`, `contracts`, `artifacts` | **Functional, live** | Out of scope for change; V2 consumes it unchanged. |
| Assessment (4 steps, 13 inputs) | `src/app/assessment/page.tsx` (1,799 lines), `assessment.css` (3,194 lines) | **Functional, poorly structured** | One file holds the form, results, tabs, rail and 13 hand-written field blocks. |
| Results (Result / Why / Technical audit) | same file | Functional | Inline styles and hex colours; mixes "N in 100" framing with a note that it is not a count. |
| Landing page | `src/app/page.tsx` (928 lines), `landing.css` (1,331) | Functional, **client-rendered** | Whole page is a client component (framer-motion) for decoration. |
| Research & Evidence | `src/app/research/page.tsx` | Functional, static | Rich, real content, but **stale**: says model 1.0.0 and "predictions paused"; links point at an old branch. |
| Research database view | `components/research/DatabaseEvaluations`, `/research/evaluations` | Functional, depends on PostgreSQL | Good pattern: one presentational table, client and server loaders. |
| Researcher workspace | `components/research/Workspace.tsx`, `ImportLive.tsx` | Functional when `AUTH_ENABLED` | Disabled in production; the page says so. CV-07 session handling. |
| Support (Stripe test mode) | `components/research/Support.tsx` | Functional when configured | Disabled in production; says so. |
| Platform status | `src/app/platform-status` | Functional, request-time | Uses its own layout with no site navigation. |
| About | `src/app/about/page.tsx` | Static | **Stale**: describes model 1.0.0 and "five averaged members". |
| AI explanation | `src/app/assessment/AIExplanation.tsx`, `backend/app/ai` | Built, **disabled in production** | Renders nothing unless `/ai/status` says enabled. Must stay off. |
| Anonymous feedback | `ExplanationFeedback.tsx`, `/api/v1/feedback` | Built, disabled in production | Shows "not available" on 503. |
| Navigation | `components/shell/AppNav.tsx`, `DocShell.tsx` | Functional | Sidebar on app pages, nothing on the landing page or status page: three different shells. |
| Motion and loaders | `components/motion/*`, `components/loader/*`, `lib/motion.ts` | Functional, **costly** | A route-intercepting splash loader, smooth-scroll and ambient effects run on every page. |
| Prisma research reads | `src/lib/prisma*.ts` | Functional | Server-only; keep. |
| Python under `src/` | `src/cardiovanta`, `src/experiment`, … | Research code | Not part of the web app; untouched. |

## Problems found

**Integrity (wrong or stale statements on the site)**

1. About says the deployed model is `cardiovanta-lr13 1.0.0` with "five sigmoid-calibrated members averaged"; the
   served model is 1.1.1 with a single pooled calibrator.
2. Research says "Predictions are currently paused in deployment" and "the confirmed fix is not yet in a released
   model"; both stopped being true when 1.1.x was deployed and predictions were re-enabled.
3. The assessment helper text says `slope` and `thal` labels are "not yet verified"; contract 2.1.0 marks them
   `verified_patient_matched`.
4. The assessment header shows a **hardcoded date and time** ("Oct 26, 2024 10:24 AM") and an investigator avatar
   ("PV"): fake context.
5. The landing page shows static "verification passing" indicators that are not connected to anything, a stale "126+
   automated tests" count, and an illustrative contribution chart.
6. The cholesterol helper quotes a "clinical desirable threshold" next to a model that must not imply thresholds.

**Product and UX**

7. The form opens **pre-filled** with a synthetic profile, so a person can submit values they never entered and the
   result does not say so. Nothing marks sample values as synthetic.
8. Nothing says which inputs need specialised tests (coronary fluoroscopy, thallium scan, exercise ECG), so the
   instrument looks usable by anyone.
9. There is no review-before-submit step.
10. Three unrelated shells (landing header, app sidebar, bare status page) and three CSS systems.
11. No route explains the model on its own (identity, inputs, calibration, explanation method, limits): it is spread
    across landing, About and Research.
12. No 404 page, no error boundary, no loading states for request-time routes.

**Engineering**

13. ~8,000 lines of route-specific CSS with duplicated tokens and inline hex colours.
14. Client JavaScript on every route for decoration (framer-motion, loader gate, smooth scroll, ambient effects).
15. The assessment page re-declares 13 field blocks by hand instead of deriving them from the contract.

## Keep, redesign, retire

| Decision | Items |
|---|---|
| **Keep as is (logic)** | `lib/api.ts`, `lib/workspace.ts` (CV-07), `lib/assessmentValidation.ts`, `lib/clinicalFormat.ts`, `lib/async.ts`, `lib/predictionAvailability.ts`, `lib/platformStatus.ts`, `lib/prisma*.ts`, `lib/serverResearch.ts`, `lib/aiExplanation.ts`, generated contract types, every backend endpoint. |
| **Keep, restyle** | `Workspace`, `ImportLive`, `Support`, `DatabaseEvaluations`, `EvaluationsTable`, `AIExplanation`, `ExplanationFeedback`, `PredictionsUnavailable`, research content (corrected). |
| **Redesign** | Every route, the shell and navigation, the assessment workflow, the results view, the design system. |
| **New** | `/model`, `/learn`, `/privacy`, 404 and error pages, loading states, a capability registry, a served-model fact module. |
| **Retire** | Landing and assessment CSS, `AppNav`/`DocShell`, transition loader, smooth scroll, ambient effects, `lib/motion.ts`, motion components, `NextStepStrip`, `StepsOverview`, framer-motion. |

No backend, model, calibration, contract or configuration change is needed for V2.
