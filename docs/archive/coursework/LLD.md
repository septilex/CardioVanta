# Low-Level Design (LLD) — CardioVanta

**Document Reference:** `LLD.md`
**Baseline Branch:** `main` (`cardiovanta-lr13@1.1.1`, contract `2.1.0`)
**Backend Package:** `backend/app` (FastAPI ASGI) + `cardiovanta_ml`
**Frontend Package:** `src/app`, `src/components`, `src/lib` (Next.js 16 + Prisma Client 6)

---

## Table of Contents

1. [API Routes & Endpoint Specification](#1-api-routes--endpoint-specification)
2. [Pydantic Request & Response Contracts](#2-pydantic-request--response-contracts)
3. [ML Registry, Inference & Clinical Semantics](#3-ml-registry-inference--clinical-semantics)
4. [Authentication, JWT Lifecycle, OAuth & RBAC](#4-authentication-jwt-lifecycle-oauth--rbac)
5. [Password Hashing & Session Revocation](#5-password-hashing--session-revocation)
6. [PostgreSQL Tables, Relationships, Indexes & ORMs](#6-postgresql-tables-relationships-indexes--orms)
7. [MongoDB Collections, Validators, CRUD, Aggregation & Transactions](#7-mongodb-collections-validators-crud-aggregation--transactions)
8. [Redis Rate Limiting & Caching](#8-redis-rate-limiting--caching)
9. [File Upload & CSV Processing](#9-file-upload--csv-processing)
10. [WebSocket Lifecycle & HTTP Polling Fallback](#10-websocket-lifecycle--http-polling-fallback)
11. [Payment Checkout & Webhook Verification](#11-payment-checkout--webhook-verification)
12. [Scheduled Maintenance Cron](#12-scheduled-maintenance-cron)
13. [AI Client, Prompt Construction & Structured Output Validation](#13-ai-client-prompt-construction--structured-output-validation)
14. [Middleware, Error Handling, Logging & Secret Protection](#14-middleware-error-handling-logging--secret-protection)
15. [Automated Test Suite Mapping](#15-automated-test-suite-mapping)

---

## 1. API Routes & Endpoint Specification

All HTTP and WebSocket routes are mounted under prefix `/api/v1` in `backend/app/main.py` (except `GET /api/v1/health` registered directly on `app`).

| Method | Endpoint | Purpose | Authentication | Success status | Error handling |
|---|---|---|---|---|---|
| `GET` | `/api/v1/health` | Service and model readiness check (`backend/app/main.py`) | Public | `200` | `503` if `model_package is None` |
| `POST` | `/api/v1/predict` | Calibrated CAD risk probability, range warning, and dual explanations (`predict.py`) | Public (gated by `require_predictions_available`) | `200` (`PredictResponse` + `X-Explanation-Token`) | `422` invalid body/domain, `503` containment active/uninitialized |
| `GET` | `/api/v1/research/evaluations` | Relational research metrics, version coverage, and unevaluated cohorts (`research.py`) | Public | `200` (`X-Cache: HIT` or `MISS`) | `503` DB unconfigured/unavailable |
| `POST` | `/api/v1/feedback` | Create anonymous explanation feedback (`feedback.py`) | Public | `201` (`Location` header + one-time `edit_token`) | `422` schema error, `503` Mongo unconfigured/unavailable |
| `GET` | `/api/v1/feedback/summary` | Section-level count/helpful aggregation (`feedback.py`) | Public | `200` | `422` invalid section, `503` Mongo unavailable |
| `GET` | `/api/v1/feedback/{feedback_id}` | Fetch single feedback document by ObjectId (`feedback.py`) | Public | `200` | `404` malformed/missing ID, `503` Mongo unavailable |
| `PATCH` | `/api/v1/feedback/{feedback_id}` | Partial validated `$set` update (`feedback.py`) | `X-Edit-Token` header | `200` | `401` missing token, `403` wrong token, `404` missing, `422` empty body |
| `DELETE` | `/api/v1/feedback/{feedback_id}` | Delete feedback and referenced `feedback_events` (`feedback.py`) | `X-Edit-Token` header | `204` | `401` missing token, `403` wrong token, `404` missing, `503` unavailable |
| `GET` | `/api/v1/research/feedback` | Filter feedback by exact `section` or `model_version` (`feedback.py`) | Bearer JWT (`researcher` or `admin`) | `200` | `401`/`403` auth, `422` ambiguous filters, `503` unavailable |
| `GET` | `/api/v1/research/feedback/{feedback_id}/events` | Inspect referenced `feedback_events` audit history (`feedback.py`) | Bearer JWT (`researcher` or `admin`) | `200` | `401`/`403` auth, `404` missing feedback, `503` unavailable |
| `GET` | `/api/v1/ai/status` | Report whether AI explanation is enabled (`ai_explanation.py`) | Public | `200` | Returns `{"enabled": false}` on Vercel or disabled config |
| `POST` | `/api/v1/ai/explanation` | Generate OpenAI structured plain-English explanation (`ai_explanation.py`) | Signed `X-Explanation-Token` (`TokenRequest`) | `200` (`ExplanationResponse`) | `422` >8KiB/bad token, `429` quota, `502` invalid LLM output, `503` disabled, `504` timeout |
| `GET` | `/api/v1/auth/status` | Report account and Google OAuth availability (`accounts.py`) | Public | `200` | Returns booleans without secrets |
| `POST` | `/api/v1/auth/register` | Register `viewer` user and issue session (`accounts.py`) | Public + exact `Origin` | `201` (JWT + `cv_refresh` cookie) | `403` origin, `409` duplicate email, `413` >64KiB, `422` schema/pw, `429` rate limit, `503` disabled |
| `POST` | `/api/v1/auth/login` | Authenticate email + Argon2id password (`accounts.py`) | Public + exact `Origin` | `200` | `401` bad credentials, `403` origin, `413`, `422`, `429`, `503` |
| `POST` | `/api/v1/auth/refresh` | Rotate consumed refresh cookie to fresh access JWT (`accounts.py`) | `cv_refresh` cookie + exact `Origin` | `200` | `401` expired/reused (revokes session family), `403` origin, `429`, `503` |
| `GET` | `/api/v1/auth/me` | Return authenticated user profile & roles (`accounts.py`) | Bearer JWT (`current_user`) | `200` | `401` invalid/revoked/expired JWT, `503` auth disabled |
| `POST` | `/api/v1/auth/logout` | Increment `token_version`, revoke sessions, clear cookie (`accounts.py`) | Bearer JWT + exact `Origin` | `204` | `401` unauthenticated, `403` origin |
| `POST` | `/api/v1/auth/password` | Change password with Argon2id rehash & revoke sessions (`accounts.py`) | Bearer JWT + exact `Origin` | `204` | `401` wrong current pw, `403` origin, `422` weak password, `429` quota |
| `GET` | `/api/v1/admin/users` | List up to 100 registered user records (`accounts.py`) | Bearer JWT (`admin`) | `200` | `401`, `403` non-admin |
| `PATCH` | `/api/v1/admin/users/{user_id}/role` | Update user role & revoke existing tokens (`accounts.py`) | Bearer JWT (`admin`) + exact `Origin` | `200` | `401`, `403`, `404` unknown user, `409` self-role modification |
| `GET` | `/api/v1/auth/google` | Start Google OIDC login with PKCE S256 (`oauth.py`) | Public | `302` (`cv_oauth` cookie) | `429` rate limit, `503` OAuth/Auth unconfigured |
| `POST` | `/api/v1/auth/google/link` | Start authenticated account link to Google subject (`oauth.py`) | Bearer JWT + exact `Origin` | `200` (`{"url": ...}`) | `401`, `403` origin, `429`, `503` |
| `GET` | `/api/v1/auth/google/callback` | Atomically consume `OAuthFlow` & verify RS256 ID token (`oauth.py`) | `cv_oauth` cookie | `303` redirect to `/research/workspace` | `?login=failed` on bad state/nonce/signature/link conflict; `503` unconfigured |
| `POST` | `/api/v1/research/imports` | Create empty `UploadBatch` (`status="ready"`) (`imports.py`) | Bearer JWT (`researcher`/`admin`) + `Origin` | `201` | `401`, `403`, `413`, `429`, `503` |
| `GET` | `/api/v1/research/imports/{batch_id}` | Fetch owner-scoped batch status (`imports.py`) | Bearer JWT (`researcher`/`admin`) | `200` | `401`, `403`, `404` not found or not owner |
| `POST` | `/api/v1/research/imports/{batch_id}/file` | Upload bounded CSV, run SQL transaction & invalidate Redis (`imports.py`) | Bearer JWT (`researcher`/`admin`) + `Origin` | `200` | `401`, `403`, `404`, `409` reused batch/duplicate metric, `413` >256KiB, `422` CSV schema, `503` DB |
| `WS` | `/api/v1/research/imports/{batch_id}/live` | Stream durable import status frames & heartbeats (`realtime.py`) | Valid `Origin` + first-frame JWT | Connected WS (`status`, `heartbeat`) | Close `1008` when disabled, bad Origin, bad/unauthorized JWT, rate limit, or timeout |
| `GET` | `/api/v1/support/status` | Report test-mode checkout status (`payments.py`) | Public | `200` | `{"enabled": false, "test_mode": true, ...}` |
| `POST` | `/api/v1/support/checkout` | Create idempotent Stripe test-mode Checkout session (`payments.py`) | Public + exact `Origin` | `200` (`{"url": ..., "test_mode": true}`) | `403` origin, `409` reused `request_key` with different amount, `413`, `422`, `429`, `503` |
| `POST` | `/api/v1/support/webhook` | Verify Stripe signature & update `support_payments` (`payments.py`) | `Stripe-Signature` HMAC header | `200` (`{"received": true}`) | `400` bad signature / `livemode=True` / metadata mismatch, `503` disabled or checkout missing |
| `GET` | `/api/v1/maintenance/daily` | Execute idempotent daily session/flow cleanup (`maintenance.py`) | `Authorization: Bearer <CRON_SECRET>` | `200` (`completed` or `already_completed`) | `401` invalid secret, `503` `CRON_SECRET` <32 chars or DB error |

---

## 2. Pydantic Request & Response Contracts

All request models set `ConfigDict(extra="forbid")` to reject unexpected/injection keys fail-closed (`422`):
- **Inference (`backend/app/schemas/predict.py`, generated base `ClinicalFeaturesBase`):** `PredictRequest` validates the 13 features from `feature_schema.v2.json`. `PredictResponse` returns `prediction`, `development_range_warning`, `explanation`, `shap_equivalent_explanation`, and `metadata`.
- **Feedback (`backend/app/api/endpoints/feedback.py`):** `FeedbackCreate(helpful: bool, section: Literal["summary", "why", "audit"], model_version: str = Field(pattern=r"^\d+\.\d+\.\d+$", max_length=20))` and `FeedbackUpdate(helpful: Optional[bool], section: Optional[Section])`.
- **Accounts (`backend/app/api/endpoints/accounts.py`):** `Credentials(email, password)`, `PasswordChange(current_password, new_password)`, `RoleChange(role: Literal["viewer", "researcher", "admin"])`.
- **Payments (`backend/app/api/endpoints/payments.py`):** `Checkout(amount: Literal[500, 1000, 2500], request_key: uuid.UUID)`.
- **AI Explanation (`backend/app/ai/schemas.py`, `backend/app/ai/security.py`):** `TokenRequest(token: str)` (max `7000` chars); `ExplanationRequest(probability: [0,1], outcome: OutcomeId, contributing_factors: 1..13 unique Factor)` wrapped inside HS256 JWT `Claims`; `ExplanationContent` & `ExplanationResponse`.

---

## 3. ML Registry, Inference & Clinical Semantics

- `backend/app/main.py` initializes `load_model(model_id=settings.MODEL_ID, version=settings.MODEL_VERSION, registry_root=settings.MODEL_REGISTRY_ROOT)` into `app.state.inference_engine` (`cardiovanta-lr13@1.1.1`, `portable_json`).
- `InferenceEngine.predict(payload, apply_threshold=threshold)` computes pooled sigmoid-calibrated probability aligned with disease presence (`num > 0`).
- `InferenceEngine.explain()` computes additive logit contributions (`intercept + sum == decision_function_log_odds`), and `explain_shap_equivalent()` computes linear SHAP values relative to frozen development expectations.

---

## 4. Authentication, JWT Lifecycle, OAuth & RBAC

- **Enablement Gate (`backend/app/auth/security.py::enabled`):** Requires `AUTH_ENABLED=True`, `DATABASE_URL`, `REDIS_URL`, `JWT_SIGNING_KEY` ($\ge 32$ chars), and (outside `development`) `COOKIE_SECURE=True` with HTTPS `APP_ORIGIN`.
- **JWT Access Tokens (`issue_access`, `verify_access`, `user_for_token`):**
  - Signed strictly with `HS256` carrying `sub` (UUID), `iss` (`cardiovanta`), `aud` (`cardiovanta-research`), `iat`, `nbf`, `exp` (bounded `[60, 900]` seconds), `jti` (UUID), and `ver` (`user.token_version`).
  - `verify_access` requires all 8 claims, validates `exp - iat <= 900`, and `user_for_token` confirms `user.active` and `user.token_version == claims["ver"]` against PostgreSQL.
- **RBAC (`current_user`, `require_roles`):** Authoritative roles are loaded from `User.roles` (`selectin`) in PostgreSQL; crafted claims cannot escalate privileges.
- **Google OIDC (`backend/app/api/endpoints/oauth.py`):**
  - `google_client()` configures Authlib `OAuth` with `https://accounts.google.com/.well-known/openid-configuration`, `scope="openid email"`, `code_challenge_method="S256"`.
  - `start()` persists hashed session state in `oauth_flows` (5-min expiry) and sets `cv_oauth` `HttpOnly` cookie.
  - `callback()` atomically consumes `OAuthFlow` via `DELETE ... RETURNING` prior to external OIDC exchange; `resolve_account()` requires `email_verified is True` and refuses silent linking onto existing password emails unless invoked via authenticated `POST /auth/google/link`.

---

## 5. Password Hashing & Session Revocation

- `hasher = PasswordHasher(type=Type.ID, time_cost=3, memory_cost=65536, parallelism=2)` (`argon2-cffi`).
- `password_hash()` enforces 12–128 chars with at least one letter and digit (`422` otherwise).
- `password_matches()` compares non-existent users against `DUMMY_HASH` to equalize login response timing; `login()` transparently upgrades hashes when parameters change (`hasher.check_needs_rehash`).
- `new_session()` issues `urlsafe(48)` refresh tokens stored only as SHA-256 digests (`refresh_sessions`), while `revoke()` increments `token_version` and marks all user refresh sessions `consumed=True`.

---

## 6. PostgreSQL Tables, Relationships, Indexes & ORMs

Migrations run once per file inside explicit transactions in `backend/app/db/migrate.py` (`apply_migrations`), recorded in `schema_migrations`:
- **Research Tables (`001_research_schema.sql`, `002_research_seed.sql`):**
  - `model_versions(id PK, model_id, version, serialization, calibration, registered_on, UNIQUE(model_id, version))`
  - `cohorts(id PK, code UNIQUE, name, country, n_patients CHECK > 0, role)`
  - `evaluations(id PK, model_version_id FK->model_versions, cohort_id FK->cohorts, method, evaluated_on, source, UNIQUE(model_version_id, cohort_id, method))`
  - `metrics(evaluation_id FK->evaluations ON DELETE CASCADE, metric, value NUMERIC(10,6), PK(evaluation_id, metric))`
  - **Indexes:** `evaluations_model_version_idx`, `evaluations_cohort_idx`.
- **Accounts & Operations Tables (`003_accounts_operations.sql`):**
  - `users`, `roles` (`viewer`, `researcher`, `admin`), `user_roles`, `oauth_accounts(UNIQUE(provider, subject))`, `refresh_sessions`, `oauth_flows`, `upload_batches`, `support_payments`, `payment_events`, `maintenance_runs`.
  - **Indexes:** `refresh_sessions_expiry_idx`, `refresh_sessions_family_idx`, `refresh_sessions_user_idx`, `oauth_flows_expiry_idx`, `upload_batches_owner_idx(user_id, created_at)`.
- **Dual ORM + Static SQL Architecture:**
  - **Backend Write/Account ORM:** SQLAlchemy 2 models in `backend/app/db/orm.py` (`NullPool`, `connect_timeout=5`, `hide_parameters=True`) + parameterized static SQL in `backend/app/db/research.py` (`EVALUATION_TABLE_SQL`, `VERSION_COVERAGE_SQL`, `UNEVALUATED_COHORTS_SQL`).
  - **Frontend Server-Side ORM:** Read-only Prisma Schema (`prisma/schema.prisma`) and `loadEvaluationsWithPrisma()` in `src/lib/prismaResearch.ts` (server-only, never bundled in client components).

---

## 7. MongoDB Collections, Validators, CRUD, Aggregation & Transactions

- **Collections (`backend/app/db/mongo_setup.py`, `mongo.py`):**
  - `explanation_feedback`: strict `$jsonSchema` (`additionalProperties: false`, required `helpful`, `section`, `model_version`, `created_at`, `updated_at`, `edit_token_hash`, embedded `metadata: {surface: "assessment", schema_version: 1}`).
  - `feedback_events`: strict `$jsonSchema` (`additionalProperties: false`, required `feedback_id: objectId`, `action: "created"|"updated"`, `fields`, `created_at`).
- **CRUD & Transactions (`backend/app/api/endpoints/feedback.py`):**
  - `create_feedback` (`201`), `read_feedback` (`200`), `update_feedback` (`200`, validated `$set`), `delete_feedback` (`204`). Each write runs inside `client.start_session()` + `session.start_transaction()` updating parent and referenced `feedback_events` atomically. Edit authorization (`_authorise`) uses constant-time `hmac.compare_digest` over SHA-256 `edit_token_hash`.
- **Indexes & Aggregation:** `feedback_section_1`, `feedback_section_created`, `feedback_version_created`, `events_parent_created`. `feedback_summary()` executes `[$match, $group ($sum, $cond), $sort]` directly in MongoDB.

---

## 8. Redis Rate Limiting & Caching

- `LIMIT_SCRIPT` (`backend/app/services/shared.py`): Atomic Lua `INCR` + conditional `EXPIRE` keyed by `cv:limit:<scope>:<sha256(identity)>`. Anonymous identity comes from socket peer unless `CLIENT_IP_HEADER` is explicitly opted in (Vercel edge `x-real-ip`). Fails closed with `503`.
- `cache_read`, `cache_write`, `invalidate_research`: Stores serialized public evaluations at `cv:research:evaluations:v1` with TTL `RESEARCH_CACHE_TTL` (`300s`). Returns `X-Cache: HIT`/`MISS`; degrades gracefully to SQL on Redis errors.
- `RESERVE_SCRIPT`, `COMPLETE_SCRIPT` (`backend/app/ai/security.py`): Atomic shared AI attempt and daily/minute window counters.

---

## 9. File Upload & CSV Processing

- `parse_csv(data, filename, content_type)` (`backend/app/services/imports.py`): Rejects `>256 KiB` (`413`), requires `[A-Za-z0-9_-]{1,80}.csv` and `text/csv`, enforces exact 8-column header, caps at `500` rows, validates strict regexes (`model_id == "cardiovanta-lr13"`, `cohort_code`, `METRICS`, `METHODS`, `reports/...`), validates finite `Decimal` values up to 6 decimals, and rejects duplicate keys within the CSV (`409`).
- `upload()` (`backend/app/api/endpoints/imports.py`): Locks `UploadBatch` with `SELECT ... FOR UPDATE`, updates status `validating -> importing -> completed` (or `failed` on rollback), calls `write_rows()` inside one transaction, and triggers `shared.invalidate_research()`.

---

## 10. WebSocket Lifecycle & HTTP Polling Fallback

- **Server (`backend/app/api/endpoints/realtime.py`):** `live()` validates `settings.REALTIME_ENABLED` and `Origin` matching `APP_ORIGIN` before `accept()`, waits up to 10s for first-frame `{"token": ...}`, verifies JWT & researcher/admin role, checks `redis` connection limit (`limit("ws", ...)`), confirms batch ownership, then polls PostgreSQL every 1s sending `status` updates (`snapshot()`) and every 10s sending `heartbeat` frames until `completed`/`failed`.
- **Client (`src/components/research/ImportLive.tsx`):** `useEffect` (deps `[batch.id, batch.status, batch.row_count, onState]`) initiates WebSocket unless `socketsUnavailable` is set, uses `createImportStatusHandler(batch.id, onState)` closure to discard frames from other batches, retries with exponential backoff up to `SOCKET_ATTEMPTS = 3`, switches automatically to authenticated HTTP polling (`POLL_MS = 3000ms` via `workspaceRequest`) on `1008` refusal or repeated failure (Vercel serverless profile), and clears `timer`, `heartbeat`, and `socket` on cleanup.

---

## 11. Payment Checkout & Webhook Verification

- `payments.enabled()` requires `PAYMENTS_ENABLED=True`, `STRIPE_SECRET_KEY` starting with `sk_test_`, `STRIPE_WEBHOOK_SECRET`, `DATABASE_URL`, and `REDIS_URL`.
- `checkout()` enforces `Origin`, rate limit, and `SupportPayment.request_key` idempotency (`409` if reused with different amount), calls `stripe.StripeClient(..., max_network_retries=0)` with `idempotency_key="cv-support-"+request_key`, validates `checkout.livemode is False` and `https://checkout.stripe.com/`, and returns checkout URL.
- `webhook()` verifies `Stripe-Signature` via `stripe.Webhook.construct_event(..., tolerance=300)` and delegates to `record_event()`, rejecting `livemode != False` (`400`), verifying `client_reference_id`/`amount_total`/`currency == "usd"`, updating `SupportPayment.status`, and deduplicating `event["id"]` in `payment_events`.

---

## 12. Scheduled Maintenance Cron

- `authorize()` (`backend/app/api/endpoints/maintenance.py`) checks `CRON_SECRET` length $\ge 32$ (`503` if unset) and compares `Authorization: Bearer <secret>` via `hmac.compare_digest` (`401` otherwise).
- `maintain(db)` acquires PostgreSQL `pg_advisory_xact_lock(530051)`, checks `MaintenanceRun` for `now().date()`, deletes expired `RefreshSession` & `OAuthFlow` rows, marks stale (>24h) non-terminal `UploadBatch` rows `"failed"`, records today's `MaintenanceRun`, and returns `{status: "completed"}` (or `"already_completed"` on repeat calls).

---

## 13. AI Client, Prompt Construction & Structured Output Validation

- **Prompt (`backend/app/ai/prompts/explanation_v2.py`):** `VERSION = "explanation-v2"`, fixed `SYSTEM` role marking user JSON as untrusted data, forbidding tool use, new predictions, diagnoses, or clinical inference.
- **Output safety (`backend/app/ai/safety.py`, CV-09):** structural checks (strict schema, supplied features and directions in order) and deterministic semantic checks (no clinician persona, diagnosis, treatment, emergency decision, event prediction, validation claim, threshold, causal claim, citation, invented number or feature, direction contradiction; a caveat is required). Evaluated offline by `scripts/evaluate_ai_explanations.py` over `evals/ai_explanation/cases.json`; see `docs/ai-safety.md`.
- **Invocation (`backend/app/ai/client.py`):** `provider_parse()` disables `openai._base_client` debug logging, uses `AsyncOpenAI(..., base_url="https://api.openai.com/v1", timeout=20, max_retries=0)` and `chat.completions.parse(..., response_format=ExplanationContent, max_completion_tokens=1800, store=False)` wrapped in 25s timeout.
- **Post-Validation:** Rejects non-`stop` finish reasons, refusals, `None` parsed output, schema mismatches, or any deviation in `[(f.feature_name, f.contribution_direction)]` (`502 AI_INVALID_RESPONSE`).

---

## 14. Middleware, Error Handling, Logging & Secret Protection

- `WorkspaceBodyLimit` intercepts oversized request bodies with `413` prior to JSON parsing.
- `validation_exception_handler` strips `input` and `ctx` from Pydantic `422` details before logging/returning.
- `http_exception_handler` propagates semantic HTTP statuses and headers cleanly; `predictions_unavailable_handler` logs sanitized containment refusals and returns `503`.
- `Settings` (`backend/app/core/config.py`) masks all `SECRET_SETTINGS` with `SecretStr` and provides `python -m backend.app.core.config` to print boolean presence without secret values.

---

## 15. Automated Test Suite Mapping

| Functional Domain | Backend Test Modules (`backend/tests/`) | Frontend Test Modules (`__tests__/`) |
|---|---|---|
| Inference, Contract & Containment | `test_stage1.py`, `test_stage2.py`, `test_r0_outcome_semantics.py`, `test_r1_feature_contract.py`, `test_r2_registry.py`, `test_portable_model.py`, `test_phase13_shap.py`, `test_prediction_containment.py` | `contract.test.ts`, `encoding-and-coldstart.test.tsx`, `interactions.test.tsx`, `page.test.tsx`, `formValidation.test.tsx`, `clinicalFormat.test.ts` |
| HTTP Status Codes & Security | `test_http_status_codes.py`, `test_stage6_security.py`, `test_injection_defenses.py`, `test_secrets_config.py` | `outputEncoding.test.tsx` |
| Auth, OAuth, RBAC, Cache & Rate Limit | `test_workspace_security.py`, `test_workspace_oauth.py`, `test_workspace_services.py` | `workspace.test.tsx`, `async.test.ts`, `event-loop.test.ts` |
| PostgreSQL, Prisma ORM & SSR | `test_research_db.py`, `test_workspace_workflows.py`, `test_workspace_services.py` | `databaseEvaluations.test.tsx`, `ssr-evaluations.test.tsx`, `prisma-research.test.ts`, `prisma-postgres.integration.test.ts`, `platform-status.test.tsx` |
| MongoDB CRUD, Aggregation & Transactions | `test_feedback_crud.py`, `test_workspace_services.py` | `explanationFeedback.test.tsx` |
| WebSocket, Polling, Stripe & Cron | `test_workspace_workflows.py`, `test_workspace_services.py`, `test_r3_deployment.py` | `import-live.test.tsx`, `useEffectBehaviour.test.tsx`, `transitionLoader.test.tsx`, `navigation.test.tsx`, `motion.test.tsx`, `landing.test.tsx` |
| AI Explanations & Evidence Governance | `test_ai_explanation.py`, `test_ai_security.py`; root `tests/test_kalvium_evidence.py`, `tests/test_data_quarantine.py` | `ai-explanation.test.tsx` |
