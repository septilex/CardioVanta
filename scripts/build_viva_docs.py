"""Render the requested viva matrix/guide from auditable evidence, without inventing deployment proof."""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "docs/viva"
records = json.loads((DEST / "concepts.json").read_text(encoding="utf-8"))
evidence = {}


FULL = "FULL"                        # Fully implemented and tested
PARTIAL = "PARTIAL"                  # Partially implemented
DEPLOY = "DEPLOY_PENDING"            # Implemented and tested; deployment verification pending
CREDENTIALS = "NEEDS_CREDENTIALS"    # Implemented and tested with mocks; live proof requires external credentials
MISSING = "NOT_IMPLEMENTED"          # Not implemented
LABELS = {FULL: "Fully implemented and tested", PARTIAL: "Partially implemented",
          DEPLOY: "Implemented; deployment verification pending",
          CREDENTIALS: "Implemented; requires external credentials for live proof", MISSING: "Not implemented"}


def proof(n, source, symbol, tests, meaning, demo, configuration="None", pending="", status=None):
    """`pending` is the verification note. Any note needs an explicitly chosen status, so an outstanding gap can never
    default to FULL; FULL with a note records how the concept was verified."""
    if pending and status is None:
        raise ValueError(f"concept {n}: a verification note needs an explicit status")
    evidence[n] = dict(source=source, symbol=symbol, tests=tests, meaning=meaning, demo=demo,
                       configuration=configuration, pending=pending, final=status or FULL)


SEC = "backend/tests/test_workspace_security.py"
FLOW = "backend/tests/test_workspace_workflows.py"
SERVICES = "backend/tests/test_workspace_services.py"
SQL = "backend/tests/test_research_db.py"
AUTH = "AUTH_ENABLED, DATABASE_URL, REDIS_URL, JWT_SIGNING_KEY; SQL migration 003; HTTPS APP_ORIGIN and secure cookies in production"
PG = "DATABASE_URL and migrations 001–003; TEST_DATABASE_URL for verification"
MONGO = "MONGODB_URI to a replica set; python -m backend.app.db.mongo_setup; TEST_MONGODB_URI for verification"
REAL = ("Verified 2026-11-28 against real disposable PostgreSQL 16.6, MongoDB 7.0.14 (replica set) and Redis "
        "5.0.14; CI runs the same tests against service containers.")

proof(1, "backend/app/ai/client.py", "available, provider_parse, explain", "backend/tests/test_ai_explanation.py; "+SEC+"; "+SERVICES,
      "An LLM API consumes derived model output to produce an optional educational explanation. Provider calls are bounded, structured and store=False.",
      "Run the mocked provider success, timeout and invalid-output tests; configure Redis and OpenAI, request a prediction token, then request its explanation. Replaying a completed token returns 429.",
      "LLM_ENABLED=true, OPENAI_API_KEY, OPENAI_MODEL, AI_SIGNING_KEY, REDIS_URL",
      "Shared Redis reservation verified against real Redis (one of 12 concurrent reservations wins). The OpenAI provider itself is mocked; a live call needs the owner's API key.", CREDENTIALS)
proof(2, "backend/app/ai/prompts/explanation_v2.py", "SYSTEM, VERSION", "backend/tests/test_ai_explanation.py",
      "Prompt engineering constrains tone, scope and trust boundaries so generated explanations do not become clinical advice.",
      "Open SYSTEM alongside provider_parse; inspect the separate system/user messages and the tests for invalid provider responses. Explain why user content cannot replace the system instructions.")
proof(3, "backend/app/ai/schemas.py", "ExplanationContent, ExplanationResponse", "backend/tests/test_ai_explanation.py",
      "Structured outputs validate provider responses against explicit Pydantic fields and contribution directions before display.",
      "Run the valid-response and malformed/direction-mismatch tests; only schema-valid content reaches the browser.")
proof(4, "backend/app/api/body_limit.py", "WorkspaceBodyLimit; PredictRequest in backend/app/schemas/predict.py; feedback._object_id", "backend/tests/test_injection_defenses.py; __tests__/outputEncoding.test.tsx; backend/tests/test_stage6_security.py; "+FLOW,
      "Input validation rejects unknown fields, malformed values and oversized bodies. Parameterized database operations prevent input from becoming SQL syntax.",
      "Send a prediction with an extra field and an import with patient_name: expect 422. Send a workspace body over its limit: expect 413 and no parsing/storage.")
proof(5, "backend/app/auth/security.py", "issue_access, verify_access, new_session", SEC,
      "JWTs are signed short-lived bearer credentials. The server verifies algorithm, signature, issuer, audience, expiry, not-before and UUID identifiers; refresh credentials rotate as stored hashes.",
      "Register and call /auth/me. Run altered-signature/claims tests and reuse a consumed refresh token: 401, with session revocation. Specialized explanation tokens remain separate.", AUTH)
proof(6, "backend/app/api/endpoints/oauth.py", "start, callback, resolve_account", "backend/tests/test_workspace_oauth.py",
      "OAuth/OIDC delegates identity verification to Google. Authlib checks state, S256 PKCE and signed ID-token claims; existing email accounts require authenticated linking.",
      "Run the mocked Google flow with real RSA/nonce validation. Wrong state, nonce, issuer, audience, expiry or signature redirects to a safe failure state; a valid fixture creates a viewer.", AUTH+"; GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and registered /api/v1/auth/google/callback",
      "State, PKCE, nonce and ID-token checks are tested with real RSA-signed fixtures; no live Google sign-in has been performed (needs the owner's OAuth client).", CREDENTIALS)
proof(7, "backend/app/auth/security.py", "password_hash, password_matches, revoke", SEC,
      "Argon2id is a memory-hard password hash with per-password salts; plaintext passwords are never stored. A password change invalidates existing sessions.",
      "Register, inspect the stored $argon2id$ prefix in a throwaway DB, verify correct/incorrect passwords, then change the password and demonstrate old JWT rejection.", AUTH)
proof(8, "backend/app/services/shared.py", "LIMIT_SCRIPT, limit, anonymous_id; AI RESERVE_SCRIPT", SEC+"; "+SERVICES,
      "Atomic shared counters enforce limits across processes; Redis TTL bounds each window. Authentication, password changes, imports, checkout, WebSocket connections and AI calls use shared controls.",
      "Run concurrent attempts: only the configured allowance succeeds, others get 429 with Retry-After. Disconnect Redis: protected work fails closed with 503.", "REDIS_URL; TEST_REDIS_URL must use dedicated DB 15; CLIENT_IP_HEADER=x-real-ip on Vercel only",
      REAL+" Exactly 7 of 40 concurrent attempts succeed. A spoofed X-Forwarded-For through the Compose Next.js proxy was shown to pass through unchanged, so CLIENT_IP_HEADER stays unset there.", FULL)
proof(9, "backend/app/auth/security.py", "current_user, require_roles", SEC+"; "+FLOW,
      "RBAC checks authoritative database roles at the backend. Viewer reads, researcher imports/reviews feedback, and admin manages account roles.",
      "Call an import route anonymously (401), as viewer (403), then as researcher (allowed). A researcher cannot list admin users; a signed fabricated role claim cannot grant access.", AUTH)
proof(10, "vercel.json", "rewrites, functions; api/index.py app export", "backend/tests/test_r3_deployment.py; backend/tests/test_portable_model.py",
      "A serverless ASGI entry point serves FastAPI while packaging the immutable portable model and runtime dependencies.",
      "Inspect /api rewrites in vercel.json and api/index.py, run deployment configuration and minimal-runtime tests, then GET /api/v1/health locally: status ok. No new Vercel deployment was performed.", "Vercel project settings for deployment")
proof(11, "backend/app/api/endpoints/imports.py", "upload; parse_csv and write_rows in services/imports.py", FLOW+"; "+SERVICES+"; __tests__/workspace.test.tsx",
      "File handling bounds multipart input, validates every CSV row, and imports only research evaluation metadata inside one transaction.",
      "Sign in as researcher, create an import, submit the header template with approved metadata. Valid rows commit; unknown columns, invalid UTF-8, unsafe filenames and duplicate metrics fail without partial writes.", AUTH+"; existing model/cohort records", REAL+" End to end through the standalone Next.js proxy: upload 200, two rows committed.", FULL)
proof(12, "backend/app/main.py", "validation_exception_handler, http_exception_handler, predictions_unavailable_handler", FLOW+"; backend/tests/test_stage6_security.py",
      "HTTP status codes communicate success, validation failure, missing identity, denied access, conflicts, rate limits and unavailable services consistently.",
      "Show 201 registration/import creation, 204 logout, 401 invalid JWT, 403 viewer import, 409 duplicate, 413 body cap, 422 invalid input, 429 quota and 503 unavailable integration.")
proof(13, "backend/app/api/middleware.py", "MonitoringMiddleware; WorkspaceBodyLimit", "tests/test_monitoring.py; "+FLOW,
      "Middleware wraps requests for cross-cutting behavior such as request IDs, monitoring and pre-parser body limits.",
      "Inspect middleware registration, request ID tests and the oversized auth request test. Bodies exceeding the cap are rejected before endpoint processing.")
proof(14, "backend/app/schemas/predict.py", "PredictRequest, PredictResponse; cardiovanta_ml.InferenceEngine", "backend/tests/test_stage3.py; backend/tests/test_r1_feature_contract.py",
      "Problem modeling expresses a fixed 13-feature research prediction contract with explicit outcome and threshold semantics.",
      "Submit a synthetic complete profile and inspect probability, feature directions and threshold_status. Missing inputs are rejected; the model artifacts are unchanged.")
proof(15, "backend/app/schemas/predict.py", "PredictRequest; Credentials, PasswordChange and Checkout models", "backend/tests/test_stage2.py; "+FLOW,
      "Request schemas enforce types, required fields, ranges and forbidden extras before business logic runs.",
      "Run missing/extra/binary/categorical feature tests and the upload column tests; invalid requests return sanitized 422 responses.")
proof(16, "backend/app/api/endpoints/accounts.py", "register, login, me; imports create_batch/batch_status/upload", FLOW+"; "+SEC,
      "REST endpoints represent resources and use HTTP methods for creation, retrieval, updates and deletion.",
      "Trace POST /research/imports to an ID, GET that ID, then POST its file. Compare the feedback POST/GET/PATCH/DELETE routes.")
proof(17, "backend/app/main.py", "validation_exception_handler, http_exception_handler; db.orm.session", "backend/tests/test_stage6_security.py; backend/tests/test_secrets_config.py; "+FLOW,
      "Server error handling maps failures to safe responses and rolls back incomplete work without exposing secrets or raw clinical input.",
      "Run provider/storage failure tests and sanitized validation logging tests. Verify no connection string or provider payload is returned.")
proof(18, "backend/app/main.py", "router composition; src/lib/workspace.ts workspaceRequest", "backend/tests/test_portable_model.py; __tests__/workspace.test.tsx",
      "System design separates browser interaction, API authorization, transactional metadata storage, optional shared infrastructure and immutable model inference.",
      "Follow one import from Workspace through JWT/RBAC to SQL, then its durable status to ImportLive. Explain why prediction serving still starts without database/provider secrets.", "See HLD.md and SETUP_AND_VERIFICATION.md for optional services")
proof(19, ".github/workflows/verify.yml", "verify-backend, quarantined-research-tests, verify-frontend", "backend/tests/test_r3_deployment.py; "+SEC+"; "+FLOW+"; "+SERVICES,
      "Automated API tests exercise contracts and failure cases; CI provisions real PostgreSQL, a Mongo replica set and Redis for integration tests.",
      "Run the classified safe pytest suite and Jest. Show local skips explicitly and the CI rules that fail rather than skip when service URLs are unset.", "Real-service suites verified locally (see 37-49); this branch's CI run happens when it is pushed")
proof(20, "docker-compose.yml", "frontend/backend/postgres/mongo/redis/migrate services", ".github/workflows/workspace-containers.yml",
      "Containers package reproducible application runtimes; Compose supplies health-checked dependencies and persistent local volumes. App processes run as non-root users.",
      "Run scripts/workspace_setup.py, docker compose --env-file .env.docker config --quiet, then up --build --wait. Verify both health endpoints and import WebSocket behavior.", "Docker Engine and Compose",
      "Verified in CI on PR #9 (Workspace container verification, run 46130345355): backend, migrate and frontend images built; PostgreSQL, Mongo replica set, Redis, migrations, backend and frontend all reached healthy; /research HTML, /api/v1/health and the proxied /api/v1/auth/status returned successfully.", FULL)
proof(21, "backend/app/core/config.py", "Settings, SECRET_SETTINGS, require_secret", "backend/tests/test_secrets_config.py",
      "Environment configuration separates code from credentials; SecretStr masks values and integrations default to disabled.",
      "Run python -m backend.app.core.config: only presence is reported. Verify .env files are ignored and .env.example contains empty secret values.")
proof(22, "src/lib/api.ts", "prediction API helpers; workspaceRequest in src/lib/workspace.ts", "__tests__/encoding-and-coldstart.test.tsx; __tests__/workspace.test.tsx",
      "Async fetching lets the UI await remote results while displaying loading and error states.",
      "Submit a synthetic assessment or research import and inspect the network request plus pending, success and failure UI.")
proof(23, "src/components/shell/SiteHeader.tsx", "SiteHeader, NAV_ITEMS", "__tests__/navigation.test.tsx",
      "Client-side routing changes App Router pages through Next links while preserving the shared shell.",
      "Navigate Research → Workspace → Research or Heart Analysis; inspect active navigation and keyboard-accessible links.")
proof(24, "src/components/research/Workspace.tsx", "Workspace controlled email/password fields", "__tests__/workspace.test.tsx; __tests__/interactions.test.tsx",
      "Controlled inputs keep displayed form values synchronized with React state so validation and submission use the same data.",
      "Type an email and password; show onChange updating state and the exact submitted JSON in the component test.")
