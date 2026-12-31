# Deployment

## What is served
The API loads an explicitly versioned model from `artifacts/models/` and verifies its registry metadata and artifact checksums before deserializing/serving it. The current 1.1.1 serving package uses portable JSON model parameters. The public site needs no database. PostgreSQL, MongoDB and Redis belong to the research platform (accounts, stored evaluations, imports, feedback): finished coursework that is kept, frozen and switched off in production.

## Local Docker development
`docker-compose.yml` starts PostgreSQL 16, a single-node MongoDB 7 replica set (needed for multi-document
transactions), Redis 7, a one-shot `migrate` service (SQL migrations plus Mongo validators and indexes), the FastAPI
backend (`backend/Dockerfile`) and the Next.js frontend (root `Dockerfile`), each with a health check. Generate the
local, untracked environment file first; the script writes random secrets and never prints them:

```powershell
python scripts/workspace_setup.py
docker compose --env-file .env.docker up --build --wait
```

The backend listens on `http://127.0.0.1:8000` and the frontend on `http://127.0.0.1:3000`; both containers run as
non-root users. The frontend reaches the API through the server-only `RESEARCH_API_ORIGIN` and
`CARDIOVANTA_BACKEND_URL` variables. This is a local development
topology and does not change Vercel's architecture.

The `Backend Docker smoke check` workflow builds `backend/Dockerfile` without publishing it, starts it without any
credentials and runs the API part of `audit_tests.py` against it.

## Request-time platform status
Open `/platform-status` to see when the FastAPI health endpoint was last checked and whether the backend API and the registered model package are available. Its App Router page is explicitly dynamic, and the server fetch uses `cache: "no-store"`, does not follow redirects, and is bounded at 6 seconds (a cold start of the Python function was measured at 3.75 s); refresh the route to demonstrate a request-time result rather than a build-time snapshot.

Each service is shown as **Available**, **Unavailable** or **Unable to verify**. `GET /api/v1/health` returns 200 `{"status":"ok","service":"CardioVanta"}` when the API answered and the model is loaded, and a 503 with `"status":"model_unavailable"` when the API answered but the model is not loaded (backend available, model unavailable). Server errors are reported as unavailable. A check that cannot be completed (no configured origin, a redirect or 401/403 from deployment protection, a wrong route, an unrecognised body, a timeout or a network error) is reported as "Unable to verify", never as an outage. Internal errors and response bodies are not rendered.

The health origin comes only from server configuration, never from request headers: `CARDIOVANTA_BACKEND_URL` (server-only; set it in Compose or self-hosting, and optionally on Vercel to make the origin explicit), then `NEXT_PUBLIC_API_BASE_URL`, then on Vercel production `VERCEL_PROJECT_PRODUCTION_URL` (the public production domain). Deployment-specific `VERCEL_URL` hosts are behind Vercel Authentication and redirect to a login page, which previously made the page report a false outage (2026-12-05); they are used only for non-production deployments, with `VERCEL_AUTOMATION_BYPASS_SECRET` when Vercel provides it.

## Scheduled dependency audit
`.github/workflows/scheduled-dependency-audit.yml` runs weekly and can also be started manually. It runs `npm audit` for the frontend and `pip-audit` separately against the root, backend, and API requirements. It uses no application credentials. This job reports known dependency advisories; it does not replace PR verification or audit application logic.

## Checks before a release
Every push to `main` and every pull request runs `.github/workflows/verify.yml`: Python tests, model checksums, `pip-audit`,
`npm ci`, types, lint, Jest, the production build, the short browser journeys and `npm audit`. A known problem in a package that
visitors receive stops the release. One in a development tool only gives a warning, and the weekly audit reports it.
Tests use the committed models only; CI never trains a model and never reads the protected patient rows.

## How a release happens
Only a push to `main` whose checks all passed is released (job `deploy`):

1. **Build it out of sight.** `vercel deploy --prod --skip-domain` puts the new version at its own address. Visitors keep the old one.
2. **Check it.** `audit_tests.py` opens the pages, compares a known estimate, sends an impossible value, asks for a pulse and
   reads the security headers. Any failure stops here, and nothing changes for visitors.
3. **Give it the public address.** `vercel promote`.
4. **Check the public address** once more (job `verify-production`).

The job needs the GitHub environment secret `VERCEL_TOKEN` and the variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`.
If the Vercel project protects its deployment addresses, step 2 also needs the secret `VERCEL_AUTOMATION_BYPASS_SECRET`
(Vercel: Project Settings, Deployment Protection, Protection Bypass for Automation). Without it, step 2 fails and the old version stays.

**Going back:** `vercel rollback` returns the public address to the previous version. This is done by hand.

The checks always verify the TLS certificate; a private authority can be added only through `CARDIOVANTA_AUDIT_CA_BUNDLE`
(CV-10, `backend/tests/test_tls_verification.py`).

## Security & Configuration
- **CORS:** only the origins in `CORS_ORIGINS` may call the API from another site. Credentials are allowed for those origins, because the optional accounts use a cookie.
- **Browser rules:** `next.config.ts` sends a content policy, and lets only this site itself use the camera and the microphone.
- **Request limits:** 120 estimates and 60 pulse readings a minute for each visitor, counted in memory by each server instance, and at most 4 KB for an estimate (`backend/app/api/request_limit.py`, `body_limit.py`).
- **Credentials:** No secrets exist in the source. `VERCEL_TOKEN` is strictly isolated to the `production` environment and blocked from PR execution.
- **Environment:** Defaults to `production` via Pydantic settings. OpenAPI docs (`/docs`) are disabled in production contexts.
- **Reproducibility:** Seed (`42`) and dataset hashes are stored in `metadata.json` for full artifact rebuildability. Dependencies are rigidly bound via `requirements.txt` and `package-lock.json`.
