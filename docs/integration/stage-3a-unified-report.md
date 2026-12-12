# Stage 3A: Assessment Studio + B4 Explorer integration

Branch `integration/unified-studio-explorer` in the worktree `CardioVanta-unified`, local only. It has not been pushed, merged into `main` or deployed.

Result: one CardioVanta application. It has the redesigned Assessment Studio, the approved B4 3D Explorer and the Research Studio overview, all under the same application shell. Every check below passed, and the Explorer results are identical to the B4 baseline. No integration regressions were found, so no fixes were needed.

## Starting points and backups

| Ref (local only) | Commit | Role |
|---|---|---|
| `backup/unified-pre-studio-integration-2026-12-12` | `ec4566a` | Approved B4 Explorer with the shared shell (`db6cc21`); this integration's starting point |
| `backup/assessment-studio-phase1-2026-12-12` | `b06572e` | The four committed Assessment Studio commits |
| `backup/assessment-studio-wip-2026-12-12` | `04392e3` | Snapshot of the Studio worktree's uncommitted changes (75 paths) |
| `backup/explorer-lv-section-b5-wip-2026-12-12` | `7930e6f` | Unfinished B5 snapshot; not used here and unchanged |
| `backup/unified-stage-3a-2026-12-12` | the commit adding this report | Completed Stage 3A |

## Commits

1. `f995371` **merge:** the Studio's committed history (`3f3d728..b06572e`) merged into B4.
2. `b042346` **feat(assessment):** the Assessment Studio redesign from the Studio worktree.
3. `ff42d3e` **feat(shell):** the Research Overview route and the Studio's shell updates.
4. This report, its screenshots and the verification logs.

## Conflicts and how they were resolved

| File | B4 side | Studio side | Resolution |
|---|---|---|---|
| `src/app/assessment/page.tsx` | `db6cc21` adapted the old assessment page to `AppShell` | Replaced the page entirely | Studio's committed version was taken in the merge. Its working-tree version, taken in commit 2, puts the page back inside `AppShell`, which covers `db6cc21`'s intent. |
| `src/app/assessment/assessment.css` | `db6cc21` changed the sticky top bar | Deleted | Deleted, as in the Studio. |
| `src/components/shell/navigation.ts` | Added the 3D Heart Explorer entry | Same entry, plus Research Overview | B4's version plus one line, `Research Overview → /research-studio`. The result is identical to the Studio's file. |
| `__tests__/navigation.test.tsx` | Explorer expectations | The same expectations, plus Research Studio tests | Three-way merge from the `db6cc21` version. It had no conflicts, and the result equals the Studio's copy, which already contained B4's expectations. |

## Files included

**From the Studio's committed history (merge commit):**
- Assessment Studio screens, components, `fields.ts`, `studio.css` and the test helper.
- The assessment tests and `scripts/verify_assessment_studio.cjs`.
- Removal of the old `NextStepStrip`, `StepsOverview` and `assessment.css`.
- The committed history also carried edits to three viva documents, `scripts/build_viva_docs.py` and `backend/tests/test_r0_outcome_semantics.py`. These were already committed in the four approved Studio commits, so the merge brings them in. They are not the deferred working-tree edits listed further down.

**From the Studio's working tree (commits 2 and 3), taken unchanged:**
- **Assessment page and components:**
  - `src/app/assessment/page.tsx`;
  - `studio/DiscoverScreen.tsx`, `ReviewScreen.tsx`, `components/ClinicalChoiceCard.tsx`, `fields.ts`, `studio.css`;
  - new: `studio/assessmentState.ts`, `components/FieldDetails.tsx`, `components/NumberField.tsx`.
- **Deleted:** `AssessmentJourney`, `ContextualFieldGuide`, `MeasurementCard`, `MeasurementSlider`, `MeasurementSummary`, `NumericMeasurementControl`, `StSegmentDiagram` and `StageHeader`. Nothing still imports them.
- **API client:** `src/lib/api.ts` and the new `src/lib/apiErrors.ts`. Prediction failures now come back in one sanitised shape. These use the existing API contract only, and the containment gate is unchanged.
- **Image:** `public/images/cardiovanta-anatomical-heart.png`, used by the Discover screen.
- **Research Studio:** `src/app/research-studio/page.tsx` and `research-studio.css`.
- **Shell and layout:**
  - `src/app/layout.tsx`: the full-screen transition loader is switched off behind a flag, as in the Studio;
  - `src/components/loader/TransitionLoaderGate.tsx`: updated section names and the `/research-studio` route;
  - `src/components/shell/navigation.ts`.
- **Tests:**
  - `__tests__/assessmentWorkspace`, `formValidation`, `interactions`, `page`, `transitionLoader` and `navigation`;
  - new: `__tests__/assessmentReliability.test.tsx`;
  - `testing/assessmentStudio.ts` and `scripts/verify_assessment_studio.cjs`.

Before taking each working-tree file, I checked that B4 had not changed it since the common base (`cf75056`), so no B4 work could be overwritten. The only file B4 had changed was `assessment/page.tsx`, which is covered above.

## Files excluded

**Already supplied by B4, identical:** 13 files whose Studio copies are byte-identical to B4's:
- `AppNav.tsx`, `DocShell.tsx`, `app-shell.css`, `doc-page.css`;
- the About, Support and three Research page shims;
- `next.config.ts`, `package.json`, `package-lock.json`, `__tests__/containment.test.tsx`.