proof(25, "src/lib/assessmentValidation.ts", "validateField, validateFields, firstInvalid; assessment page goNext/handleSubmit; Workspace.tsx forms", "__tests__/formValidation.test.tsx; __tests__/workspace.test.tsx; __tests__/contract.test.ts",
      "Client validation gives early feedback; backend schemas remain authoritative against bypassed browser controls. The assessment form validates each step on Continue and every step on submit with rules from the generated clinical contract, with inline, announced errors.",
      "Create-account inputs require an email and at least 12 password characters; oversized CSV is rejected before import creation. Repeat invalid input directly against the API.")
proof(26, "next.config.ts", "standalone build and response headers", "backend/tests/test_r3_deployment.py; npm run build",
      "A production frontend build produces deployable server HTML, client bundles and static assets for Vercel or the container runtime.",
      "Run npm run build; show the static routes and the dynamic /research/evaluations route. The live Vercel deployment serves main; this branch was built locally, not deployed.", "Vercel project or Docker runtime for publication")
proof(27, "src/lib/workspace.ts", "workspaceRequest, refreshAccount", "__tests__/workspace.test.tsx; __tests__/async.test.ts",
      "async/await expresses nonblocking request sequencing with ordinary try/catch handling.",
      "Walk through awaiting batch creation, a scheduling turn and multipart upload; a rejection reaches the visible error message.")
proof(28, "src/components/research/ImportLive.tsx", "useEffect reconnect, polling and cleanup closures", "__tests__/import-live.test.tsx; __tests__/useEffectBehaviour.test.tsx",
      "Closures retain lexical state such as the current batch, reconnect delay and stopped flag across callbacks.",
      "Inspect reconnect and the cleanup callback; unmounting closes the captured socket and clears captured timers, proven by the test.")
proof(29, "src/lib/workspace.ts", "afterStatusUpdate", "__tests__/event-loop.test.ts",
      "JavaScript runs synchronous work first, Promise microtasks next, then timer tasks. The importer uses this boundary before starting its file request.",
      "Run the real-timer Node test: sync, caller, microtask, timer. React can flush its status update before the timer continuation; a timer turn alone does not guarantee a browser paint.")
proof(30, "src/lib/clinicalFormat.ts", "NO_ESTIMATE, describeEstimate", "__tests__/clinicalFormat.test.ts",
      "Function declarations are initialized before module execution; lexical bindings still have a temporal dead zone.",
      "Open NO_ESTIMATE calling describeEstimate before its declaration; run the declaration-vs-const hoisting tests and inspect fallback display text.")
proof(31, "src/lib/async.ts", "delay, withTimeout", "__tests__/async.test.ts",
      "Callbacks provide scheduled continuations; Promises model eventual completion and compose through race/await.",
      "Follow delay wrapping a timer callback in a Promise, then withTimeout racing the request and clearing its losing timer. Run success, timeout and abort tests.")
proof(32, "src/components/research/Workspace.tsx", "loading, busy, error and notice states", "__tests__/workspace.test.tsx; __tests__/encoding-and-coldstart.test.tsx",
      "Loading and error states explain what is happening and how to recover from unavailable services or failed requests.",
      "Show account initialization, disabled configuration, incorrect-password error, pending import and a retryable checkout error.")
proof(33, "src/components/ui/index.tsx", "PageHeader and Container composing Workspace, Support and ImportLive", "__tests__/workspace.test.tsx; __tests__/page.test.tsx",
      "Component composition reuses the navigation/layout frame while isolating interactive account, import and support behavior.",
      "Open the server page composing PageHeader with Workspace, then inspect ImportLive as a child receiving batch state and an update callback.")
proof(34, "src/styles/workspace.css", "workspace-page, workspace-form, mobile media query", "__tests__/workspace.test.tsx; scripts/verify_layout.cjs; scripts/verify_workspace_ui.cjs",
      "Responsive layout adapts spacing, wrapping and form controls to screen size while preserving keyboard focus and readable content.",
      "Inspect desktop 1440px and mobile 390px screenshots; verify no horizontal overflow and usable input labels. Authenticated screenshots use explicitly synthetic browser fixtures.")
proof(35, "src/components/research/ImportLive.tsx", "useEffect socket lifecycle", "__tests__/import-live.test.tsx; __tests__/useEffectBehaviour.test.tsx",
      "Effects synchronize component lifetimes with external subscriptions and clean up sockets/timers on dependency changes or unmount.",
      "Run the socket cleanup and polling tests; navigate away during an import and verify the connection and every timer are cleared.")
proof(36, "src/components/research/Workspace.tsx", "Workspace useState values", "__tests__/workspace.test.tsx; __tests__/interactions.test.tsx",
      "useState holds changing account, form and import state, triggering render updates through setters.",
      "Toggle sign-in/create-account, edit fields, select a file and display persisted import completion; each update comes from explicit state.")
proof(37, "backend/app/api/endpoints/feedback.py", "feedback_summary", "backend/tests/test_feedback_crud.py",
      "Mongo aggregation groups feedback by section and calculates total/helpful counts without transferring every document to Python.",
      "Create synthetic helpful/unhelpful feedback and GET /feedback/summary; inspect $group, $sum, $cond and $sort.", MONGO, REAL, FULL)
proof(38, "backend/app/api/endpoints/feedback.py", "create_feedback, read_feedback, update_feedback, delete_feedback", "backend/tests/test_feedback_crud.py; "+SERVICES,
      "Mongo CRUD persists anonymous votes and allows their owner to update or withdraw them using a one-time returned edit credential.",
      "Create (201), read (200), update with X-Edit-Token (200), delete (204), then read (404). Incorrect tokens cannot modify the record.", MONGO, REAL, FULL)
proof(39, "backend/app/db/mongo_setup.py", "FEEDBACK_SCHEMA.metadata, EVENTS; feedback transaction writes", SERVICES+"; backend/tests/test_feedback_crud.py",
      "Small bounded metadata is embedded for frequent reads; potentially growing audit events reference the parent ObjectId in another collection.",
      "Inspect metadata embedded in a feedback document and two referenced create/update events. Delete the parent: a Mongo transaction deletes its events too.", MONGO, REAL, FULL)
proof(40, "backend/app/db/mongo_setup.py", "setup; research_feedback and research_feedback_events", SERVICES,
      "Compound Mongo indexes support equality filters followed by creation-date ordering, and parent-filtered event history.",
      "Inspect section/date, model-version/date and parent/date indexes; run the explain-plan test. Without any hint, MongoDB's planner chooses the section/date IXSCAN and needs no SORT stage.", MONGO, REAL, FULL)
proof(41, "backend/app/db/mongo_setup.py", "FEEDBACK_SCHEMA, EVENT_SCHEMA, setup", SERVICES,
      "Database-level JSON Schema enforces types and allowed fields even when a writer bypasses FastAPI. The migration backfills safe metadata and refuses existing invalid documents.",
      "Run setup twice; insert an invalid section or clinical_input directly with PyMongo and observe WriteError. Valid feedback remains accepted.", MONGO, REAL, FULL)
proof(42, "backend/app/db/research.py", "VERSION_COVERAGE_SQL, UNEVALUATED_COHORTS_SQL", SQL,
      "SQL filtering, ordering and grouping turn research records into stable evaluation tables, coverage counts and missing-evaluation lists.",
      "Run the three queries after migrations; explain WHERE IS NULL, ORDER BY and GROUP BY. Model versions without evaluations remain visible.", PG, REAL, FULL)
proof(43, "backend/app/db/sql/001_research_schema.sql", "evaluations_model_version_idx, evaluations_cohort_idx; migration 003 session indexes", SQL+"; "+SERVICES,
      "Indexes accelerate actual join/filter and cleanup access paths while uniqueness indexes prevent duplicate identities and metrics.",
      "Run test_real_postgres_planner_uses_the_declared_indexes: with 20,000 synthetic sessions and batches, PostgreSQL's planner chooses refresh_sessions_expiry_idx for clean-up and upload_batches_owner_idx (no Sort node) for a user's recent imports.", PG, REAL, FULL)
proof(44, "backend/app/db/sql/001_research_schema.sql", "model_versions, cohorts, evaluations, metrics; 003: users, roles, user_roles, oauth_accounts, refresh_sessions", SQL+"; "+SERVICES,
      "Normalization separates users, roles, identities and sessions so repeated facts are not copied into unrelated rows.",
      "Trace a user through its role and OAuth mapping, and an evaluation through model/cohort/metrics. Explain why a role change does not rewrite every session.", PG, REAL, FULL)
proof(45, "prisma/schema.prisma", "ModelVersion, Cohort, Evaluation, Metric; PrismaClient in src/lib/prisma.ts and loadEvaluationsWithPrisma in src/lib/prismaResearch.ts; SQLAlchemy ORM in backend/app/db/orm.py", "__tests__/prisma-research.test.ts; __tests__/prisma-postgres.integration.test.ts; "+SEC+"; "+SERVICES,
      "Prisma Client ORM maps PostgreSQL research evaluation tables and relationships for server-only Next.js queries, while SQLAlchemy 2 handles FastAPI account and operational persistence.",
      "Inspect prisma/schema.prisma, src/lib/prisma.ts and src/lib/prismaResearch.ts querying Metric -> Evaluation -> ModelVersion/Cohort and Cohort -> Evaluation relationships; run the Jest Prisma suite and real PostgreSQL integration test alongside SQLAlchemy tests.", "DATABASE_URL and SQL migrations 001–003; TEST_DATABASE_URL for verification", REAL+" Both Prisma Client queries against PostgreSQL 16 and SQLAlchemy ORM operations are verified.", FULL)
proof(46, "backend/app/db/sql/003_accounts_operations.sql", "PRIMARY KEY, REFERENCES, UNIQUE, ON DELETE constraints", SQL+"; "+SERVICES,
      "Relational keys give rows stable identity, connect related entities and prevent orphaned or duplicate records.",
      "Run migration/FK tests and attempt an orphan metric or role mapping in a transaction: PostgreSQL rejects it.", PG, REAL, FULL)
proof(47, "backend/app/db/research.py", "EVALUATION_TABLE_SQL, VERSION_COVERAGE_SQL, UNEVALUATED_COHORTS_SQL", SQL,
      "INNER JOIN returns complete metric provenance; LEFT JOIN preserves models with no evaluations; an anti-join identifies unevaluated cohorts.",
      "Run each query and point out the seeded zero-evaluation model and unevaluated cohorts. Compare why INNER JOIN would hide those gaps.", PG, REAL, FULL)
proof(48, "backend/app/db/migrate.py", "apply_migrations (test_failed_migration_rolls_back_completely_and_is_not_recorded); imports.upload and services.imports.write_rows", SQL+"; "+SERVICES,
      "Transactions make migrations and multi-row imports atomic: either all intended writes commit or none survive.",
      "Run migrations twice, then import a file whose second metric duplicates an existing one. The first new metric must also roll back.", PG, REAL, FULL)
proof(49, "backend/app/services/shared.py", "cache_read, cache_write, invalidate_research", SEC+"; "+SERVICES,
      "Read-through Redis caching avoids repeated public research SQL queries; TTL bounds staleness and successful imports invalidate the cache. No individual predictions are cached.",
      "GET research evaluations twice (MISS then HIT), import a metric (invalidation), and test expiration. Redis outage falls back to SQL for public reads, while security limits fail closed.", "REDIS_URL, RESEARCH_CACHE_TTL; DATABASE_URL", REAL+" End to end: MISS, HIT, import, MISS with the new rows visible.", FULL)
proof(50, "backend/app/api/endpoints/payments.py", "checkout, webhook, record_event", FLOW,
      "Stripe Checkout handles payment details externally. Only signed test-mode webhook events can mark a support record paid; duplicate event IDs are idempotent.",
      "Run synthetic signed-webhook tests, invalid signatures, repeated delivery and provider failure. With owner test credentials, complete Checkout and verify the Stripe event and PostgreSQL paid record.", "PAYMENTS_ENABLED=true, sk_test_ STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, DATABASE_URL, REDIS_URL", "Mocked Stripe/signature tests pass; no real Stripe test event was processed and no payment is claimed.", CREDENTIALS)
proof(51, "backend/app/api/endpoints/maintenance.py", "authorize, maintain, daily; vercel.json crons", FLOW+"; "+SERVICES,
      "A protected daily cron removes expired authentication state, marks abandoned import attempts failed and records one idempotent maintenance result per UTC date.",
      "Call without the cron bearer secret (401), call with it (completed), and repeat (already_completed). Inspect retained research/feedback and removed expired sessions.", "CRON_SECRET of at least 32 characters, DATABASE_URL; Vercel production cron at 03:00 UTC / 08:30 Asia/Kolkata", "PostgreSQL advisory-lock integration verified: six overlapping invocations on real PostgreSQL produce exactly one run. A scheduled invocation by Vercel has not been observed (requires a deployment with CRON_SECRET).", DEPLOY)
proof(52, "src/app/research/evaluations/page.tsx", "ResearchEvaluationsPage (dynamic = force-dynamic); lib/serverResearch.ts loadEvaluationsOnServer; lib/prismaResearch.ts loadEvaluationsWithPrisma; EvaluationsTable", "__tests__/ssr-evaluations.test.tsx; __tests__/prisma-postgres.integration.test.ts; npm run build",
      "Server-side rendering produces HTML on the server for each request. /research/evaluations reads the live research database (through RESEARCH_API_ORIGIN with cache: no-store or directly via Prisma Client ORM) and sends a finished table, so it works without JavaScript and shows an import immediately. /research, by contrast, is prerendered once at build time (SSG) and fetches the same table in the browser.",
      "npm run build marks /research/evaluations as dynamic and writes no HTML for it. Start the server with RESEARCH_API_ORIGIN or DATABASE_URL, then request the page twice: two different server timestamps and the database rows in the raw HTML.",
      "RESEARCH_API_ORIGIN or server-only DATABASE_URL (never NEXT_PUBLIC_)")
