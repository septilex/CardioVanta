# Phase B5: real left ventricle cross-section

Branch `feature/explorer-lv-section-unified`, worktree `CardioVanta-unified-b5`, built on the unified Stage 3A application (`8fc97a8`). Local only: not pushed, merged or deployed.

Result: a genuine cross-section of the left ventricle, cut from the donor mesh at a movable plane along its long axis. The cut is capped, the cavity is open where the mesh has one, and the GPU cap matches the exact CPU measurement at all 22 tested plane positions. No geometry was altered, and no layers, meshes or microscopy were added.

## Stage 3A and the B5 worktree

- `integration/unified-studio-explorer` is unchanged at `8fc97a8`.
- The original B5 worktree (`CardioVanta-explorer-lv-section`, 17 changes) is unchanged.
- The B5 snapshot ref `backup/explorer-lv-section-b5-wip-2026-12-12` (`7930e6f`) is unchanged.

Migration: the 17 snapshot files were checked against the parent `ec4566a` and against Stage 3A `8fc97a8`. The 9 modified files are identical at both, and the 8 new files do not exist at `8fc97a8`. There was no overlap with Stage 3A, so the migration needed no conflict resolution. It is a single commit, `9d87ed4`, applying the snapshot unchanged.

## Commits on this branch

| Commit | What |
|---|---|
| `9d87ed4` | B5 work brought forward unchanged from the snapshot |
| *(next)* | Fix: cut probe re-projected at each rest; B4 verifier locator; this report and its evidence |

## Fixes made in this phase

1. **Outline-edge failure (real engine bug, fixed).** The engine measured the cut only when the plane moved. It also cached the screen position of a point inside the cut wall (the "probe"). After the camera moved with the plane still, the probe stayed at its old screen position, so the outline check looked in the wrong place. The fix: the slice is still computed only when the plane moves, but the probe is projected again at every rest. Result: outline now 70/72 rays. Before the fix the same check gave 0/72 in one unified-build run and 4/56 in an earlier run (which measured the stale probe position).
2. **B4 Inspect verifier locator.** The panel now holds a Section button while inspecting, so `.hx-details .hx-action` matched two buttons. The locator now matches the two labels Inspect and Back to whole heart. No check was changed.
3. **Shell verifier wait (verifier only).** The one-off shell check read the section state before the engine had measured it. It now waits for `data-rest-seq` to advance, as the section verifier does.

No failing check was suppressed or weakened.

## What the cut is

- **Mesh:** `VH_M_heart_left_ventricle` from the served GLB (SHA-256 `016ff701…`, unchanged). Closed, consistently wound, one primitive, no self-intersections.
- **Long axis:** computed from the donor geometry (`scripts/explorer/lv_section_axis.py`): apex vertex 4070, base centre from 164 rim vertices, 89.1 mm long, within 1.9° of the principal axis.
- **Plane:** perpendicular to that axis, movable from 2 to 98 mm from the apex. Default 45 mm.
- **Capping:** three.js stencil method. Clipping is local; a count pass (back faces add, front faces subtract) marks the interior of the wall, and a flat cap is drawn only where the count is non-zero. Ghosts are masked from the cut face so they cannot cover it.
- **Picking:** section-aware. Clicks on removed geometry are ignored; a click on the cut face selects the left ventricle.
- **Provenance:** the badge reads "Donor geometry · HRA/VHM", and the panel says the cut is computed from the donor surface.

## Anatomical topology along the axis

Measured from the mesh by the CPU slicer, cross-checked against the Python derivation:

| Position (mm from apex) | Region | Solids | Holes | Wall (mm²) | Cavity (mm²) |
|---|---|---|---|---|---|
| 8 | apical | 1 | 0 | 617.8 | 0 |
| 15 | apical | 1 | 0 (opening 0.27 mm², unresolved on screen) | 1021.5 | 0.3 |
| 22 | apical | 1 | 1 | 1199.4 | 141.1 |
| 45 | mid-ventricular | 1 | 1 | 1561.8 | 597.6 |
| 75 | basal | 1 | 1 | 1542.1 | 1013.7 |
| 90 | basal | 1 | 1 | 1005.8 | 1353.3 |
| 93 | basal opening | 2 | 0 | 568.6 | 0 |

## Verification

