# CardioVanta: final completion report

31 December 2026. This report closes the repair of the faults found in the engineering audit of the same day.

**State: ready for release, not released.** All work is on the local branch `chore/cardio-vanta-finalization`. Nothing was pushed, merged or deployed. The public site still shows the version of 29 December (`ee73f69`).

| | |
|---|---|
| Serious findings (P0 and P1) | 9 found: 8 corrected, 1 stays as a stated limit (no clinician has reviewed the content) |
| Other findings (P2) | 18 found: 16 corrected or frozen as planned, 2 partly done (section 14) |
| Tests on this computer | 875 website tests and 788 server tests pass |
| Not yet proven | The GitHub run, a Docker build, the release itself, a real phone |

## 1. The product

CardioVanta is a website for learning about the heart and about honest medical machine learning. A visitor can:

- enter example measurements and see a probability of coronary artery disease with its reasons;
- follow six prepared cases;
- explore a 3D heart with 103 named parts;
- see a model read seven sample ECGs;
- ask Maya, a heart guide that answers from written lessons with named sources;
- read how everything was built, tested and corrected.

It is a study project. It is not a medical device.

## 2. What was kept

| Page | State |
|---|---|
| Home, Assessment, Case Studio, 3D Heart Explorer, Knowledge Centre, Research & Evidence, About, Maya | Shipped |
| Seven sample ECGs (inside Case Studio) | Shipped |
| Pulse | Shipped, labelled as an experiment in the menu and on the page |
| Model evaluations | Not in the menu |
| Workspace, accounts, feedback | Switched off on the public site |

The three models, their files and all recorded scores are unchanged. No protected test set was scored again.

## 3. Serious faults corrected

| Finding | Correction | Commit |
|---|---|---|
| **P0-1** Development-tool warnings blocked every release | Packages updated: 0 known problems. Only packages that visitors receive can now stop a release | `aed255c`, `ea450a3` |
| **P1-1** Half of the tested urgent messages got no urgent reply | Wider fixed rules, and a permanent line telling people to call for help. On 125 new phrasings the rules caught 100 the first time, with 0 false alarms in 60 harmless ones. All 185 are now tests | `5f8e51b` |
| **P1-2** Two questions at once could mix medical answers | Answers are worked out in the visitor's browser and share nothing. A test asks many questions at once | `827d9fe` |
| **P1-3** The privacy page was wrong about Maya | Rewritten line by line from the code. Her questions really stay in the browser now | `fbecff3` |
| **P1-4** Code based on a project without a licence | Removed. The project's own earlier code is back | `827d9fe` |
| **P1-5** Wrong or incomplete result claims | The README gives both lesson scores (142 and 97 of 153). The 61 set-aside patients are no longer called a test that ran once | `ae96a76`, `f87ea83` |
| **P1-6** A heartbeat finder that failed its test had replaced one that passed | The one that passed is back. Its file is identical to the tested one (same SHA-256) | `1e3478e` |
| **P1-8** Maya's facts failed in Docker | The server no longer has that part, so the cause is gone. **Docker itself was not run here** | `827d9fe` |

**P1-7** remains: no doctor has reviewed the texts. Every relevant page says that this is for education only.

## 4. Other faults corrected

| Finding | Correction |
|---|---|
| P2-1 | Case Studio no longer says that the scans raised the estimate. It explains that two different models are compared |
| P2-2 | Impossible measurements get no probability. Each limit names its source |
| P2-3 | The empty evaluations page left the menu |
| P2-4 | Two sets of uncommitted work were reviewed, tested and committed |
| P2-5 | Limits on request size and on how often one visitor can ask |
| P2-6 | Content policy and permissions policy, tested with the 3D heart, the ECG model, the camera and recorded speech |
| P2-7 | Six short journeys in a real browser, added to the GitHub checks |
| P2-8 | The old Explorer, its tests and its models are gone |
| P2-9 | The five data technologies are frozen and labelled as such |
| P2-10 | Current pages for architecture, API, deployment, privacy and limits. Old ones are in `docs/archive/`, with their known mistakes named |
| P2-11 | 100 of 103 heart parts have a sourced explanation. The other three say that none was found |
| P2-12 | Lines about romance removed. Maya is a study guide |
| P2-13 | "Signs of a new or old heart attack" |
| P2-14 | A new version is checked at its own address before visitors get it |
| P2-15 | The page's wording is now tested on the page. The two very large files were left alone (section 14) |
| P2-16 | [LICENSE.md](../../LICENSE.md): all rights reserved, with a table of other people's work |
| P2-17 | The pulse page keeps its "experiment" label |
| P2-18 | The 30 OpenStax excerpts were replaced by own words from other sources |