proof(53, "backend/app/api/endpoints/realtime.py", "live, snapshot; src/components/research/ImportLive.tsx (socket + polling fallback)", FLOW+"; __tests__/import-live.test.tsx; scripts/verify_workspace_deployment.py",
      "An authenticated WebSocket sends durable import states and heartbeats. Reconnects re-read PostgreSQL, so another serverless instance can resume without an in-memory job registry.",
      "Create a batch, connect, send the JWT as the first message and upload metadata. Observe ready then completed; a wrong Origin is refused at the handshake and a bad token is closed 1008. Where sockets are unavailable the page falls back to authenticated polling after three failed connections.",
      AUTH+"; REALTIME_ENABLED=true on a host that can hold WebSocket connections (Docker/uvicorn)",
      "Verified 2026-11-28 through the production-shaped stack (standalone Next.js proxy, uvicorn, real PostgreSQL/Redis). Vercel Functions do not host WebSocket servers, so production on Vercel relies on the polling fallback, which is unit-tested but has not been observed on a deployment.", DEPLOY)


# ---- Kalvium 17-concept evidence ---------------------------------------------------------------------------------
# docs/viva/kalvium_checklist.json lists the 17 concepts the Kalvium Project Assessor reported as "Not implemented".
# For each, kalvium() records present-tense evidence plus exact source symbols and test names. They are written into
# concepts.json (evidence, source_refs, test_refs, limitation, kalvium) and rendered into ASSESSOR_EVIDENCE_MAP.md and
# the table in KALVIUM_17_CONCEPT_AUDIT.md. scripts/ci/verify_kalvium_evidence.py checks every path, symbol and test
# name against the code and fails CI if any reference breaks or a generated document is stale.
CHECKLIST = json.loads((DEST / "kalvium_checklist.json").read_text(encoding="utf-8"))["concepts"]
KALVIUM_STATUS = {FULL: "IMPLEMENTED", DEPLOY: "IMPLEMENTED", CREDENTIALS: "IMPLEMENTED", PARTIAL: "PARTIAL",
                  MISSING: "MISSING"}
FEEDBACK = "backend/app/api/endpoints/feedback.py"
CRUD = "backend/tests/test_feedback_crud.py"
INJECTION = "backend/tests/test_injection_defenses.py"


def kalvium(n, text, sources, checks, limitation):
    """`sources` and `checks` are [(path, [symbol or test name, ...]), ...]; the first source is the primary one."""
    item = evidence[n]
    if sources[0][0] != item["source"]:
        raise ValueError(f"concept {n}: primary source {sources[0][0]} differs from {item['source']}")
    tests = item["tests"].split("; ")
    tests += [path for path, _ in checks if path not in tests]
    item.update(tests="; ".join(tests), evidence=text, limitation=limitation,
                source_refs=[dict(path=p, symbols=s) for p, s in sources],
                test_refs=[dict(path=p, tests=t) for p, t in checks])


kalvium(38, "MongoDB CRUD is implemented in backend/app/api/endpoints/feedback.py: create_feedback inserts a feedback "
        "document (201 Created + Location), read_feedback fetches it by ObjectId (200), update_feedback applies a "
        "validated $set (200) and delete_feedback removes the document and its referenced events (204). Only a "
        "SHA-256 edit-token hash is persisted (backend/app/db/mongo.py), and strict $jsonSchema validators and "
        "indexes are enforced in backend/app/db/mongo_setup.py.",
        [(FEEDBACK, ["create_feedback", "read_feedback", "update_feedback", "delete_feedback", "_authorise"]),
         ("backend/app/db/mongo.py", ["collection", "new_edit_token", "token_hash", "token_matches", "public_view"]),
         ("backend/app/db/mongo_setup.py", ["FEEDBACK_SCHEMA", "EVENT_SCHEMA", "setup"])],
        [(CRUD, ["test_full_crud_cycle", "test_changes_need_the_right_token", "test_unknown_or_malformed_ids_are_404",
                 "test_only_a_hash_of_the_edit_token_is_kept", "test_empty_update_is_rejected",
                 "test_embedded_metadata_and_referenced_events_are_enforced_by_the_validators"])],
        "Needs MONGODB_URI; without it every feedback route returns 503.")
kalvium(12, "HTTP status codes are set explicitly in backend/app/main.py (validation_exception_handler returns 422, "
        "http_exception_handler passes each endpoint's status through, predictions_unavailable_handler returns 503) and "
        "in backend/app/api/endpoints/feedback.py, backend/app/api/endpoints/accounts.py, and backend/app/api/body_limit.py: "
        "200 on read/health, 201 on create and registration, 204 on delete and logout, 400 on invalid webhook/malformed "
        "payloads, 401/403 for missing or insufficient credentials, 404 for unknown resources, 409 for conflicts, 413 for "
        "oversized bodies, 422 on validation errors, 429 for rate limits, 503 when an optional service is unavailable, and "
        "504 on upstream AI timeouts.",
        [("backend/app/main.py", ["validation_exception_handler", "http_exception_handler",
                                  "predictions_unavailable_handler"]),
         (FEEDBACK, ["create_feedback", "read_feedback", "update_feedback", "delete_feedback", "_error"]),
         ("backend/app/api/endpoints/accounts.py", ["register", "login", "logout", "set_role"]),
         ("backend/app/api/body_limit.py", ["WorkspaceBodyLimit"])],
        [("backend/tests/test_http_status_codes.py", [
            "test_status_200_201_204_success_paths_headers_and_bodies",
            "test_status_400_bad_request_malformed_json_and_invalid_signature",
            "test_status_401_403_authentication_and_authorization",
            "test_status_404_missing_resource_and_409_conflict",
            "test_status_413_422_429_limits_validation_and_rate_limit",
            "test_status_503_unavailable_services_and_504_upstream_timeout",
            "test_error_responses_never_leak_secrets_or_clinical_inputs",
        ]),
         (CRUD, ["test_every_operation_returns_503_when_not_configured", "test_unknown_or_malformed_ids_are_404",
                 "test_changes_need_the_right_token", "test_invalid_feedback_is_rejected_before_any_storage"]),
         (FLOW, ["test_upload_auth_and_body_bound"]),
         (SEC, ["test_rate_limit_concurrency_ttl_and_outage", "test_registration_refresh_replay_and_role_guard"]),
         ("backend/tests/test_stage6_security.py", ["test_malformed_json", "test_extra_fields"])],
        "None.")
kalvium(37, "The aggregation pipeline is implemented in backend/app/api/endpoints/feedback.py::feedback_summary: an "
        "optional $match on section, then $group with $sum and $cond to count total and helpful votes per section, then "
        "$sort. MongoDB computes the counts; the API never loads every document into Python.",
        [(FEEDBACK, ["feedback_summary"])],
        [(CRUD, ["test_summary_aggregates_per_section",
                 "test_filtered_summary_uses_match_before_group_and_counts_correctly",
                 "test_invalid_summary_filter_is_rejected"])],
        "Needs MONGODB_URI.")
kalvium(44, "Normalization is implemented in backend/app/db/sql/001_research_schema.sql: model_versions, cohorts, "
        "evaluations and metrics are separate tables. Each evaluation references one model version and one cohort by "
        "foreign key and each metric belongs to one evaluation, so no fact is stored twice. Migration 003 applies the same "
        "rule to accounts: users, roles and the user_roles join table, with sessions in refresh_sessions.",
        [("backend/app/db/sql/001_research_schema.sql", ["model_versions", "cohorts", "evaluations", "metrics"]),
         ("backend/app/db/sql/003_accounts_operations.sql", ["users", "roles", "user_roles", "refresh_sessions"])],
        [(SQL, ["test_schema_declares_the_relationships", "test_foreign_keys_reject_orphan_rows",
                "test_unique_constraints_and_cascade_preserve_normalization",
                "test_no_patient_data_columns", "test_inner_join_returns_each_metric_with_its_version_and_cohort"])],
        "Applies to research metadata and accounts; predictions are not stored.")
kalvium(7, "Argon2id password hashing is implemented in backend/app/auth/security.py: password_hash uses argon2-cffi's "
        "PasswordHasher (Type.ID) with a fresh random salt per password, and password_matches verifies a password against "
        "the stored hash, comparing unknown accounts against DUMMY_HASH so timing does not reveal which emails exist. "
        "accounts.py rehashes on login when the parameters change. Plaintext passwords are never stored.",
        [("backend/app/auth/security.py", ["hasher", "password_hash", "password_matches", "DUMMY_HASH"]),
         ("backend/app/api/endpoints/accounts.py", ["register", "login", "change_password"])],
        [(SEC, ["test_argon2_policy", "test_login_rehashes_upgraded_argon2_params_and_limits_brute_force",
                "test_password_change_revokes_and_origin_required"])],
        "Accounts stay disabled until AUTH_ENABLED, DATABASE_URL, REDIS_URL and JWT_SIGNING_KEY are configured.")
kalvium(15, "Request bodies are validated by strict Pydantic models before any handler logic runs. PredictRequest in "
        "backend/app/schemas/predict.py forbids unknown fields, requires every feature and accepts only finite numbers "
        "and the contract's categorical codes; FeedbackCreate/FeedbackUpdate and Credentials/PasswordChange do the same "
        "for their routes, and WorkspaceBodyLimit caps the body size before parsing. Invalid bodies return 422 without "
        "echoing the input.",
        [("backend/app/schemas/predict.py", ["PredictRequest"]),
         (FEEDBACK, ["FeedbackCreate", "FeedbackUpdate"]),
         ("backend/app/api/endpoints/accounts.py", ["Credentials", "PasswordChange"]),
         ("backend/app/api/body_limit.py", ["WorkspaceBodyLimit"]),
         ("backend/app/main.py", ["validation_exception_handler"])],
        [("backend/tests/test_stage2.py", ["test_missing_field_rejected", "test_extra_field_rejected",
                                           "test_binary_validation_rejected", "test_categorical_validation_rejected"]),
         ("backend/tests/test_stage6_security.py", ["test_reject_non_finite_inputs", "test_wrong_type",
                                                    "test_null_values", "test_validation_logging_sanitized"]),
         (CRUD, ["test_invalid_feedback_is_rejected_before_any_storage"]),
         (INJECTION, ["test_prediction_rejects_unexpected_keys"])],
        "None.")
kalvium(5, "Standard JWT access tokens are issued and verified in backend/app/auth/security.py with PyJWT: issue_access "
        "signs an HS256 token carrying sub, iss, aud, iat, nbf, exp, jti and a token version, and verify_access accepts "
        "only HS256, requires every claim, checks issuer, audience and expiry, and rejects a token whose version predates "
        "a password change. The separate AI-explanation capability token (backend/app/ai/security.py) has its own key and "
        "audience and is not a login session.",
        [("backend/app/auth/security.py", ["issue_access", "verify_access", "user_for_token", "current_user"]),
         ("backend/app/api/endpoints/accounts.py", ["login", "refresh"])],
        [(SEC, ["test_jwt_claims_rejected", "test_jwt_signature_algorithm_and_role_claims",
                "test_registration_refresh_replay_and_role_guard", "test_password_change_revokes_and_origin_required"])],
        "Accounts stay disabled until AUTH_ENABLED, DATABASE_URL, REDIS_URL and JWT_SIGNING_KEY are configured.")
kalvium(49, "Redis caching is implemented in backend/app/services/shared.py: cache_read and cache_write store the public "
        "research-evaluations response under the versioned key CACHE_KEY with a RESEARCH_CACHE_TTL expiry, "
        "get_research_evaluations reads through the cache, and a successful import calls invalidate_research. If Redis "
        "is unavailable the endpoint falls back to PostgreSQL without failing closed. Only public research metadata is "
        "cached; no prediction, clinical input, or token is ever cached in Redis.",
        [("backend/app/services/shared.py", ["CACHE_KEY", "cache_read", "cache_write", "invalidate_research"]),
         ("backend/app/api/endpoints/research.py", ["get_research_evaluations"]),
         ("backend/app/api/endpoints/imports.py", ["upload"])],
        [(SEC, ["test_cache_hit_invalidation_and_unavailable"]),
         (SERVICES, ["test_real_redis_research_cache_miss_hit_invalidation_and_fallback"]),
         (SQL, ["test_endpoint_returns_the_join_results"])],
        "Production Redis is optional and unused until REDIS_URL is set.")
kalvium(52, "Server-side rendering is implemented in src/app/research/evaluations/page.tsx: the route exports "
        "dynamic = \"force-dynamic\", so the async Server Component ResearchEvaluationsPage runs on every request, loads "
        "the live evaluations through loadEvaluationsOnServer (via RESEARCH_API_ORIGIN with cache: \"no-store\", or "
        "directly from PostgreSQL via Prisma Client in src/lib/prismaResearch.ts) and sends a finished HTML table. "
        "src/app/platform-status/page.tsx renders request-time service health the same way, whereas /research, /about, "
        "/support, /, /assessment, and /research/workspace remain statically prerendered App Router pages.",
        [("src/app/research/evaluations/page.tsx", ["dynamic", "ResearchEvaluationsPage"]),
         ("src/lib/serverResearch.ts", ["loadEvaluationsOnServer"]),
         ("src/lib/prismaResearch.ts", ["loadEvaluationsWithPrisma"]),
         ("src/app/platform-status/page.tsx", ["dynamic", "PlatformStatusPage"]),
         ("src/lib/platformStatus.ts", ["getPlatformHealth"])],
        [("__tests__/ssr-evaluations.test.tsx", ["the route is rendered dynamically, on every request",
                                                 "the server reads the live API with no-store and renders the table into the HTML",
                                                 "each request renders again with fresh data and a new timestamp",
                                                 "network failure and timeout are reported without details"]),
         ("__tests__/prisma-postgres.integration.test.ts", ["renders /research/evaluations on the server using live PostgreSQL via Prisma"]),
         ("__tests__/platform-status.test.tsx", ["shows both services available and a request-time timestamp",
                                                 "7. DNS or network failure is unknown and leaks nothing"])],
        "Needs RESEARCH_API_ORIGIN or server-only DATABASE_URL; without either the page renders a safe unavailable state.")
