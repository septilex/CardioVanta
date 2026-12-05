# Deployment & Production Artifacts

## Production Artifacts
The API loads an explicitly versioned model from `artifacts/models/` and verifies its registry metadata and artifact checksums before deserializing/serving it. The current 1.1.1 serving package uses portable JSON model parameters. PostgreSQL and MongoDB are optional for prediction; they support research metadata and anonymous feedback respectively.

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
`CARDIOVANTA_BACKEND_URL` variables. `LLM_ENABLED` and `PAYMENTS_ENABLED` stay false. This is a local development
topology and does not change Vercel's architecture.

The `Backend Docker smoke check` GitHub Actions workflow builds `backend/Dockerfile` without publishing it, starts it
without database or provider credentials, and polls the health endpoint.

## Request-time platform status
Open `/platform-status` to see when the FastAPI health endpoint was last checked and whether the backend API and the registered model package are available. Its App Router page is explicitly dynamic, and the server fetch uses `cache: "no-store"`, does not follow redirects, and is bounded at 6 seconds (a cold start of the Python function was measured at 3.75 s); refresh the route to demonstrate a request-time result rather than a build-time snapshot.

Each service is shown as **Available**, **Unavailable** or **Unable to verify**. `GET /api/v1/health` returns 200 `{"status":"ok","service":"CardioVanta"}` when the API answered and the model is loaded, and a 503 with `"status":"model_unavailable"` when the API answered but the model is not loaded (backend available, model unavailable). Server errors are reported as unavailable. A check that cannot be completed (no configured origin, a redirect or 401/403 from deployment protection, a wrong route, an unrecognised body, a timeout or a network error) is reported as "Unable to verify", never as an outage. Internal errors and response bodies are not rendered.

The health origin comes only from server configuration, never from request headers: `CARDIOVANTA_BACKEND_URL` (server-only; set it in Compose or self-hosting, and optionally on Vercel to make the origin explicit), then `NEXT_PUBLIC_API_BASE_URL`, then on Vercel production `VERCEL_PROJECT_PRODUCTION_URL` (the public production domain). Deployment-specific `VERCEL_URL` hosts are behind Vercel Authentication and redirect to a login page, which previously made the page report a false outage (2026-12-05); they are used only for non-production deployments, with `VERCEL_AUTOMATION_BYPASS_SECRET` when Vercel provides it.

## Scheduled dependency audit
`.github/workflows/scheduled-dependency-audit.yml` runs weekly and can also be started manually. It runs `npm audit` for the frontend and `pip-audit` separately against the root, backend, and API requirements. It uses no application credentials. This job reports known dependency advisories; it does not replace PR verification or audit application logic.

## Continuous Integration (CI)
CardioVanta uses GitHub Actions for automated, secretless CI verification before code reaches production.
- **PR & Main Verification:** Every pull request to `main` and push to `main` runs automated Linux (Ubuntu) workflows (`.github/workflows/verify.yml`). This parallelizes Python backend checks (`pytest`, artifact integrity, `pip-audit`) and Node frontend checks (`npm ci`, `tsc`, `jest`, `next build`, `npm audit --audit-level=critical`). The critical audit level is explicitly set as the project's security policy to gracefully handle unfixable high-severity transitives (e.g. `braces`) without failing the CI, whilst strictly blocking critical vulnerabilities.
- **Immutable Artifacts:** The CI workflow executes inference and offline validation solely using the pre-generated artifacts. It never retrains or updates ML models.

## Continuous Delivery (CD) & Smoke Testing
- **Automatic Production Delivery:** Upon a successful push/merge to `main`, and only after CI verification passes, the workflow automatically deploys to Vercel using the `deploy` job. This requires the `VERCEL_TOKEN` GitHub Environment Secret (bound to `production`), alongside `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` repository variables.
- **Deployment Provenance:** The deploy job explicitly maps the triggering `github.sha` to the newly provisioned Vercel deployment URL, outputting this association to the workflow logs.
- **Post-Deployment Smoke Tests:** Immediately following deployment, the `verify-production` job runs `audit_tests.py`. It first targets the unique deployment URL to verify the application code, and then targets the production alias (`https://cardio-vanta-prod.vercel.app`) to ensure proper Vercel routing. The smoke checks always verify TLS certificates and hostnames against certifi's public CA bundle; a private CA can be trusted only by pointing `CARDIOVANTA_AUDIT_CA_BUNDLE` at its PEM file, and there is no switch that disables verification (CV-10, `backend/tests/test_tls_verification.py`).
- **Failure Handling:** There are no automatic rollbacks. If deployment fails, existing production is untouched. If deployment succeeds but the URL smoke fails, manual recovery (`vercel rollback`) is required. If the URL passes but the alias is stale, manual Dashboard intervention is required.
- **Manual Fallback:** If GitHub Actions CD is unavailable, administrators can manually run `npx vercel --prod` locally.

## Security & Configuration
- **CORS:** Highly restricted. The API strictly limits origins and disallows credentials.
- **Credentials:** No secrets exist in the source. `VERCEL_TOKEN` is strictly isolated to the `production` environment and blocked from PR execution.
- **Environment:** Defaults to `production` via Pydantic settings. OpenAPI docs (`/docs`) are disabled in production contexts.
- **Reproducibility:** Seed (`42`) and dataset hashes are stored in `metadata.json` for full artifact rebuildability. Dependencies are rigidly bound via `requirements.txt` and `package-lock.json`.