**Found during the final check and corrected:** the first content policy stopped the 3D heart; a chosen part's explanation was hard to read over the dark heart; four older server test files still demanded a probability for impossible values (17 failures); the browser step for GitHub installed the wrong package list.

## 5. Features removed

- The payment page and its Stripe code
- The OpenAI explanation layer
- The first 3D Explorer
- The server part that answered heart facts, and the HeartPy heartbeat finder
- Maya's personal and romantic replies
- The public menu entry for model evaluations, and the empty Support page

## 6. Files removed or moved

Compared with `main`: 651 files changed, 4,569 lines added, 41,954 removed. The repository went from 2,542 to 2,399 files.

- **Removed:** unused pictures, old 3D models, recordings whose text no longer exists, a stray second copy of a design tool's files, scripts for the old Explorer.
- **Moved to `docs/archive/`:** coursework, old audits and finished plans.
- **Kept on purpose:** model cards, protocols, all experiment results including failed ones, sources, credits, model files and Maya's voice.

Everything removed is still in the Git history and in the backup.

## 7. Packages

| Package | Change |
|---|---|
| `openai`, `stripe` (Python) | Removed |
| `glob` | 14.0.6 to 15.0.14 |
| `js-yaml`, `ws` and other indirect development tools | Updated |

`npm audit` and `pip-audit` report no known problems for the website and the server. One exception is written down: Pillow, used only by research tools, has a warning (CVE-2026-137940) without a fixed version yet.

## 8. Privacy and safety

- What you type to Maya on the public site never leaves the browser.
- ECG files and the heartbeat count stay in the browser. The camera page sends only average colours.
- Nothing about health is stored or logged.
- Fixed emergency rules read a message before anything else does.
- Impossible measurements get no estimate.
- Only the site itself may use the camera and microphone. Other sites cannot put CardioVanta in a frame.

## 9. Licences

- The code based on a project without a licence is no longer in the product. **It is still in the public Git history**, because rewriting history was ruled out.
- OpenStax text removed. Its pages now carry a stricter licence (CC BY-NC-SA 4.0).
- Full licence texts for the four fonts. Credits for the heart, the data, the ECGs and the pulse code.
- **Not known:** where the four background pictures in `public/images/landing/`, the two heart pictures in `public/images/` and the video `public/videos/a.mp4` come from. Nothing in the repository says so.
- Not checked: the licence of the design tool in `.agents/skills/impeccable`. It is not part of the website.

## 10. Final tests

Run on 31 December 2026 on Windows.

| Check | Result |
|---|---|
| Website tests, complete | 875 passed, 2 skipped (they need PostgreSQL) |
| Server tests, complete | 788 passed, 31 skipped (most need PostgreSQL, MongoDB or Redis) |
| Server and research tests chosen by GitHub's own list, on a clean copy without the protected patient rows | 924 passed, 43 skipped; 0 attempts to read protected data |
| TypeScript, ESLint with no warnings allowed | Passed |
| Production build | Passed, 15 pages |
| Browser journeys on that build, in Brave | 6 of 6: assessment, 3D heart, Maya's emergency reply, a case with its ECG, the camera, nine pages at phone width |
| Release check (`audit_tests.py`) against that build | 25 of 25 |
| Server started from a clean copy with only the documented packages | Passed |
| Model checksums, generated code, data guard, test list | Passed |

The first complete server run had 17 failures. All came from older tests that expected the behaviour the input limits were meant to stop. They now test the limits.

**Older results, not repeated:** model scores, the lesson scores and the heartbeat scores come from saved files.

## 11. GitHub checks

