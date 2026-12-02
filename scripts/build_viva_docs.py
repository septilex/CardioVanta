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
proof(2, "backend/app/ai/prompts/explanation_v1.py", "SYSTEM, VERSION", "backend/tests/test_ai_explanation.py",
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
      "Inspect /api rewrites, run deployment configuration and minimal-runtime tests, then GET /api/v1/health locally: status ok. No new Vercel deployment was performed.", "Vercel project settings for deployment")
proof(11, "backend/app/api/endpoints/imports.py", "upload; parse_csv and write_rows in services/imports.py", FLOW+"; "+SERVICES+"; __tests__/workspace.test.tsx",
      "File handling bounds multipart input, validates every CSV row, and imports only research evaluation metadata inside one transaction.",
      "Sign in as researcher, create an import, submit the header template with approved metadata. Valid rows commit; unknown columns, invalid UTF-8, unsafe filenames and duplicate metrics fail without partial writes.", AUTH+"; existing model/cohort records", REAL+" End to end through the standalone Next.js proxy: upload 200, two rows committed.", FULL)
proof(12, "backend/app/main.py", "http_exception_handler; account/import/feedback endpoint responses", FLOW+"; backend/tests/test_stage6_security.py",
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
      "Run the classified safe pytest suite and Jest. Show local skips explicitly and the CI rules that fail rather than skip when service URLs are missing.", "Real-service suites verified locally (see 37-49); this branch's CI run happens when it is pushed")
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
proof(23, "src/components/shell/AppNav.tsx", "AppSidebar, MobileNav", "__tests__/navigation.test.tsx",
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
proof(33, "src/components/shell/DocShell.tsx", "DocShell composing Workspace, Support and ImportLive", "__tests__/workspace.test.tsx; __tests__/page.test.tsx",
      "Component composition reuses the navigation/layout frame while isolating interactive account, import and support behavior.",
      "Open the server page wrapping Workspace in DocShell, then inspect ImportLive as a child receiving batch state and an update callback.")
proof(34, "src/app/workspace.css", "workspace-page, workspace-form, mobile media query", "__tests__/workspace.test.tsx; scripts/verify_workspace_ui.cjs; docs/viva/evidence/visual-check.json",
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
        "document (201), read_feedback fetches it by ObjectId (200), update_feedback applies a validated $set (200) and "
        "delete_feedback removes it (204). Changing or deleting requires the one-time edit token, of which only a SHA-256 "
        "digest is stored (backend/app/db/mongo.py).",
        [(FEEDBACK, ["create_feedback", "read_feedback", "update_feedback", "delete_feedback", "_authorise"]),
         ("backend/app/db/mongo.py", ["collection", "new_edit_token", "token_hash", "token_matches", "public_view"])],
        [(CRUD, ["test_full_crud_cycle", "test_changes_need_the_right_token", "test_unknown_or_malformed_ids_are_404",
                 "test_only_a_hash_of_the_edit_token_is_kept", "test_empty_update_is_rejected"])],
        "Needs MONGODB_URI; without it every feedback route returns 503.")
kalvium(12, "HTTP status codes are set deliberately in backend/app/main.py (validation_exception_handler returns 422, "
        "http_exception_handler passes each endpoint's status through, predictions_unavailable_handler returns 503) and "
        "in the endpoints: 200 on read/health, 201 on create and registration, 204 on delete and logout, 400 on invalid "
        "webhook/live-mode payloads, 401/403 for missing or insufficient credentials, 404 for unknown resources, 409 for "
        "conflicts, 413 for oversized bodies, 429 for rate limits, 503 when an optional service is unavailable, and 504 "
        "on upstream AI timeouts.",
        [("backend/app/main.py", ["validation_exception_handler", "http_exception_handler",
                                  "predictions_unavailable_handler"]),
         (FEEDBACK, ["create_feedback", "delete_feedback", "_error"]),
         ("backend/app/api/endpoints/accounts.py", ["register", "login", "logout", "set_role"]),
         ("backend/app/api/body_limit.py", ["WorkspaceBodyLimit"])],
        [("backend/tests/test_http_status_codes.py", ["test_status_200_201_204_success_paths",
                                                      "test_status_400_401_403_404_409_client_errors",
                                                      "test_status_413_422_429_503_504_limits_validation_and_upstream",
                                                      "test_error_responses_never_leak_secrets_or_clinical_inputs"]),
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
        "is unavailable the endpoint falls back to PostgreSQL. Redis also backs the atomic Lua rate limiter "
        "(LIMIT_SCRIPT, limit). Only public research metadata is cached; no prediction, clinical input or token is.",
        [("backend/app/services/shared.py", ["CACHE_KEY", "cache_read", "cache_write", "invalidate_research",
                                             "LIMIT_SCRIPT", "limit"]),
         ("backend/app/api/endpoints/research.py", ["get_research_evaluations"]),
         ("backend/app/api/endpoints/imports.py", ["upload"])],
        [(SEC, ["test_cache_hit_invalidation_and_unavailable", "test_rate_limit_concurrency_ttl_and_outage"]),
         (SERVICES, ["test_real_redis_atomic_rate_cache_expiry_and_ai",
                     "test_real_redis_research_cache_miss_hit_invalidation_and_fallback"])],
        "Production Redis is optional and unused until REDIS_URL is set.")
kalvium(52, "Server-side rendering is implemented in src/app/research/evaluations/page.tsx: the route exports "
        "dynamic = \"force-dynamic\", so the async Server Component ResearchEvaluationsPage runs on every request, loads "
        "the live evaluations through loadEvaluationsOnServer (via RESEARCH_API_ORIGIN with cache: \"no-store\", or "
        "directly from PostgreSQL via Prisma Client in src/lib/prismaResearch.ts) and sends a finished HTML table. "
        "src/app/platform-status/page.tsx renders request-time service health the same way.",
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
         ("__tests__/platform-status.test.tsx", ["server renders current status and a checked timestamp",
                                                 "fails safely when the backend cannot be reached"])],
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
                                                   "test_secrets_never_reach_the_browser_bundle",
                                                   "test_production_auth_requires_https_origin_and_secure_cookies",
                                                   "test_deployment_docs_describe_external_secrets_without_credentials"])],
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
        "bounds and categorical codes). src/app/assessment/page.tsx validates the current step on Continue (goNext) and "
        "every step on submit (handleSubmit), opens the first invalid step, focuses the field and shows an inline "
        "FieldError announced with role=\"alert\" and linked by aria-describedby. The API's Pydantic model stays "
        "authoritative.",
        [("src/lib/assessmentValidation.ts", ["validateField", "validateFields", "firstInvalid", "AGE_INPUT_LIMITS"]),
         ("src/app/assessment/page.tsx", ["FieldError", "goNext", "handleSubmit", "focusField"])],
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


