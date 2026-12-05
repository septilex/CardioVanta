# 06 · Backend integration and domain boundaries

**No backend, API, database, model or configuration change was needed for V2.** Every endpoint, schema, migration,
security control and test from the P1 hardening (CV-05 to CV-10) is preserved unchanged.

## APIs the web app consumes

| Endpoint | Consumer | Behaviour when unavailable |
|---|---|---|
| `GET /api/v1/health` | Assessment warm-up (browser); `/platform-status` (server) | Warm-up ignores failure; status page says "Unable to verify" |
| `POST /api/v1/predict` | `AssessmentForm` via `lib/api.predict` | Retryable error with "Try again"; containment 503 shows a pause with no retry |
| `GET /api/v1/research/evaluations` | `/research` (browser), `/research/evaluations` (server) | States that the research database is not connected; never shows stale numbers |
| `GET /api/v1/ai/status`, `POST /api/v1/ai/explanation` | `AIExplanation` | Panel labelled "Off on this deployment"; button disabled |
| `/api/v1/feedback*` | `ExplanationFeedback` | "Feedback isn't available right now" |
| `/api/v1/auth/*`, `/admin/*`, `/research/imports*`, `/research/feedback*` | `Workspace`, `ImportLive` | Workspace says accounts are not enabled |
| `/api/v1/support/*` | `Support` | "Test checkout has not been enabled on this deployment" |

## Domain boundaries

| Domain | Owner (backend) | Owner (frontend) | Data it may hold |
|---|---|---|---|
| Assessment and prediction | `backend/app/api/endpoints/predict.py`, `cardiovanta_ml` | `features/assessment`, `lib/api.ts` | Inputs in memory only; never stored |
| Model metadata and evaluation | `artifacts/models`, `reports/` | `domain/model.ts`, `domain/research.ts`, `/model`, `/research` | Published, versioned facts |
| Research data | PostgreSQL research tables, `services/imports.py` | `components/research`, `lib/serverResearch.ts`, `lib/prisma*.ts` | Evaluation metadata only, never patient records |
| Accounts and workspace | `endpoints/accounts.py`, `oauth.py`, `auth/` | `components/research/Workspace.tsx`, `lib/workspace.ts` | Email, hashes, roles (off in production) |
| Feedback | `endpoints/feedback.py`, MongoDB | `ExplanationFeedback` | Anonymous votes, 180-day TTL (off in production) |
| Optional AI | `backend/app/ai` | `AIExplanation`, `lib/aiExplanation.ts` | Nothing persistent; disabled in production |
| Platform status | `/api/v1/health` | `lib/platformStatus.ts` | None |
| **Future** anatomy | — (static assets) | future `features/anatomy` | Licensed generic models; no personal data (07) |
| **Future** global intelligence | future read-only data service | future `features/global` | Aggregate statistics with provenance (08) |
| **Future** research assistant | future isolated service | future `features/assistant` | Licensed papers, chunks, embeddings; no user health data (09) |

Rules that keep the boundaries:

* A future module must not read assessment inputs or results. The assessment's data never leaves its component.
* Future modules get their own backend routers and storage; they do not extend `predict.py` or the model registry.
* Any figure shown by a future module must carry source, period and licence in its data type (see 08).
