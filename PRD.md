# Product Requirements Document (PRD) — CardioVanta

**Document Reference:** `PRD.md`
**Product Name:** CardioVanta
**Current Baseline:** `main` (`cardiovanta-lr13@1.1.1`, contract `2.1.0`)
**System Status:** Educational & ML Research Platform (Not a Clinical Medical Device)
**Deployment Targets:** Vercel Serverless (Next.js 16 + FastAPI / Python 3.12 via `api/index.py`) & Docker Compose Full Stack (Frontend + FastAPI/Uvicorn + PostgreSQL 16 + MongoDB 7 + Redis 7)
**Authoritative ML Package:** `cardiovanta_ml` (portable JSON runtime bundle `artifacts/model-1.1.1`)

---

## Table of Contents

1. [Executive Summary & Product Vision](#1-executive-summary--product-vision)
2. [Scope & System Boundaries](#2-scope--system-boundaries)
3. [Stakeholder Personas](#3-stakeholder-personas)
4. [Major Product Capabilities](#4-major-product-capabilities)
5. [User Journeys](#5-user-journeys)
6. [Functional Requirements (FR)](#6-functional-requirements-fr)
7. [Non-Functional Requirements (NFR)](#7-non-functional-requirements-nfr)
8. [Security & Privacy Requirements](#8-security--privacy-requirements)
9. [Database & Persistence Requirements](#9-database--persistence-requirements)
10. [Integration Requirements](#10-integration-requirements)
11. [Clinical Feature Contract & Constraints](#11-clinical-feature-contract--constraints)
12. [Acceptance Criteria & Verification](#12-acceptance-criteria--verification)
13. [Mandatory Clinical & Regulatory Disclaimers](#13-mandatory-clinical--regulatory-disclaimers)

---

## 1. Executive Summary & Product Vision

### 1.1 Executive Summary

CardioVanta is a full-stack machine learning engineering and cardiovascular risk research platform built around a calibrated, interpretable Logistic Regression model (`cardiovanta-lr13@1.1.1`) trained to estimate the probability of significant obstructive coronary artery disease (angiographic $>50\%$ diameter stenosis in at least one major coronary vessel, UCI `num > 0`).

Beyond stateless 13-feature risk estimation and dual-model feature attribution (`/assessment`), the repository implements:
- Anonymous, token-authorized explanation feedback persisted in MongoDB (`/api/v1/feedback`, `explanation_feedback`, and `feedback_events`).
- Research evaluation registries and dynamic Server-Side Rendered comparisons stored in normalized PostgreSQL tables (`/research`, `/research/evaluations`, `/api/v1/research/evaluations`) queried through both static SQL JOINs and Prisma Client ORM.
- Authenticated researcher accounts, role-based access control (`viewer`, `researcher`, `admin`), Argon2id password hashing, HS256 JWT + rotating refresh sessions, and Google OpenID Connect linking (`/research/workspace`, `/api/v1/auth/*`).
- Bounded CSV metric import batches with atomic PostgreSQL transactions, Redis cache invalidation, and live progress transport over ASGI WebSockets with an automatic HTTP polling fallback (`/api/v1/research/imports/*`).
- Opt-in, capability-token-protected AI plain-language explanations backed by structured OpenAI outputs and atomic attempt budgets (`/api/v1/ai/*`, disabled by default and on Vercel).
- Optional Stripe test-mode project support checkout and HMAC-verified webhooks (`/support`, `/api/v1/support/*`).
- Operational monitoring, secret-gated daily maintenance cron (`/api/v1/maintenance/daily`), and prediction containment controls (`configs/prediction_service.json`).

### 1.2 Product Vision & Problem Statement

Standard biomedical ML demonstrations often fail on reproducibility, calibration transparency, and engineering hygiene:
1. **Model Opacity:** Unexplained risk percentages hinder inspection of feature contributions.
2. **Probability Miscalibration:** Raw linear logits diverge from empirical event frequencies; `1.1.1` applies pooled out-of-fold sigmoid (Platt) calibration (`H2.1-pooled-calibration (portable)`).
3. **Premature Thresholding:** No unvalidated clinical cutoff is applied by default (`threshold_applied: null`).
4. **Target Inversion & Leakage Hazards:** Explicit model metadata pins disease-positive outcome semantics, and CI data quarantine physically strips locked Cleveland/external cohort datasets from default verification runs.
5. **Architectural Disconnects:** Operational accounts, relational evaluation provenance, NoSQL feedback, rate limits, and optional integrations remain strictly decoupled from clinical inference so prediction serving runs without requiring database or third-party credentials.

---

## 2. Scope & System Boundaries

```mermaid
flowchart TD
    subgraph IN_SCOPE["In-Scope Capabilities (Verified on main)"]
        I1["13-Feature Assessment UI & Stateless Inference (/assessment, /api/v1/predict)"]
        I2["Dual-Model Linear Log-Odds & SHAP-Equivalent Explanations"]
        I3["PostgreSQL Research Evaluations & SSR (/research, /research/evaluations)"]
        I4["Account Auth (Argon2id, JWT, Google OIDC, RBAC) & Workspace (/research/workspace)"]
        I5["Bounded CSV Import Pipeline & Live Progress (WS + Polling Fallback)"]
        I6["MongoDB Explanation Feedback CRUD & Aggregation (/api/v1/feedback)"]
        I7["Capability-Gated AI Explanation (/api/v1/ai/explanation, non-Vercel opt-in)"]
        I8["Stripe Test-Mode Support & Verified Webhooks (/support, /api/v1/support/*)"]
        I9["Platform Status, Daily Maintenance Cron & Containment Switch"]
    end

    subgraph OUT_OF_SCOPE["Strict Exclusions"]
        X1["Clinical Diagnosis, Medical Triage, or Treatment Advice (Not SaMD)"]
        X2["Storage of Real Patient Data (PHI/PII) in PostgreSQL, MongoDB, Redis, or Logs"]
        X3["Online Re-training or Automated Model Weight Updates"]
        X4["Live Money Collection or Production Card Processing (Stripe Test Mode Only)"]
        X5["RAG / Vector Retrieval, Streaming SSE Responses, Function Calling, Multi-Step Agents"]
    end
```

---

## 3. Stakeholder Personas

| Persona | Context | Primary Goal | Delivered Value |
|---|---|---|---|
| **Clinical / Biomedical Researcher (`researcher`)** | Inspects cohort evaluations and uploads new aggregated metric CSVs. | Compare model calibration/discrimination across cohorts and import verified benchmark rows. | Normalized PostgreSQL provenance tables, dynamic SSR `/research/evaluations`, authenticated CSV batch uploads, and live batch progress. |
| **Platform Visitor / Evaluator (`viewer` / anonymous)** | Explores synthetic cardiac profiles, methodology, and platform status. | Test 13-feature inference, view dual-model attributions, and submit anonymous feedback on explanations. | Multi-step validated assessment UI, transparent limitations, optional one-time-token editable feedback, and `/platform-status`. |
| **System Administrator (`admin`)** | Operates optional multi-user deployment and reviews access control. | List registered workspace accounts and promote/demote roles safely. | Database-authoritative RBAC routes (`/api/v1/admin/users`, `PATCH /api/v1/admin/users/{user_id}/role`) with self-lockout prevention and token revocation. |
| **Platform / Security Reviewer** | Audits CI, data quarantine, secrets handling, and API contracts. | Verify zero PHI storage, secret masking, injection defenses, and pin-compatible builds. | Secretless prediction boot, `SecretStr` masking, SQL parameterization, `$jsonSchema` Mongo validators, and automated GitHub Actions verification. |

---

## 4. Major Product Capabilities

1. **Clinical Risk Assessment & Dual Explainability (`/assessment`, `POST /api/v1/predict`):**
   - Multi-step React form enforcing contract `2.1.0` rules (`src/lib/assessmentValidation.ts`) with inline field-level errors and focus navigation (`goNext`, `handleSubmit`).
   - Deterministic `portable_json` inference via `cardiovanta_ml` (`cardiovanta-lr13@1.1.1`) returning calibrated $P(\text{significant obstructive CAD present})$, development-range warnings, linear log-odds contributions, and closed-form linear SHAP-equivalent attributions relative to the frozen 242-sample Cleveland baseline.
   - Controlled globally by `configs/prediction_service.json` (`predictions_enabled`) and inspected at `/api/v1/health` and `/platform-status`.
2. **Optional Plain-Language AI Explanation (`/api/v1/ai/status`, `/api/v1/ai/explanation`):**
   - Server issues a 5-minute HS256 capability JWT (`X-Explanation-Token`) containing only derived probability, outcome ID, and feature directions (zero raw clinical measurements).
   - Opt-in client UI (`src/app/assessment/AIExplanation.tsx`) discloses external transmission to OpenAI and submits only `{token}`. Backend reserves bounded attempts (max 3 per token, global daily/minute limits) via Redis Lua scripts or SQLite `BEGIN IMMEDIATE`. Forcibly disabled when `VERCEL` is set or `LLM_ENABLED=false`.
3. **Anonymous Explanation Feedback (MongoDB, `/api/v1/feedback`):**
   - `ExplanationFeedback.tsx` creates (`201`), reads (`200`), updates (`200`), and deletes (`204`) anonymous votes (`helpful`, `section`, `model_version`) without personal or clinical fields (`extra="forbid"` + strict `$jsonSchema`).
   - Mutating operations require a one-time `X-Edit-Token`; only its SHA-256 hash (`edit_token_hash`) is persisted. Every mutation appends an audit row to `feedback_events` inside a MongoDB replica-set transaction. `GET /api/v1/feedback/summary` runs a Mongo `$match` → `$group` → `$sort` aggregation pipeline.
4. **Research Evaluations & SSR (`/research`, `/research/evaluations`, `/api/v1/research/evaluations`):**
   - `/research` renders methodology statically at build time and hydrates live metrics client-side via `DatabaseEvaluations.tsx` (`useEffect` + `AbortController`).
   - `/research/evaluations` (`export const dynamic = "force-dynamic"`) renders fresh server HTML on every request via `loadEvaluationsOnServer()`, querying either the Backend API (`cache: "no-store"`) or PostgreSQL directly through Prisma Client ORM (`loadEvaluationsWithPrisma()`).
   - Backend read-through Redis cache (`cv:research:evaluations:v1`, TTL `RESEARCH_CACHE_TTL`) accelerates public reads and invalidates on successful CSV import.
5. **Authenticated Accounts, RBAC & OAuth (`/research/workspace`, `/api/v1/auth/*`, `/api/v1/admin/*`):**
   - Registration, login, refresh rotation, logout, and password change backed by PostgreSQL (`users`, `roles`, `user_roles`, `refresh_sessions`), Argon2id (`Type.ID`), short-lived HS256 access JWTs kept in browser memory, `HttpOnly; SameSite=Strict` refresh cookies with family replay revocation, and Redis Lua brute-force rate limits.
   - Google OpenID Connect (`S256` PKCE, one-use hashed `oauth_flows` state, RS256 ID-token signature/nonce verification, explicit authenticated account linking via `POST /api/v1/auth/google/link`).
6. **Research CSV Imports & Live Progress (`POST /api/v1/research/imports`, `/api/v1/research/imports/{batch_id}/live`):**
   - `researcher` or `admin` users create a stateful `UploadBatch` and upload a bounded (`256 KiB`, `500 rows`) CSV with strict allowlists (`METRICS`, `METHODS`, `model_id == "cardiovanta-lr13"`, `reports/[a-z0-9_]+\.(md|json)`).
   - CSV rows write atomically inside a single SQLAlchemy transaction (rollback sets batch to `failed`).
   - `ImportLive.tsx` connects over WebSocket (first-frame JWT auth, Origin check, DB snapshot + heartbeat streaming on ASGI/Docker) and automatically switches to authenticated HTTP polling after 3 failures or server refusal (used on Vercel serverless).
7. **Optional Stripe Test-Mode Support (`/support`, `/api/v1/support/*`):**
   - Supports USD `$5`, `$10`, `$25` test-mode Checkout sessions with `request_key` idempotency, strict `livemode=False` checks, and HMAC-signed webhook verification (`stripe.Webhook.construct_event`, idempotent `payment_events`). Explicitly separated from clinical data and user accounts.
8. **Scheduled Maintenance Cron (`/api/v1/maintenance/daily`):**
   - `vercel.json` schedules daily `GET /api/v1/maintenance/daily` at `03:00 UTC`. Requires `Authorization: Bearer <CRON_SECRET>` ($\ge 32$ chars, constant-time `hmac.compare_digest`). Uses `pg_advisory_xact_lock(530051)` and `maintenance_runs` PK (`run_date`) so concurrent or duplicate runs are idempotent, purging expired sessions/OAuth flows and marking stale import batches failed.

---

## 5. User Journeys

1. **Clinical Assessment + Feedback + Optional AI Explanation:**
   - Open `/assessment` → complete 5 form stages → client validates per-step via `goNext` and full-form via `handleSubmit` → `POST /api/v1/predict` → view probability gauges, linear/SHAP explanations, and optional guardrail warnings → rate explanation (`POST /api/v1/feedback`, edit/withdraw via `X-Edit-Token`) → optionally request plain-English AI explanation (`POST /api/v1/ai/explanation`) when configured outside Vercel.
2. **Researcher Workspace & Live CSV Import:**
   - Open `/research/workspace` → sign in (`POST /api/v1/auth/login` or Google OIDC `/api/v1/auth/google`) → upload metric CSV (`POST /api/v1/research/imports` then `POST /api/v1/research/imports/{id}/file`) → watch `ImportLive` progress via WebSocket (Docker/Uvicorn) or polling fallback (Vercel) → reload `/research/evaluations` (SSR) to verify newly persisted metrics immediately.
3. **Optional Support Checkout:**
   - Open `/support` → `GET /api/v1/support/status` → choose `$5`/`$10`/`$25` → `POST /api/v1/support/checkout` redirects to `https://checkout.stripe.com/...` (test mode only) → signed `POST /api/v1/support/webhook` marks `SupportPayment.status = "paid"`.

---

## 6. Functional Requirements (FR)

- **FR-1 (Canonical Input & Prediction Contract):** Enforce exact 13 clinical features from `feature_schema.v2.json` (`extra="forbid"`, finite numeric bounds, explicit categorical sets) and execute `cardiovanta-lr13@1.1.1` (`portable_json`) with SHA-256 checksum verification (`verify_manifest`).
- **FR-2 (Outcome & Threshold Semantics):** Report $P(\text{disease present})$ where disease = significant obstructive CAD (`num > 0`), keeping `threshold_applied: null` unless `?threshold=` ($0.0 \le t \le 1.0$) is explicitly requested.
- **FR-3 (Prediction Containment):** Block all prediction execution prior to request parsing with `503` (`predictions_temporarily_unavailable`) whenever `configs/prediction_service.json` sets `predictions_enabled != true`.
- **FR-4 (Accounts, Sessions & RBAC):** Support optional authentication (`AUTH_ENABLED=true`) with Argon2id hashing, 60–900s HS256 JWTs, rotating hashed refresh cookies, OIDC login/linking, and server-side RBAC enforcement (`viewer`, `researcher`, `admin`).
- **FR-5 (Research Evaluation Persistence & SSR):** Store only non-patient model metadata in PostgreSQL (`001_research_schema.sql`), expose static JOIN endpoints (`EVALUATION_TABLE_SQL`, `VERSION_COVERAGE_SQL`, `UNEVALUATED_COHORTS_SQL`), and serve dynamic SSR HTML at `/research/evaluations`.
- **FR-6 (Transactional CSV Import & Cache Coherence):** Validate CSV structure/bounds/provenance (`parse_csv`), insert atomically (`write_rows`), track batch status in `upload_batches`, invalidate Redis research cache, and stream status via `/api/v1/research/imports/{batch_id}/live`.
- **FR-7 (Anonymous MongoDB Feedback & Aggregation):** Persist feedback without clinical/PII fields, enforce `$jsonSchema` validation, store only `edit_token_hash`, maintain parent/event consistency across replica-set transactions, and aggregate counts server-side via `$match`/`$group`/`$sort`.
- **FR-8 (Capability-Gated AI Explanation):** Issue derived-only `X-Explanation-Token` JWTs, enforce atomic attempt budgets, validate structured `ExplanationContent` outputs and exact feature/direction alignment, and fail closed (`503`) on Vercel or unconfigured hosts.
- **FR-9 (Test-Mode Support Payments & Maintenance Cron):** Reject live Stripe keys/events (`livemode=False` required), verify webhook signatures with idempotent `payment_events`, and guard daily maintenance behind `CRON_SECRET` + advisory lock.

---

## 7. Non-Functional Requirements (NFR)

- **NFR-1 (Minimal Production Inference Footprint):** Vercel runtime (`api/requirements.txt`) ships `portable_json` inference without requiring `scikit-learn`, `scipy`, or `pandas` in `api/`, lazy-importing PostgreSQL, MongoDB, Redis, Stripe, Authlib, and OpenAI drivers only on routes that use them.
- **NFR-2 (Fail-Closed Usage & Security Controls):** Optional features fail closed with `503` (and `Retry-After` headers where applicable) when disabled or backing stores are unreachable; prediction serving starts and succeeds without any database, Redis, or provider secret.
- **NFR-3 (Deterministic Semantics & Data Quarantine):** Research datasets and locked test cohorts are excluded from default CI checkouts via `scripts/ci/data_quarantine.py`; runtime telemetry excludes raw clinical values and secret strings.
- **NFR-4 (Strict Container & Browser Security):** Docker images run as non-root (`cardio`, `node`) with explicit `HEALTHCHECK` probes; Next.js enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `poweredByHeader: false`.

---

## 8. Security & Privacy Requirements

- **Secret Management:** Sensitive environment variables (`SECRET_SETTINGS` in `backend/app/core/config.py`) use `pydantic.SecretStr`, mask as `**********` in representations/logs, and are accessed solely via `settings.require_secret(...)`. No `NEXT_PUBLIC_*` variable carries a secret.
- **Injection Defenses:** `WorkspaceBodyLimit` caps body sizes before parsing (`64 KiB` auth/admin/support, `270,000 B` imports; `8,192 B` streaming cap for AI); Pydantic `extra="forbid"` rejects unknown/operator keys; `_object_id` validates BSON `ObjectId` format before Mongo queries; SQL uses static strings or bound parameters (`%s` / `:param`); React renders API text safely without `dangerouslySetInnerHTML`.
- **CSRF & Origin Enforcement:** Cookie-backed endpoints (`login`, `register`, `refresh`, `logout`, `change_password`, `set_role`, `upload`, `checkout`, `link`) validate exact `Origin == APP_ORIGIN`; WebSocket upgrades validate `Origin` before `accept()`.
- **No Secret/Clinical Leakage:** `validation_exception_handler` strips `input` and `ctx` from `422` errors; DB, Redis, Mongo, AI, and Stripe error handlers suppress upstream credentials and clinical markers.

---

## 9. Database & Persistence Requirements

| Store | Primary Purpose | Schema & Migrations | Transaction & Concurrency Guarantees | PII / Clinical Storage Policy |
|---|---|---|---|---|
| **PostgreSQL 16** | Research evaluations & operational accounts/batches/payments/cron | `backend/app/db/sql/001`–`003` via `migrate.py`; read-only `prisma/schema.prisma`; `orm.py` | Per-migration transactions in `schema_migrations`; atomic CSV upload rollback; `pg_advisory_xact_lock(530051)` for cron; `with_for_update()` on refresh/batch/payment rows | Strictly non-patient metadata only (`test_no_patient_data_columns` enforced in CI) |
| **MongoDB 7 (Replica Set `rs0`)** | Anonymous explanation feedback & audit trail | `backend/app/db/mongo_setup.py` (`FEEDBACK_SCHEMA`, `EVENT_SCHEMA`, strict `$jsonSchema`) | Multi-document replica-set transactions updating `explanation_feedback` + `feedback_events` atomically | Forbids clinical fields and free-text comments (`additionalProperties: false`) |
| **Redis 7** | Distributed rate limits, research response cache, AI quota | `backend/app/services/shared.py` (`LIMIT_SCRIPT`, `CACHE_KEY`), `backend/app/ai/security.py` (`RESERVE_SCRIPT`, `COMPLETE_SCRIPT`) | Atomic Lua script execution (`EVAL`); bounded key TTLs (`RESEARCH_CACHE_TTL`, rate window, 24h AI window) | Digests (`SHA-256`) and public evaluation aggregates only; zero clinical input or plaintext tokens |

---

## 10. Integration Requirements

1. **Google OpenID Connect (`Authlib`):** Configured only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; uses S256 PKCE, `cv_oauth` cookie + hashed `oauth_flows` DB record, and RS256 ID token validation. Unverified emails or unauthenticated email collisions are rejected.
2. **OpenAI Chat Completions Structured Outputs (`openai==2.8.1`):** Lazy `AsyncOpenAI` client with `max_retries=0`, `timeout=20s` (25s outer deadline), `store=False`, fixed `SYSTEM` prompt (`explanation-v1`), `ExplanationContent` response schema, disabled on Vercel.
3. **Stripe Test-Mode Checkout (`stripe`):** Requires `PAYMENTS_ENABLED=true` and `sk_test_*` + `whsec_*`. Rejects `livemode != False`, enforces `https://checkout.stripe.com/` redirect validation, uses `idempotency_key`, and verifies webhook signatures within `tolerance=300s`.
4. **Vercel Serverless & Cron (`vercel.json`):** Rewrites `/api/(.*)` to `api/index.py`, packages `{artifacts/**,src/**,backend/**,configs/**,cardiovanta_ml/**}`, schedules `0 3 * * *` cron on `/api/v1/maintenance/daily`.

---

## 11. Clinical Feature Contract & Constraints

The 13 canonical input features are defined once in `cardiovanta_ml/contracts/feature_schema.v2.json` (`v2.1.0`) and code-generated into `backend/app/schemas/generated_features.py` and `src/types/generated-features.ts`:

- **Continuous (5):** `age` ($[29, 77]$ yrs dev range), `trestbps` ($[94, 200]$ mm Hg), `chol` ($[126, 564]$ mg/dl), `thalach` ($[71, 202]$ bpm), `oldpeak` ($[0.0, 6.2]$ mm). Out-of-range finite values are scored with `outside_development_range: true`.
- **Binary (3):** `sex` (`{0, 1}`), `fbs` (`{0, 1}`), `exang` (`{0, 1}`).
- **Categorical (5):** `cp` (`{0, 1, 2, 3}`), `restecg` (`{0, 1, 2}`), `slope` (`{0, 1, 2}`), `ca` (`{0, 1, 2, 3, 4}`; `4` undefined in UCI codebook, retained as unverified model input), `thal` (`{0, 1, 2, 3}`; `0` undefined in UCI codebook, `1`/`2`/`3` codebook-mapped via `CATEGORICAL_ENCODING_VERIFICATION_2026-11-15.md`).

**Historical Cohort Constraints:** Trained on 242 retrospective Cleveland Clinic Foundation patients (1981–1984) with 61 locked Cleveland rows from the same institutional pipeline (`cp=3` $N=15$, `restecg=2` $N=4$, `slope=0` $N=17$ have limited statistical support). Explanations report statistical association in log-odds, not clinical causation.

---

## 12. Acceptance Criteria & Verification

| Gate / Criterion | Acceptance Condition | Verification Mechanism |
|---|---|---|
| **Contract Synchronization** | Zero drift across `feature_schema.v2.json`, Python, and TypeScript | `python contracts/codegen/generate.py --check` (`test_r1_feature_contract.py`) |
| **Portable Registry & Golden Parity** | `1.1.1` loads only via `verify_manifest`; zero `sklearn` runtime dependency in `api/` | `test_portable_model.py`, `test_r2_registry.py` |
| **Security & Quarantine Boundaries** | `55` Python test modules cleanly classified; zero SQL string interpolation; zero PHI | `test_classification.py --check`, `test_data_quarantine.py`, `test_injection_defenses.py` |
| **Full-Stack Database & Service Proof** | Verified against real PostgreSQL 16, MongoDB 7 `rs0`, and Redis 7 in CI | `.github/workflows/verify.yml` (`verify-backend`, `verify-frontend`, `compose`, `build-and-healthcheck`) |
| **Assessor Evidence Integrity** | Referenced files, symbols, test functions, and generated docs stay synchronized | `python scripts/ci/verify_kalvium_evidence.py --report` (`tests/test_kalvium_evidence.py`) |

---

## 13. Mandatory Clinical & Regulatory Disclaimers

> [!IMPORTANT]
> **RESEARCH & EDUCATIONAL USE ONLY — NOT A CLINICAL MEDICAL DEVICE**
>
> 1. CardioVanta is not FDA-cleared, CE-marked, or validated as Software as a Medical Device (SaMD).
> 2. Outputs are calibrated mathematical probability estimates on historical cohorts and must never be used for diagnosis, triage, or treatment.
> 3. Users must never submit real Protected Health Information (PHI) or identifiable patient records into any route or database.
> 4. Default responses leave clinical decision thresholds unconfigured (`threshold_applied: null`).