kalvium(21, "Configuration comes from environment variables through backend/app/core/config.py: Settings reads them, every "
        "credential is typed SecretStr so it is masked in logs and reprs, require_secret is the only way to read a value "
        "and fails closed naming the variable, and configuration_report shows only whether each is set. .env.example "
        "lists the names with empty values, real .env files are git-ignored, and no secret uses a NEXT_PUBLIC_ prefix.",
        [("backend/app/core/config.py", ["Settings", "SECRET_SETTINGS", "require_secret", "configuration_report",
                                         "MissingSecretError"]),
         (".env.example", ["DATABASE_URL", "MONGODB_URI", "REDIS_URL", "JWT_SIGNING_KEY", "CRON_SECRET"])],
        [("backend/tests/test_secrets_config.py", ["test_secrets_are_read_from_the_environment_but_masked_everywhere",
                                                   "test_require_secret_is_the_only_way_to_the_value",
                                                   "test_configuration_check_command_never_prints_a_secret",
                                                   "test_env_example_lists_secret_names_with_empty_values",
                                                   "test_real_env_files_are_ignored_by_git",
                                                   "test_secrets_never_reach_the_browser_bundle"])],
        "None.")
kalvium(39, "Both relationship styles are implemented in backend/app/db/mongo_setup.py. Small, bounded metadata is "
        "embedded in each feedback document, while the growing history lives in the separate feedback_events collection, "
        "whose documents reference their parent by ObjectId (feedback_id). FEEDBACK_SCHEMA and EVENT_SCHEMA enforce both "
        "shapes in the database, and feedback.py writes a document and its events in one multi-document transaction; "
        "deleting a document deletes its events in the same transaction.",
        [("backend/app/db/mongo_setup.py", ["FEEDBACK_SCHEMA", "EVENT_SCHEMA", "EVENTS", "setup"]),
         (FEEDBACK, ["create_feedback", "update_feedback", "delete_feedback"])],
        [(SERVICES, ["test_real_mongo_validator_indexes_relations_and_delete"]),
         (CRUD, ["test_embedded_metadata_and_referenced_events_are_enforced_by_the_validators"])],
        "MongoDB has no foreign keys: the validators and the API enforce the reference. Needs MONGODB_URI to a replica set.")
kalvium(40, "Mongo indexes are created in backend/app/db/mongo_setup.py::setup: the compound indexes "
        "feedback_section_created (section, created_at descending) and feedback_version_created (model_version, "
        "created_at descending) serve an equality filter followed by newest-first ordering, and events_parent_created "
        "(feedback_id, created_at descending) serves one document's event history. Creation is idempotent, and tests "
        "check that MongoDB's winning plan for a filtered query is an IXSCAN.",
        [("backend/app/db/mongo_setup.py", ["setup", "\"feedback_section_created\"", "\"feedback_version_created\"",
                                            "\"events_parent_created\""]),
         ("backend/app/db/mongo.py", ["SECTION_INDEX", "collection"])],
        [(SERVICES, ["test_real_mongo_validator_indexes_relations_and_delete"]),
         (CRUD, ["test_section_index_is_named_ascending_and_idempotent",
                 "test_filtered_summary_uses_match_before_group_and_counts_correctly"])],
        "Needs MONGODB_URI; indexes are created by python -m backend.app.db.mongo_setup.")
kalvium(45, "Prisma Client ORM is implemented in prisma/schema.prisma, src/lib/prisma.ts (server-only singleton "
        "getPrismaClient), and src/lib/prismaResearch.ts (loadEvaluationsWithPrisma), mapping ModelVersion, Cohort, "
        "Evaluation, and Metric to the existing PostgreSQL tables (model_versions, cohorts, evaluations, metrics) and "
        "querying their relationships for server-side rendering in src/app/research/evaluations/page.tsx. SQLAlchemy 2 "
        "ORM (backend/app/db/orm.py) remains intact for FastAPI accounts and operations, and SQL migrations in "
        "backend/app/db/sql/ remain the single authoritative migration source.",
        [("prisma/schema.prisma", ["ModelVersion", "Cohort", "Evaluation", "Metric"]),
         ("src/lib/prisma.ts", ["createPrismaClient", "getPrismaClient"]),
         ("src/lib/prismaResearch.ts", ["loadEvaluationsWithPrisma"]),
         ("backend/app/db/orm.py", ["Base", "User", "Role", "UserRole", "RefreshSession", "UploadBatch", "session"]),
         ("backend/app/api/endpoints/accounts.py", ["register"])],
        [("__tests__/prisma-research.test.ts", ["schema.prisma maps all four normalized research tables without competing Prisma migrations",
                                                "Prisma modules enforce server-only and are never imported by client components",
                                                "loadEvaluationsWithPrisma executes relational queries and maps ResearchEvaluations",
                                                "loadEvaluationsWithPrisma reports unconfigured or unavailable safely without leaking credentials"]),
         ("__tests__/prisma-postgres.integration.test.ts", ["queries seeded model_versions, cohorts, evaluations, and metrics via Prisma relationships"]),
         (SERVICES, ["test_real_postgres_orm_upload_rollback_and_refresh"]),
         (SEC, ["test_registration_refresh_replay_and_role_guard"]),
         (INJECTION, ["test_orm_queries_bind_user_input_as_parameters"])],
        "Needs DATABASE_URL; SQL migrations in backend/app/db/sql/ remain the sole schema migration owner.")
kalvium(25, "Client-side form validation is implemented in src/lib/assessmentValidation.ts: validateField checks each "
        "assessment input against the generated clinical contract (required, finite, the age entry limit, contract "
        "bounds and categorical codes). src/features/assessment/AssessmentForm.tsx validates the current step on Continue (goNext) and "
        "every step on submit (handleSubmit), opens the first invalid step, focuses the field and shows an inline "
        "FieldError announced with role=\"alert\" and linked by aria-describedby. The API's Pydantic model stays "
        "authoritative.",
        [("src/lib/assessmentValidation.ts", ["validateField", "validateFields", "firstInvalid", "AGE_INPUT_LIMITS"]),
         ("src/features/assessment/AssessmentForm.tsx", ["FieldError", "goNext", "handleSubmit", "focusField"])],
        [("__tests__/formValidation.test.tsx", [
            "keeps the person on the step and explains the problem when Continue is pressed with a missing value",
            "clears the message once the value is corrected, then lets the person continue",
            "on submit, opens the step with the first problem, focuses it and sends nothing",
            "rejects a categorical value outside the offered options",
            "submits once every step is valid",
            "applies the age entry limit at its exact boundaries"])],
        "Browser validation is a usability layer; the API re-validates every request.")
kalvium(48, "Transactions are implemented in backend/app/db/migrate.py::apply_migrations, which runs each SQL migration "
        "and its schema_migrations record inside one PostgreSQL transaction, so a failing file leaves no partial schema "
        "and is not recorded. Research imports (imports.upload with services/imports.write_rows) commit every row or roll "
        "back on any invalid or duplicate metric, and feedback.py writes a document and its events in one MongoDB "
        "multi-document transaction.",
        [("backend/app/db/migrate.py", ["apply_migrations", "migration_files"]),
         ("backend/app/services/imports.py", ["write_rows"]),
         ("backend/app/api/endpoints/imports.py", ["upload"]),
         (FEEDBACK, ["create_feedback", "update_feedback", "delete_feedback"])],
        [(SQL, ["test_failed_migration_rolls_back_completely_and_is_not_recorded", "test_migrations_apply_once"]),
         (FLOW, ["test_upload_transaction_and_duplicate"]),
         (CRUD, ["test_mongo_transaction_rolls_back_parent_when_event_insert_fails"]),
         (SERVICES, ["test_real_postgres_orm_upload_rollback_and_refresh",
                     "test_real_mongo_validator_indexes_relations_and_delete"])],
        "Needs DATABASE_URL; Mongo transactions need a replica set.")
kalvium(4, "Injection defences are layered. backend/app/api/body_limit.py (WorkspaceBodyLimit) rejects oversized bodies "
        "before parsing; strict Pydantic models reject unknown keys, Mongo operator objects and non-finite values with "
        "422; feedback._object_id accepts only well-formed ObjectIds, so input never becomes a Mongo filter; SQL is "
        "static with bound parameters (backend/app/db/research.py) or built by the SQLAlchemy ORM; and React renders API "
        "strings as text. A test fails if any backend execute call builds SQL from strings.",
        [("backend/app/api/body_limit.py", ["WorkspaceBodyLimit"]),
         ("backend/app/schemas/predict.py", ["PredictRequest"]),
         (FEEDBACK, ["_object_id", "FeedbackCreate"]),
         ("backend/app/db/research.py", ["EVALUATION_TABLE_SQL", "VERSION_COVERAGE_SQL"]),
         ("backend/app/main.py", ["validation_exception_handler"])],
        [(INJECTION, ["test_prediction_rejects_injection_payloads_in_clinical_fields",
                      "test_feedback_rejects_operator_objects_and_unexpected_keys",
                      "test_validation_errors_do_not_echo_the_hostile_value",
                      "test_no_sql_is_built_from_strings_anywhere_in_the_backend",
                      "test_orm_queries_bind_user_input_as_parameters",
                      "test_malformed_ids_never_become_query_values",
                      "test_operator_shaped_ids_cannot_match_or_delete_documents",
                      "test_frontend_never_injects_raw_html"]),
         ("__tests__/outputEncoding.test.tsx",
          ["renders hostile API strings as literal text, creating no elements and running no script"]),
         ("backend/tests/test_stage6_security.py", ["test_validation_logging_sanitized"]),
         (FLOW, ["test_csv_security", "test_upload_auth_and_body_bound"])],
        "Input is validated and rejected, not rewritten: clinical values are never silently changed.")
kalvium(51, "Scheduled jobs are implemented with Vercel Cron: vercel.json schedules GET /api/v1/maintenance/daily at "
        "03:00 UTC (0 3 * * *), handled by backend/app/api/endpoints/maintenance.py::daily. authorize requires the "
        "CRON_SECRET bearer token; maintain removes expired sessions and OAuth flows, marks abandoned imports failed and "
        "records one run per UTC day under a PostgreSQL advisory lock, so repeated or overlapping calls are idempotent. "
        "A GitHub Actions workflow (.github/workflows/scheduled-dependency-audit.yml) also runs a dependency audit every "
        "Monday at 08:23 UTC.",
        [("backend/app/api/endpoints/maintenance.py", ["authorize", "maintain", "daily"]),
         ("vercel.json", ["crons"]),
         (".github/workflows/scheduled-dependency-audit.yml", ["schedule", "workflow_dispatch", "permissions"])],
        [(FLOW, ["test_cron_authorization_cleanup_and_idempotence"]),
         (SERVICES, ["test_real_postgres_cron_is_idempotent_under_concurrent_invocations"]),
         ("backend/tests/test_r3_deployment.py", ["test_scheduled_jobs_target_the_protected_maintenance_route_and_audit"])],
        "A scheduled invocation by Vercel has not been observed: it needs a production deployment with CRON_SECRET set.")


FIVE_MANDATORY_ORDER = [
    (12, "HTTP status codes used correctly", 0.2),
    (27, "JavaScript — async/await", 0.1),
    (28, "JavaScript — Closures", 0.1),
    (35, "Side effects with useEffect", 0.2),
    (38, "CRUD operations (Mongo)", 0.2),
]


def five_mandatory_ref(n, text, sources, checks, limitation="None."):
    """Populate machine-readable source_refs/test_refs for priority mandatory concepts."""
    item = evidence[n]
    if sources[0][0] != item["source"]:
        raise ValueError(f"concept {n}: primary source {sources[0][0]} differs from {item['source']}")
    tests = [p for p in item["tests"].split("; ") if p]
    tests += [path for path, _ in checks if path not in tests]
    item.update(
        symbol=", ".join(sources[0][1]) if n in {12, 27, 28, 35, 38} else item["symbol"],
        tests="; ".join(tests),
        evidence=text,
        limitation=limitation,
        source_refs=[dict(path=p, symbols=s) for p, s in sources],
        test_refs=[dict(path=p, tests=t) for p, t in checks],
    )


five_mandatory_ref(
    27,
    "Asynchronous API workflows use real async/await with try/catch/finally cleanup in src/lib/workspace.ts "
    "(workspaceRequest awaits fetch and JSON parsing; refreshAccount deduplicates token refresh with async/await), "
    "src/lib/api.ts (predict and fetchResearchEvaluations await HTTP responses and throw structured ApiError on "
    "failure), and src/features/assessment/AssessmentForm.tsx (runPrediction awaits withTimeout(predict(...)) and always clears "
    "loading indicators in finally).",
    [("src/lib/workspace.ts", ["workspaceRequest", "refreshAccount"]),
     ("src/lib/api.ts", ["predict", "fetchResearchEvaluations", "ApiError"]),
     ("src/features/assessment/AssessmentForm.tsx", ["runPrediction", "AssessmentForm"])],
    [("__tests__/async.test.ts", [
        "workspaceRequest awaits fetch and parses JSON on 200 and returns null on 204",
        "workspaceRequest rejects with parsed detail and Retry-After on 429",
        "sequential async operations await refreshAccount before dependent batch creation and upload",
        "predict and fetchResearchEvaluations await responses and propagate ApiError on rejection",
        "deduplicates concurrent refreshes and releases the pending request after failure and success",
    ]),
     ("__tests__/workspace.test.tsx", [
         "controlled sign-in submits credentials and displays a safe error",
         "research CSV workflow creates a batch and submits multipart data",
     ]),
     ("__tests__/page.test.tsx", [
         "triggers POST /api/v1/predict with correct data and no threshold when Generate estimate is clicked",
         "clears state when reset is clicked during loading",
     ])],
)

five_mandatory_ref(
    28,
    "JavaScript closures are explicit in src/components/research/ImportLive.tsx::createImportStatusHandler(batchId, "
    "onState), a factory returning a message handler that closes over its own batchId and onState callback so concurrent "
    "or sequential imports isolate batch updates and discard stale events from other batches.",
    [("src/components/research/ImportLive.tsx", ["createImportStatusHandler", "ImportLive"])],
    [("__tests__/import-live.test.tsx", [
        "createImportStatusHandler retains separate captured batchId and onState closures across batches",
        "socket authenticates in a message and accepts only valid batch status",
        "cleanup ignores queued socket events from previous batches and after unmount",
    ]),
     ("__tests__/useEffectBehaviour.test.tsx", [
         "clears polling timers when batch dependency changes or component unmounts",
     ])],
)

