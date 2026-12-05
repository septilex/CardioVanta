# High-Level Design (HLD) — CardioVanta

**Document Reference:** `HLD.md`
**System Baseline:** `main` (`cardiovanta-lr13@1.1.1`, clinical contract `2.1.0`)
**Frontend Runtime:** Next.js 16 (App Router, React 19, TypeScript 5, Prisma Client 6)
**Backend Runtime:** FastAPI ASGI (`backend.app.main:app`, Python 3.12, SQLAlchemy 2, `cardiovanta_ml`)
**Deployment Profiles:** Vercel Serverless (`vercel.json` + `api/index.py`) and Docker Compose Full Stack (`docker-compose.yml`)

---

## Table of Contents

1. [System Context & External Actors](#1-system-context--external-actors)
2. [High-Level Component Architecture](#2-high-level-component-architecture)
3. [Frontend Architecture](#3-frontend-architecture)
4. [API Gateway & FastAPI Backend](#4-api-gateway--fastapi-backend)
5. [Backend Service & Middleware Layers](#5-backend-service--middleware-layers)
6. [Authentication & Authorization Architecture](#6-authentication--authorization-architecture)
7. [PostgreSQL Architecture](#7-postgresql-architecture)
8. [MongoDB Architecture](#8-mongodb-architecture)
9. [Redis Architecture](#9-redis-architecture)
10. [ML Inference & Model Registry](#10-ml-inference--model-registry)
11. [AI/LLM Integration](#11-aillm-integration)
12. [Research Import & File-Upload Pipeline](#12-research-import--file-upload-pipeline)
13. [Payment & External Integrations](#13-payment--external-integrations)
14. [WebSocket & HTTP Polling Architecture](#14-websocket--http-polling-architecture)
15. [Scheduled Job Architecture](#15-scheduled-job-architecture)
16. [Docker & Deployment Architecture](#16-docker--deployment-architecture)
17. [CI/CD & Verification Workflow](#17-cicd--verification-workflow)
18. [Environment, Secrets Management & Security Boundaries](#18-environment-secrets-management--security-boundaries)

---

## 1. System Context & External Actors

```mermaid
flowchart LR
    Visitor["Anonymous Visitor"]
    Researcher["Researcher / Admin User"]
    Google["Google OIDC Provider"]
    OpenAI["OpenAI Structured Output API"]
    Stripe["Stripe Test-Mode Checkout and Webhooks"]
    VercelCron["Vercel Cron Scheduler"]

    subgraph CV["CardioVanta Platform"]
        Web["Next.js 16 Frontend"]
        API["FastAPI Backend"]
        PG["PostgreSQL 16"]
        Mongo["MongoDB 7 Replica Set"]
        Redis["Redis 7"]
        Registry["cardiovanta_ml and Artifacts"]
    end

    Visitor -->|"Clinical form and feedback"| Web
    Researcher -->|"Workspace login and CSV upload"| Web
    Web -->|"REST and WS calls"| API
    Web -->|"Direct SSR Prisma read option"| PG
    API --> Registry
    API --> PG
    API --> Mongo
    API --> Redis
    API -->|"OIDC PKCE flow"| Google
    API -->|"Opt-in derived explanation"| OpenAI
    API -->|"Test checkout session"| Stripe
    Stripe -->|"HMAC signed webhook"| API
    VercelCron -->|"Daily 03:00 UTC GET"| API
```

CardioVanta serves three distinct user/operator interactions cleanly separated from clinical execution:
- **Public Clinical Inference & Feedback:** Visitors run predictions (`/assessment`) without accounts or secrets and optionally rate explanations (`/api/v1/feedback` in MongoDB).
- **Authenticated Research Workspace & Admin Governance:** Signed-in users (`viewer`, `researcher`, `admin`) manage accounts, import research metrics, and inspect evaluation tables stored in PostgreSQL and cached in Redis.
- **External SaaS / Infrastructure Integrations:** Google OIDC, OpenAI, Stripe test mode, and Vercel Cron are all disabled by default and gated behind reviewed configuration flags and fail-closed checks.

---

## 2. High-Level Component Architecture

```mermaid
flowchart TB
    subgraph ClientTier["Browser Client Tier"]
        Shell["SiteHeader, SiteFooter and ui primitives"]
        AssessmentUI["features/assessment: AssessmentForm, ResultsView, AIExplanation, ExplanationFeedback"]
        WorkspaceUI["Workspace, ImportLive, Support"]
        ResearchClient["DatabaseEvaluations and EvaluationsTable"]
    end

    subgraph NextRuntime["Next.js 16 Runtime"]
        StaticPages["SSG Pages: Home, Assessment, Model, Learn, Research, About, Privacy, Support"]
        SSRPages["Dynamic SSR Pages: ResearchEvaluationsPage, PlatformStatusPage"]
        ServerLibs["serverResearch.ts and prismaResearch.ts"]
        ApiProxy["NextConfig Rewrites or Vercel Edge Rewrites"]
    end

    subgraph FastAPITier["FastAPI Application"]
        MW["WorkspaceBodyLimit and MonitoringMiddleware"]
        Routers["Predict, Research, Feedback, AI, Accounts, OAuth, Imports, Realtime, Payments, Maintenance"]
        Sec["auth/security.py and ai/security.py"]
        SharedSvc["services/shared.py and services/imports.py"]
    end

    subgraph DataAndML["Inference and Persistence Backends"]
        MLPkg["cardiovanta_ml InferenceEngine and SHA-256 Manifest Verifier"]
        Postgres["PostgreSQL 16 Research and Accounts Schema"]
        MongoRS["MongoDB 7 Replica Set"]
        RedisStore["Redis 7 Lua Rate Limits and Research Cache"]
    end

    ClientTier --> StaticPages
    ClientTier --> SSRPages
    SSRPages --> ServerLibs
    ServerLibs -->|"RESEARCH_API_ORIGIN HTTP"| ApiProxy
    ServerLibs -->|"Direct DATABASE_URL via Prisma ORM"| Postgres
    ClientTier --> ApiProxy
    ApiProxy --> MW --> Routers
    Routers --> Sec
    Routers --> SharedSvc
    Routers --> MLPkg
    Routers --> Postgres
    Routers --> MongoRS
    SharedSvc --> RedisStore
```

---

## 3. Frontend Architecture

Built on Next.js 16 (`src/app/`), React 19 and plain CSS design tokens (`src/styles/tokens.css`, `base.css`, `components.css`, `shell.css`, `pages.css`, `workspace.css`). The V2 architecture is documented in `docs/v2/05-frontend-architecture.md`:
- **Rendering Strategy Distinction:**
  - **Statically Prerendered (SSG) at Build Time:** `/`, `/assessment`, `/model`, `/learn`, `/research`, `/research/workspace`, `/about`, `/privacy`, `/support`. `/research` mounts `DatabaseEvaluations.tsx` (`useEffect` + `AbortController`) to fetch `/api/v1/research/evaluations` client-side.
  - **Dynamic Server-Side Rendered (SSR) per Request:** `/research/evaluations` (`export const dynamic = "force-dynamic"`) executes `loadEvaluationsOnServer()` on every HTTP request via `RESEARCH_API_ORIGIN` (`cache: "no-store"`) or Prisma Client ORM (`loadEvaluationsWithPrisma()`), and `/platform-status` (`dynamic = "force-dynamic"`) checks backend health server-side on each request.
- **State & Lifecycle Management:**
  - `AssessmentForm` (`src/features/assessment/AssessmentForm.tsx`) coordinates a four-step form plus a review step with client validation (`src/lib/assessmentValidation.ts`), `withTimeout` deadlines, `AbortController` cleanup, and dual-model visualization tabs.
  - `Workspace.tsx` keeps JWT access tokens exclusively in module memory (`src/lib/workspace.ts`), using `HttpOnly` refresh cookies (`refreshAccount`) and `afterStatusUpdate` event-loop scheduling before multipart uploads.
  - `ImportLive.tsx` manages live batch tracking via `createImportStatusHandler` closures and WebSocket/polling `useEffect` cleanup.
- **Security Headers & Proxy (`next.config.ts`):** Sets `poweredByHeader: false`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, CDN headers on static assets, and optional Docker internal proxy rewrites when `API_PROXY_TARGET` is configured.

---

## 4. API Gateway & FastAPI Backend

All HTTP and WebSocket API routes are rooted at `/api/v1` in `backend/app/main.py`:
- **Edge Routing (Vercel):** `vercel.json` rewrites `/api/(.*)` to `/api/index.py`, which re-exports `app` from `backend/app/main.py` alongside packaged `{artifacts/**,src/**,backend/**,configs/**,cardiovanta_ml/**}` files.
- **Edge Routing (Docker Compose):** Next.js standalone server forwards `/api/:path*` to `http://backend:8000/api/:path*` (`API_PROXY_TARGET`), while Uvicorn serves `backend.app.main:app` with WebSocket support.
- **Request Flow:**

```mermaid
sequenceDiagram
    participant Browser as Next.js Client
    participant Gateway as Edge Router or Next Rewrite
    participant BodyLimit as WorkspaceBodyLimit Middleware
    participant Monitor as MonitoringMiddleware
    participant Endpoint as FastAPI Router Handler
    participant Handlers as FastAPI Exception Handlers

    Browser->>Gateway: Request to /api/v1/...
    Gateway->>BodyLimit: Forward ASGI Scope
    alt Body exceeds path limit before parse
        BodyLimit-->>Browser: 413 Request is too large
    else Within limit
        BodyLimit->>Monitor: Replay buffered chunks
        Monitor->>Endpoint: Assign request_id and execute route
        alt RequestValidationError
            Endpoint->>Handlers: validation_exception_handler
            Handlers-->>Browser: 422 sanitized detail without raw input
        else HTTPException or Containment Error
            Endpoint->>Handlers: http_exception_handler or predictions_unavailable_handler
            Handlers-->>Browser: Explicit status code without secret leakage
        else Success
            Endpoint-->>Browser: Semantic 200, 201, or 204 response
        end
    end
```

---

## 5. Backend Service & Middleware Layers

- **`WorkspaceBodyLimit` (`backend/app/api/body_limit.py`):** ASGI middleware inspecting `POST` and `PATCH` request bodies on `/api/v1/auth/`, `/api/v1/admin/`, `/api/v1/research/imports`, and `/api/v1/support/` prior to JSON parsing or disk spooling (`270,000 B` for imports; `65,536 B` for other protected routes), returning `413` early.
- **`MonitoringMiddleware` (`backend/app/api/middleware.py`):** Injects a UUID `request_id`, measures latency, and logs only safe structured metadata (`type(e).__name__`, `status_code`, `endpoint`) without logging clinical fields or secrets.
- **`CORSMiddleware` (`backend/app/main.py`):** Configured explicitly from `settings.CORS_ORIGINS`, exposing `X-Explanation-Token` so the browser reads the short-lived AI capability JWT cleanly.
- **Lazy Dependency Isolation:** `backend/app/db/postgres.py`, `backend/app/db/mongo.py`, `backend/app/services/shared.py`, `backend/app/ai/client.py`, `backend/app/api/endpoints/oauth.py`, and `backend/app/api/endpoints/payments.py` import optional third-party SDKs/drivers lazily so stateless inference starts cleanly with `api/requirements.txt` alone.

---

## 6. Authentication & Authorization Architecture

```mermaid
sequenceDiagram
    participant Client as Browser Memory State
    participant Accounts as Accounts / OAuth Router
    participant Redis as Redis Rate Limiter
    participant Auth as auth/security.py
    participant DB as PostgreSQL Accounts Tables
    participant Google as Google OIDC

    alt Email and Password Login or Registration
        Client->>Accounts: POST /api/v1/auth/login with Origin header
        Accounts->>Auth: require_auth() and check_origin()
        Accounts->>Redis: limit("auth", ip) and limit("account-login", email)
        Accounts->>Auth: Argon2id password_matches(password, hash or DUMMY_HASH)
        Accounts->>Auth: new_session(db, user, response)
        Auth->>DB: Insert RefreshSession token_hash
        Auth-->>Client: 200 JSON short-lived HS256 access_token and HttpOnly cv_refresh cookie
    else Google OpenID Connect Login
        Client->>Accounts: GET /api/v1/auth/google
        Accounts->>DB: Store hashed 5-min OAuthFlow with PKCE S256 state
        Accounts-->>Client: 302 Redirect to Google + cv_oauth cookie
        Client->>Google: Authenticate user
        Google-->>Accounts: GET /api/v1/auth/google/callback?code=...&state=...
        Accounts->>DB: DELETE ... RETURNING atomic OAuthFlow consumption
        Accounts->>Google: Exchange code_verifier and verify RS256 ID token + nonce
        Accounts->>Auth: new_session() creating viewer if new email
        Accounts-->>Client: 303 Redirect to /research/workspace with cv_refresh cookie
    end
```

- **Password Security (`backend/app/auth/security.py`):** Argon2id (`Type.ID`, `time_cost=3`, `memory_cost=65536`, `parallelism=2`) with per-user salts, transparent rehash-on-login, and constant-time dummy verification (`DUMMY_HASH`). Password changes increment `token_version` and revoke all active refresh sessions.
- **Access & Refresh Tokens:** Access JWTs (`HS256`, 60–900s, `sub`, `iss`, `aud`, `iat`, `nbf`, `exp`, `jti`, `ver`) remain strictly in JS memory. Refresh tokens are random `urlsafe(48)` secrets stored as SHA-256 digests in `refresh_sessions` inside `HttpOnly`, `SameSite=Strict`, `Secure` cookies (`path=/api/v1/auth`). Replay of a consumed refresh token revokes the entire user session family immediately (`401`).
- **RBAC (`require_roles`):** Authoritative roles (`viewer`, `researcher`, `admin`) live in `user_roles` in PostgreSQL rather than trusting unverified JWT claims.

---

## 7. PostgreSQL Architecture

PostgreSQL stores **non-patient relational metadata only**, split into two logical schemas initialized via ordered SQL migrations (`backend/app/db/migrate.py` tracked in `schema_migrations`):
1. **Research Schema (`001_research_schema.sql`, `002_research_seed.sql`):** `model_versions` (1:N `evaluations`), `cohorts` (1:N `evaluations`), `evaluations` (1:N `metrics`, cascading deletes on metrics), and composite unique keys preventing duplicate model evaluations.
   - Read-only queries run in `backend/app/db/research.py` (`EVALUATION_TABLE_SQL` INNER JOINs, `VERSION_COVERAGE_SQL` LEFT JOIN + GROUP BY + ARRAY_AGG, `UNEVALUATED_COHORTS_SQL` anti-join).
   - Server-side Next.js SSR can alternatively query these exact tables read-only via Prisma Client (`prisma/schema.prisma`, `src/lib/prismaResearch.ts`) without running Prisma migrations.
2. **Accounts & Operations Schema (`003_accounts_operations.sql`):** Normalized `users`, `roles`, `user_roles` M:N join table, `oauth_accounts`, `oauth_flows`, `refresh_sessions`, `upload_batches`, `support_payments`, `payment_events`, and `maintenance_runs`, managed through SQLAlchemy 2 (`backend/app/db/orm.py`).

```mermaid
erDiagram
    model_versions ||--o{ evaluations : has
    cohorts ||--o{ evaluations : evaluated_on
    evaluations ||--o{ metrics : records
    users ||--o{ user_roles : assigned
    roles ||--o{ user_roles : grants
    users ||--o{ oauth_accounts : links
    users ||--o{ refresh_sessions : holds
    users ||--o{ upload_batches : owns
    support_payments ||--o{ payment_events : logs
```

---

## 8. MongoDB Architecture

MongoDB 7 (replica set `rs0`) stores anonymous explanation feedback (`backend/app/db/mongo.py`, `backend/app/db/mongo_setup.py`, `backend/app/api/endpoints/feedback.py`):
- **Schema Validation:** Strict `$jsonSchema` validators (`validationLevel: "strict"`, `validationAction: "error"`, `additionalProperties: false`) block any unexpected or clinical field at the database engine boundary in both `explanation_feedback` and `feedback_events`.
- **Embedding vs. Referencing:** Fixed-size metadata (`metadata: {surface: "assessment", schema_version: 1}`) is **embedded** directly in `explanation_feedback`, whereas unbounded mutation history (`created`, `updated`, changed `fields[]`) is **referenced** by `feedback_id: ObjectId` in `feedback_events`.
- **Transactions, Indexes & Aggregation:**
  - `create_feedback` (`201`), `update_feedback` (`200`), and `delete_feedback` (`204`) wrap parent writes and `feedback_events` inserts/deletes in a single MongoDB replica-set transaction.
  - Compound indexes (`feedback_section_created`, `feedback_version_created`, `events_parent_created`) plus `feedback_section_1` enable index-only sort order without blocking in-memory sorts.
  - `GET /api/v1/feedback/summary` executes a server-side `$match` (optional) → `$group` → `$sort` aggregation pipeline.

---

## 9. Redis Architecture

Implemented in `backend/app/services/shared.py` and `backend/app/ai/security.py`:
- **Distributed Atomic Rate Limiting (`LIMIT_SCRIPT`):** Single Lua script atomically executes `INCR` and sets `EXPIRE` on new window keys (`cv:limit:<scope>:<sha256(identity)>`). Protects auth, password change, OAuth, imports, uploads, checkout, WebSockets, and AI endpoints. **Fails closed (`503`)** if Redis is unreachable so security controls cannot degrade open.
- **Public Research Cache (`CACHE_KEY = "cv:research:evaluations:v1"`):** Read-through cache (`cache_read`, `cache_write`, TTL `RESEARCH_CACHE_TTL` default `300s`) serving `/api/v1/research/evaluations` (`X-Cache: HIT` / `MISS`), invalidated by `invalidate_research()` after CSV imports. Degrades gracefully to direct SQL reads if Redis is down, never caching clinical inputs or tokens.
- **Shared AI Usage Quotas (`RESERVE_SCRIPT`, `COMPLETE_SCRIPT`):** When `REDIS_URL` is configured, AI attempt caps (max 3 per token, global daily and per-minute quotas) execute atomically via Redis Lua scripts sharing one cluster hash slot.

---

## 10. ML Inference & Model Registry

The decoupled Python package `cardiovanta_ml` encapsulates model contracts, cryptographic loading, and deterministic inference:
- **Zero-Trust Registry (`load_model`):** Resolves explicit `MODEL_ID` + `MODEL_VERSION` (`cardiovanta-lr13@1.1.1`) without "latest" fallbacks, prevents path traversal, validates `artifacts/model-1.1.1/checksums.sha256`, and refuses deserialization if any file digest mismatches.
- **Portable JSON Runtime (`portable_json`):** Version `1.1.1` exports calibrated logistic parameters and frozen development statistics as portable JSON, eliminating runtime dependencies on `scikit-learn`, `scipy`, or `pandas` in Vercel serverless bundles (`api/requirements.txt`).
- **Dual Explainability & Containment:** Computes calibrated $P(\text{disease present})$, additive linear log-odds contributions, closed-form linear SHAP-equivalent attributions relative to the 242-sample Cleveland baseline, and empirical development-range bounds, gated behind `configs/prediction_service.json`.

---

## 11. AI/LLM Integration

```mermaid
sequenceDiagram
    participant Predict as POST /api/v1/predict
    participant Client as AIExplanation UI
    participant AIAPI as POST /api/v1/ai/explanation
    participant Quota as Redis or SQLite Reservation
    participant OpenAI as OpenAI chat.completions.parse

    Predict-->>Client: JSON PredictResponse + header X-Explanation-Token JWT
    Client->>AIAPI: POST {token} after user disclosure click
    AIAPI->>AIAPI: Check !VERCEL and LLM_ENABLED and 8KiB limit
    AIAPI->>AIAPI: Verify HS256 JWT (iss, aud, exp<=300s, allowlisted factors)
    AIAPI->>Quota: Atomically reserve attempt (max 3, daily/min limits)
    AIAPI->>OpenAI: Fixed SYSTEM explanation-v1 + serialized JSON + ExplanationContent schema
    OpenAI-->>AIAPI: Parsed structured output
    AIAPI->>AIAPI: Verify finish_reason=stop, no refusal, exact feature/direction match
    AIAPI->>Quota: complete(token, succeeded=true or release on failure)
    AIAPI-->>Client: 200 ExplanationResponse (no clinical storage or logging)
```

- **Strict Boundaries:** Only derived probability, outcome identifier, and feature contribution directions leave the browser; no free-form prompts, tools, RAG embeddings, streaming SSE, or multi-step agent loops exist.
- **Serverless Safety Guard:** `client.available()` disables AI on Vercel (`os.getenv("VERCEL")`) unless explicitly replaced by shared durable quota storage and privacy sign-off.

---

## 12. Research Import & File-Upload Pipeline

```mermaid
flowchart LR
    Create["POST /research/imports creates UploadBatch status=ready"]
    Validate["POST /imports/id/file checks researcher role, Origin, 413 limit, lock row, status=validating"]
    Parse["parse_csv enforces <=256KiB, <=500 rows, allowlists, valid Decimal bounds"]
    Tx["PostgreSQL Transaction writes evaluations and metrics via write_rows"]
    Cache["invalidate_research clears Redis CACHE_KEY"]
    Done["Commit UploadBatch status=completed and row_count"]
    Fail["Rollback DB and mark UploadBatch status=failed"]

    Create --> Validate --> Parse
    Parse -->|"Valid"| Tx
    Parse -->|"422 / 413 / 409"| Fail
    Tx -->|"Success"| Done --> Cache
    Tx -->|"Conflict / DB Error"| Fail
```

- Every CSV column must match the exact 8-column research template (`model_id`, `model_version`, `cohort_code`, `evaluation_method`, `evaluation_date`, `source`, `metric_name`, `metric_value`); free text and patient columns are rejected (`422`).

---

## 13. Payment & External Integrations

Optional Stripe integration (`backend/app/api/endpoints/payments.py`, `src/components/research/Support.tsx`):
- Strictly locked to Stripe test mode (`settings.STRIPE_SECRET_KEY.startswith("sk_test_")`, `event["livemode"] is False`).
- `POST /api/v1/support/checkout` enforces `Origin`, Redis rate limits, amount allowlist (`500`, `1000`, `2500` cents), UUID `request_key` idempotency against `support_payments`, and Stripe `idempotency_key="cv-support-{key}"`.
- Redirect return URLs (`/support?checkout=returned`) are explicitly advisory only; `SupportPayment.status` transitions to `"paid"` or `"failed"` strictly inside verified HMAC `POST /api/v1/support/webhook` events recorded idempotently in `payment_events`.

---

## 14. WebSocket & HTTP Polling Architecture

- **ASGI Host / Docker Compose Profile:** `backend/app/api/endpoints/realtime.py` exposes `WS /api/v1/research/imports/{batch_id}/live`. Handshake checks `REALTIME_ENABLED` (`1008`) and exact `Origin` before `accept()`, authenticates first-frame `{"token": "<JWT>"}` (preventing tokens in URLs/logs), enforces Redis rate limit and batch ownership, and streams PostgreSQL `UploadBatch` state snapshots plus periodic heartbeats.
- **Vercel Serverless Runtime Fallback:** Because Vercel Functions are stateless and cannot hold persistent WebSocket servers, `ImportLive.tsx` detects `1008` refusal or `SOCKET_ATTEMPTS = 3` connection failures and transitions automatically via module flag `socketsUnavailable` to authenticated HTTP snapshot polling (`GET /api/v1/research/imports/{batch_id}` every `POLL_MS = 3000ms` with exponential error backoff up to `15s` and `useEffect` cleanup).

---

## 15. Scheduled Job Architecture

- **`vercel.json` Cron Schedule:** Triggers `GET /api/v1/maintenance/daily` daily at `03:00 UTC` (`"0 3 * * *"`).
- **Authorization & Idempotency (`backend/app/api/endpoints/maintenance.py`):** Requires `CRON_SECRET` ($\ge 32$ chars, failing `503` if unset) verified via constant-time `hmac.compare_digest` (`401` otherwise). On PostgreSQL, `pg_advisory_xact_lock(530051)` serializes overlapping deliveries and `MaintenanceRun` (`run_date` PK) guarantees one cleanup per UTC date (`status: "completed"` then `"already_completed"`).
- **GitHub Actions Audit Schedule (`.github/workflows/scheduled-dependency-audit.yml`):** Weekly read-only cron (`"23 8 * * 1"`, Mondays `08:23 UTC`) + `workflow_dispatch`.
- **Verification Boundary:** Scheduled route auth and 6-thread concurrent PostgreSQL advisory-lock idempotency are verified in CI; a live hosted Vercel Cron execution requires production deployment with `CRON_SECRET` set and has not been observed externally.

---

## 16. Docker & Deployment Architecture

```mermaid
flowchart TB
    subgraph VercelDeploy["Production Profile: Vercel Serverless"]
        VEdge["Vercel CDN + Edge Rewrites (/api/* -> api/index.py)"]
        VNext["Next.js 16 SSR/SSG Runtime (Node 24)"]
        VPy["Vercel Python 3.12 Serverless ASGI (api/requirements.txt)"]
        VCron["Vercel Cron (0 3 * * *)"]
        VPoll["Polling Fallback when WS unsupported"]
        VCron --> VPy
        VEdge --> VNext
        VEdge --> VPy
        VNext -.->|"ImportLive auto-fallback"| VPoll
    end

    subgraph DockerDeploy["Full-Stack ASGI Profile: Docker Compose (docker-compose.yml)"]
        DFront["frontend (Dockerfile: Node 24 standalone, uid node, :3000)"]
        DBack["backend (backend/Dockerfile: Uvicorn ASGI, uid cardio, :8000)"]
        DMig["migrate (one-shot backend.app.db.setup)"]
        DPG["postgres:16 + healthcheck"]
        DMongo["mongo:7 rs0 + mongo-init replica setup"]
        DRedis["redis:7-alpine AOF + healthcheck"]
        DFront -->|"API_PROXY_TARGET + SSR RESEARCH_API_ORIGIN"| DBack
        DFront -.->|"Live WS /api/v1/research/imports/*/live"| DBack
        DMig --> DPG
        DMig --> DMongo
        DBack --> DPG
        DBack --> DMongo
        DBack --> DRedis
    end
```

---

## 17. CI/CD & Verification Workflow

Five automated workflows in `.github/workflows/`:
1. **`verify.yml` (`CI Verification`):**
   - `verify-backend` (`Backend, ML package & contracts (production Python)`): Sparse checkout enforcing data quarantine, PostgreSQL 16 + Redis 7 + MongoDB 7 `rs0` containers, `verify_kalvium_evidence.py`, `test_classification.py --check`, `generate.py --check`, `pip-audit`, and `pytest` across all `ci_safe` tests.
   - `quarantined-research-tests`: Python 3.11 research stack under quarantine guard.
   - `verify-frontend`: PostgreSQL 16 service container, Prisma Client generation, `tsc --noEmit`, Jest (`--runInBand` including real Postgres Prisma integration), `npm run build`, and `npm audit --audit-level=low`.
   - `deploy` & `verify-production`: Pinned Vercel CLI prebuilt deployment on pushes to `main` (skipped on PRs).
2. **`docker-backend.yml` / `workspace-containers.yml`:** Build Dockerfiles, verify container `HEALTHCHECK`, bring up Docker Compose, apply SQL & Mongo setup, verify `/research`, SSR `/research/evaluations`, authenticated RBAC + upload + real WS status frames, and check `X-Forwarded-For` proxy safety.
3. **`vercel-linux-build.yml` & `scheduled-dependency-audit.yml`:** Clean Linux Vercel bundle validation and weekly dependency CVE checks.

---

## 18. Environment, Secrets Management & Security Boundaries

- **`backend/app/core/config.py`:** `Settings(BaseSettings)` separates non-secret config (`MODEL_ID`, `MODEL_VERSION`, `JWT_ISSUER`, `APP_ORIGIN`, `RESEARCH_CACHE_TTL`, etc.) from `SECRET_SETTINGS` (`DATABASE_URL`, `MONGODB_URI`, `OPENAI_API_KEY`, `AI_SIGNING_KEY`, `REDIS_URL`, `JWT_SIGNING_KEY`, `GOOGLE_CLIENT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CRON_SECRET`), all typed `Optional[SecretStr] = None`.
- **Fail-Safe Guardrails:** Blank strings coerce to `None`; `__repr__`/`__str__` mask secrets (`**********`); production mode (`ENVIRONMENT != "development"`) forbids insecure auth cookies (`COOKIE_SECURE=True`, HTTPS `APP_ORIGIN`); no secrets are prefixed `NEXT_PUBLIC_`.
