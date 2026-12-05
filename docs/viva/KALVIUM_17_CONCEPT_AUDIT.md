# Kalvium 17-concept audit

Audited 2026-11-30 on branch `feat/viva-assessor-expansion` (PR #8) after merging `origin/main` at `22ff2c5`
(PR #9, "Complete the 53 viva concepts"). The 17 concepts are the ones Kalvium's Project Assessor reported as
"Not implemented"; their exact names are in [kalvium_checklist.json](kalvium_checklist.json).

Every status below is backed by source code and by tests that were run. Database tests ran against real
PostgreSQL 16 and a MongoDB 8 replica set. Redis tests ran locally against fakeredis's TCP server (Redis protocol,
Lua); CI runs them against `redis:7-alpine`.

## Where the evidence lives

| File | Role |
|---|---|
| [kalvium_checklist.json](kalvium_checklist.json) | The 17 exact concept names and points, each mapped to its `concepts.json` record. |
| [concepts.json](concepts.json) | Canonical machine-readable catalog of all 53 concepts. For these 17 it carries `kalvium`, `evidence`, `source_refs` (file + symbols), `test_refs` (file + test names), `demo` and `limitation`. |
| [`scripts/build_viva_docs.py`](../../scripts/build_viva_docs.py) | Where the evidence is written (`proof()` and `kalvium()`); generates `concepts.json`, the matrix, the demonstration guide, the evidence map and the table below. |
| [ASSESSOR_EVIDENCE_MAP.md](ASSESSOR_EVIDENCE_MAP.md) | Generated, per concept: links to source files and named tests. |
| [53-concept-implementation-matrix.md](53-concept-implementation-matrix.md) | Generated overview of all 53 concepts. |
| [`scripts/ci/verify_kalvium_evidence.py`](../../scripts/ci/verify_kalvium_evidence.py) | Runs in CI. Fails if a name differs from the checklist, a file, symbol or test is missing, a test module would not run in CI, evidence reads as a task, or a generated document is stale. |

## Why Kalvium reported these as "Not implemented"

1. **Stale evidence text on `main`.** PR #9 implemented these concepts, but the `evidence` field of seven
   `concepts.json` records on `main` still described them as work to be done. Others were vague (for example
   "Existing endpoints use ...") and named no function or test. A reader keying on that field could reasonably
   conclude the work was missing. Every one of the 17 records now states what is implemented and where.
2. **Unmerged branch.** This branch's changes (the corrected records, the structured references, the form
   validation and the new tests) reach `main` only when PR #8 is merged.

### Which branch does the assessor read?

Kalvium's scanning method is not public and could not be inspected. Repository-level assessments of this kind
normally read the default branch (`main`), and nothing in the repository indicates that a feature branch is
assessed. **Assume `main`: request re-assessment after PR #8 is merged.** If Kalvium can be pointed at a branch,
`feat/viva-assessor-expansion` already contains everything below.

## Status

<!-- BEGIN GENERATED: scripts/build_viva_docs.py -->

| Status | Count |
|---|---:|
| IMPLEMENTED | **17** |
| PARTIAL | **0** |
| MISSING | **0** |

IMPLEMENTED means source code plus passing automated tests. The cron concept's catalog status is `DEPLOY_PENDING`: implemented and tested, with its hosted run listed as a limitation.

