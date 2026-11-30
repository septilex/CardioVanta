# Kalvium 17-concept audit

Audited 2026-11-30 on branch `feat/viva-assessor-expansion` (PR #8) after merging `origin/main` at `22ff2c5`
(PR #9, "Complete the 53 viva concepts"). Every status below is backed by source code and by tests that were run;
database tests ran against real PostgreSQL 16 and a MongoDB 8 replica set. Redis tests ran locally against
fakeredis's TCP server (Redis protocol, Lua); CI runs them against `redis:7-alpine`.

## Why Kalvium reported these as "Not implemented"

1. **Most of the work landed on `main` in PR #9 (merged 2026-11-28)**, after the earlier assessment. A scan taken
   before that merge, or of an older branch, sees none of it.
2. **Stale evidence text.** `docs/viva/concepts.json` on `main` still carried the original gap notes in its
   `evidence` field ("Implement secure Argon2id password hashing", "Add a suitable ORM integration",
   "custom HMAC-signed expiring tokens, not standard JWTs", ...) for concepts that PR #9 had implemented. A reader or
   scanner keying on that field concludes the work is missing. Those seven notes are corrected on this branch.
3. **PR #8 is unmerged.** Its additions (this document, the evidence map, the new tests and the form validation)
   reach `main` only when PR #8 is merged. If Kalvium scans the default branch, rescan after merging.

## Summary

| Status | Count |
|---|---:|
| IMPLEMENTED (source + passing tests) | **17** |
| PARTIAL | 0 |
| MISSING | 0 |

One judgement call is recorded explicitly: **ORM usage** is implemented with SQLAlchemy, not Prisma/Sequelize
(see concept 13). If an assessor accepts only those two libraries by name, that one item would need the follow-up
described there.

## Concept by concept

| # | Concept | Status | Source (function / component) | Tests | Gap closed on this branch |
|---|---|---|---|---|---|
| 1 | CRUD operations (Mongo) | IMPLEMENTED | `backend/app/api/endpoints/feedback.py`: `create_feedback`, `read_feedback`, `update_feedback`, `delete_feedback` | `backend/tests/test_feedback_crud.py::test_full_crud_cycle`, `test_changes_need_the_right_token`, `test_unknown_or_malformed_ids_are_404` | none |
| 2 | HTTP status codes used correctly | IMPLEMENTED | `backend/app/main.py` exception handlers; `feedback.py` (201/200/204/401/403/404/422/503), `accounts.py` (201/401/409/429), `research.py` (200/503), `ai_explanation.py` | `test_feedback_crud.py::test_every_operation_returns_503_when_not_configured`; `test_workspace_workflows.py::test_upload_auth_and_body_bound`; `test_workspace_security.py::test_rate_limit_concurrency_ttl_and_outage` (429); `test_injection_defenses.py` (422) | none |
| 3 | Aggregation pipelines | IMPLEMENTED | `feedback.py::feedback_summary`: `$match` (optional filter) → `$group` (`$sum`, `$cond`) → `$sort` | `test_feedback_crud.py::test_summary_aggregates_per_section`, `test_filtered_summary_uses_match_before_group_and_counts_correctly` | none |
| 4 | Normalization basics | IMPLEMENTED | `backend/app/db/sql/001_research_schema.sql` (`model_versions`, `cohorts`, `evaluations` → FKs, `metrics` with composite PK); `003_accounts_operations.sql` (users/roles/user_roles) | `test_research_db.py::test_schema_declares_the_relationships`, `test_foreign_keys_reject_orphan_rows`, JOIN tests | evidence now points at `001` |
| 5 | Password hashing | IMPLEMENTED | `backend/app/auth/security.py`: `password_hash`, `password_matches` (Argon2id, dummy hash for unknown accounts), rehash in `accounts.py::login` | `test_workspace_security.py::test_argon2_policy`, `test_password_change_revokes_and_origin_required` | stale evidence text corrected |
| 6 | Request body validation | IMPLEMENTED | `backend/app/schemas/predict.py` (`extra="forbid"`, `Literal` codes, finite floats); `feedback.py` `FeedbackCreate`/`FeedbackUpdate`; `accounts.py` `Credentials`; `ai/schemas.py`; `api/body_limit.py` | `test_stage2.py`, `test_feedback_crud.py::test_invalid_feedback_is_rejected_before_any_storage`, `test_injection_defenses.py` | none |
| 7 | JWT issuance and verification | IMPLEMENTED | `auth/security.py`: `issue_access`, `verify_access` (HS256 allowlist, iss/aud/iat/nbf/exp/jti/ver required, 15-min ceiling, token-version revocation) | `test_workspace_security.py::test_jwt_claims_rejected`, `test_jwt_signature_algorithm_and_role_claims`, `test_registration_refresh_replay_and_role_guard` | stale text corrected. The AI-explanation capability token (`ai/security.py`, `test_ai_security.py`) is a separate scheme with its own key and is **not** a user session |
| 8 | Caching with Redis | IMPLEMENTED | `backend/app/services/shared.py`: `cache_read`, `cache_write`, `invalidate_research` (versioned key `cv:research:evaluations:v1`, TTL `RESEARCH_CACHE_TTL`, 2 s timeouts, PostgreSQL fallback); used by `research.py` | `test_workspace_security.py::test_cache_hit_invalidation_and_unavailable`; `test_workspace_services.py::test_real_redis_atomic_rate_cache_expiry_and_ai` | stale text corrected |
| 9 | Server-side rendering | IMPLEMENTED | `src/app/research/evaluations/page.tsx` and `src/app/platform-status/page.tsx` (`dynamic = "force-dynamic"`, request-time server fetch) | `__tests__/ssr-evaluations.test.tsx` ("the route is rendered dynamically, on every request", ...), `__tests__/platform-status.test.tsx` ("server renders current status and a checked timestamp", ...) | none |
| 10 | Environment variables and secrets | IMPLEMENTED | `backend/app/core/config.py` (`SecretStr`, `require_secret`, `configuration_report`); `.env.example`; `.gitignore`; `scripts/workspace_setup.py` | `backend/tests/test_secrets_config.py` (11 tests) | none |
| 11 | Embedding vs referencing | IMPLEMENTED | `backend/app/db/mongo_setup.py`: embedded `metadata`; `feedback_events` referencing `feedback_id`; transactional writes in `feedback.py` | `test_workspace_services.py::test_real_mongo_validator_indexes_relations_and_delete`; `test_feedback_crud.py::test_embedded_metadata_and_referenced_events_are_enforced_by_the_validators` | new test for invalid references and the embedded shape |
| 12 | Indexing (Mongo) | IMPLEMENTED | `mongo_setup.py::setup` (`feedback_section_created`, `feedback_version_created`, `events_parent_created`) | `test_feedback_crud.py::test_section_index_is_named_ascending_and_idempotent`, `test_filtered_summary_uses_match_before_group_and_counts_correctly` (asserts `IXSCAN`) | stale text corrected |
| 13 | ORM usage | IMPLEMENTED (SQLAlchemy) | `backend/app/db/orm.py` (mapped `User`, `Role`, `RefreshSession`, `UploadBatch`, ...; relationships; `session`) | `test_workspace_services.py::test_real_postgres_orm_upload_rollback_and_refresh`; `test_injection_defenses.py::test_orm_queries_bind_user_input_as_parameters` | see note below |
| 14 | Form validation | IMPLEMENTED | `src/lib/assessmentValidation.ts` (`validateField`, `validateFields`, `firstInvalid`); `src/app/assessment/page.tsx` (`goNext`, `handleSubmit`, `FieldError`); `Workspace.tsx` forms | `__tests__/formValidation.test.tsx` (13), `__tests__/workspace.test.tsx` | **built here**: step gating, submit navigation, inline accessible errors |
| 15 | Transactions | IMPLEMENTED | `backend/app/db/migrate.py::apply_migrations` (one transaction per file); `services/imports.py`; Mongo multi-document transactions in `feedback.py`; `maintenance.py` (advisory lock) | `test_research_db.py::test_failed_migration_rolls_back_completely_and_is_not_recorded`; `test_workspace_workflows.py::test_upload_transaction_and_duplicate`; `test_workspace_services.py::test_real_postgres_orm_upload_rollback_and_refresh` | **new** migration rollback test |
| 16 | Input sanitization and injection awareness | IMPLEMENTED | strict Pydantic models; static/bound SQL; `feedback._object_id`; React text rendering; error handlers that drop input | `backend/tests/test_injection_defenses.py` (48), `__tests__/outputEncoding.test.tsx`, `test_stage6_security.py` | **new** tests |
| 17 | Scheduled jobs / cron | IMPLEMENTED | `vercel.json` cron `0 3 * * *` → `maintenance.py::daily` (secret-protected, idempotent); `.github/workflows/scheduled-dependency-audit.yml` (`23 8 * * 1`, `workflow_dispatch`, read-only permissions, npm and pip audits) | `test_workspace_workflows.py::test_cron_authorization_cleanup_and_idempotence`; `test_workspace_services.py::test_real_postgres_cron_is_idempotent_under_concurrent_invocations` | none. The Vercel cron is only observable once deployed |

## Notes on judgement calls

### 13. ORM: SQLAlchemy, not Prisma

The backend is FastAPI/Python. SQLAlchemy 2 is its ORM: mapped classes, relationships, an identity-mapped session
and explicit transactions, tested against PostgreSQL. Prisma and Sequelize, named in the rubric, are JavaScript ORMs.

Adding Prisma was considered and rejected for now:

* every table it could map is already mapped by SQLAlchemy, so the same schema would be defined twice and could
  drift;
* migrations would have two owners (versioned SQL files today, `prisma migrate` tomorrow);
* Next.js would open its own PostgreSQL connections from serverless functions, beside the API's;
* there is no Next.js feature that needs direct database access: every page reads through the API.

If an assessor requires Prisma by name, the smallest credible integration is a server-only, read-only Next.js
module that uses `prisma db pull` against the existing tables (no Prisma migrations) to render the
research-evaluation page. It would still duplicate the API's query, which is why it is not built here.

### 14. Form validation does not add clinical limits

The clinical contract accepts any finite value for the five continuous inputs and flags values outside the
development range rather than rejecting them. The client validator therefore checks presence, finiteness, the
contract's own bounds (currently none) and categorical codes. The only extra rule, age 1–110, already existed as
the input's `min`/`max`; it is now one constant used by both. The API remains authoritative.

### 16. Validation, sanitization, parameterisation and output encoding

* **Validation** rejects input that does not match the expected shape (types, ranges, allowlists, unknown fields).
* **Sanitization** rewrites input. CardioVanta deliberately avoids it for clinical values, which must never be
  silently changed.
* **Parameterised queries** keep data out of the SQL text, so input can never become SQL syntax.
* **Output encoding** escapes untrusted text when it is displayed; React does this for every text node.

## How to verify

```bash
python scripts/ci/test_classification.py --check
python -m pytest -q $(python scripts/ci/test_classification.py --list ci_safe)
npx tsc --noEmit
npm test -- --passWithNoTests
npm run build
```

Database tests need `TEST_DATABASE_URL`, `TEST_MONGODB_URI` (replica set) and `TEST_REDIS_URL`. CI provides all
three and fails, rather than skips, if any is missing.
