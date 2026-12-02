# Mandatory Six Concepts — Initial Repository Audit & Remediation Plan

Audited on branch `feat/kalvium-mandatory-six-remediation` (branched from `origin/main` at `737389080885b2620cab9b5c004812d601b83197`).

## Objective

Recover the **1.0 mandatory point** across the six mandatory concepts currently marked `NOT IMPLEMENTED` by Kalvium's Project Assessor:

| # | Concept | Points | Catalog # | Current `concepts.json` State |
|---:|---|---:|---:|---|
| 1 | HTTP status codes used correctly | 0.2 | #12 | `FULL`, has `source_refs` & `test_refs`; single combined status-code test can be split into explicit route-level success/error/hygiene tests. |
| 2 | Environment variables and secrets management | 0.2 | #21 | `FULL`, has `source_refs` & `test_refs` (catalog uses `&`, alias `and`); can add explicit production-env / deployment-doc verification tests. |
| 3 | JavaScript async/await | 0.1 | #27 | **Gap:** `concepts.json` has only a 6-word placeholder (`"Async prediction flow and API calls."`) and **no `source_refs` or `test_refs`**. `__tests__/async.test.ts` tests `delay`/`withTimeout` but not `workspaceRequest`, sequential async operations, or `runPrediction` loading/error restoration. |
| 4 | JavaScript closures | 0.1 | #28 | **Gap:** `concepts.json` has a generic one-line description and **no `source_refs` or `test_refs`**. `ImportLive` callbacks (`report`, `poll`, `startPolling`, `reconnect`, `alive`, `connect`) are inline inside `useEffect` without an explicit exported callback factory or dedicated multi-batch closure isolation tests. |
| 5 | Side effects with useEffect | 0.2 | #35 | **Gap:** `concepts.json` has a generic one-line description and **no `source_refs` or `test_refs`**. `ImportLive` dependency-change / StrictMode cleanup and `AIExplanation` `[result]` dependency-change / unmount abort behavior lack dedicated tests in `__tests__/useEffectBehaviour.test.tsx`. |
| 6 | MongoDB CRUD operations | 0.2 | #38 | `FULL`, has `source_refs` & `test_refs` (`backend/tests/test_feedback_crud.py` against real MongoDB replica set in CI). |

## Why Kalvium Still Marked Concepts as Missing (Observed Repository Evidence)

Without guessing Kalvium's private scanning logic, the repository audit shows concrete evidence gaps on `main`:

1. **Missing `source_refs` and `test_refs` for 3 of the 6 mandatory concepts (#27, #28, #35):** `verify_kalvium_evidence.py` previously validated only the 17 concepts in `kalvium_checklist.json`, leaving `#27`, `#28`, and `#35` with vague one-line `evidence` strings and no structured symbol/test mappings in `docs/viva/concepts.json`.
2. **Implicit closure structure in `ImportLive`:** Extracting `createImportStatusHandler(batchId, onState)` makes closure capture and stale-batch filtering directly inspectable and unit-testable.
3. **Missing dedicated async/await & `useEffect` regression coverage:** `__tests__/async.test.ts` and `__tests__/useEffectBehaviour.test.tsx` did not directly exercise `workspaceRequest`, sequential `create -> upload` async calls, `ImportLive` batch-change cleanup, or `AIExplanation` `[result]` abort-on-cleanup.

## Remediation Plan

1. **Phase 1 (HTTP status codes):** Split/expand `backend/tests/test_http_status_codes.py` with explicit test names covering 200, 201, 204, 400, 401, 403, 404, 409, 413, 422, 429, 503, 504 and zero secret/clinical input leakage.
2. **Phase 2 (Environment variables & secrets):** Add tests in `backend/tests/test_secrets_config.py` verifying production HTTPS/cookie configuration guards and Vercel deployment documentation hygiene.
3. **Phase 3 (JavaScript async/await):** Add focused tests in `__tests__/async.test.ts` covering `workspaceRequest()`, `refreshAccount()`, sequential dependent requests, `predict()` / `runPrediction()` loading and error-state restoration.
4. **Phase 4 (JavaScript closures):** Extract `createImportStatusHandler(batchId, onState)` in `src/components/research/ImportLive.tsx`, integrate it into `socket.onmessage`, and test multi-batch closure isolation and stale-event filtering in `__tests__/import-live.test.tsx`.
5. **Phase 5 (`useEffect` side effects):** Add dependency-change, unmount, and StrictMode tests for `ImportLive` and `AIExplanation` in `__tests__/useEffectBehaviour.test.tsx`.
6. **Phase 6 (MongoDB CRUD):** Verify all 10 CRUD/transaction/token/schema requirements in `backend/tests/test_feedback_crud.py` against a real MongoDB replica set in CI.
7. **Phase 7 (Assessor discoverability):** Create `docs/viva/MANDATORY_SIX_EVIDENCE.md`, update `scripts/build_viva_docs.py` & `docs/viva/concepts.json` with `source_refs`/`test_refs` for `#27`, `#28`, `#35`, and extend `scripts/ci/verify_kalvium_evidence.py` to enforce all six mandatory concepts.
8. **Phases 8–9 (Verify & Publish):** Run full backend, frontend, and evidence-validator suites, push `feat/kalvium-mandatory-six-remediation`, and open a PR targeting `main` without auto-merging.
