# 10 · Privacy, clinical safety and deployment

## Privacy (existing, preserved; now visible on the site)

The authoritative description is `docs/privacy.md` (CV-05, CV-06). V2 adds `/privacy`, a plain summary of every data
flow, and changes nothing about what is stored.

* Assessment inputs and results are never written to a database or operational logs. In V2 they live only in the
  assessment component's state, there is no result URL, and nothing is put in browser storage.
* Operational logs carry request ID, endpoint, status, latency and model version only.
* Feedback, accounts, AI and payments remain off on the public deployment and are labelled "Off" on `/privacy`.

## Clinical safety language

These rules are enforced in code and tests, not only in copy.

| Rule | Where it holds | Test |
|---|---|---|
| The outcome is existing significant obstructive CAD, never a future event | `OUTCOME` from the contract; `ESTIMATE_IS_NOT`; result copy | `landing.test.tsx`, `page.test.tsx`, `test_r0_outcome_semantics.py` |
| No validated threshold, no risk bands | `describeThreshold`; continuous scale with "no bands" caption; no green/amber/red anywhere near a probability | `interactions.test.tsx` asserts no "low/moderate/high risk" text in the result; `landing.test.tsx` |
| Contributions are not causes | Why tab, Model, Learn, result summary | `interactions.test.tsx` |
| Synthetic data is labelled through to the result | Field tags, review banner, result banner, Inputs tab | `page.test.tsx`, `interactions.test.tsx` |
| The form never sends an incomplete or invalid profile | Contract validation on Continue and Generate | `formValidation.test.tsx` |
| Anatomy imagery is never presented as a person's anatomy | Hero caption, schematic caption, Learn limits section | `landing.test.tsx`, `v2-pages.test.tsx` |
| Planned features never appear to work | Capability registry; planned items have no route or link | `landing.test.tsx`, `v2-pages.test.tsx` |
| Emergency guidance where symptoms are discussed | Result "What to do", Learn callout, footer | `v2-pages.test.tsx` |
| AI stays disabled | Unchanged backend switch; panel shows "Off on this deployment" | `ai-explanation.test.tsx`, backend AI tests |

Language that V2 removed because it was stale or implied unsupported precision: "model 1.0.0 … five averaged
members" (About), "predictions are currently paused" (Research), "labels not yet verified" (assessment), a
"clinical desirable threshold" for cholesterol, a hardcoded date and investigator avatar, static "verification
passing" indicators.

## Deployment (unchanged)

* **Vercel** (`vercel.json`): the Next.js app and the Python prediction function, deployed by the existing CI
  `deploy` job on `main` only. This PR does not deploy.
* **Docker** (`Dockerfile`, `docker-compose.yml`): standalone Next.js output plus the backend; the container health
  check and the workspace-container workflow request `/research`, whose `h1` is still "Research & Evidence".
* **Containment**: `configs/prediction_service.json` still decides whether the assessment form mounts; it is read at
  build time and is not an environment variable.
* **Security headers** in `next.config.ts` are unchanged, including `X-Frame-Options: DENY`.