**Older Explorer copy, superseded by B4:** 16 files identical to the Explorer MVP commit `ea99c45`:
- `src/app/explorer/*`, `src/lib/explorer/{engine/HeartViewerEngine,manifest,types}.ts`, `src/content/anatomy/heart-male.v1.json`;
- `__tests__/heartExplorer.test.tsx`, `heartManifest.test.ts`;
- `scripts/verify_heart_explorer.cjs`, `scripts/explorer/*`, `docs/licenses/hra-heart-male.md`;
- the old GLB `heart-male.90a8203eb7.glb`.

B4's Explorer and its GLB `heart-male.016ff701e8.glb` are unchanged (SHA-256 `016ff701e8debcfb448cdc56451264d9f8737db8ff3b48f27a1fc26eb95635ad`).

**Deferred for separate review.** These are still preserved in `backup/assessment-studio-wip-2026-12-12`:
- `cardiovanta_ml/inference/predict.py` (+87/−11) and `explain.py` (+38/−4);
- `backend/tests/test_stage3.py`, `test_stage4.py`, and the new `test_explanation_methodology.py`;
- five `docs/viva` files and `scripts/build_viva_docs.py`;
- `scripts/ci/test_classification.py`.

**Never taken:** `next-env.d.ts`.

## Verification

All checks ran in `CardioVanta-unified` against a production build (`next build`, then `next start` on port 3397). API calls went to the existing local backend on :8000. Logs are in [stage-3a/logs](stage-3a/logs).

| Check | Result |
|---|---|
| `npm ci` (this worktree only), local Prisma client | exit 0 |
| `tsc --noEmit` | 0 errors |
| `npm run lint` (`--max-warnings 0`) | 0 problems |
| Jest, full suite | 39 suites and 515 tests passed. Skipped as before: the Postgres integration suite (no test database configured) and one gated aortic-root test. |
| `npm run build` | passed; `/assessment`, `/explorer` and `/research-studio` are all static |
| `verify_assessment_studio.cjs` | passed at all 11 widths (320–1920 px), 26 screens each |
| `verify_heart_explorer.cjs --require-clean-browser` (32 structures) | passed: 32/32 clicked over 3 identical passes, 0 WebGL contexts left live. Every per-structure line is identical to the B4 baseline. |
| `verify_heart_inspect.cjs --require-clean-browser` (B4 Inspect) | passed: Inspect, Back to whole heart, Escape, reduced motion, phone |
| Shared-shell check, 1440 px and 390 px | passed: see below |

**Shared-shell check.** This was a one-off script for this stage and is not committed; its log is `logs/verify-shell.txt`. At both widths, `/assessment`, `/explorer` and `/research-studio` each render:
- exactly one application shell;
- the same six navigation sections;
- the same rail (72 px on desktop) and header (60 px on desktop; menu button on phones);
- the correct active entry and breadcrumb;
- no horizontal overflow and no console errors.

A click-through using the shell's own navigation then worked at both widths: Assessment → Explorer → select the left ventricle → Inspect → Back to whole heart → Research Overview → Assessment Studio.

**B4 performance, unified build vs the B4 baseline (same machine):**

| | B4 | Unified |
|---|---|---|
| Model ready and at rest | 1276 ms | 1239 ms |
| Orbit drag, whole heart | median 7.0 ms, p95 14.0 ms; 66 draw calls, 426,390 triangles | identical |
| First Inspect transition | median 13.9 ms, max 14.1 ms; 48 draw calls, 277,856 triangles | median 13.8 ms, max 14.1 ms; same draw calls and triangles |
| Orbit drag while inspecting | median 13.9 ms, p95 20.9 ms | identical |
| GPU objects after repeated inspections | Textures 12, Framebuffers 43, Renderbuffers 1, Programs 9, Buffers 104 | identical |
| Idle | 0 draw calls | 0 draw calls |

## Screenshots

| | |
|---|---|
| ![Assessment Studio, 1440 px](stage-3a/01-assessment-1440.jpg) | ![Explorer, 1440 px](stage-3a/02-explorer-1440.jpg) |
| Assessment Studio inside the shared shell | 3D Explorer inside the same shell |
| ![B4 Inspect, 1440 px](stage-3a/03-explorer-b4-inspect-1440.jpg) | ![Research Studio, 1440 px](stage-3a/04-research-studio-1440.jpg) |
| B4 Inspect of the left ventricle | Research Overview (`/research-studio`) |
| ![Assessment review](stage-3a/05-assessment-review-1440.jpg) | ![Assessment, phone](stage-3a/06-assessment-390.jpg) |
| Assessment review screen | Assessment on a phone (390 px) |
| ![Explorer, phone](stage-3a/07-explorer-390.jpg) | ![Inspect, phone](stage-3a/08-explorer-b4-inspect-390.jpg) |
| Explorer on a phone | B4 Inspect on a phone |

## Preserved and untouched

- **B5:** the worktree, branch, index and its 17 changed files are unchanged. `backup/explorer-lv-section-b5-wip-2026-12-12` is unchanged.
- **Other worktrees:** the Studio worktree (68-entry status), B4 (`feature/heart-explorer-lab`), `main` and the shared stash are unchanged.
- **Protected file:** `next-env.d.ts` in the main worktree is unchanged by this work.

## Open items for review

1. **Deferred Studio changes.** The ML inference, backend tests, viva documents and CI classification changes need their own review.
2. **Transition loader.** The Studio's `layout.tsx` switches the full-screen transition loader off behind a flag (`TRANSITION_LOADER_ENABLED = false`). I kept this as the Studio had it; whether to keep it is a product decision.
3. **B5.** B5 can later be rebuilt on top of this branch. It touches only Explorer files, and none of them overlap with the Studio files brought in here.