All on the unified B5 production build (`next build`, `next start` on port 3398), API to the existing :8000 backend. Logs in [anatomy/b5/logs](b5/logs).

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `npm run lint` (`--max-warnings 0`) | 0 problems |
| Jest, full suite | 42 suites, 575 tests passed; 3 skipped, as before (Postgres suite without a test database; one gated aortic-root test) |
| `npm run build` | passed |
| `verify_heart_section.cjs --require-clean-browser` | **passed**: cut face at 22 positions (5–95 mm, plus named 8, 22, 45, 75, 93 mm) |
| `verify_heart_inspect.cjs --require-clean-browser` (B4 Inspect) | **passed** |
| `verify_heart_explorer.cjs --require-clean-browser` (32 structures) | **passed**: 32/32 over 3 identical passes; per-structure results identical to the B4 baseline |
| `verify_assessment_studio.cjs` | **passed** at all 11 widths, 26 screens each |
| Shared-shell check, 1440 and 390 px | **passed**, including Inspect → Section → plane to 22 mm → Reset section → Back to whole heart, and the round trip through Research Overview and back to the Assessment Studio |

### Cut face against the mesh

At each plane position the verifier looks straight along the axis. It then compares the rendered cut-face pixels with the area the CPU measured from the mesh (converted to pixels from the camera distance), and counts the separate pieces and enclosed holes.

Results (mesh vs rendered; ratio is rendered area ÷ expected area):

| mm | Mesh solids/holes | Rendered pieces/holes | Ratio | Colour |
|---|---|---|---|---|
| 8 | 1/0 | 1/0 | 1.006 | uniform |
| 22 | 1/1 | 1/1 | 1.004 | uniform |
| 45 | 1/1 | 1/1 | 1.007 | uniform |
| 75 | 1/1 | 1/1 | 1.002 | uniform |
| 93 | 2/0 | 2/0 | 1.013 | uniform |

All 22 positions (5–95 mm every 5 mm, plus the named positions) fall within 0.0–3.8% of the expected area. The largest deviation is at 95 mm, where the cut is three small fragments. No position shows a missing cap, an inverted cap, a cap on a neighbouring structure, a colour change within the cut face, or flicker.

**Unresolved case:** at 15 mm the cavity opening is 0.27 mm², about 4 px on screen. The verifier accepts a rendered hole count at or below the mesh count there and records the reason. The solid apex in this model extends to 15 mm, so the cavity does not begin until about 15 mm.

**Stability:** the same view rendered twice differs in 0 px straight on and 0 px obliquely.

### Interaction and state

- Entry: the camera looks straight along the long axis (0.02° off), orbit target on the LV centre.
- Keyboard on the slider: arrows, Home, End. Reset section returns to 45 mm. Rotate and zoom keep the section.
- Return paths: Escape one level at a time, the breadcrumb, Remove section, Back to whole heart, and choosing another structure. All return to the correct state.
- Interruption: Escape during the sweep-in ends the section cleanly; seven rapid toggles end in the expected state.
- Reduced motion: the section appears within 101 ms of the click; the plane moves and leaves within two frames.
- Phone 390×844: section control 327×192 px inside the view, no overlaps, slider 28 px tall, no horizontal overflow.

### Picking and outline

- A click on the cut face selects `VH_M_heart_left_ventricle` with no change to the selection.
- A click on the label anchor hits the ventricle.
- A click elsewhere on the ghosts or empty space changes nothing.
- The outline follows the cut's outer edge (70/72 rays).

### Model unchanged

- Plain Inspect before and after sectioning: 0 of 580,320 pixels differ.
- The GLB is unchanged: SHA-256 `016ff701e8debcfb448cdc56451264d9f8737db8ff3b48f27a1fc26eb95635ad`.

## Performance

Same machine (Intel UHD, D3D11 via ANGLE) for the rows from this run. Frame times are from `requestAnimationFrame`. Draw calls and triangles are per drawn frame. The whole-heart baseline row is from the B4 verifier log, not this run.

| Measurement | Median | p95 | Max | Draw calls | Triangles |
|---|---|---|---|---|---|
| Orbit drag, whole heart (B4 log) | 7.0 ms | 14.0 ms | — | 66 | 426,390 |
| Orbit drag while inspecting (this run) | 13.9 ms | 20.9 ms | 90.3 ms | 48 | 277,856 |
| First Section transition | 13.9 ms | 21.4 ms | 104.2 ms | 51 | 296,558 |
| Moving the plane (30 key steps) | 13.9 ms | 20.9 ms | 21.1 ms | 51 | 296,558 |
| Orbit drag while sectioning | 13.9 ms | 20.8 ms | 76.4 ms | 51 | 296,558 |
| Idle while sectioning | — | — | — | 0 frames drawn | — |

