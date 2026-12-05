# 05 · Frontend architecture

Stack: Next.js 16 App Router (Turbopack build), React 19, TypeScript, plain CSS with design tokens. No new runtime
dependencies were added; one was removed (`framer-motion`).

## Structure

```
src/
  app/                    Routes only: metadata, data loading, composition. Thin.
    layout.tsx            Fonts, global CSS, skip link, SiteHeader, <main>, SiteFooter
    page.tsx              Home (server component)
    assessment/page.tsx   Containment switch → AssessmentForm or PredictionsUnavailable
    model/ learn/ research/ about/ privacy/ support/ platform-status/
    not-found.tsx error.tsx  research/evaluations/loading.tsx  platform-status/loading.tsx
  components/
    ui/                   Design-system primitives (server-safe) and Icon, PageSkeleton
    shell/                SiteHeader (client), SiteFooter, Brand
    anatomy/              CoronarySchematic (the static precursor of the 3D module)
    research/             Workspace, ImportLive, Support, DatabaseEvaluations, EvaluationsTable (existing logic)
  features/
    assessment/           fields.ts (steps, guidance, sample), format.ts, AssessmentForm, ResultsView,
                          AIExplanation, ExplanationFeedback, PredictionsUnavailable, assessment.css
  domain/                 Typed facts the UI renders: model.ts, research.ts, platform.ts, navigation.ts
  lib/                    API clients and logic (unchanged): api, workspace, assessmentValidation, async,
                          clinicalFormat, predictionAvailability, platformStatus, prisma*, serverResearch, aiExplanation
  styles/                 tokens, base, components, shell, pages, workspace
  types/                  generated-features.ts (from the contract) and index.ts
```

## Principles

1. **Routes compose; features implement; lib talks to services; domain holds facts.** A route never calls `fetch`
   directly except through `lib`, and never hardcodes facts that live in an artifact or contract.
2. **Server by default.** Every content page is a server component with no client JavaScript of its own. Client
   components: `SiteHeader` (menu, active section, scroll state), the assessment feature, the research workspace,
   support, `DatabaseEvaluations`, and the error boundary.
3. **Single sources of truth.**
   * Clinical inputs, codes, ranges, outcome: `src/types/generated-features.ts`, generated from
     `contracts/feature_schema.v2.json`.
   * Served model facts: `src/domain/model.ts` imports `artifacts/models/cardiovanta-lr13/1.1.1/metadata.json`;
     `__tests__/model-facts.test.ts` fails if `backend/app/core/config.py` serves a different version.
   * Prediction on/off: `configs/prediction_service.json` (unchanged containment switch).
   * Navigation and capability status: `src/domain/navigation.ts`, `src/domain/platform.ts`.
4. **Explicit state ownership.** No global store. The assessment owns its values, their origin (sample or
   entered), errors, step, request lifecycle and last run. The header owns its menu and scroll state. Session state
   for the workspace stays in `lib/workspace.ts` (CV-07).
5. **No speculative abstractions.** There is no plugin system for future modules; they will be routes and features
   like the existing ones (see 07–09).

## Assessment feature

| Concern | Implementation |
|---|---|
| Steps | `INPUT_STAGES` (profile, resting tests, exercise test, imaging) plus `REVIEW_STAGE` |
| Field guidance | `FIELD_GUIDE`: label, plain help, source (clinical history, blood test, exercise test, fluoroscopy, perfusion scan) |
| Options | `renderOptions()` from `CATEGORICAL_OPTIONS`; missing-value codes (`ca = 4`, `thal = 0`) are not offered |
| Sample data | `SAMPLE_PROFILE`; per-field origin; banners on form, review and result; Inputs tab marks each value |
| Validation | `lib/assessmentValidation.ts` (contract rules); `noValidate` so one consistent message per field |
| Request | `predict()` with `withTimeout` (75s), slow notice after 5s, abort on clear or newer request |
| Containment | Route renders `PredictionsUnavailable` and never mounts the form when the switch is off |
| Result | `ResultsView`: headline, continuous scale, threshold statement, four WAI-ARIA tabs, feedback, AI panel |

## Data fetching and caching

| Data | Where fetched | Cache |
|---|---|---|
| Prediction | Browser → `/api/v1/predict` | Not cached |
| Health warm-up | Browser, once per assessment visit | `no-store` |
| Research evaluations on `/research` | Browser (`DatabaseEvaluations`, abortable effect) | Default |
| Research evaluations on `/research/evaluations` | Server per request (`loadEvaluationsOnServer`) | `no-store`, `force-dynamic` |
| Platform health | Server per request | `no-store`, `force-dynamic` |
| Model facts, contract, research record | Build time (imports) | Static |

## Testing

Jest + Testing Library for every route and feature (`__tests__/`), shared assessment helpers in `testing/`,
Playwright layout and accessibility sweep in `scripts/verify_layout.cjs` (all routes × 10 widths). Backend tests
that pin frontend semantics (`test_r0_outcome_semantics.py`, `test_r1_feature_contract.py`) read
`src/features/assessment/`.