| # | Concept | Status | Primary source: symbols | Tests | Limitation |
|---:|---|---|---|---|---|
| 1 | CRUD operations (Mongo) | IMPLEMENTED | [backend/app/api/endpoints/feedback.py](../../backend/app/api/endpoints/feedback.py): `create_feedback`, `read_feedback`, `update_feedback`, `delete_feedback`, `_authorise` | [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_full_crud_cycle`, `test_changes_need_the_right_token`, `test_unknown_or_malformed_ids_are_404`, `test_only_a_hash_of_the_edit_token_is_kept`, `test_empty_update_is_rejected`, `test_embedded_metadata_and_referenced_events_are_enforced_by_the_validators` | Needs MONGODB_URI; without it every feedback route returns 503. |
| 2 | HTTP status codes used correctly | IMPLEMENTED | [backend/app/main.py](../../backend/app/main.py): `validation_exception_handler`, `http_exception_handler`, `predictions_unavailable_handler` | [test_http_status_codes.py](../../backend/tests/test_http_status_codes.py): `test_status_200_201_204_success_paths_headers_and_bodies`, `test_status_400_bad_request_malformed_json_and_invalid_signature`, `test_status_401_403_authentication_and_authorization`, `test_status_404_missing_resource_and_409_conflict`, `test_status_413_422_429_limits_validation_and_rate_limit`, `test_status_503_unavailable_services_and_504_upstream_timeout`, `test_error_responses_never_leak_secrets_or_clinical_inputs`; [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_every_operation_returns_503_when_not_configured`, `test_unknown_or_malformed_ids_are_404`, `test_changes_need_the_right_token`, `test_invalid_feedback_is_rejected_before_any_storage`; [test_workspace_workflows.py](../../backend/tests/test_workspace_workflows.py): `test_upload_auth_and_body_bound`; [test_workspace_security.py](../../backend/tests/test_workspace_security.py): `test_rate_limit_concurrency_ttl_and_outage`, `test_registration_refresh_replay_and_role_guard`; [test_stage6_security.py](../../backend/tests/test_stage6_security.py): `test_malformed_json`, `test_extra_fields` | None. |
| 3 | Aggregation pipelines | IMPLEMENTED | [backend/app/api/endpoints/feedback.py](../../backend/app/api/endpoints/feedback.py): `feedback_summary` | [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_summary_aggregates_per_section`, `test_filtered_summary_uses_match_before_group_and_counts_correctly`, `test_invalid_summary_filter_is_rejected` | Needs MONGODB_URI. |
| 4 | Normalization basics | IMPLEMENTED | [backend/app/db/sql/001_research_schema.sql](../../backend/app/db/sql/001_research_schema.sql): `model_versions`, `cohorts`, `evaluations`, `metrics` | [test_research_db.py](../../backend/tests/test_research_db.py): `test_schema_declares_the_relationships`, `test_foreign_keys_reject_orphan_rows`, `test_unique_constraints_and_cascade_preserve_normalization`, `test_no_patient_data_columns`, `test_inner_join_returns_each_metric_with_its_version_and_cohort` | Applies to research metadata and accounts; predictions are not stored. |
| 5 | Password hashing | IMPLEMENTED | [backend/app/auth/security.py](../../backend/app/auth/security.py): `hasher`, `password_hash`, `password_matches`, `DUMMY_HASH` | [test_workspace_security.py](../../backend/tests/test_workspace_security.py): `test_argon2_policy`, `test_login_rehashes_upgraded_argon2_params_and_limits_brute_force`, `test_password_change_revokes_and_origin_required` | Accounts stay disabled until AUTH_ENABLED, DATABASE_URL, REDIS_URL and JWT_SIGNING_KEY are configured. |
| 6 | Request body validation | IMPLEMENTED | [backend/app/schemas/predict.py](../../backend/app/schemas/predict.py): `PredictRequest` | [test_stage2.py](../../backend/tests/test_stage2.py): `test_missing_field_rejected`, `test_extra_field_rejected`, `test_binary_validation_rejected`, `test_categorical_validation_rejected`; [test_stage6_security.py](../../backend/tests/test_stage6_security.py): `test_reject_non_finite_inputs`, `test_wrong_type`, `test_null_values`, `test_validation_logging_sanitized`; [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_invalid_feedback_is_rejected_before_any_storage`; [test_injection_defenses.py](../../backend/tests/test_injection_defenses.py): `test_prediction_rejects_unexpected_keys` | None. |
| 7 | JWT issuance & verification | IMPLEMENTED | [backend/app/auth/security.py](../../backend/app/auth/security.py): `issue_access`, `verify_access`, `user_for_token`, `current_user` | [test_workspace_security.py](../../backend/tests/test_workspace_security.py): `test_jwt_claims_rejected`, `test_jwt_signature_algorithm_and_role_claims`, `test_registration_refresh_replay_and_role_guard`, `test_password_change_revokes_and_origin_required` | Accounts stay disabled until AUTH_ENABLED, DATABASE_URL, REDIS_URL and JWT_SIGNING_KEY are configured. |
| 8 | Caching with Redis | IMPLEMENTED | [backend/app/services/shared.py](../../backend/app/services/shared.py): `CACHE_KEY`, `cache_read`, `cache_write`, `invalidate_research` | [test_workspace_security.py](../../backend/tests/test_workspace_security.py): `test_cache_hit_invalidation_and_unavailable`; [test_workspace_services.py](../../backend/tests/test_workspace_services.py): `test_real_redis_research_cache_miss_hit_invalidation_and_fallback`; [test_research_db.py](../../backend/tests/test_research_db.py): `test_endpoint_returns_the_join_results` | Production Redis is optional and unused until REDIS_URL is set. |
| 9 | Server-side rendering | IMPLEMENTED | [src/app/research/evaluations/page.tsx](../../src/app/research/evaluations/page.tsx): `dynamic`, `ResearchEvaluationsPage` | [ssr-evaluations.test.tsx](../../__tests__/ssr-evaluations.test.tsx): “the route is rendered dynamically, on every request”, “the server reads the live API with no-store and renders the table into the HTML”, “each request renders again with fresh data and a new timestamp”, “network failure and timeout are reported without details”; [prisma-postgres.integration.test.ts](../../__tests__/prisma-postgres.integration.test.ts): “renders /research/evaluations on the server using live PostgreSQL via Prisma”; [platform-status.test.tsx](../../__tests__/platform-status.test.tsx): “shows both services available and a request-time timestamp”, “7. DNS or network failure is unknown and leaks nothing” | Needs RESEARCH_API_ORIGIN or server-only DATABASE_URL; without either the page renders a safe unavailable state. |
| 10 | Environment variables & secrets management | IMPLEMENTED | [backend/app/core/config.py](../../backend/app/core/config.py): `Settings`, `SECRET_SETTINGS`, `require_secret`, `configuration_report`, `MissingSecretError` | [test_secrets_config.py](../../backend/tests/test_secrets_config.py): `test_secrets_are_read_from_the_environment_but_masked_everywhere`, `test_require_secret_is_the_only_way_to_the_value`, `test_configuration_check_command_never_prints_a_secret`, `test_env_example_lists_secret_names_with_empty_values`, `test_real_env_files_are_ignored_by_git`, `test_secrets_never_reach_the_browser_bundle` | None. |
| 11 | Embedding vs referencing relationships | IMPLEMENTED | [backend/app/db/mongo_setup.py](../../backend/app/db/mongo_setup.py): `FEEDBACK_SCHEMA`, `EVENT_SCHEMA`, `EVENTS`, `setup` | [test_workspace_services.py](../../backend/tests/test_workspace_services.py): `test_real_mongo_validator_indexes_relations_and_delete`; [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_embedded_metadata_and_referenced_events_are_enforced_by_the_validators` | MongoDB has no foreign keys: the validators and the API enforce the reference. Needs MONGODB_URI to a replica set. |
| 12 | Indexing for query performance (Mongo) | IMPLEMENTED | [backend/app/db/mongo_setup.py](../../backend/app/db/mongo_setup.py): `setup`, `feedback_section_created`, `feedback_version_created`, `events_parent_created` | [test_workspace_services.py](../../backend/tests/test_workspace_services.py): `test_real_mongo_validator_indexes_relations_and_delete`; [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_section_index_is_named_ascending_and_idempotent`, `test_filtered_summary_uses_match_before_group_and_counts_correctly` | Needs MONGODB_URI; indexes are created by python -m backend.app.db.mongo_setup. |
| 13 | ORM usage (Prisma/Sequelize) | IMPLEMENTED | [prisma/schema.prisma](../../prisma/schema.prisma): `ModelVersion`, `Cohort`, `Evaluation`, `Metric` | [prisma-research.test.ts](../../__tests__/prisma-research.test.ts): “schema.prisma maps all four normalized research tables without competing Prisma migrations”, “Prisma modules enforce server-only and are never imported by client components”, “loadEvaluationsWithPrisma executes relational queries and maps ResearchEvaluations”, “loadEvaluationsWithPrisma reports unconfigured or unavailable safely without leaking credentials”; [prisma-postgres.integration.test.ts](../../__tests__/prisma-postgres.integration.test.ts): “queries seeded model_versions, cohorts, evaluations, and metrics via Prisma relationships”; [test_workspace_services.py](../../backend/tests/test_workspace_services.py): `test_real_postgres_orm_upload_rollback_and_refresh`; [test_workspace_security.py](../../backend/tests/test_workspace_security.py): `test_registration_refresh_replay_and_role_guard`; [test_injection_defenses.py](../../backend/tests/test_injection_defenses.py): `test_orm_queries_bind_user_input_as_parameters` | Needs DATABASE_URL; SQL migrations in backend/app/db/sql/ remain the sole schema migration owner. |
| 14 | Form validation | IMPLEMENTED | [src/lib/assessmentValidation.ts](../../src/lib/assessmentValidation.ts): `validateField`, `validateFields`, `firstInvalid`, `AGE_INPUT_LIMITS` | [formValidation.test.tsx](../../__tests__/formValidation.test.tsx): “keeps the person on the step and explains the problem when Continue is pressed with a missing value”, “clears the message once the value is corrected, then lets the person continue”, “on submit, opens the step with the first problem, focuses it and sends nothing”, “rejects a categorical value outside the offered options”, “submits once every step is valid”, “applies the age entry limit at its exact boundaries” | Browser validation is a usability layer; the API re-validates every request. |
| 15 | Transactions | IMPLEMENTED | [backend/app/db/migrate.py](../../backend/app/db/migrate.py): `apply_migrations`, `migration_files` | [test_research_db.py](../../backend/tests/test_research_db.py): `test_failed_migration_rolls_back_completely_and_is_not_recorded`, `test_migrations_apply_once`; [test_workspace_workflows.py](../../backend/tests/test_workspace_workflows.py): `test_upload_transaction_and_duplicate`; [test_feedback_crud.py](../../backend/tests/test_feedback_crud.py): `test_mongo_transaction_rolls_back_parent_when_event_insert_fails`; [test_workspace_services.py](../../backend/tests/test_workspace_services.py): `test_real_postgres_orm_upload_rollback_and_refresh`, `test_real_mongo_validator_indexes_relations_and_delete` | Needs DATABASE_URL; Mongo transactions need a replica set. |
| 16 | Input sanitization & injection awareness | IMPLEMENTED | [backend/app/api/body_limit.py](../../backend/app/api/body_limit.py): `WorkspaceBodyLimit` | [test_injection_defenses.py](../../backend/tests/test_injection_defenses.py): `test_prediction_rejects_injection_payloads_in_clinical_fields`, `test_feedback_rejects_operator_objects_and_unexpected_keys`, `test_validation_errors_do_not_echo_the_hostile_value`, `test_no_sql_is_built_from_strings_anywhere_in_the_backend`, `test_orm_queries_bind_user_input_as_parameters`, `test_malformed_ids_never_become_query_values`, `test_operator_shaped_ids_cannot_match_or_delete_documents`, `test_frontend_never_injects_raw_html`; [outputEncoding.test.tsx](../../__tests__/outputEncoding.test.tsx): “renders hostile API strings as literal text, creating no elements and running no script”; [test_stage6_security.py](../../backend/tests/test_stage6_security.py): `test_validation_logging_sanitized`; [test_workspace_workflows.py](../../backend/tests/test_workspace_workflows.py): `test_csv_security`, `test_upload_auth_and_body_bound` | Input is validated and rejected, not rewritten: clinical values are never silently changed. |
| 17 | Scheduled jobs / cron | IMPLEMENTED | [backend/app/api/endpoints/maintenance.py](../../backend/app/api/endpoints/maintenance.py): `authorize`, `maintain`, `daily` | [test_workspace_workflows.py](../../backend/tests/test_workspace_workflows.py): `test_cron_authorization_cleanup_and_idempotence`; [test_workspace_services.py](../../backend/tests/test_workspace_services.py): `test_real_postgres_cron_is_idempotent_under_concurrent_invocations`; [test_r3_deployment.py](../../backend/tests/test_r3_deployment.py): `test_scheduled_jobs_target_the_protected_maintenance_route_and_audit` | A scheduled invocation by Vercel has not been observed: it needs a production deployment with CRON_SECRET set. |

<!-- END GENERATED -->

## Notes on judgement calls

### 13. ORM: Prisma Client (TypeScript/SSR) alongside SQLAlchemy 2 (Python)

CardioVanta uses **Prisma Client** (`prisma/schema.prisma`, `src/lib/prisma.ts`, `src/lib/prismaResearch.ts`) in a
server-only Next.js module to query `ModelVersion`, `Cohort`, `Evaluation`, and `Metric` relationships from PostgreSQL
for server-side rendering (`/research/evaluations` when `RESEARCH_API_ORIGIN` is unset).

* Versioned SQL files in `backend/app/db/sql/` remain the single authoritative schema migration mechanism; Prisma has
  no competing `prisma/migrations` history.
* `import "server-only"` and `serverExternalPackages` keep Prisma out of browser bundles, and no secret names appear in
  client-reachable code.
* The FastAPI backend continues to use SQLAlchemy 2 (`backend/app/db/orm.py`) for accounts, sessions, imports, and
  payments without duplication.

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

### 17. Cron: implemented, hosted run not yet observed

`vercel.json` schedules the maintenance route daily at 03:00 UTC, and the route, its secret check and its
idempotence are tested. Vercel only invokes crons on a production deployment with `CRON_SECRET` set; no such
invocation has been observed, so none is claimed.

## How to verify

```bash
python scripts/ci/verify_kalvium_evidence.py --report   # every concept -> file:line for each symbol and test
python scripts/ci/test_classification.py --check
python -m pytest -q $(python scripts/ci/test_classification.py --list ci_safe)
npx tsc --noEmit
npm test -- --passWithNoTests
npm run build
```

Database tests need `TEST_DATABASE_URL`, `TEST_MONGODB_URI` (replica set) and `TEST_REDIS_URL`. CI provides all
three and fails, rather than skips, if any is missing.