- Moving the plane adds 3 draw calls and about 18,700 triangles over plain Inspect; frame times are unchanged.
- Idle draws nothing (render on demand).
- GPU objects after 5 more sections and 18 selection changes are unchanged from the first section: Textures 12, Framebuffers 43, Renderbuffers 1, Programs 19, Buffers 104.
- The first Section transition has a slow frame at the start: 104 ms here (earlier runs of this build ranged from 97 to 139 ms). Shader programs for the section are compiled during start-up (`warmGhostShaders`), so the first click no longer compiles them. I have not measured this as a clean before/after comparison, so the figure is reported as observed.

## Screenshots

| | |
|---|---|
| ![Apical, 8 mm](b5/01-apical-8mm.jpg) | ![Apical, 22 mm](b5/02-apical-22mm.jpg) |
| Apical, 8 mm: solid disc, no cavity | Apical, 22 mm: wall and cavity |
| ![Mid-ventricular, 45 mm](b5/03-mid-45mm.jpg) | ![Basal, 75 mm](b5/04-basal-75mm.jpg) |
| Mid-ventricular, 45 mm | Basal, 75 mm |
| ![Basal opening, 93 mm](b5/05-basal-opening-93mm.jpg) | ![Oblique, 45 mm](b5/06-oblique-45mm.jpg) |
| Level of the basal opening: open C-shape | Oblique view: 3D cut and outline |
| ![Reduced motion](b5/07-reduced-motion.jpg) | ![Phone, 75 mm](b5/08-phone-75mm.jpg) |
| Reduced motion | Phone, 390 px, basal 75 mm |
| ![B4 Inspect before](b5/09-b4-inspect-before.jpg) | ![B4 Inspect after sectioning](b5/10-b4-inspect-after-sectioning.jpg) |
| B4 Inspect, before any section | B4 Inspect, after sectioning (identical) |
| ![Shell, 22 mm, 1440 px](b5/11-shell-section-22mm-1440.jpg) | |
| Section inside the shared shell | |

## Provenance and anatomical limitations

These are properties of the donor mesh and the method, and they are presented in the UI or here, not hidden:

1. **Flat septal face.** The donor LV has a real flat face, 24–30 mm across in every cut, facing toward the septum. It is part of the donor surface and is shown as such.
2. **Solid apex to 15 mm.** The cavity begins at 15.0 mm in this model. Below that the cut is solid wall. The panel says so.
3. **Flat colour, no layers.** The model has one surface for the whole wall. The cut is one flat colour and does not show myocardium, endocardium or epicardium. The panel and the report say so.
4. **One plane, one axis.** Only a short-axis plane along the computed long axis. No oblique or multi-plane sections.
5. **Left ventricle only.** No other chamber is cut.
6. **Basal panel overlap.** At basal positions the section panel overlaps the bottom-left edge of the ventricle slightly (visible at 75 mm). Not fixed in this phase.
7. **Unresolved small opening.** A cavity opening smaller than about 2 px² on screen is not resolved by the image check (15 mm case above).
8. **No URL state.** The section position is not stored in the URL.

## Files changed in this phase

Since Stage 3A (`8fc97a8`):

- `src/lib/explorer/engine/HeartViewerEngine.ts`: the probe re-projection fix (`measured` cache, `measureSection`, `sliceSection`).
- `scripts/verify_heart_inspect.cjs`: panel button locator (two labels).
- Carried forward unchanged in `9d87ed4` (from the B5 snapshot): `HeartExplorer.tsx`, `HeartViewport.tsx`, `explorer.css`, `anchors.ts`, `explorerState.ts`, `types.ts`, `lvSection.ts`, `engine/section.ts`, `engine/slice.ts`, `scripts/explorer/lv_section_axis.py`, `scripts/verify_heart_section.cjs`, and the tests `heartSection.test.ts`, `heartSectionState.test.ts`, `heartLvSection.test.ts`, `heartExplorer.test.tsx`, `heartExplorerState.test.ts`.
- This report and `docs/anatomy/b5/` (screenshots and logs).

The shared-shell check (`verify_shell.cjs`) is a one-off script and is not committed, matching the Stage 3A decision.

## Preserved

- Stage 3A (`integration/unified-studio-explorer`, `8fc97a8`): unchanged.
- B5 snapshot ref `backup/explorer-lv-section-b5-wip-2026-12-12` (`7930e6f`): unchanged.
- Studio and B4 worktrees: unchanged.
- The protected `next-env.d.ts` in the main worktree: not touched.
- Servers on 3381, 3390, 3391, 3397 and 8000 are untouched. The B5 build is on port 3398, which I started and which is still running for your review.