def mandatory_ref(n, text, sources, checks, limitation="None."):
    """Attach structured source_refs, test_refs, evidence and limitation for mandatory frontend concepts."""
    item = evidence[n]
    if sources[0][0] != item["source"]:
        raise ValueError(f"concept {n}: primary source {sources[0][0]} differs from {item['source']}")
    tests = item["tests"].split("; ")
    tests += [path for path, _ in checks if path not in tests]
    item.update(tests="; ".join(tests), evidence=text, limitation=limitation,
                source_refs=[dict(path=p, symbols=s) for p, s in sources],
                test_refs=[dict(path=p, tests=t) for p, t in checks])


mandatory_ref(
    27,
    "JavaScript async/await is implemented in src/lib/workspace.ts (workspaceRequest, refreshAccount), "
    "src/lib/api.ts (predict), and src/app/assessment/page.tsx (runPrediction): async functions await fetch(), "
    "await JSON parsing, chain dependent sequential calls (refreshAccount -> create batch -> upload file), "
    "handle rejected Promises cleanly, and restore loading and error state in try/catch/finally.",
    [("src/lib/workspace.ts", ["workspaceRequest", "refreshAccount"]),
     ("src/lib/api.ts", ["predict"]),
     ("src/app/assessment/page.tsx", ["runPrediction"])],
    [("__tests__/async.test.ts", [
        "workspaceRequest awaits fetch and parses JSON on 200 and returns null on 204",
        "workspaceRequest rejects with parsed detail and Retry-After on 429",
        "sequential async operations await refreshAccount before dependent batch creation and upload",
        "predict awaits fetch and throws structured ApiError on failure",
    ]),
     ("__tests__/workspace.test.tsx", ["research CSV workflow creates a batch and submits multipart data"])],
)
mandatory_ref(
    28,
    "JavaScript closures are implemented in src/components/research/ImportLive.tsx: createImportStatusHandler(batchId, onState) "
    "is a closure factory that captures batchId and onState so WebSocket message callbacks retain their batch identity "
    "and ignore stale events from other batches; inside useEffect, report, poll, startPolling, reconnect, alive, and "
    "connect close over stopped, delay, failures, timers, and socket state.",
    [("src/components/research/ImportLive.tsx", ["createImportStatusHandler", "ImportLive"])],
    [("__tests__/import-live.test.tsx", [
        "createImportStatusHandler retains separate captured batchId and onState closures across batches",
        "socket authenticates in a message and accepts only valid batch status",
    ])],
)
mandatory_ref(
    35,
    "Side effects with useEffect are implemented in src/components/research/ImportLive.tsx (WebSocket and polling lifecycle "
    "with timer/socket cleanup on batch change or unmount), src/components/research/DatabaseEvaluations.tsx (fetch with "
    "AbortController cleanup preventing stale updates), and src/app/assessment/AIExplanation.tsx (effect on [result] "
    "resetting state and aborting in-flight requests on dependency change or unmount).",
    [("src/components/research/ImportLive.tsx", ["ImportLive"]),
     ("src/components/research/DatabaseEvaluations.tsx", ["DatabaseEvaluations"]),
     ("src/app/assessment/AIExplanation.tsx", ["AIExplanation"])],
    [("__tests__/useEffectBehaviour.test.tsx", [
        "under Strict Mode, ignores the discarded first request even if it answers last",
        "aborts prior aiEnabled request when result dependency changes and on unmount",
        "closes the previous socket when batch.id changes and leaves one active socket in StrictMode",
    ]),
     ("__tests__/import-live.test.tsx", [
         "polling errors back off and unmount stops all timers",
     ])],
)

