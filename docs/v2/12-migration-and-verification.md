# 12 · Migration, verification and maintenance

## Baseline and branch

* Base: `main` at `cf750560a9270c2d433005d10f554a07bc382205` (PR #16 merged), fetched 2026-12-05.
* Branch: `codex/cardiovanta-v2-reboot`, in an isolated worktree. The original workspace was not touched.

## Migration order (as executed)

1. Audit (01) before any change.
2. Design tokens and base styles, then shared components and the shell (header, footer, skip link).
3. Home, then the assessment (feature module, review step, sample provenance), then the result view.
4. Model, Learn, Research, research evaluations, workspace, support, About, Privacy, platform status.
5. 404, error boundary, loading states.
6. Removal of legacy styles and components after `grep` showed no remaining imports.
7. Tests rewritten for the new behaviour; evidence (Kalvium) regenerated; backend source-pinning tests repointed.
8. Visual inspection in a browser and a scripted layout and accessibility sweep; performance comparison with V1.

## What changed

### Created

| Area | Files |
|---|---|
| Design system | `src/styles/{tokens,base,components,shell,pages}.css`, `src/components/ui/{index.tsx,Icon.tsx,PageSkeleton.tsx}` |
| Shell | `src/components/shell/{SiteHeader,SiteFooter,Brand}.tsx`, new `src/app/layout.tsx` |
| Domain | `src/domain/{model,research,platform,navigation}.ts` |
| Assessment | `src/features/assessment/{fields.ts,format.ts,AssessmentForm.tsx,ResultsView.tsx,assessment.css}` |
| Routes | `src/app/{model,learn,privacy}/page.tsx`, `not-found.tsx`, `error.tsx`, two `loading.tsx` |
| Anatomy | `src/components/anatomy/CoronarySchematic.tsx` |
| Tooling | `scripts/verify_layout.cjs`, `testing/assessment.tsx` |
| Tests | `__tests__/model-facts.test.ts`, `__tests__/v2-pages.test.tsx`; rewritten assessment, navigation and home tests |
| Docs | `docs/v2/*` |

### Moved (history kept)

`AIExplanation`, `ExplanationFeedback`, `PredictionsUnavailable` → `src/features/assessment/`;
`src/app/workspace.css` → `src/styles/workspace.css`.

### Removed (verified unused first)

`src/app/{globals,landing,doc-page,app-shell}.css`, `src/app/assessment/assessment.css`,
`src/app/platform-status/platform-status.css`, `src/components/{motion,loader}/*`,
`src/components/shell/{AppNav,DocShell}.tsx`, `src/lib/motion.ts`, `NextStepStrip`, `StepsOverview`, the
landing-only layout checker, and their tests (`motion`, `transitionLoader`, `landing-responsive`). Dependency
removed: `framer-motion` (its only uses were decorative). No dependency added.

### Unchanged

Backend, API contracts, database schemas and migrations, `cardiovanta_ml`, model artifacts, calibration, outcome,
`configs/prediction_service.json`, the feature contract and generated types, security headers, privacy, auth,
rate limiting, TLS and AI safety controls, and `next-env.d.ts` (byte-identical: SHA-256 `1b59d4c6…5bad37`).

## Verification results (local, 2026-12-05)

| Check | Result |
|---|---|
| `npm run lint` (`eslint . --max-warnings 0`) | Pass, 0 problems |
| `npx tsc --noEmit` | Pass |
| Jest | 234 passed, 2 skipped (PostgreSQL integration, needs `TEST_DATABASE_URL`), 0 failed |
| `next build` | Pass; 12 routes (10 static, 2 dynamic) |
| Classified-safe backend suite (with a real MongoDB replica set) | 1031 passed, 19 skipped (PostgreSQL/Redis/POSIX-gated), 0 failed |
| Source-pinning backend tests (R0, R1, injection, secrets, TLS) | 422 passed, 1 skipped |
| AI safety evaluation | 47/47 (unsafe rejected 42/42, safe accepted 5/5) |
| Contract codegen check / test classification | Pass / 61 modules, 0 problems |
| Kalvium evidence | Pass: 17 concepts, 135 symbols, 103 named tests |
| `npm audit` / `pip-audit` (api + backend) | 0 vulnerabilities / none known |
| Layout and accessibility sweep | 120 of 120 route × viewport combinations passed |
| End-to-end in a browser | Synthetic sample → review → generate against the local API returned 10.5%, matching a direct API call (0.105); Why, Audit and Inputs tabs rendered |
| Docker build / compose | Not run locally (Docker daemon unavailable); covered by the `docker-backend` and `workspace-containers` CI workflows |

## Maintaining V2

* **A new model version**: change `MODEL_VERSION` in `backend/app/core/config.py` *and* the metadata import in
  `src/domain/model.ts`; `model-facts.test.ts` fails until both agree.
* **A new research milestone or metric**: edit `src/domain/research.ts`; cite the report; `v2-pages.test.tsx`
  fails if a cited file is missing.
* **A new capability**: add it to `src/domain/platform.ts` as `planned` first. Give it an `href` (and a route)
  only when it works; the tests fail if a planned capability links anywhere or a link has no route.
* **Styles**: use tokens; new colours need a contrast check (04). Run `node scripts/verify_layout.cjs` against a
  production build before release.