five_mandatory_ref(
    35,
    "React useEffect hooks synchronize component lifetimes with external side effects and always return cleanup "
    "functions: src/components/research/ImportLive.tsx ([batch.id, batch.status, batch.row_count, onState]) closes "
    "sockets, clears timers, aborts in-flight polling and ignores queued socket events after cleanup; "
    "src/components/research/DatabaseEvaluations.tsx ([]) aborts stale fetches on unmount "
    "or React StrictMode double-mount; src/features/assessment/AIExplanation.tsx ([result]) aborts in-flight explanation "
    "checks when result changes or unmounts.",
    [("src/components/research/ImportLive.tsx", ["ImportLive", "SOCKET_ATTEMPTS", "POLL_MS"]),
     ("src/components/research/DatabaseEvaluations.tsx", ["DatabaseEvaluations"]),
     ("src/features/assessment/AIExplanation.tsx", ["AIExplanation"])],
    [("__tests__/useEffectBehaviour.test.tsx", [
        "requests once per mount and aborts the request on unmount",
        "under Strict Mode, ignores the discarded first request even if it answers last",
        "aborts prior aiEnabled request when result dependency changes and on unmount",
        "closes the previous socket when batch.id changes and leaves one active socket in StrictMode",
        "clears polling timers when batch dependency changes or component unmounts",
    ]),
     ("__tests__/import-live.test.tsx", [
         "a server refusal switches to authenticated status polling and keeps manual refresh",
         "polling errors back off and unmount stops all timers",
         "cleanup ignores queued socket events from previous batches and after unmount",
         "cleanup aborts in-flight polling and ignores late async results",
     ])],
)


def render_five_mandatory(records):
    by_number = {r["number"]: r for r in records}
    out = [
        "# CardioVanta — Five Priority Mandatory Concepts Evidence",
        "",
        "<!-- Generated by scripts/build_viva_docs.py from docs/viva/concepts.json. -->",
        "",
        "Focused implementation, automated test, and manual demonstration map for the **five mandatory Kalvium concepts** (**0.8 points** total).",
        "",
        "| # | Concept | Points | Catalog # | Primary source | Key symbols |",
        "|---:|---|---:|---:|---|---|",
    ]
    for idx, (cat_num, exact_name, pts) in enumerate(FIVE_MANDATORY_ORDER, 1):
        rec = by_number[cat_num]
        first = rec["source_refs"][0]
        out.append(
            f"| {idx} | {exact_name} | {pts} | #{cat_num} | {link(first['path'])} | {code_list(first['symbols'])} |"
        )
    for idx, (cat_num, exact_name, pts) in enumerate(FIVE_MANDATORY_ORDER, 1):
        rec = by_number[cat_num]
        out += [
            "",
            f"## {idx}. {exact_name}",
            "",
            f"**Points:** {pts} · **Catalog #{cat_num}** · **Status:** `{rec['final']}`",
            "",
            rec["evidence"],
            "",
            "| Field | Reference |",
            "|---|---|",
        ]
        for ref in rec["source_refs"]:
            out.append(f"| Source | {link(ref['path'])}: {code_list(ref['symbols'])} |")
        for ref in rec["test_refs"]:
            out.append(f"| Tests | {link(ref['path'])}: {test_list(ref['path'], ref['tests'])} |")
        out.append(f"| Manual demonstration | {rec['demo']} |")
        out.append(f"| Limitation | {rec['limitation']} |")
    out.append("")
    return "\n".join(out)


catalog_ref = five_mandatory_ref