OPTIONAL_CHECKLIST = json.loads((DEST / "kalvium_optional_checklist.json").read_text(encoding="utf-8"))["concepts"]


def optional_ref(n, text, sources, checks, limitation="None."):
    """Attach structured source_refs, test_refs, evidence and limitation for optional Kalvium concepts."""
    item = evidence[n]
    if sources[0][0] != item["source"]:
        raise ValueError(f"concept {n}: primary source {sources[0][0]} differs from {item['source']}")
    tests = item["tests"].split("; ")
    tests += [path for path, _ in checks if path not in tests]
    item.update(tests="; ".join(tests), evidence=text, limitation=limitation,
                source_refs=[dict(path=p, symbols=s) for p, s in sources],
                test_refs=[dict(path=p, tests=t) for p, t in checks])


optional_ref(
    6,
    "OAuth / 3rd-party login is implemented in backend/app/api/endpoints/oauth.py using Authlib OIDC: google_client "
    "configures Google OpenID Connect with S256 PKCE; start stores a one-use hashed flow cookie; callback verifies "
    "state, nonce, issuer, audience, expiry, and RS256 ID-token signature; resolve_account requires authenticated linking "
    "for existing email accounts.",
    [("backend/app/api/endpoints/oauth.py", ["google_client", "start", "login", "link", "resolve_account", "callback"])],
    [("backend/tests/test_workspace_oauth.py", ["test_google_callback_real_claim_validation",
                                                "test_secure_linking_never_matches_email_implicitly",
                                                "test_google_client_config_and_authenticated_link_flow"])],
    "State, PKCE, nonce, client configuration, and authenticated account linking are verified with safe synthetic credentials and RSA-256 fixtures; live Google sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
)
optional_ref(
    8,
    "Rate limiting is implemented in backend/app/services/shared.py using an atomic Redis Lua script (LIMIT_SCRIPT, "
    "limit) and trusted proxy identity extraction (anonymous_id), alongside AI reservation quotas in "
    "backend/app/ai/security.py (RESERVE_SCRIPT, reserve). Exceeded limits return 429 with Retry-After; Redis outage "
    "fails closed with 503.",
    [("backend/app/services/shared.py", ["LIMIT_SCRIPT", "limit", "anonymous_id"]),
     ("backend/app/ai/security.py", ["RESERVE_SCRIPT", "reserve"])],
    [(SEC, ["test_rate_limit_concurrency_ttl_and_outage", "test_client_identity_ignores_forwarded_headers_by_default",
            "test_client_identity_uses_rightmost_trusted_proxy_entry"]),
     (SERVICES, ["test_real_redis_atomic_rate_cache_expiry_and_ai"])],
    "Requires REDIS_URL; CLIENT_IP_HEADER should only be set behind a trusted edge such as Vercel (x-real-ip).",
)
optional_ref(
    9,
    "Role-based authorization checks are enforced on the backend in backend/app/auth/security.py (current_user, "
    "require_roles): viewer reads public research, researcher uploads/reviews feedback (backend/app/api/endpoints/imports.py), "
    "and admin manages user roles (backend/app/api/endpoints/accounts.py). Fabricated JWT role claims are ignored in "
    "favor of authoritative PostgreSQL roles.",
    [("backend/app/auth/security.py", ["current_user", "require_roles"]),
     ("backend/app/api/endpoints/accounts.py", ["users", "set_role"]),
     ("backend/app/api/endpoints/imports.py", ["researcher", "create_batch"])],
    [(SEC, ["test_registration_refresh_replay_and_role_guard", "test_jwt_signature_algorithm_and_role_claims"]),
     (FLOW, ["test_upload_auth_and_body_bound"])],
    "Accounts stay disabled until AUTH_ENABLED, DATABASE_URL, REDIS_URL, and JWT_SIGNING_KEY are configured.",
)
optional_ref(
    10,
    "Backend deployment is configured through vercel.json (rewrites and functions bundle inclusion), api/index.py "
    "(Vercel Python serverless ASGI entrypoint), and .github/workflows/verify.yml (deploy and verify-production jobs). "
    "scripts/ci/inspect_vercel_bundle.py verifies bundle size, artifacts, and pinned portable model loading.",
    [("vercel.json", ["rewrites", "functions"]),
     ("backend/app/main.py", ["app", "health_check"]),
     ("scripts/ci/inspect_vercel_bundle.py", ["SERVED_VERSION", "find_function", "probe"])],
    [("backend/tests/test_r3_deployment.py", ["test_vercel_config_includes_runtime_resources",
                                             "test_bundle_resolves_registry_inside_function_and_serves_pinned_model",
                                             "test_deploy_job_pins_exact_vercel_cli_matching_linux_build"]),
     ("backend/tests/test_portable_model.py", ["test_api_serves_without_scikit_learn_scipy_or_pandas"])],
    "PR checks verify packaging and bundle integrity without deploying; production deployment runs only on pushes to main with Vercel secrets.",
)
optional_ref(
    11,
    "File upload handling is implemented in backend/app/api/endpoints/imports.py (create_batch, batch_status, upload) "
    "and backend/app/services/imports.py (parse_csv, write_rows): bounds multipart size (256 KiB), enforces UTF-8 CSV "
    "with simple filenames and 500-row limit, validates research-only columns/metrics, and commits atomically inside "
    "one PostgreSQL transaction. Workspace.tsx submits FormData with client-side preflight checks.",
    [("backend/app/api/endpoints/imports.py", ["create_batch", "batch_status", "upload"]),
     ("backend/app/services/imports.py", ["parse_csv", "write_rows", "MAX_BYTES", "MAX_ROWS"]),
     ("src/components/research/Workspace.tsx", ["Workspace"])],
    [(FLOW, ["test_csv_security", "test_valid_csv", "test_upload_auth_and_body_bound", "test_upload_transaction_and_duplicate"]),
     (SERVICES, ["test_real_postgres_orm_upload_rollback_and_refresh"]),
     ("__tests__/workspace.test.tsx", ["research CSV workflow creates a batch and submits multipart data"])],
    "Restricted to registered research metadata; patient or clinical uploads are rejected.",
)
optional_ref(
    19,
    "Automated API and integration testing runs in .github/workflows/verify.yml across verify-backend, "
    "quarantined-research-tests, and verify-frontend using real PostgreSQL 16, MongoDB 7 replica set, and Redis 7 "
    "containers. backend/tests/ci_env.py fails CI rather than skipping if any database URL is absent.",
    [(".github/workflows/verify.yml", ["jobs"]),
     ("backend/tests/ci_env.py", ["needs_database", "require_database_url", "assert_ci_provides"]),
     ("backend/tests/test_workspace_services.py", ["test_ci_provides_all_services"])],
    [(SERVICES, ["test_real_redis_atomic_rate_cache_expiry_and_ai",
                 "test_real_postgres_orm_upload_rollback_and_refresh",
                 "test_real_mongo_validator_indexes_relations_and_delete"]),
     ("backend/tests/test_r3_deployment.py", ["test_ci_production_job_enforces_all_required_checks"])],
    "Local runs skip DB-gated tests when TEST_DATABASE_URL, TEST_MONGODB_URI, or TEST_REDIS_URL are unset; CI provides all three.",
)
optional_ref(
    20,
    "Containerization with Docker is implemented in backend/Dockerfile (non-root user cardio, pinned dependencies, "
    "healthcheck), Dockerfile (multi-stage Next.js standalone build, non-root user node, healthcheck), .dockerignore, "
    "and docker-compose.yml (postgres, mongo replica set, redis, migrate, backend, frontend). "
    ".github/workflows/docker-backend.yml and workspace-containers.yml verify image builds and live health checks in CI.",
    [("docker-compose.yml", ["services", "volumes"]),
     ("backend/Dockerfile", ["USER cardio", "HEALTHCHECK"]),
     ("Dockerfile", ["USER node", "HEALTHCHECK"]),
     (".github/workflows/docker-backend.yml", ["jobs"]),
     (".github/workflows/workspace-containers.yml", ["jobs"])],
    [("backend/tests/test_r3_deployment.py", ["test_dockerfiles_and_compose_enforce_non_root_and_healthchecks"])],
    "CI builds and smoke-tests containers locally on runners without pushing images to an external registry.",
)
optional_ref(
    24,
    "Form handling with controlled inputs is implemented in src/components/research/Workspace.tsx (controlled email, "
    "password, file, and role state) and src/app/assessment/page.tsx (initialData state, controlled numeric/select "
    "value and onChange handlers, step navigation, and reset).",
    [("src/components/research/Workspace.tsx", ["Workspace"]),
     ("src/app/assessment/page.tsx", ["initialData", "Page"])],
    [("__tests__/formValidation.test.tsx", ["updates controlled number and select inputs through React state and resets to initialData"]),
     ("__tests__/workspace.test.tsx", ["controlled sign-in submits credentials and displays a safe error"]),
     ("__tests__/interactions.test.tsx", ["keeps the message on screen and retries the same request on \"Try again\""])],
)
optional_ref(
    26,
    "Frontend deployment is configured in next.config.ts (standalone output, serverExternalPackages, security headers), "
    "package.json (prisma generate && next build), vercel.json, and .github/workflows/verify.yml (verify-frontend, "
    "deploy gated on push to main, and verify-production running audit_tests.py).",
    [("next.config.ts", ["nextConfig"]),
     ("package.json", ["scripts"]),
     (".github/workflows/verify.yml", ["jobs"])],
    [("backend/tests/test_r3_deployment.py", ["test_pull_requests_verify_without_deploying",
                                             "test_ci_research_suites_are_separate_and_frontend_checks_kept"])],
    "Pull requests verify TypeScript, Jest, Prisma, and Next.js production build without deploying; Vercel production deployment runs only on pushes to main.",
)
optional_ref(
    32,
    "Loading & error UI states are implemented in src/components/research/Workspace.tsx (loading, busy, role=alert errors, "
    "and notices), src/app/assessment/page.tsx (aria-busy, waiting status, retryable vs unavailable containment alerts), "
    "and src/app/assessment/AIExplanation.tsx (loading status, disabled controls, retry alert).",
    [("src/components/research/Workspace.tsx", ["Workspace"]),
     ("src/app/assessment/page.tsx", ["Page"]),
     ("src/app/assessment/AIExplanation.tsx", ["AIExplanation"])],
    [("__tests__/interactions.test.tsx", ["marks the form busy and announces that it is waiting, without inventing progress",
                                          "keeps the message on screen and retries the same request on \"Try again\"",
                                          "treats the API containment response as a pause: notice shown, no retry offered"]),
     ("__tests__/ai-explanation.test.tsx", ["loading, failure, retry and success preserve result", "disabled availability"]),
     ("__tests__/workspace.test.tsx", ["controlled sign-in submits credentials and displays a safe error"])],
)
optional_ref(
    34,
    "Responsive layout & styling competence is implemented across src/app/workspace.css, "
    "src/app/assessment/assessment.css, src/app/app-shell.css, and src/app/globals.css using CSS Grid, Flexbox, "
    "clamp() fluid typography, mobile/tablet/desktop media queries, and prefers-reduced-motion rules, verified at "
    "1440px and 390px viewports by scripts/verify_workspace_ui.cjs.",
    [("src/app/workspace.css", ["@media"]),
     ("src/app/assessment/assessment.css", ["display: grid", "clamp(", "@media"]),
     ("src/app/app-shell.css", ["@media"]),
     ("src/app/globals.css", ["prefers-reduced-motion"])],
    [("__tests__/responsiveLayout.test.ts", [
        "assessment, shell, global, and workspace stylesheets use Grid, Flexbox, clamp, breakpoints, and reduced-motion",
        "visual viewport script checks desktop (1440px) and mobile (390px) with zero horizontal overflow",
    ])],
)
optional_ref(
    42,
    "Filtering, ordering, and grouping are implemented in backend/app/db/research.py (EVALUATION_TABLE_SQL ORDER BY, "
    "VERSION_COVERAGE_SQL GROUP BY/ORDER BY, UNEVALUATED_COHORTS_SQL WHERE IS NULL ORDER BY) and "
    "backend/app/api/endpoints/feedback.py (feedback_summary $match/$group/$sort and research_feedback filter + sort).",
    [("backend/app/db/research.py", ["EVALUATION_TABLE_SQL", "VERSION_COVERAGE_SQL", "UNEVALUATED_COHORTS_SQL"]),
     ("backend/app/api/endpoints/feedback.py", ["feedback_summary", "research_feedback"])],
    [(SQL, ["test_inner_join_returns_each_metric_with_its_version_and_cohort",
            "test_left_join_keeps_versions_without_evaluations",
            "test_anti_join_lists_cohorts_never_evaluated"]),
     (CRUD, ["test_summary_aggregates_per_section", "test_filtered_summary_uses_match_before_group_and_counts_correctly"])],
    "Needs DATABASE_URL for SQL queries and MONGODB_URI for feedback aggregation.",
)
optional_ref(
    43,
    "SQL indexing for query performance is declared in backend/app/db/sql/001_research_schema.sql "
    "(evaluations_model_version_idx, evaluations_cohort_idx), 003_accounts_operations.sql (refresh_sessions_expiry_idx, "
    "upload_batches_owner_idx), and prisma/schema.prisma. Verified against 20,000 synthetic rows on real PostgreSQL "
    "where the planner selects both indexes.",
    [("backend/app/db/sql/001_research_schema.sql", ["evaluations_model_version_idx", "evaluations_cohort_idx"]),
     ("backend/app/db/sql/003_accounts_operations.sql", ["refresh_sessions_expiry_idx", "upload_batches_owner_idx"]),
     ("prisma/schema.prisma", ["Evaluation"])],
    [(SERVICES, ["test_real_postgres_planner_uses_the_declared_indexes"])],
    "Needs DATABASE_URL (PostgreSQL); patient_id/visit_id indexes are intentionally absent because no patient tables exist.",
)
optional_ref(
    50,
    "Payment gateway integration is implemented in backend/app/api/endpoints/payments.py (Stripe test-mode Checkout "
    "session creation with idempotency_key, livemode=False enforcement, and HMAC-signed webhook verification in "
    "webhook/record_event) and src/components/research/Support.tsx.",
    [("backend/app/api/endpoints/payments.py", ["enabled", "Checkout", "create_checkout", "checkout", "record_event", "webhook"]),
     ("src/components/research/Support.tsx", ["Support"])],
    [(FLOW, ["test_checkout_and_verified_idempotent_webhook",
             "test_checkout_provider_failure",
             "test_stripe_client_checkout_and_failed_or_mismatched_webhooks"]),
     ("__tests__/workspace.test.tsx", ["support checkout failure keeps a retryable UI", "support displays disabled configuration honestly"])],
    "StripeClient checkout creation, idempotency_key, and HMAC-signed webhook edge cases are verified with safe synthetic sk_test_/whsec_ credentials and mocked Stripe API responses; live test-mode checkout requires PAYMENTS_ENABLED=true, sk_test_ STRIPE_SECRET_KEY, and STRIPE_WEBHOOK_SECRET.",
)
optional_ref(
    53,
    "WebSocket / real-time communication is implemented in backend/app/api/endpoints/realtime.py (live WebSocket "
    "endpoint verifying Origin, first-message JWT, rate limit, and batch ownership while streaming PostgreSQL snapshots "
    "and heartbeats) and src/components/research/ImportLive.tsx (reconnect backoff and automatic HTTP polling fallback).",
    [("backend/app/api/endpoints/realtime.py", ["Hello", "snapshot", "live"]),
     ("src/components/research/ImportLive.tsx", ["ImportLive", "createImportStatusHandler", "SOCKET_ATTEMPTS", "POLL_MS"])],
    [(FLOW, ["test_websocket_auth_and_durable_status", "test_uvicorn_asgi_websocket_live_status_over_tcp"]),
     ("__tests__/import-live.test.tsx", [
         "socket authenticates in a message and accepts only valid batch status",
         "a server refusal switches to authenticated status polling and keeps manual refresh",
         "polling errors back off and unmount stops all timers",
     ])],
    "Authenticated WebSocket handshake and live status updates are verified over TCP against a live uvicorn ASGI server; Vercel serverless functions do not host persistent WebSocket servers, so production on Vercel falls back to authenticated HTTP polling.",
)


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


