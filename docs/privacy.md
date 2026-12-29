# Privacy and data retention

What CardioVanta stores, where, for how long and why. This describes the code on `main` as of 2026-12-05 (CV-05,
CV-06). CardioVanta is a research and education project, not a clinically validated diagnostic tool.

It does process health-related information: the 13 measurements entered for an assessment and the modelled
probability derived from them are sensitive health data. The sections below say what happens to them, and which
optional features store other data when they are switched on.

## In production today

`https://cardio-vanta-prod.vercel.app` (checked read-only on 2026-12-05) has accounts, the feedback store and the AI
explanation layer switched off (`/api/v1/auth/status`, `/api/v1/feedback/summary` and `/api/v1/ai/status`). Only the
prediction API and the static site are active.

## Data flows

| Flow | What is processed | What is stored | Retention |
|---|---|---|---|
| Assessment / prediction (`POST /api/v1/predict`) | the 13 measurements; the modelled probability, outcome class and feature contributions | **Nothing in any database.** The response goes back to the browser only. | Not stored |
| Operational logs (every request) | request ID, endpoint, HTTP status, latency, model ID/version, error **type** | Written to stdout and kept by the hosting platform (Vercel runtime logs) | The hosting plan's log retention; CardioVanta does not export or archive them |
| Drift telemetry (`DRIFT_TELEMETRY_ENABLED`, **off by default**) | the rounded probability (3 decimals), whether any input was outside the development range, model ID/version | A separate log record with **no request ID**, outcome or field names, so it cannot be joined to a request | As operational logs |
| Anonymous explanation feedback (needs `MONGODB_URI`; off in production) | yes/no vote, result tab, model version | the vote, tab, model version, creation/update times, a SHA-256 hash of the one-time edit key, and an audit event per change. No IP address, no free text, no health data (rejected by the API and by MongoDB validators) | **180 days** from submission (`FEEDBACK_RETENTION_DAYS`, see below) |
| Feedback rate limiting (needs `REDIS_URL`) | client address | a counter keyed by a SHA-256 **hash** of the address | 1 minute and 1 hour windows (Redis TTL) |
| Research accounts (needs `AUTH_ENABLED`, `DATABASE_URL`, `REDIS_URL`; off in production) | email, password | email, Argon2id password hash, roles; refresh-session hashes; optional Google subject ID | Accounts: until an administrator deletes them (no automatic deletion yet). Expired refresh sessions and OAuth flows: removed by the daily maintenance job. |
| Research metric imports | evaluation metadata (model version, cohort code, metric values) | the metrics | Permanent research record; never patient data (`backend/app/services/imports.py` rejects other columns) |
| Questions to Maya, the heart guide | What you type is read in the browser by fixed rules and a word search. On the public site a question is not sent anywhere. On a computer that runs the full heart library (`scripts/library/serve.py`, development only), the question goes to that program on the same computer, together with the last question it answered and that answer (so "tell me more" works). It neither saves nor prints it. If Ollama is running there, that program also passes the question and the passages found to a small model on the same computer, which writes a short answer. In Case Studio, a "what if" question recalculates the invented teaching case through the prediction service | **Nothing**: the chat is in page memory | Until the page is closed or reloaded |
| AI explanation (needs `LLM_ENABLED` and an OpenAI key; **off in production**) | the probability, outcome and the direction of each feature contribution (no raw measurements) are sent to OpenAI with `store=False` | a hash of the signed explanation token and usage counters (Redis, or a local SQLite file in development) | Token keys 10 minutes; counters 1 minute / 1 day |
| Test support payments (needs Stripe **test** keys; off in production) | amount, checkout ID; card details stay with Stripe | payment record and webhook event IDs | Kept as a financial record; not linked to accounts or assessments |

## What is never logged (CV-05)

`backend/tests/test_prediction_log_privacy.py` and `backend/tests/test_r0_outcome_semantics.py` capture the JSON log
lines and fail if any of these appear:

* input measurements, or health field names (for example `chol`, `age`) as keys or values;
* the probability, outcome class or threshold status in the operational `prediction_event` (only the opt-in drift
  sample carries a rounded probability, without a request ID);
* exception messages: the log formatter writes the exception **type and stack frames only**
  (`backend/app/core/logging.py`), because messages can quote request values;
* edit tokens, access or refresh tokens, connection strings (covered by the feedback, secrets and auth tests).

Request IDs are kept: they let an operator trace a failing request through the logs without the health content.

## Feedback retention policy (CV-06)

**Choice: 180 days from submission, configurable with `FEEDBACK_RETENTION_DAYS` (1 to 730).**

Why this period:

* **Purpose.** A vote says whether one explanation tab helped for one model version. It is used to decide whether
  explanation wording should change. The model version changed three times between 31 October and 16 November
  2026, so votes much older than a review cycle describe explanations that no longer exist.
* **Enough for its purpose.** Six months covers a full review cycle of the current explanations (and an academic
  term), so the aggregate in `/api/v1/feedback/summary` stays meaningful.
* **Data minimisation.** The data is anonymous and low-risk, but there is no reason to keep it indefinitely. The
  submitter's edit key only matters while they might change their vote, which is the same session.
* **Configurable.** A longer evaluation can raise the period; lowering it applies to existing votes too.

How it works:

* Every vote stores `expires_at = created_at + FEEDBACK_RETENTION_DAYS`. Its audit events store the **same** time, so
  an event never outlives the vote it describes; editing a vote does not extend retention.
* `python -m backend.app.db.mongo_setup` creates TTL indexes (`expireAfterSeconds: 0`) on both collections and
  backfills `expires_at` on records written before retention existed. Running it again re-derives every expiry from
  `created_at`, so a changed period applies to existing records.
* **Deletion is asynchronous.** MongoDB's TTL monitor runs about once a minute and deletes documents shortly after
  `expires_at`, not at the exact second.
* Deleting a vote with its edit key removes the vote and its events immediately.

## Abuse protection for feedback (CV-06)

* Per-client limits through the shared Redis limiter, so they hold across serverless instances: 5 votes per minute
  and 30 per hour (`FEEDBACK_CREATE_PER_MINUTE`, `FEEDBACK_CREATE_PER_HOUR`), 60 edits or deletions per hour
  (`FEEDBACK_CHANGE_PER_HOUR`). A result has three tabs, so normal use stays far below. Over the limit: `429` with
  `Retry-After`.
* **Limits fail closed**: if Redis is unavailable, writes return `503` rather than going unlimited. Enabling feedback
  in production therefore requires `REDIS_URL` as well as `MONGODB_URI`.
* The client address used for the limit comes from the socket, or from `CLIENT_IP_HEADER` only when the deployment's
  edge overwrites that header (`x-real-ip` on Vercel). It is hashed before use and never logged.
* Bodies over 2 KiB are refused before parsing (`413`); the schema accepts only `helpful`, `section` and
  `model_version`; edit keys longer than 128 characters are refused without hashing.
* Refusals are logged as counts (`feedback_rate_limited`, `feedback_limiter_unavailable`, with the operation and
  status) without the address, feedback ID, key or content.

## Known limitations

* Research accounts have no self-service deletion or automatic inactivity expiry yet; an administrator removes them.
* Platform log retention is set by the hosting plan, not by CardioVanta.
* This document describes behaviour, not legal compliance; it has not been reviewed by a privacy professional.