The last run on `main` (`01f9e72`, 30 December) failed at `npm audit`, which is corrected. The branch ran on GitHub for the first time in [pull request 19](https://github.com/septilex/CardioVanta/pull/19), after this report was first written. The website job passed, browser journeys included. The server jobs failed and found two mistakes of this repair:

- **The server could not start from `api/requirements.txt`**, the list the public site uses. Removing `openai` had also removed `httpx`, which the sign-in library needs. This computer has `httpx` for the tests, so it did not show here. The release check would have stopped it before visitors saw it. `httpx` is now in the list.
- Two tests that need real databases, and are skipped here, still expected removed code and the old number of database steps.
- The website's Docker image contained test files whose data is left out of it, so its type check failed. The tests are now left out too. This job had last run on 10 December.

The pull request shows the current state. Unproven until the first release: the step that checks a version before it becomes public.

## 12. Ready to release?

Yes, after your approval. Order:

1. Push the branch and open a pull request. This runs the checks and releases nothing.
2. When they are green, merge into `main`. This starts the release.
3. The new version is built out of sight and checked. Only then does it become public. If a check fails, visitors keep the old version.

**One thing may need you:** if Vercel protects its preview addresses, step 3 stops until you add the secret `VERCEL_AUTOMATION_BYPASS_SECRET` on GitHub. [Deployment](../deployment.md) says where to find it.

## 13. Limits that remain

- No doctor has reviewed the content. The data is small and old.
- Emergency rules can miss an unusual wording.
- On the public site Maya finds the right lesson for 97 of 153 test questions.
- The pulse experiment was never compared with a pulse meter.
- The request limit is kept by each server copy. It does not stop a planned attack.
- The content policy still allows inline scripts, which Next.js needs for pages built in advance.

Full list: [limitations](../limitations.md).

## 14. Left for later

| Item | Reason |
|---|---|
| Splitting the 3D engine and the assessment page (P2-15) | Works and is tested; a rewrite now adds risk, not value |
| A test coverage figure (P2-7) | The journeys cover the important paths |
| One look on a real phone | Needs you |
| A Docker build | Docker is not installed here; GitHub builds the server image after a push |
| Review by a doctor | Needs a person outside the project |

**Old branches on GitHub.** None was deleted. These 15 are completely inside `main` and have no open pull request, so they could go:

`codex/cad-validation-batch1`, `codex/platform-reliability-batch2`, `codex/remaining-p1-hardening`, `docs/kalvium-assessor-sync`, `feat/llm-explanation-integration`, `feat/viva-assessor-expansion`, `fix/nextjs-security-advisory`, `fix/pymongo-security-audit`, `fix/v1.0.1-ml-reproducibility`, `horizon0/audit-hardening`, `horizon0/numpy-serving`, `horizon0/reenable-predictions`, `horizon0/research-ci-quarantine`, `horizon0/viva-hoisting`, `kalvium-assessment`

- **Your decision:** `feature/explorer-redesign` has commits that are not in `main`. Its newest files are clean, but its public history still holds image files without a clear licence (from `8aceb04`). Deleting the branch would take them out of view. It is in the backup.
- **Keep:** the eight `backup/…` branches and `legacy-cardio-vanta-backup`.
- **Look first:** `codex/cardiovanta-v2-reboot`, `feat/kalvium-five-mandatory`, `feat/kalvium-mandatory-six-remediation` and `feature/complete-53-viva-concepts` have commits that are not in `main`. Pull requests 10 and 18 are still open.

**The audit itself** (`docs/audit/`) is not committed. The repository is public, so committing it would publish it. That is your decision too.

## 15. Commits and backup

| | |
|---|---|
| Branch | `chore/cardio-vanta-finalization`, starting at `main` = `01f9e72` |
| Last commit that changes the product | `8f1fd9e` |
| Coursework version | Tag `coursework-final` = `01f9e72` (local) |
| Backup of all branches | `Documents\CardioVanta-backup\2026-12-31-pre-finalization\all-refs.bundle`, checked, complete history |
| Files that were not committed at the start | `Documents\CardioVanta-backup\2026-12-31-pre-finalization-worktree\` |
| Older backup | `cardiovanta-all-branches-2026-12-19.bundle`, untouched |

The backup is on the same computer as the project. A copy on another disk would protect both.

## 16. How to run it

Needed: Node.js 24 and Python 3.12. No account, key or database.

```powershell
npm ci
npx prisma generate
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r backend/requirements.txt -r backend/requirements-test.txt
```

Start the server:

```powershell
.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, start the website and open <http://localhost:3000>:

```powershell
npm run dev
```

Checks:

```powershell
npm test
npm run lint
npx tsc --noEmit
.venv\Scripts\python -m pytest backend/tests
```

Browser journeys need a production build that knows where the server is:

```powershell
$env:API_PROXY_TARGET = "http://127.0.0.1:8000"
npm run build
npx next start -p 3300
```

In another terminal:

```powershell
node scripts/browser-journeys.mjs http://127.0.0.1:3300
```

An ad blocker that changes every page can cause false errors. `$env:IGNORE` takes a pattern for messages to leave out.

## Final checklist

From section 27 of the audit.

| | Done means | State |
|---|---|---|
| ☐ | The live site shows the same commit as `main`, and the GitHub checks are green | Needs your approval to push and release |
| ☑ | An agreed list of urgent phrases always gets the emergency line | 185 phrases tested |
| ☑ | Two simultaneous questions never mix, and a test proves it | |
| ☑ | The privacy page matches what the code sends | |
| ☑ | Every number in the README is true for the public site, or says where it applies | |
| ☑ | No unlicensed code remains in the product | Still in the public history |
| ☑ | No menu item leads to an empty page | |
| ☑ | No impossible input receives a probability | |
| ☐ | Nothing important exists only on one laptop | True after the push |
| ☐ | Every page has been opened once on a real phone | Needs you. Tested here at phone width only |