catalog_ref(
    1,
    "LLM API integration is implemented in backend/app/ai/client.py using the official AsyncOpenAI SDK "
    "(chat.completions.parse with 20s SDK timeout, 25s outer asyncio deadline, max_retries=0, store=False) and "
    "exposed via backend/app/api/endpoints/ai_explanation.py (status, explanation) behind signed HS256 capability "
    "tokens and atomic reservation quotas.",
    [("backend/app/ai/client.py", ["available", "provider_parse", "explain", "ExplanationError"]),
     ("backend/app/api/endpoints/ai_explanation.py", ["status", "explanation"])],
    [("backend/tests/test_ai_explanation.py", ["test_disabled", "test_missing_key", "test_success", "test_sdk_timeout_and_rate_limit_mapping"]),
     ("__tests__/ai-explanation.test.tsx", ["disabled availability", "loading, failure, retry and success preserve result"])],
    "Exercised with a mocked AsyncOpenAI transport; live provider calls require LLM_ENABLED=true, OPENAI_API_KEY, OPENAI_MODEL, and non-Vercel durable quota storage.",
)
catalog_ref(
    2,
    "Prompt engineering is implemented in backend/app/ai/prompts/explanation_v2.py (VERSION = explanation-v2 and "
    "fixed SYSTEM role instructing plain-English educational explanations, separating untrusted JSON data from "
    "instructions, prohibiting tool calls/diagnosis, and enforcing exact feature/direction alignment).",
    [("backend/app/ai/prompts/explanation_v2.py", ["VERSION", "SYSTEM"]),
     ("backend/app/ai/client.py", ["provider_parse"])],
    [("backend/tests/test_ai_explanation.py", ["test_prompt", "test_invalid"])],
    "Prompt controls reduce output drift but cannot alone prove medical accuracy of generated prose.",
)
catalog_ref(
    3,
    "Structured outputs are enforced in backend/app/ai/schemas.py (StrictModel, Factor, ExplainedFactor, "
    "ExplanationContent passed as response_format, and ExplanationResponse adding fixed disclaimers and "
    "prompt_version) alongside backend/app/ai/client.py::explain refusal and factor-order verification.",
    [("backend/app/ai/schemas.py", ["StrictModel", "ExplanationRequest", "ExplanationContent", "ExplanationResponse"]),
     ("backend/app/ai/client.py", ["explain"])],
    [("backend/tests/test_ai_explanation.py", ["test_schema_constraints", "test_refusal", "test_success"])],
    "Strict Pydantic validation establishes structural conformance, not independent clinical verification of generated prose.",
)
catalog_ref(
    6,
    "OAuth / 3rd-party login is implemented in backend/app/api/endpoints/oauth.py using Authlib OIDC: google_client "
    "configures Google OpenID Connect with S256 PKCE; start stores a one-use hashed flow cookie; callback verifies "
    "state, nonce, issuer, audience, expiry, and RS256 ID-token signature; resolve_account requires authenticated "
    "linking for existing email accounts.",
    [("backend/app/api/endpoints/oauth.py", ["google_client", "start", "login", "link", "resolve_account", "callback"])],
    [("backend/tests/test_workspace_oauth.py", ["test_google_callback_real_claim_validation", "test_secure_linking_never_matches_email_implicitly"])],
    "State, PKCE, nonce, and RS256 ID-token checks are verified with synthetic RSA fixtures; live Google sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
)
catalog_ref(
    8,
    "Rate limiting is implemented in backend/app/services/shared.py using an atomic Redis Lua script (LIMIT_SCRIPT, "
    "limit, anonymous_id) with fail-closed 503/429 behavior across auth, password, OAuth, imports, checkout, "
    "WebSockets, and AI quotas (backend/app/ai/security.py::RESERVE_SCRIPT).",
    [("backend/app/services/shared.py", ["LIMIT_SCRIPT", "limit", "anonymous_id"]),
     ("backend/app/ai/security.py", ["RESERVE_SCRIPT", "reserve"])],
    [("backend/tests/test_workspace_security.py", ["test_rate_limit_concurrency_ttl_and_outage", "test_client_identity_ignores_forwarded_headers_by_default"]),
     ("backend/tests/test_workspace_services.py", ["test_real_redis_atomic_rate_cache_expiry_and_ai"])],
    "Requires REDIS_URL; endpoints calling limit() fail closed with 503 when Redis is unavailable.",
)
catalog_ref(
    9,
    "Role-based authorization checks are implemented in backend/app/auth/security.py (current_user, require_roles) "
    "enforcing authoritative PostgreSQL roles across endpoints in backend/app/api/endpoints/imports.py (researcher) "
    "and backend/app/api/endpoints/accounts.py (users, set_role).",
    [("backend/app/auth/security.py", ["current_user", "require_roles"]),
     ("backend/app/api/endpoints/imports.py", ["researcher", "create_batch"]),
     ("backend/app/api/endpoints/accounts.py", ["users", "set_role"])],
    [("backend/tests/test_workspace_security.py", ["test_registration_refresh_replay_and_role_guard", "test_jwt_signature_algorithm_and_role_claims"]),
     ("backend/tests/test_workspace_workflows.py", ["test_upload_auth_and_body_bound"])],
    "Requires AUTH_ENABLED=true, DATABASE_URL, REDIS_URL, and JWT_SIGNING_KEY.",
)
catalog_ref(
    10,
    "Backend deployment is configured via vercel.json (rewriting /api/(.*) to api/index.py and packaging artifacts, "
    "backend, configs, and cardiovanta_ml) serving FastAPI from backend/app/main.py with pinned runtime deps "
    "verified by backend/tests/test_r3_deployment.py and backend/tests/test_portable_model.py.",
    [("vercel.json", ["rewrites", "functions"]),
     ("backend/app/main.py", ["app", "health_check"])],
    [("backend/tests/test_r3_deployment.py", ["test_vercel_config_includes_runtime_resources", "test_bundle_resolves_registry_inside_function_and_serves_pinned_model", "test_production_python_runtime_is_pinned_and_vercel_supported"]),
     ("backend/tests/test_portable_model.py", ["test_api_serves_without_scikit_learn_scipy_or_pandas"])],
    "Deployment bundle configuration and local health/inference checks pass; live Vercel publication occurs via CD on main.",
)
catalog_ref(
    11,
    "File upload handling is implemented in backend/app/api/endpoints/imports.py (create_batch, batch_status, upload) "
    "and backend/app/services/imports.py (parse_csv, write_rows): validates filenames, content types, UTF-8 decoding, "
    "256 KiB / 500-row bounds, allowlisted metadata, and atomic transactional PostgreSQL writes.",
    [("backend/app/api/endpoints/imports.py", ["create_batch", "batch_status", "upload"]),
     ("backend/app/services/imports.py", ["parse_csv", "write_rows", "MAX_BYTES", "MAX_ROWS"])],
    [("backend/tests/test_workspace_workflows.py", ["test_csv_security", "test_valid_csv", "test_upload_auth_and_body_bound", "test_upload_transaction_and_duplicate"]),
     ("__tests__/workspace.test.tsx", ["research CSV workflow creates a batch and submits multipart data", "oversized uploads are rejected before a batch is created"])],
    "Requires researcher or admin account with DATABASE_URL and REDIS_URL configured.",
)
catalog_ref(
    13,
    "Middleware is implemented in backend/app/api/middleware.py (MonitoringMiddleware injecting request_id and "
    "latency tracking) and backend/app/api/body_limit.py (WorkspaceBodyLimit enforcing size limits before body "
    "parsing), registered on app in backend/app/main.py.",
    [("backend/app/api/middleware.py", ["MonitoringMiddleware"]),
     ("backend/app/api/body_limit.py", ["WorkspaceBodyLimit"]),
     ("backend/app/main.py", ["app"])],
    [("tests/test_monitoring.py", ["test_prediction_event_schema", "test_telemetry_graceful_degradation"]),
     ("backend/tests/test_http_status_codes.py", ["test_status_413_422_429_limits_validation_and_rate_limit"])],
    "None.",
)
catalog_ref(
    14,
    "Problem modeling is grounded in backend/app/schemas/predict.py (PredictRequest, PredictResponse) and "
    "cardiovanta_ml/contracts/feature_schema.v2.json defining the 13 clinical inputs, disease-positive CAD outcome, "
    "and unvalidated decision threshold semantics.",
    [("backend/app/schemas/predict.py", ["PredictRequest", "PredictResponse"]),
     ("cardiovanta_ml/contracts/feature_schema.v2.json", ["contract", "outcome"])],
    [("backend/tests/test_r1_feature_contract.py", ["test_all_13_production_features_present_in_order", "test_contract_matches_frozen_model_input_schema"]),
     ("backend/tests/test_r0_outcome_semantics.py", ["test_api_outcome_semantics_are_disease_positive"])],
    "None.",
)
catalog_ref(
    16,
    "RESTful endpoint design spans resource-oriented routes across backend/app/api/endpoints/accounts.py (register, "
    "login, me, logout), feedback.py (create_feedback, read_feedback, update_feedback, delete_feedback), and "
    "imports.py (create_batch, batch_status, upload) with standard HTTP verbs and status codes.",
    [("backend/app/api/endpoints/accounts.py", ["register", "login", "me", "logout"]),
     ("backend/app/api/endpoints/feedback.py", ["create_feedback", "read_feedback", "update_feedback", "delete_feedback"]),
     ("backend/app/api/endpoints/imports.py", ["create_batch", "batch_status", "upload"])],
    [("backend/tests/test_http_status_codes.py", ["test_status_200_201_204_success_paths_headers_and_bodies"]),
     ("backend/tests/test_feedback_crud.py", ["test_full_crud_cycle"])],
    "None.",
)
catalog_ref(
    17,
    "Server-side error handling is implemented in backend/app/main.py (validation_exception_handler, "
    "http_exception_handler, predictions_unavailable_handler), backend/app/api/endpoints/feedback.py (_error, "
    "_with_store), and research.py (_unavailable) mapping errors safely without secret or clinical leakage.",
    [("backend/app/main.py", ["validation_exception_handler", "http_exception_handler", "predictions_unavailable_handler"]),
     ("backend/app/api/endpoints/feedback.py", ["_error", "_with_store"]),
     ("backend/app/api/endpoints/research.py", ["_unavailable"])],
    [("backend/tests/test_http_status_codes.py", ["test_status_503_unavailable_services_and_504_upstream_timeout", "test_error_responses_never_leak_secrets_or_clinical_inputs"]),
     ("backend/tests/test_research_db.py", ["test_not_configured_returns_503_and_predictions_still_work", "test_unreachable_database_returns_503_without_leaking_the_url"])],
    "None.",
)
catalog_ref(
    18,
    "Full-stack systems integration connects backend/app/main.py (routers), backend/app/db/postgres.py (connect), "
    "backend/app/db/mongo.py (collection), and backend/app/services/shared.py (redis), while keeping stateless "
    "prediction serving operational without external DB credentials.",
    [("backend/app/main.py", ["app", "health_check"]),
     ("backend/app/db/postgres.py", ["connect"]),
     ("backend/app/db/mongo.py", ["collection"]),
     ("backend/app/services/shared.py", ["redis"])],
    [("backend/tests/test_research_db.py", ["test_endpoint_returns_the_join_results", "test_not_configured_returns_503_and_predictions_still_work"]),
     ("backend/tests/test_workspace_services.py", ["test_ci_provides_all_services"])],
    "See HLD.md for optional database/provider configuration.",
)
catalog_ref(
    19,
    "Automated API and integration testing is orchestrated in .github/workflows/verify.yml (verify-backend, "
    "quarantined-research-tests, verify-frontend) and scripts/ci/test_classification.py (CLASSIFICATION), exercising "
    "unit suites alongside real PostgreSQL, MongoDB rs0, and Redis service containers.",
    [(".github/workflows/verify.yml", ["jobs", "verify-backend", "verify-frontend"]),
     ("scripts/ci/test_classification.py", ["CLASSIFICATION", "ci_safe"]),
     ("backend/tests/test_http_status_codes.py", ["status_client"]),
     ("backend/tests/test_workspace_services.py", ["test_ci_provides_all_services"])],
    [("tests/test_data_quarantine.py", ["test_every_test_module_is_classified_once", "test_workflow_runs_only_classified_safe_tests_under_quarantine"]),
     ("backend/tests/test_workspace_services.py", ["test_ci_provides_all_services"])],
    "Real-database integration tests skip locally when TEST_DATABASE_URL/TEST_MONGODB_URI/TEST_REDIS_URL are unset, and fail in CI if missing.",
)
catalog_ref(
    20,
    "Containerization with Docker is implemented in docker-compose.yml (postgres, mongo, redis, migrate, backend, "
    "frontend), backend/Dockerfile (non-root user cardio, HEALTHCHECK), and Dockerfile (Node standalone non-root user "
    "node, HEALTHCHECK), verified in workspace-containers.yml.",
    [("docker-compose.yml", ["services", "postgres", "mongo", "redis", "backend", "frontend"]),
     ("backend/Dockerfile", ["FROM", "USER", "HEALTHCHECK", "CMD"]),
     ("Dockerfile", ["FROM", "USER", "HEALTHCHECK", "CMD"])],
    [("backend/tests/test_r3_deployment.py", ["test_ci_production_job_enforces_all_required_checks"]),
     ("backend/tests/test_workspace_security.py", ["test_compose_stack_never_trusts_a_forwarded_ip_header"])],
    "Container stack builds and passes healthchecks in GitHub Actions; Docker Engine is optional locally on developer workstations.",
)
catalog_ref(
    22,
    "Async data fetching from API routes uses fetch + AbortSignal in src/lib/api.ts (predict, fetchResearchEvaluations) "
    "and src/lib/workspace.ts (workspaceRequest, refreshAccount), consumed by React components such as "
    "src/components/research/DatabaseEvaluations.tsx.",
    [("src/lib/api.ts", ["predict", "fetchResearchEvaluations"]),
     ("src/lib/workspace.ts", ["workspaceRequest", "refreshAccount"]),
     ("src/components/research/DatabaseEvaluations.tsx", ["DatabaseEvaluations"])],
    [("__tests__/async.test.ts", ["workspaceRequest awaits fetch and parses JSON on 200 and returns null on 204", "predict and fetchResearchEvaluations await responses and propagate ApiError on rejection"]),
     ("__tests__/databaseEvaluations.test.tsx", ["shows a loading state, then the joined rows and the gaps", "cancels the request when the reader leaves the page"])],
    "None.",
)
catalog_ref(
    23,
    "Client-side routing uses Next.js Link navigation and usePathname active-state matching in "
    "src/components/shell/SiteHeader.tsx (NAV_ITEMS, SiteHeader, activeSection) across /, /assessment, /model, /research, /learn and /about.",
    [("src/components/shell/SiteHeader.tsx", ["SiteHeader"]),
     ("src/domain/navigation.ts", ["NAV_ITEMS", "activeSection"])],
    [("__tests__/navigation.test.tsx", ["links every section to its route (no inert items)", "does not mark Home as current inside the app", "offers the same sections on narrow screens, behind a labelled disclosure"])],
    "None.",
)
catalog_ref(
    24,
    "Controlled form inputs bind React state directly to input values and onChange handlers in "
    "src/components/research/Workspace.tsx (Workspace), src/components/research/Support.tsx (Support), and "
    "src/features/assessment/AssessmentForm.tsx (AssessmentForm).",
    [("src/components/research/Workspace.tsx", ["Workspace"]),
     ("src/components/research/Support.tsx", ["Support"]),
     ("src/features/assessment/AssessmentForm.tsx", ["AssessmentForm"])],
    [("__tests__/workspace.test.tsx", ["controlled sign-in submits credentials and displays a safe error"]),
     ("__tests__/formValidation.test.tsx", ["accepts the synthetic sample profile", "clears the message once the value is corrected, then lets the person continue"])],
    "None.",
)
catalog_ref(
    26,
    "Frontend deployment configuration in next.config.ts (nextConfig: standalone output, security headers, cache "
    "control, API_PROXY_TARGET rewrites) and vercel.json builds Next.js static and dynamic SSR routes for Vercel or Docker.",
    [("next.config.ts", ["nextConfig"]),
     ("vercel.json", ["rewrites", "functions"])],
    [("backend/tests/test_r3_deployment.py", ["test_vercel_config_includes_runtime_resources", "test_ci_research_suites_are_separate_and_frontend_checks_kept"])],
    "Verified locally and in CI via next build; live Vercel deployment serves main via CI CD.",
)
catalog_ref(
    29,
    "JavaScript event loop ordering (synchronous execution, Promise microtask queue, macrotask timer continuation) is "
    "explicit in src/lib/workspace.ts::afterStatusUpdate before file uploads start.",
    [("src/lib/workspace.ts", ["afterStatusUpdate"])],
    [("__tests__/event-loop.test.ts", ["import status runs synchronously, then as a microtask, then as a timer task"])],
    "Timer continuation allows React state flush prior to transfer without guaranteeing a browser paint frame.",
)
catalog_ref(
    30,
    "JavaScript hoisting and temporal dead zone semantics are demonstrated in src/lib/clinicalFormat.ts "
    "(NO_ESTIMATE calling hoisted describeEstimate before its declaration).",
    [("src/lib/clinicalFormat.ts", ["NO_ESTIMATE", "describeEstimate"])],
    [("__tests__/clinicalFormat.test.ts", ["lets the module build NO_ESTIMATE from a function declared further down the file", "throws for let read before its line (temporal dead zone), unlike an undeclared name"])],
    "None.",
)
catalog_ref(
    31,
    "Promises vs callbacks and timer cancellation are implemented in src/lib/async.ts (delay wrapping setTimeout "
    "callbacks in an abortable Promise, withTimeout racing work via Promise.race, TimeoutError).",
    [("src/lib/async.ts", ["TimeoutError", "delay", "withTimeout"])],
    [("__tests__/async.test.ts", ["a callback runs later but gives the caller nothing to wait on", "delay wraps the same timer in a promise the caller can await", "rejects with TimeoutError at the deadline and aborts the request"])],
    "None.",
)
catalog_ref(
    32,
    "Loading and error UI states with explicit recovery actions are implemented in src/components/research/Workspace.tsx "
    "(Workspace), src/features/assessment/AIExplanation.tsx (AIExplanation), src/components/research/DatabaseEvaluations.tsx "
    "(DatabaseEvaluations), and src/components/research/Support.tsx (Support).",
    [("src/components/research/Workspace.tsx", ["Workspace"]),
     ("src/features/assessment/AIExplanation.tsx", ["AIExplanation"]),
     ("src/components/research/DatabaseEvaluations.tsx", ["DatabaseEvaluations"]),
     ("src/components/research/Support.tsx", ["Support"])],
    [("__tests__/interactions.test.tsx", ["marks the form busy and announces that it is waiting, without inventing progress", 'keeps the message on screen and retries the same request on "Try again"']),
     ("__tests__/workspace.test.tsx", ["support checkout failure keeps a retryable UI"]),
     ("__tests__/ai-explanation.test.tsx", ["loading, failure, retry and success preserve result"])],
    "None.",
)
catalog_ref(
    33,
    "React component composition reuses design-system primitives in src/components/ui/index.tsx (PageHeader, Section) and composes "
    "src/components/research/Workspace.tsx with ImportLive and Support across application routes.",
    [("src/components/ui/index.tsx", ["PageHeader", "Section"]),
     ("src/components/research/Workspace.tsx", ["Workspace"]),
     ("src/components/research/ImportLive.tsx", ["ImportLive"])],
    [("__tests__/navigation.test.tsx", ["renders identity, principles, roadmap and the intended-use statement"]),
     ("__tests__/workspace.test.tsx", ["disabled accounts preserve public assessment access"])],
    "None.",
)
catalog_ref(
    34,
    "Responsive layout and styling uses CSS grid, Flexbox, fluid clamp typography, focus outlines, and mobile media "
    "queries in src/styles/workspace.css (workspace-page, workspace-form) and the V2 design tokens in src/styles/tokens.css.",
    [("src/styles/workspace.css", ["workspace-page", "workspace-form", "workspace-users"]),
     ("src/components/shell/SiteHeader.tsx", ["SiteHeader"])],
    [("__tests__/navigation.test.tsx", ["offers the same sections on narrow screens, behind a labelled disclosure"]),
     ("__tests__/workspace.test.tsx", ["disabled accounts preserve public assessment access"])],
    "Playwright overflow and accessibility checks for every route and viewport are scripted in scripts/verify_layout.cjs outside default Jest runs.",
)
catalog_ref(
    36,
    "State management with React useState drives multi-step clinical forms, authentication tabs, and import state "
    "transitions in src/components/research/Workspace.tsx (Workspace), src/components/research/Support.tsx (Support), "
    "and src/features/assessment/AssessmentForm.tsx (AssessmentForm).",
    [("src/components/research/Workspace.tsx", ["Workspace"]),
     ("src/components/research/Support.tsx", ["Support"]),
     ("src/features/assessment/AssessmentForm.tsx", ["AssessmentForm"])],
    [("__tests__/workspace.test.tsx", ["controlled sign-in submits credentials and displays a safe error", "research CSV workflow creates a batch and submits multipart data"]),
     ("__tests__/interactions.test.tsx", ["returns to the form with the same inputs, and can reopen the last result"])],
    "None.",
)
catalog_ref(
    41,
    "MongoDB schema modeling enforces strict $jsonSchema document validators in backend/app/db/mongo_setup.py "
    "(FEEDBACK_SCHEMA, EVENT_SCHEMA, setup) paired with Pydantic extra=forbid schemas in "
    "backend/app/api/endpoints/feedback.py (FeedbackCreate, FeedbackUpdate).",
    [("backend/app/db/mongo_setup.py", ["FEEDBACK_SCHEMA", "EVENT_SCHEMA", "setup"]),
     ("backend/app/api/endpoints/feedback.py", ["FeedbackCreate", "FeedbackUpdate"])],
    [("backend/tests/test_feedback_crud.py", ["test_invalid_feedback_is_rejected_before_any_storage", "test_embedded_metadata_and_referenced_events_are_enforced_by_the_validators"]),
     ("backend/tests/test_workspace_services.py", ["test_real_mongo_validator_indexes_relations_and_delete"])],
    "Needs MONGODB_URI with replica-set support for database-side validator setup.",
)
catalog_ref(
    42,
    "Filtering, ordering, and grouping are implemented in SQL in backend/app/db/research.py (EVALUATION_TABLE_SQL, "
    "VERSION_COVERAGE_SQL, UNEVALUATED_COHORTS_SQL) and in MongoDB in backend/app/api/endpoints/feedback.py "
    "(research_feedback, feedback_summary).",
    [("backend/app/db/research.py", ["EVALUATION_TABLE_SQL", "VERSION_COVERAGE_SQL", "UNEVALUATED_COHORTS_SQL"]),
     ("backend/app/api/endpoints/feedback.py", ["research_feedback", "feedback_summary"])],
    [("backend/tests/test_research_db.py", ["test_inner_join_returns_each_metric_with_its_version_and_cohort", "test_left_join_keeps_versions_without_evaluations", "test_anti_join_lists_cohorts_never_evaluated"]),
     ("backend/tests/test_feedback_crud.py", ["test_filtered_summary_uses_match_before_group_and_counts_correctly"])],
    "Needs DATABASE_URL for PostgreSQL queries and MONGODB_URI for feedback filtering/aggregation.",
)
catalog_ref(
    43,
    "SQL query-performance indexing is declared in backend/app/db/sql/001_research_schema.sql "
    "(evaluations_model_version_idx, evaluations_cohort_idx), 003_accounts_operations.sql (refresh_sessions_expiry_idx, "
    "upload_batches_owner_idx), and prisma/schema.prisma (Evaluation), verified with EXPLAIN on 20,000 synthetic PostgreSQL rows.",
    [("backend/app/db/sql/001_research_schema.sql", ["evaluations_model_version_idx", "evaluations_cohort_idx"]),
     ("backend/app/db/sql/003_accounts_operations.sql", ["refresh_sessions_expiry_idx", "upload_batches_owner_idx"]),
     ("prisma/schema.prisma", ["Evaluation"])],
    [("backend/tests/test_workspace_services.py", ["test_real_postgres_planner_uses_the_declared_indexes"])],
    "Needs DATABASE_URL (PostgreSQL); patient/clinical indexes do not exist because zero clinical tables exist.",
)
catalog_ref(
    46,
    "Relational schema design with PK/FK constraints is defined in backend/app/db/sql/003_accounts_operations.sql "
    "(users, roles, user_roles, oauth_accounts, refresh_sessions, upload_batches) and 001_research_schema.sql "
    "(evaluations, metrics).",
    [("backend/app/db/sql/003_accounts_operations.sql", ["users", "roles", "user_roles", "oauth_accounts", "refresh_sessions", "upload_batches"]),
     ("backend/app/db/sql/001_research_schema.sql", ["evaluations", "metrics"])],
    [("backend/tests/test_research_db.py", ["test_schema_declares_the_relationships", "test_foreign_keys_reject_orphan_rows", "test_unique_constraints_and_cascade_preserve_normalization"])],
    "Requires PostgreSQL DATABASE_URL.",
)
catalog_ref(
    47,
    "SQL JOINs are implemented in backend/app/db/research.py (EVALUATION_TABLE_SQL INNER JOINs, VERSION_COVERAGE_SQL "
    "LEFT JOIN + GROUP BY, UNEVALUATED_COHORTS_SQL anti-join, research_evaluations).",
    [("backend/app/db/research.py", ["EVALUATION_TABLE_SQL", "VERSION_COVERAGE_SQL", "UNEVALUATED_COHORTS_SQL", "research_evaluations"])],
    [("backend/tests/test_research_db.py", ["test_inner_join_returns_each_metric_with_its_version_and_cohort", "test_left_join_keeps_versions_without_evaluations", "test_anti_join_lists_cohorts_never_evaluated"])],
    "Requires PostgreSQL DATABASE_URL.",
)
catalog_ref(
    50,
    "Payment gateway integration is implemented in backend/app/api/endpoints/payments.py (Stripe test-mode Checkout "
    "session creation with idempotency_key, livemode=False enforcement, and HMAC webhook signature verification in "
    "webhook/record_event) and src/components/research/Support.tsx.",
    [("backend/app/api/endpoints/payments.py", ["enabled", "Checkout", "create_checkout", "checkout", "record_event", "webhook"]),
     ("src/components/research/Support.tsx", ["Support"])],
    [("backend/tests/test_workspace_workflows.py", ["test_checkout_and_verified_idempotent_webhook", "test_checkout_provider_failure"]),
     ("__tests__/workspace.test.tsx", ["support checkout failure keeps a retryable UI", "support displays disabled configuration honestly"])],
    "Stripe calls are exercised with signed webhook fixtures and mocked checkout responses; live test-mode checkout requires PAYMENTS_ENABLED=true, sk_test_ STRIPE_SECRET_KEY, and STRIPE_WEBHOOK_SECRET.",
)
catalog_ref(
    53,
    "WebSocket / real-time communication is implemented in backend/app/api/endpoints/realtime.py (live WebSocket "
    "verifying Origin, first-frame JWT, rate limit, and batch ownership while streaming PostgreSQL snapshots and "
    "heartbeats) and src/components/research/ImportLive.tsx (reconnect backoff and authenticated HTTP polling fallback).",
    [("backend/app/api/endpoints/realtime.py", ["Hello", "snapshot", "live"]),
     ("src/components/research/ImportLive.tsx", ["ImportLive", "createImportStatusHandler", "SOCKET_ATTEMPTS", "POLL_MS"])],
    [("backend/tests/test_workspace_workflows.py", ["test_websocket_auth_and_durable_status"]),
     ("__tests__/import-live.test.tsx", ["socket authenticates in a message and accepts only valid batch status", "a server refusal switches to authenticated status polling and keeps manual refresh", "polling errors back off and unmount stops all timers"])],
    "Vercel serverless functions cannot host persistent WebSocket servers and automatically fall back to authenticated HTTP polling in ImportLive.tsx; live WS runs on ASGI/Docker hosts.",
)