MANDATORY_SIX_CATALOG = (
    ("HTTP status codes used correctly", 12),
    ("Environment variables and secrets management", 21),
    ("JavaScript async/await", 27),
    ("JavaScript closures", 28),
    ("Side effects with useEffect", 35),
    ("MongoDB CRUD operations", 38),
)


def render_mandatory_six(records):
    by_number = {r["number"]: r for r in records}
    out = ["# CardioVanta — Mandatory Six Concepts Evidence", "",
           "<!-- Generated by scripts/build_viva_docs.py from docs/viva/concepts.json. -->", "",
           "Direct source-code and automated-test evidence for the six mandatory Kalvium concepts (1.0 point total).", ""]
    for portal_name, num in MANDATORY_SIX_CATALOG:
        r = by_number[num]
        out += [f"## {portal_name}", "",
                f"**Status:** `{r['final']}` · **Points:** {r['points']} · **Catalog #{r['number']}** (`{r['concept']}`)", "",
                f"**Behavior proven:** {r['evidence']}", "",
                "| Field | Reference |", "|---|---|"]
        for ref in r.get("source_refs", []):
            out.append(f"| Source | {link(ref['path'])}: {code_list(ref['symbols'])} |")
        for ref in r.get("test_refs", []):
            out.append(f"| Tests | {link(ref['path'])}: {test_list(ref['path'], ref['tests'])} |")
        out += [f"| Demonstration | {r['demo']} |", ""]
    return "\n".join(out)


