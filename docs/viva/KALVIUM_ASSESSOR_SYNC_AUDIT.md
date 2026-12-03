# CardioVanta — Kalvium Assessor Synchronization Audit

**Audit Baseline:** `main` (`5aa06a59c01d2c1a2688a511df904cf59d0bf889`, after PR #11)
**Sync Branch:** `docs/kalvium-assessor-sync`
**Note on Open PR #10:** Work on branch `feat/kalvium-mandatory-six-remediation` (PR #10) remains separate, open, and unmerged; this audit cites **only** files, symbols, and tests verified on `main`.

---

## 1. Which Concepts Are Genuinely Implemented on `main`?

Across all **63 concepts** evaluated across the 53-concept repository catalog ([`concepts.json`](concepts.json)) plus the 10 additional Kalvium Project Assessor inventory items:

- **48 catalog concepts are `FULL`** on `main`, backed by real production implementations and passing automated tests (PostgreSQL 16, MongoDB 7 replica set `rs0`, and Redis 7 service containers in CI):
  - Includes all **5 priority mandatory concepts merged in PR #11**: `#12` HTTP status codes used correctly, `#27` JavaScript — async/await, `#28` JavaScript — Closures, `#35` Side effects with useEffect, and `#38` CRUD operations (Mongo).
  - Includes core ML, contract, and backend security controls (`#2` Prompt engineering, `#3` Structured outputs, `#4` Input sanitization & injection awareness, `#5` JWT issuance & verification, `#7` Password hashing, `#8` Rate limiting, `#9` Role-based authorization checks, `#10` Backend deployment, `#11` File upload handling, `#13` Middleware, `#14` Problem modeling, `#15` Request body validation, `#16` RESTful endpoint design, `#17` Server-side error handling, `#18` System design basics, `#19` Automated API testing / integration tests, `#20` Containerization with Docker, `#21` Environment variables & secrets management, `#22` Async data fetching from API, `#23` Client-side routing, `#24` Form handling — controlled inputs, `#25` Form validation, `#26` Frontend deployment, `#29` Event loop, `#30` Hoisting, `#31` Promises vs callbacks, `#32` Loading & error UI states, `#33` React component composition, `#34` Responsive layout & styling competence, `#36` State management with useState, `#37` Aggregation pipelines, `#39` Embedding vs referencing relationships, `#40` Indexing for query performance (Mongo), `#41` Schema modeling (Mongo), `#42` Filtering, ordering, grouping, `#43` Indexing for query performance (SQL), `#44` Normalization basics, `#45` ORM usage (Prisma/Sequelize), `#46` Relational schema design with PK/FK, `#47` SQL JOINs, `#48` Transactions, `#49` Caching with Redis, `#52` Server-side rendering), plus 3 extra assessor concepts (`Git workflow`, `Writing unit tests`, `Prompt injection awareness and defenses`).
- **3 catalog + 1 extra concept are `NEEDS_CREDENTIALS`**:
  - `#1` LLM API integration, `#6` OAuth / 3rd-party login, `#50` Payment gateway integration, and `3rd-party API integration`. Each is genuinely implemented and verified with synthetic credentials, RS256/HMAC fixtures, and mocked SDK transports; live provider calls require owner secrets.
- **2 catalog concepts are `DEPLOY_PENDING`**:
  - `#51` Scheduled jobs / cron and `#53` WebSocket / real-time communication. Cron auth and concurrent PostgreSQL advisory-lock idempotency are verified (`test_real_postgres_cron_is_idempotent_under_concurrent_invocations`), and live WebSockets are verified on Uvicorn/Docker ASGI while Vercel serverless uses the HTTP polling fallback in [`ImportLive.tsx`](../../src/components/research/ImportLive.tsx).
- **2 extra concepts are `PARTIAL`**:
  - `LLM evaluation sets` (contract/refusal/injection test coverage with mocked transport, no multi-prompt clinical prose benchmark set).
  - `Token and cost monitoring` (`max_completion_tokens=1800` and atomic daily/minute/attempt quotas via Redis/SQLite, no OpenAI token-usage or USD cost ledger).
- **4 extra AI concepts are `NOT_IMPLEMENTED`**:
  - `Streaming responses` (HTTP/LLM SSE streaming — explanations return one validated JSON payload), `Function calling / tool use`, `RAG — embeddings and vector retrieval`, and `Multi-step agent`.

Complete per-concept mapping with line-verified symbols, named tests, configuration, limitations, and `PRD.md`/`HLD.md`/`LLD.md` cross-references lives in [`KALVIUM_CONCEPT_TRACEABILITY.md`](KALVIUM_CONCEPT_TRACEABILITY.md).

---

## 2. Which Concepts Have Weak or Incorrect Portal References?

Treating the file associations displayed by the Kalvium Project Assessor as unverified suggestions revealed multiple misattributed paths. Every mapping below has been corrected in [`concepts.json`](concepts.json) and [`KALVIUM_CONCEPT_TRACEABILITY.md`](KALVIUM_CONCEPT_TRACEABILITY.md):

| Concept | Weak or Misattributed Portal Association | Corrected Primary Production Source & Test Evidence on `main` |
|---|---|---|
| Filtering, ordering, grouping | OpenSpec design markdown only | [`backend/app/db/research.py`](../../backend/app/db/research.py) (`EVALUATION_TABLE_SQL`, `VERSION_COVERAGE_SQL`, `UNEVALUATED_COHORTS_SQL`) + [`test_research_db.py`](../../backend/tests/test_research_db.py) |
| Normalization basics | Prisma integration test only | [`001_research_schema.sql`](../../backend/app/db/sql/001_research_schema.sql), [`003_accounts_operations.sql`](../../backend/app/db/sql/003_accounts_operations.sql) + [`test_research_db.py`](../../backend/tests/test_research_db.py) |
| ORM usage (Prisma/Sequelize) | Prisma integration test only | [`prisma/schema.prisma`](../../prisma/schema.prisma), [`src/lib/prismaResearch.ts`](../../src/lib/prismaResearch.ts), [`backend/app/db/orm.py`](../../backend/app/db/orm.py) + [`__tests__/prisma-research.test.ts`](../../__tests__/prisma-research.test.ts) |
| Role-based authorization checks | OAuth route only | [`backend/app/auth/security.py`](../../backend/app/auth/security.py) (`current_user`, `require_roles`), [`imports.py`](../../backend/app/api/endpoints/imports.py), [`accounts.py`](../../backend/app/api/endpoints/accounts.py) + [`test_workspace_security.py`](../../backend/tests/test_workspace_security.py) |
| Rate limiting | AI concept documentation | [`backend/app/services/shared.py`](../../backend/app/services/shared.py) (`LIMIT_SCRIPT`, `limit`), [`backend/app/ai/security.py`](../../backend/app/ai/security.py) (`RESERVE_SCRIPT`) + [`test_workspace_services.py`](../../backend/tests/test_workspace_services.py) |
| JavaScript async/await | Prisma integration test | [`src/lib/workspace.ts`](../../src/lib/workspace.ts) (`workspaceRequest`, `refreshAccount`), [`src/lib/api.ts`](../../src/lib/api.ts) (`predict`), [`src/app/assessment/page.tsx`](../../src/app/assessment/page.tsx) (`runPrediction`) + [`__tests__/async.test.ts`](../../__tests__/async.test.ts) |
| JavaScript closures | Loader component only | [`src/components/research/ImportLive.tsx`](../../src/components/research/ImportLive.tsx) (`createImportStatusHandler`) + [`__tests__/import-live.test.tsx`](../../__tests__/import-live.test.tsx) |
| Side effects with useEffect | Loader component only | [`ImportLive.tsx`](../../src/components/research/ImportLive.tsx), [`DatabaseEvaluations.tsx`](../../src/components/research/DatabaseEvaluations.tsx), [`AIExplanation.tsx`](../../src/app/assessment/AIExplanation.tsx) + [`__tests__/useEffectBehaviour.test.tsx`](../../__tests__/useEffectBehaviour.test.tsx) |
| Async data fetching from API | `api/index.py` | [`src/lib/api.ts`](../../src/lib/api.ts), [`src/lib/workspace.ts`](../../src/lib/workspace.ts), [`DatabaseEvaluations.tsx`](../../src/components/research/DatabaseEvaluations.tsx) + [`__tests__/databaseEvaluations.test.tsx`](../../__tests__/databaseEvaluations.test.tsx) |
| Server-side error handling | Frontend integration test | [`backend/app/main.py`](../../backend/app/main.py) (`validation_exception_handler`, `http_exception_handler`, `predictions_unavailable_handler`) + [`test_http_status_codes.py`](../../backend/tests/test_http_status_codes.py) |
| Schema modeling (Mongo) | Clinical feature JSON | [`backend/app/db/mongo_setup.py`](../../backend/app/db/mongo_setup.py) (`FEEDBACK_SCHEMA`, `EVENT_SCHEMA`) + [`test_workspace_services.py`](../../backend/tests/test_workspace_services.py) |
| Relational schema design with PK/FK | Clinical feature JSON | [`003_accounts_operations.sql`](../../backend/app/db/sql/003_accounts_operations.sql), [`001_research_schema.sql`](../../backend/app/db/sql/001_research_schema.sql) + [`test_research_db.py`](../../backend/tests/test_research_db.py) |
| Prompt engineering | AI test file only | [`backend/app/ai/prompts/explanation_v1.py`](../../backend/app/ai/prompts/explanation_v1.py) (`SYSTEM`, `VERSION`) + [`test_ai_explanation.py`](../../backend/tests/test_ai_explanation.py) |
| Structured outputs | AI test file only | [`backend/app/ai/schemas.py`](../../backend/app/ai/schemas.py) (`ExplanationContent`, `ExplanationResponse`) + [`test_ai_explanation.py`](../../backend/tests/test_ai_explanation.py) |
| Form handling — controlled inputs | Motion test only | [`Workspace.tsx`](../../src/components/research/Workspace.tsx), [`Support.tsx`](../../src/components/research/Support.tsx), [`page.tsx`](../../src/app/assessment/page.tsx) + [`__tests__/workspace.test.tsx`](../../__tests__/workspace.test.tsx) |
| Responsive layout & styling competence | Motion test only | [`src/app/workspace.css`](../../src/app/workspace.css), [`AppNav.tsx`](../../src/components/shell/AppNav.tsx) (`AppSidebar`, `MobileNav`) + [`__tests__/navigation.test.tsx`](../../__tests__/navigation.test.tsx) |
| Frontend deployment | Docker backend workflow | [`next.config.ts`](../../next.config.ts) (`nextConfig`), [`vercel.json`](../../vercel.json) + [`test_r3_deployment.py`](../../backend/tests/test_r3_deployment.py) |
| Backend deployment | Docker backend workflow | [`api/index.py`](../../api/index.py), [`vercel.json`](../../vercel.json), [`main.py`](../../backend/app/main.py) + [`test_portable_model.py`](../../backend/tests/test_portable_model.py) |
| File upload handling | Assessment page only | [`backend/app/api/endpoints/imports.py`](../../backend/app/api/endpoints/imports.py), [`backend/app/services/imports.py`](../../backend/app/services/imports.py) + [`test_workspace_workflows.py`](../../backend/tests/test_workspace_workflows.py) |
| Payment gateway integration | Support UI component alone | [`backend/app/api/endpoints/payments.py`](../../backend/app/api/endpoints/payments.py), [`Support.tsx`](../../src/components/research/Support.tsx) + [`test_workspace_workflows.py`](../../backend/tests/test_workspace_workflows.py) |

---

## 3. Which Concepts Are Marked Missing in Kalvium Despite Existing Implementation Evidence?

The 12 concepts reported as "Not implemented" in the latest portal snapshot (`CRUD operations (Mongo)`, `HTTP status codes used correctly`, `Embedding vs referencing relationships`, `Aggregation pipelines`, `Indexing for query performance (Mongo)`, `Password hashing`, `Transactions`, `JWT issuance and verification`, `Input sanitization and injection awareness`, `Caching with Redis`, `Scheduled jobs / cron`, `Server-side rendering`) **all already have real production source code and passing tests on `main`**:
- `HTTP status codes used correctly` (`#12`) and `CRUD operations (Mongo)` (`#38`) were already verified in `main` prior to PR #11 and strengthened in PR #11 (`5aa06a5`) with 7 independent HTTP status tests and explicit Mongo `feedback_events` transactional deletion checks.
- All remaining 10 items from the 12-item missing list (`#39`, `#37`, `#40`, `#7`, `#48`, `#5`, `#4`, `#49`, `#51`, `#52`) are similarly mapped in [`concepts.json`](concepts.json) and verified by [`verify_kalvium_evidence.py`](../../scripts/ci/verify_kalvium_evidence.py).
- **Important:** Merging PR #11 or syncing docs in GitHub does **not** automatically update the Kalvium portal; the portal displays its prior scan snapshot until a new assessor scan is triggered on the refreshed default branch (`main`).

---

## 4. Which Concepts Require Actual New Development?

If full rubric coverage is desired for the 6 missing/partial AI engineering concepts surfaced in the extended portal inventory, the following require dedicated future implementation PRs (explicitly out of scope of this documentation sync sprint):
1. **Streaming responses (`NOT_IMPLEMENTED`):** Add SSE / chunked streaming support alongside OpenAI streaming if streaming LLM explanations are desired.
2. **Function calling / tool use (`NOT_IMPLEMENTED`):** Add bounded tool schemas and safe read-only tool dispatch if agentic lookups are introduced.
3. **RAG — embeddings and vector retrieval (`NOT_IMPLEMENTED`):** Add embedding generation, a vector store/index (e.g., pgvector), and retrieval grounded on approved clinical reference docs.
4. **Multi-step agent (`NOT_IMPLEMENTED`):** Implement a multi-step orchestration loop if autonomous multi-turn workflows are needed.
5. **LLM evaluation sets (`PARTIAL`):** Add a deterministic multi-case LLM quality/faithfulness evaluation suite against curated golden clinical-explanation test cases.
6. **Token and cost monitoring (`PARTIAL`):** Record `response.usage` prompt/completion token counts and per-request cost estimates instead of only capping `max_completion_tokens` and request attempt counts.

---

## 5. Which Concepts Need Credentials?

- **`#1` LLM API integration** (`OPENAI_API_KEY`, `OPENAI_MODEL`, `LLM_ENABLED=true`, `AI_SIGNING_KEY`, Redis/SQLite usage store).
- **`#6` OAuth / 3rd-party login** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, registered callback `/api/v1/auth/google/callback`, plus PostgreSQL + Redis + `JWT_SIGNING_KEY`).
- **`#50` Payment gateway integration** (`PAYMENTS_ENABLED=true`, `sk_test_*` `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, PostgreSQL + Redis).
- **`3rd-party API integration`** (combination of OpenAI, Google OIDC, and Stripe credentials above).

---

## 6. Which Concepts Require Live Deployment Verification?

- **`#51` Scheduled jobs / cron:** `vercel.json` configures `0 3 * * *` targeting `/api/v1/maintenance/daily`; requires a live Vercel deployment with `CRON_SECRET` ($\ge 32$ chars) to observe an external Vercel Cron invocation.
- **`#53` WebSocket / real-time communication:** Real WebSocket communication is verified on ASGI/Uvicorn hosts, while live production on Vercel relies on [`ImportLive.tsx`](../../src/components/research/ImportLive.tsx)'s automatic authenticated HTTP polling fallback.

---

## 7. Which Documentation Sections Were Updated?

- **[`PRD.md`](../../PRD.md):** Updated baseline metadata (`cardiovanta-lr13@1.1.1`, contract `2.1.0`), expanded product vision, scope, personas, 8 major product capabilities, user journeys, functional/non-functional/security/database/integration requirements, acceptance criteria, and clinical disclaimers.
- **[`HLD.md`](../../HLD.md):** Expanded to all 18 architectural subsystems and 8 required Mermaid diagrams (System Context, High-Level Component Architecture, Frontend-to-Backend Request Flow, Authentication Flow, Database ER/Interaction Architecture, Research Import Lifecycle, AI Explanation Flow, and Vercel Serverless vs. Docker Compose Deployment Architecture).
- **[`LLD.md`](../../LLD.md):** Expanded with complete REST/WebSocket endpoint tables, Pydantic contracts, `cardiovanta_ml` internals, JWT/OAuth/Argon2id/RBAC mechanics, PostgreSQL SQL/SQLAlchemy/Prisma layers, MongoDB `$jsonSchema`/CRUD/aggregation/transactions, Redis Lua limits/cache, CSV pipeline, Stripe test-mode webhooks, cron locking, AI prompts, error handlers, and test mappings.
- **PLD Decision (`PLD.md`):** Repository and Kalvium checklist searches found **zero** references or requirements for a separate Product-Level Design (`PLD.md`) deliverable (`PRD.md`, `HLD.md`, and `LLD.md` are the sole design deliverables). Per sprint instructions, no redundant duplicate `PLD.md` file was created; module boundaries, user roles, business rules, and ownership live in `PRD.md` §3–9 and `HLD.md` §2–18.

---

## 8. Which Evidence Mappings Were Corrected?

- Wired verified `main` `source_refs` and `test_refs` for **all 33 previously unmapped concepts** in [`scripts/build_viva_docs.py`](../../scripts/build_viva_docs.py) and [`concepts.json`](concepts.json), ensuring **53/53 catalog concepts** resolve directly to real source files, symbols, and named tests.
- Preserved all **5 priority mandatory concept mappings** from PR #11 (`#12`, `#27`, `#28`, `#35`, `#38`) and all existing **17 Kalvium checklist records**.
- Extended [`scripts/ci/verify_kalvium_evidence.py`](../../scripts/ci/verify_kalvium_evidence.py) (`check_catalog_evidence`, CSS/Dockerfile symbol matchers, `check_markdown_links`) and [`tests/test_kalvium_evidence.py`](../../tests/test_kalvium_evidence.py) so CI enforces all 53 catalog concepts plus relative markdown links across [`KALVIUM_CONCEPT_TRACEABILITY.md`](KALVIUM_CONCEPT_TRACEABILITY.md) and this audit report.

---

## 9. Exact Steps to Request or Trigger a New Kalvium Assessor Scan

> This audit makes no claim that the Kalvium portal has been accessed or refreshed by this agent.

1. Review and merge `docs/kalvium-assessor-sync` (this Draft PR) into `main` once satisfied with the documentation and evidence synchronization.
2. Confirm in GitHub that `main` shows the merged commit and that `CI Verification` passes cleanly (`verify-backend`, `verify-frontend`, `quarantined-research-tests`, `compose`, `build-and-healthcheck`).
3. Confirm `.github` / repository visibility permits the Kalvium Project Assessor GitHub integration to read the default branch (`main`).
4. In the Kalvium Project Assessor portal, trigger a **manual rescan / re-evaluate repository** targeting `septilex/CardioVanta` (`main`).
5. Inspect the refreshed portal concept labels against [`KALVIUM_CONCEPT_TRACEABILITY.md`](KALVIUM_CONCEPT_TRACEABILITY.md) to confirm whether stale "Not implemented" labels (such as `HTTP status codes used correctly` and `CRUD operations (Mongo)`) clear once Kalvium indexes the updated `main` snapshot.

---

## 10. Remaining Limitations Outside the Repository

- Kalvium's private static-analysis / AST scanning heuristics are closed-source; repository alignment cannot guarantee how external proprietary scanners weight specific files until an actual portal rescan runs.
- Live external provider calls (OpenAI structured completions, Google OIDC consent flow, Stripe Checkout redirect + live webhook delivery) and live Vercel Cron invocations require external secrets and production runtime telemetry outside Git.