# Mapping from catalog number -> (PRD, HLD, LLD) sections for end-to-end traceability.
DOC_TRACE = {
    1: ("PRD §4, §6, §10", "HLD §11", "LLD §1, §2, §13"),
    2: ("PRD §4, §11", "HLD §11", "LLD §13"),
    3: ("PRD §4, §6, §10", "HLD §11", "LLD §2, §13"),
    4: ("PRD §8", "HLD §5, §18", "LLD §2, §7, §14"),
    5: ("PRD §4, §6, §8", "HLD §6", "LLD §1, §4"),
    6: ("PRD §4, §10", "HLD §6", "LLD §1, §4"),
    7: ("PRD §4, §6, §8", "HLD §6", "LLD §4, §5"),
    8: ("PRD §7, §8", "HLD §9", "LLD §8"),
    9: ("PRD §3, §4, §6", "HLD §6", "LLD §1, §4"),
    10: ("PRD §7", "HLD §4, §16", "LLD §1, §3"),
    11: ("PRD §4, §6", "HLD §12", "LLD §1, §9"),
    12: ("PRD §6, §7", "HLD §4", "LLD §1, §14"),
    13: ("PRD §7, §8", "HLD §5", "LLD §14"),
    14: ("PRD §1, §6, §11", "HLD §10", "LLD §2, §3"),
    15: ("PRD §6, §8", "HLD §4, §5", "LLD §2, §14"),
    16: ("PRD §4, §6", "HLD §4", "LLD §1"),
    17: ("PRD §7, §8", "HLD §4, §18", "LLD §14"),
    18: ("PRD §1, §2", "HLD §1, §2", "LLD §1"),
    19: ("PRD §12", "HLD §17", "LLD §15"),
    20: ("PRD §1, §7", "HLD §16", "LLD §10, §15"),
    21: ("PRD §8", "HLD §18", "LLD §14"),
    22: ("PRD §4, §5", "HLD §3", "LLD §1, §10"),
    23: ("PRD §4", "HLD §3", "LLD §15"),
    24: ("PRD §4, §5", "HLD §3", "LLD §2"),
    25: ("PRD §4, §6", "HLD §3, §10", "LLD §2, §15"),
    26: ("PRD §1, §7", "HLD §3, §16", "LLD §6"),
    27: ("PRD §4, §5", "HLD §3", "LLD §9, §10"),
    28: ("PRD §4", "HLD §3, §14", "LLD §10"),
    29: ("PRD §4", "HLD §3, §12", "LLD §9"),
    30: ("PRD §4", "HLD §3", "LLD §15"),
    31: ("PRD §5, §7", "HLD §3", "LLD §15"),
    32: ("PRD §4, §5", "HLD §3, §14", "LLD §10, §13"),
    33: ("PRD §4", "HLD §3", "LLD §15"),
    34: ("PRD §4", "HLD §3", "LLD §15"),
    35: ("PRD §4", "HLD §3, §14", "LLD §10"),
    36: ("PRD §4, §5", "HLD §3", "LLD §10"),
    37: ("PRD §4, §6, §9", "HLD §8", "LLD §1, §7"),
    38: ("PRD §4, §6, §9", "HLD §8", "LLD §1, §7"),
    39: ("PRD §6, §9", "HLD §8", "LLD §7"),
    40: ("PRD §9", "HLD §8", "LLD §7"),
    41: ("PRD §8, §9", "HLD §8", "LLD §7"),
    42: ("PRD §4, §9", "HLD §7, §8", "LLD §6, §7"),
    43: ("PRD §9", "HLD §7", "LLD §6"),
    44: ("PRD §4, §9", "HLD §7", "LLD §6"),
    45: ("PRD §4, §9", "HLD §3, §7", "LLD §6"),
    46: ("PRD §9", "HLD §7", "LLD §6"),
    47: ("PRD §4, §9", "HLD §7", "LLD §6"),
    48: ("PRD §6, §9", "HLD §7, §8, §12", "LLD §6, §7, §9"),
    49: ("PRD §4, §9", "HLD §9", "LLD §8"),
    50: ("PRD §4, §6, §10", "HLD §13", "LLD §1, §11"),
    51: ("PRD §4, §6", "HLD §15", "LLD §1, §12"),
    52: ("PRD §4, §6", "HLD §3, §7", "LLD §6"),
    53: ("PRD §4, §6", "HLD §14, §16", "LLD §1, §10"),
}

# Additional concepts displayed by Kalvium Project Assessor beyond the 53-row concepts.json catalog.
EXTRA_ASSESSOR_CONCEPTS = [
    ("Git workflow", "—", FULL, ".github/workflows/verify.yml", "jobs, verify-backend, verify-frontend",
     "tests/test_kalvium_evidence.py; tests/test_data_quarantine.py; .gitignore",
     "test_repository_evidence_is_complete_and_current; test_workflow_runs_only_classified_safe_tests_under_quarantine",
     "GitHub repository rules / Actions runner", "None.", "PRD §12", "HLD §17", "LLD §15"),
    ("Streaming responses", "—", MISSING, "backend/app/ai/client.py", "provider_parse (non-streaming structured JSON)",
     "backend/tests/test_ai_explanation.py",
     "test_success (verifies single JSON ExplanationResponse, not HTTP SSE streaming)",
     "N/A", "LLM HTTP/SSE streaming is not implemented (`chat.completions.parse` returns a single JSON response); WebSocket frames exist only for import progress in `realtime.py`.",
     "PRD §2", "HLD §11, §14", "LLD §10, §13"),
    ("Function calling / tool use", "—", MISSING, "backend/app/ai/prompts/explanation_v2.py", "SYSTEM (explicitly forbids tool use)",
     "backend/tests/test_ai_explanation.py",
     "test_prompt",
     "N/A", "OpenAI function calling / tool definitions are not implemented; `explanation_v2.py` explicitly forbids tool execution.",
     "PRD §2", "HLD §11", "LLD §13"),
    ("RAG — embeddings and vector retrieval", "—", MISSING, "backend/app/ai/prompts/explanation_v2.py", "SYSTEM (fixed prompt only, no vector store)",
     "backend/tests/test_ai_explanation.py",
     "test_prompt",
     "N/A", "Embeddings, vector indexes, and retrieval-augmented generation are not implemented.",
     "PRD §2", "HLD §11", "LLD §13"),
    ("LLM evaluation sets", "—", PARTIAL, "backend/tests/test_ai_explanation.py", "test_refusal, test_schema_constraints, test_sdk_timeout_and_rate_limit_mapping",
     "backend/tests/test_ai_explanation.py; backend/tests/test_ai_security.py",
     "test_success; test_refusal; test_schema_constraints; test_endpoint_rejects_before_provider",
     "Mocked OpenAI SDK transport", "Contract, refusal, and schema tests pass against mocked transport, but no multi-prompt clinical prose benchmark dataset exists.",
     "PRD §4, §12", "HLD §11", "LLD §13, §15"),
    ("Prompt injection awareness and defenses", "—", FULL, "backend/app/ai/prompts/explanation_v2.py", "SYSTEM, VERSION; ai/schemas.py ExplanationRequest; ai/security.py verify",
     "backend/tests/test_ai_explanation.py; backend/tests/test_ai_security.py",
     "test_invalid; test_prompt; test_endpoint_rejects_before_provider; test_claim_validation",
     "AI_SIGNING_KEY (>=32 chars), REDIS_URL or AI_USAGE_DB", "Unvalidated free text is never accepted; prompt injects untrusted derived JSON behind signed capability JWTs and checks output factor/direction parity.",
     "PRD §4, §8", "HLD §11, §18", "LLD §4, §13"),
    ("Token and cost monitoring", "—", PARTIAL, "backend/app/ai/security.py", "MAX_TOKEN_ATTEMPTS, reserve, complete; ai/client.py max_completion_tokens=1800",
     "backend/tests/test_ai_security.py; backend/tests/test_ai_explanation.py",
     "test_failed_attempt_can_retry_success_is_one_time_and_attempts_are_bounded; test_global_limit; test_provider_failure_does_not_bypass_global_quota",
     "AI_DAILY_LIMIT, AI_MINUTE_LIMIT, REDIS_URL or AI_USAGE_DB", "Enforces atomic attempt caps and `max_completion_tokens=1800`, but does not aggregate OpenAI token-usage counters or USD cost telemetry.",
     "PRD §4, §10", "HLD §9, §11", "LLD §8, §13"),
    ("Multi-step agent", "—", MISSING, "backend/app/ai/client.py", "explain (single-shot structured parse only)",
     "backend/tests/test_ai_explanation.py",
     "test_success",
     "N/A", "Multi-step agent loops, planners, and autonomous tool orchestration are not implemented; explanations execute a single-turn parse call.",
     "PRD §2", "HLD §11", "LLD §13"),
    ("Writing unit tests", "—", FULL, "scripts/ci/test_classification.py", "CLASSIFICATION, ci_safe",
     "backend/tests/test_stage1.py; __tests__/clinicalFormat.test.ts; tests/test_kalvium_evidence.py",
     "test_startup_validation_success; words a probability as people out of 100; test_repository_evidence_is_complete_and_current",
     "pytest (backend/requirements-test.txt) & Jest (package.json)", "None.",
     "PRD §12", "HLD §17", "LLD §15"),
    ("3rd-party API integration", "—", CREDENTIALS, "backend/app/ai/client.py", "provider_parse; oauth.py google_client; payments.py create_checkout",
     "backend/tests/test_ai_explanation.py; backend/tests/test_workspace_oauth.py; backend/tests/test_workspace_workflows.py",
     "test_success; test_google_callback_real_claim_validation; test_checkout_and_verified_idempotent_webhook",
     "OPENAI_API_KEY, GOOGLE_CLIENT_ID/SECRET, STRIPE_SECRET_KEY/WEBHOOK_SECRET", "OpenAI, Google OIDC, and Stripe are verified with mocked/synthetic transports and signatures; live external calls require owner credentials.",
     "PRD §10", "HLD §6, §11, §13", "LLD §4, §11, §13"),
]