def render_optional_29(records):
    by_number = {r["number"]: r for r in records}
    total_pts = round(sum(c["points"] for c in OPTIONAL_CHECKLIST), 4)
    out = ["# CardioVanta — Optional 29 Concepts Evidence", "",
           "<!-- Generated by scripts/build_viva_docs.py from docs/viva/concepts.json. -->", "",
           f"Machine-verifiable source and test evidence for all **{len(OPTIONAL_CHECKLIST)} optional Kalvium concepts** (**{total_pts} points** total).", "",
           "| # | Concept | Points | Status | Primary source | Catalog # |", "|---:|---|---:|---|---|---:|"]
    for c in OPTIONAL_CHECKLIST:
        r = by_number[c["catalog"]]
        out.append(f"| {c['number']} | {c['name']} | {c['points']} | `{r['final']}` | {link(r['source'])} | {r['number']} |")
    for c in OPTIONAL_CHECKLIST:
        r = by_number[c["catalog"]]
        refs = r.get("source_refs") or []
        primary = refs[0] if refs else {"path": r["source"], "symbols": []}
        supporting = refs[1:]
        out += ["", f"## {c['number']}. {c['name']}", "",
                f"**Status:** `{r['final']}` · **Points:** {c['points']} · **Catalog #{r['number']}**", "",
                r["evidence"], "", "| Field | Reference |", "|---|---|",
                f"| Primary source | {link(primary['path'])}: {code_list(primary['symbols'])} |"]
        if supporting:
            sup_str = "; ".join(f"{link(s['path'])}: {code_list(s['symbols'])}" for s in supporting)
            out.append(f"| Supporting sources | {sup_str} |")
        for t in r.get("test_refs") or []:
            out.append(f"| Tests | {link(t['path'])}: {test_list(t['path'], t['tests'])} |")
        out += [f"| Demonstration | {r['demo']} |",
                f"| Configuration / dependencies | {r.get('configuration', 'None')} |",
                f"| Limitation | {r.get('limitation', 'None.')} |"]
    out.append("")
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
    files["MANDATORY_SIX_EVIDENCE.md"] = render_mandatory_six(records)
    files["KALVIUM_OPTIONAL_29_EVIDENCE.md"] = render_optional_29(records)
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