def render_traceability(records):
    out = [
        "# CardioVanta — Complete Kalvium Concept Traceability Matrix",
        "",
        "<!-- Generated by scripts/build_viva_docs.py from docs/viva/concepts.json. -->",
        "",
        "Complete audit mapping all **53 canonical catalog concepts** plus **10 additional Kalvium Project Assessor inventory items** (**63 concepts total**) directly to verified source code, symbols, named automated tests, configuration requirements, honest limitations, and `PRD.md`/`HLD.md`/`LLD.md` sections.",
        "",
        "> **Verification Boundary:** Statuses reflect the actual `main` codebase. `NEEDS_CREDENTIALS` items pass against synthetic/mocked transports without live third-party secrets; `DEPLOY_PENDING` items are verified locally/CI without claiming unverified external hosted execution; `PARTIAL` and `NOT_IMPLEMENTED` items reflect honest scope boundaries without fabricating features.",
        "",
        "| Concept | Points | Status | Primary source | Symbol | Supporting tests | Test names | Configuration | Limitations | PRD | HLD | LLD |",
        "|---|---:|---|---|---|---|---|---|---|---|---|---|",
    ]
    for rec in records:
        n = rec["number"]
        first_src = rec["source_refs"][0]
        src_link = link(first_src["path"])
        syms = code_list(first_src["symbols"])
        t_files = "; ".join(link(t["path"], t["path"].rsplit("/", 1)[-1]) for t in rec["test_refs"])
        t_names = "; ".join(test_list(t["path"], t["tests"]) for t in rec["test_refs"])
        prd_ref, hld_ref, lld_ref = DOC_TRACE[n]
        cfg = rec["configuration"].replace("|", "/")
        lim = rec["limitation"].replace("|", "/")
        out.append(
            f"| {rec['concept']} | {rec['points']} | `{rec['final']}` | {src_link} | {syms} | "
            f"{t_files} | {t_names} | {cfg} | {lim} | [PRD](../../PRD.md) ({prd_ref}) | [HLD](../../HLD.md) ({hld_ref}) | [LLD](../../LLD.md) ({lld_ref}) |"
        )
    for name, pts, st, src, syms, t_files_raw, t_names_raw, cfg, lim, prd_ref, hld_ref, lld_ref in EXTRA_ASSESSOR_CONCEPTS:
        src_link = link(src)
        t_files = "; ".join(link(p.strip(), p.strip().rsplit("/", 1)[-1]) for p in t_files_raw.split(";"))
        out.append(
            f"| {name} | {pts} | `{st}` | {src_link} | `{syms}` | {t_files} | `{t_names_raw}` | {cfg} | {lim} | [PRD](../../PRD.md) ({prd_ref}) | [HLD](../../HLD.md) ({hld_ref}) | [LLD](../../LLD.md) ({lld_ref}) |"
        )
    out.append("")
    return "\n".join(out)


def link(path, text=None):
    if (ROOT / path).is_file():
        return f"[{text or path}](../../{path})"
    return f"`{path}`"


def code_list(names):
    return ", ".join(f"`{name.strip(chr(34))}`" for name in names)


def test_list(path, names):
    if path.endswith(".py"):
        return ", ".join(f"`{name}`" for name in names)
    return ", ".join(f"“{name}”" for name in names)


def kalvium_rows(records):
    by_number = {r["number"]: r for r in records}
    return [(c, by_number[c["catalog"]]) for c in CHECKLIST]


def anchor(c):
    slug = "".join(ch for ch in f"{c['number']}. {c['name']}".lower() if ch.isalnum() or ch in " -_")
    return "#" + slug.replace(" ", "-")


def render_evidence_map(records):
    rows = kalvium_rows(records)
    out = ["# CardioVanta assessor evidence map", "",
           "<!-- Generated by scripts/build_viva_docs.py from docs/viva/concepts.json. Do not edit by hand; "
           "scripts/ci/verify_kalvium_evidence.py fails CI if this file is stale. -->", "",
           "Each concept below links to the code that implements it and the tests that prove it. The code and tests are "
           "the proof; this page is only a map. Every path, symbol and test name here is checked against the repository "
           "on every CI run by `scripts/ci/verify_kalvium_evidence.py`.", "",
           "* Concept list: [kalvium_checklist.json](kalvium_checklist.json), the 17 concepts the Kalvium Project "
           "Assessor reported as \"Not implemented\".",
           "* Machine-readable catalog: [concepts.json](concepts.json) (all 53 concepts; these 17 carry `kalvium`, "
           "`source_refs`, `test_refs` and `limitation`).",
           "* Audit and judgement calls: [KALVIUM_17_CONCEPT_AUDIT.md](KALVIUM_17_CONCEPT_AUDIT.md).",
           "* All 53 concepts: [53-concept-implementation-matrix.md](53-concept-implementation-matrix.md).", "",
           "## Index", "", "| # | Concept | Status | Primary source | Catalog # |", "|---:|---|---|---|---:|"]
    for c, r in rows:
        out.append(f"| {c['number']} | [{c['name']}]({anchor(c)}) | {KALVIUM_STATUS[r['final']]} | "
                   f"{link(r['source'])} | {r['number']} |")
    for c, r in rows:
        out += ["", f"## {c['number']}. {c['name']}", "",
                f"**{KALVIUM_STATUS[r['final']]}** · {c['points']} points · catalog #{r['number']} (`{r['final']}`)", "",
                r["evidence"], "", "| | |", "|---|---|"]
        out += [f"| Source | {link(ref['path'])}: {code_list(ref['symbols'])} |" for ref in r["source_refs"]]
        out += [f"| Tests | {link(ref['path'])}: {test_list(ref['path'], ref['tests'])} |" for ref in r["test_refs"]]
        out += [f"| Demonstration | {r['demo']} |", f"| Limitation | {r['limitation']} |"]
    out += ["", "## Accurate boundaries", "",
            "- Feedback documents never hold personal or clinical data. MongoDB has no foreign keys, so the `$jsonSchema` "
            "validators and the API enforce the `feedback_events` reference.",
            "- The TypeScript/Next.js server-side ORM is Prisma Client (`prisma/schema.prisma`, `src/lib/prisma.ts`, "
            "`src/lib/prismaResearch.ts`) mapped read-only onto the existing research schema; FastAPI continues to use "
            "SQLAlchemy 2 (`backend/app/db/orm.py`) for accounts and operations, and `backend/app/db/sql/` remains the "
            "sole schema migration mechanism.",
            "- The feedback edit-token SHA-256 digest is **not** password hashing; account passwords use Argon2id.",
            "- Redis caches only public research evaluations; it never stores clinical input, predictions or tokens.",
            "- Accounts, Redis-backed rate limits and the Vercel cron stay disabled until their configuration "
            "(`AUTH_ENABLED`, `REDIS_URL`, `JWT_SIGNING_KEY`, `CRON_SECRET`, an HTTPS `APP_ORIGIN`) is reviewed and set. "
            "A scheduled Vercel invocation has not been observed.",
            "- Database tests run against real PostgreSQL, MongoDB and Redis service containers in CI, which fails rather "
            "than skips when a test database is missing.", ""]
    return "\n".join(out)


AUDIT_BEGIN = "<!-- BEGIN GENERATED: scripts/build_viva_docs.py -->"
AUDIT_END = "<!-- END GENERATED -->"


def render_audit_table(records):
    rows = kalvium_rows(records)
    totals = Counter(KALVIUM_STATUS[r["final"]] for _, r in rows)
    out = [AUDIT_BEGIN, "", "| Status | Count |", "|---|---:|"]
    out += [f"| {status} | **{totals.get(status, 0)}** |" for status in ("IMPLEMENTED", "PARTIAL", "MISSING")]
    out += ["", "IMPLEMENTED means source code plus passing automated tests. The cron concept's catalog status is "
            "`DEPLOY_PENDING`: implemented and tested, with its hosted run listed as a limitation.", "",
            "| # | Concept | Status | Primary source: symbols | Tests | Limitation |", "|---:|---|---|---|---|---|"]
    for c, r in rows:
        first = r["source_refs"][0]
        tests = "; ".join(f"{link(t['path'], t['path'].rsplit('/', 1)[-1])}: {test_list(t['path'], t['tests'])}"
                          for t in r["test_refs"])
        out.append(f"| {c['number']} | {c['name']} | {KALVIUM_STATUS[r['final']]} | "
                   f"{link(first['path'])}: {code_list(first['symbols'])} | {tests} | {r['limitation']} |")
    out += ["", AUDIT_END]
    return "\n".join(out)


def splice_audit(text, records):
    start, end = text.index(AUDIT_BEGIN), text.index(AUDIT_END) + len(AUDIT_END)
    return text[:start] + render_audit_table(records) + text[end:]


def apply_checklist(records):
    by_number = {r["number"]: r for r in records}
    for c in CHECKLIST:
        record = by_number[c["catalog"]]
        record["concept"] = c["name"]
        record["kalvium"] = dict(number=c["number"], name=c["name"], points=c["points"])
        if c.get("catalog_aliases"):
            record["aliases"] = c["catalog_aliases"]


def build(records):
    """Every generated file as {path relative to docs/viva: text}. Pure apart from reading the audit document, so
    scripts/ci/verify_kalvium_evidence.py can regenerate in memory and detect stale committed files."""
    assert len(records) == len(evidence) == 53
    apply_checklist(records)
    files = {}
    intro = """# 53-concept implementation matrix

Recorded 2026-11-28 on branch `feature/complete-53-viva-concepts` (based on `origin/main` e6b7250); regenerated
2026-11-30 on `feat/viva-assessor-expansion` (PR #8). The 17 concepts on the Kalvium checklist are mapped to exact
source symbols and test names in [ASSESSOR_EVIDENCE_MAP.md](ASSESSOR_EVIDENCE_MAP.md).
Statuses (see CONTINUATION_REPORT.md for the audit behind them):

* **FULL**: fully implemented and tested. Database, cache and rate-limit behaviour was tested against real services
  (PostgreSQL 16.6, MongoDB 7.0.14 replica set, Redis 5.0.14), not mocks.
* **DEPLOY_PENDING**: implemented and tested; verification in the target deployment is still outstanding.
* **NEEDS_CREDENTIALS**: implemented and tested with mocked providers; a live demonstration needs the owner's
  credentials (Google, OpenAI, Stripe test keys). No live provider call or payment is claimed.
* **PARTIAL** / **NOT_IMPLEMENTED**: none at present.

FULL does not mean this branch is deployed.

| # | Exact concept | Rubric category | Points | Initial | Final | Source / symbol | Test evidence | Demonstration / final proof | External configuration / outstanding |
|---:|---|---|---:|---|---|---|---|---|---|
"""
    rows, guide = [], ["# Viva demonstration guide\n\nUse synthetic inputs and metadata only. Start with [setup and verification](SETUP_AND_VERIFICATION.md).\nRead the status on each concept before claiming completion. Mocked tests are not live provider/deployment proof.\n"]
    for record in records:
        n = record["number"]; item = evidence[n]
        assert (ROOT / item["source"]).exists(), item["source"]
        for test in item["tests"].split("; "):
            if test.endswith((".py", ".tsx", ".ts", ".yml")):
                assert (ROOT / test).exists(), test
        record.update(item)
        refs = "; ".join(link(p) for p in item["tests"].split("; "))
        pending = item["pending"] or "Local implementation proof passed; no new deployment claimed."
        rows.append(f"| {n} | {record['concept']} | {record['category']} | {record['points']} | {record['initial']} | {item['final']} | {link(item['source'])}: {item['symbol']} | {refs} | {item['demo']} | {item['configuration']}. {pending} |")
        guide.append(f"## {n}. {record['concept']}\n\n**{record['category']} · {record['points']} points · {LABELS[item['final']]}**\n\n"
                     f"**Meaning and purpose:** {item['meaning']}\n\n**Open:** {link(item['source'])} — `{item['symbol']}`.\n\n"
                     f"**Demonstration and expected behavior:** {item['demo']}\n\n**Automated evidence:** {refs}.\n\n"
                     f"**Viva explanation:** “{item['meaning']}”\n\n**Configuration:** {item['configuration']}.\n\n**Verification limit:** {pending}\n")
        if "kalvium" in record:
            sources = "; ".join(f"{link(r['path'])}: {code_list(r['symbols'])}" for r in item["source_refs"])
            checks = "; ".join(f"{link(r['path'])}: {test_list(r['path'], r['tests'])}" for r in item["test_refs"])
            guide[-1] += (f"\n**Kalvium checklist #{record['kalvium']['number']}.** {item['evidence']}\n\n"
                          f"**Source symbols:** {sources}.\n\n**Named tests:** {checks}.\n")
    totals = Counter(r['final'] for r in records)
    summary = " · ".join(f"{LABELS[k]}: {totals.get(k, 0)}" for k in (FULL, DEPLOY, CREDENTIALS, PARTIAL, MISSING))
    files["53-concept-implementation-matrix.md"] = (intro + "\n".join(rows) + "\n").replace(
        "Statuses (see", f"**{summary}**\n\nStatuses (see", 1)
    files["VIVA_DEMONSTRATION_GUIDE.md"] = "\n".join(guide)
    files["concepts.json"] = json.dumps(records, indent=2, ensure_ascii=False) + "\n"
    categories = {}
    for row in records:
        categories.setdefault(row['category'], Counter())['total'] += 1
        categories[row['category']][row['final']] += 1
    files["ASSESSOR_EVIDENCE_MAP.md"] = render_evidence_map(records)
    files["KALVIUM_FIVE_MANDATORY_EVIDENCE.md"] = render_five_mandatory(records)
    files["KALVIUM_CONCEPT_TRACEABILITY.md"] = render_traceability(records)
    audit = (DEST / "KALVIUM_17_CONCEPT_AUDIT.md").read_text(encoding="utf-8").replace("\r\n", "\n")
    files["KALVIUM_17_CONCEPT_AUDIT.md"] = splice_audit(audit, records)
    files["scorecard.json"] = json.dumps(dict(totals=dict(totals), labels=LABELS, categories=categories), indent=2) + "\n"
    return files, totals


def main():
    files, totals = build(records)
    for name, text in files.items():
        (DEST / name).write_text(text, encoding="utf-8", newline="\n")
    print(dict(totals))


if __name__ == "__main__":
    main()
