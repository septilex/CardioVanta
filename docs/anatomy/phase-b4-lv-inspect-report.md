# Phase B4: Inspect the left ventricle in place (Surface rung)

Date: 2026-12-12. Branch: `feature/heart-explorer-lab`, worktree `CardioVanta-explorer-lab`, based on the camera
checkpoint `a888178`. Not merged or deployed; waiting for review.

The model is an educational reference derived from the Human Reference Atlas (HRA) v1.2 male heart. Nothing here
has been reviewed by a qualified anatomist or clinician, and nothing here is a measured-accuracy or clinical claim.
Provenance and licence: [`docs/licenses/hra-heart-male.md`](../licenses/hra-heart-male.md).

## Gates before B4

1. **Checkpoint.** `backup/explorer-camera-2026-12-12` was created and pushed. It and the preserved
   `backup/explorer-camera-stability-2026-12-11` both point to `a8881784b83dd0c382514023d4489f16bc4fbf95`, a
   fast-forward descendant of `be00029` (checked with `git ls-remote`).
2. **Clean-browser camera verification at `a888178`.** The earlier failures were caused by AdGuard and Gemini
   userscript injection. With AdGuard stopped, `verify_heart_explorer.cjs --require-clean-browser` passed: 32
   structures, 3 identical passes. The verifier was not changed. A first clean attempt failed only because the local
   backend was not running (two `/api/v1/health` 404s); it is kept for the record. Logs:
   [`b4/logs/gate-verify-clean.txt`](b4/logs/gate-verify-clean.txt) (failed, no backend) and
   [`b4/logs/gate-verify-clean-2.txt`](b4/logs/gate-verify-clean-2.txt) (passed).

## What B4 does

When the left ventricle is selected, the details panel offers **Inspect**. Inspecting:

- keeps the donor LV mesh exactly where it sits in the heart. Nothing is moved, scaled, cut, filled or reshaped,
  and the LV's 2 mm "selected" lift (`liftMm`) is also removed, so the LV sits at its true anatomical position;
- fades the other 31 structures to 15% opacity. They stay visible for context but cannot be picked, so clicks
  and hovers reach only the LV;
- eases the camera (620 ms) to frame the LV and moves the orbit centre to the LV's centre, so rotating and zooming
  turn around the ventricle; the user can still rotate, zoom, pan, use the arrow keys and press Reset view;
- keeps the selection outline and the "Left ventricle" label;
- shows a breadcrumb (`← Heart / Chambers / Left ventricle`) and the badge **"Donor geometry · HRA/VHM"**. The badge
  appears whenever the model is shown, not only while inspecting.

To return to the whole heart, use **Escape**, the **← Heart** breadcrumb or **Back to whole heart** in the panel.
Clear selection or choosing another structure in the list also returns. The LV stays selected after Back.
**Enter** (with the LV selected and the canvas focused) and **double-click** on the LV are shortcuts for Inspect.
With reduced motion, the camera cuts and the fade is instant.

Only the left ventricle can be inspected (`INSPECTABLE_IDS`). Every other structure behaves exactly as before.

## Anatomical integrity

- The GLB is unchanged: `public/models/explorer/heart-male.016ff701e8.glb`, SHA-256
  `016ff701e8debcfb448cdc56451264d9f8737db8ff3b48f27a1fc26eb95635ad`, no diff against `a888178`.
- No geometry is generated, added, borrowed or cut. There is no clipping plane, stencil cap or cutaway (B5 is out
  of scope).
- The interior seen in the rotated view (`b4-03`) is the LV mesh's real basal opening, aligned with the mitral
  valve, as found in the read-only audit. It is not a cut.
- Fading changes only material opacity, depth writing, shadow casting and face culling at runtime.

## Architecture

React stays the source of truth. The engine only renders what it is told to.

| Piece | File | Role |
|---|---|---|
| Explorer state | `src/lib/explorer/explorerState.ts` (new) | Pure reducer: `overview` → `selected` → `inspecting`. `inspectedId` is always the selected structure; `back` goes inspecting → selected → overview. |
| Ghost rules | `src/lib/explorer/engine/ghost.ts` (new) | Pure: fade target, opacity (15%), depth write off, shadows off above 50% fade, single- vs double-sided, and which structures can be picked. |
| Camera director | `src/lib/explorer/engine/cameraDirector.ts` (new) | Pure: framing maths and an eased, cancellable, reversible pose transition. Cut under reduced motion. It replaces the engine's old private reset tween, and Reset view uses the same path. |
| Viewer API | `src/lib/explorer/types.ts` | `HeartViewer.inspect(id \| null)` and an optional `onInspect` callback. |
| Engine | `src/lib/explorer/engine/HeartViewerEngine.ts` | Applies inspection: framing, orbit target, min-distance, ghost blending, picking and label-coverage filters, double-click and Enter, and shader pre-warming. |
| UI | `src/app/explorer/HeartExplorer.tsx`, `HeartViewport.tsx`, `explorer.css` | `useReducer`, Inspect/Back button, breadcrumb, badge, page-level Escape and live-region announcements. |

Decisions worth reviewing:

1. **Ghost faces.** Chambers and great vessels (closed, consistently wound shells) ghost single-sided, so their far
   inner walls do not veil the LV. Coronary vessels stay double-sided. The first browser run showed a noticeable veil
   with double-sided ghosts; this removed it.
2. **Shader pre-warm.** Toggling transparency changes the shader variant. The first run compiled those variants on
   the first Inspect frame (396 ms stall). After the model loads, the engine now pre-compiles them with
   `renderer.compileAsync` and keeps the warm-up materials until `dispose()`.
3. **Order of effects.** In `HeartViewport`, the `inspectedId` effect runs before the `selectedId` effect, so choosing
   another structure from the list ends the inspection before the selection changes (covered by a test).
4. **Escape.** The canvas leaves Escape unhandled while inspecting; one document-level listener steps back. It
   ignores events already handled and events with modifier keys.
5. **No new dependencies.** `package.json` and `package-lock.json` are unchanged.

## Tests

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| ESLint on the touched files, `--max-warnings 0` | clean |
| Jest heart suites | 12 suites, 170 passed, 1 skipped (pre-existing skip) |
| Full Jest suite | 37 suites passed (1 skipped), 435 tests passed, 3 skipped; B4 adds no skipped tests |
| `npm run lint` (`eslint . --max-warnings 0`) | clean |
| `npm run build` | passed (`/explorer` static) |

New and changed tests:

- `__tests__/heartExplorerState.test.ts` (new, 11 tests): every transition, the LV-only rule, and the invariant
  that `inspectedId` always equals `selectedId`.
- `__tests__/heartGhost.test.ts` (new): fade targets, 15% floor, solid look, monotonic fade, shadow cut-off,
  pickability, single- vs double-sided.
- `__tests__/heartCameraDirector.test.ts` (new): durations, easing, fit distance, LV framing fills the view,
  shortest-way azimuth, frame stepping, cancel, reversal mid-flight, reduced-motion cut, no aliasing of poses.
- `__tests__/heartExplorer.test.tsx` (extended): Inspect is offered only for the LV; announcements; focus stays on
  the button; Escape, breadcrumb, panel Back, list change and Clear selection all exit; re-clicking the LV keeps the
  inspection; `onInspect` from the 3D view; badge shown when ready and hidden when WebGL is unsupported; effect order
  `inspect(null)` before `select(...)`; a recreated engine receives the current inspection.

## Browser verification

Production build (`next start`), local backend, real GPU: ANGLE Intel UHD Graphics (D3D11). Chromium was launched
by Playwright in an isolated profile with `--require-clean-browser` (no extension or userscript injection
detected).

**`scripts/verify_heart_inspect.cjs`: all Inspect checks passed** (log [`b4/logs/b4-verify-2.txt`](b4/logs/b4-verify-2.txt)):

- Inspect from the panel button, Enter and double-click; 31 structures ghosted.
- Orbit target equals the LV centre (24.0, −11.8, 3.9 mm) within 0.05 mm. Camera 418.9 → 253.3 mm.
- LV anchor offset from its unlifted position: 6.32 px while selected, 0.000 px while inspecting, so the LV is
  shown at its anatomical position.
- Outline crosses 72/72 radial rays around the LV. Label visible and settled. Badge, breadcrumb and panel button
  present.
- A click on a ghosted structure (outside the LV silhouette) does not change the selection.
- Rotate by drag and arrow keys, wheel zoom (253.3 → 181.7 mm), and Reset view while inspecting re-centres on the LV.
- Return paths: canvas Escape, panel Back, breadcrumb, Escape with focus in the panel, list change to the right
  ventricle. Each restores the whole-heart framing and clears all ghosts.
- Interruptions: Escape 220 ms into the move (camera still moving) returns to the whole-heart framing; a drag half-way stops the move (orbit 29.1 mm
  from the LV centre) and Reset view re-centres it; 7 rapid Inspect/Back toggles settle correctly.
- GPU objects after repeated inspections unchanged:
  `{"Texture":12,"Framebuffer":43,"Renderbuffer":1,"Program":9,"Buffer":104}`.
- Reduced motion: at rest 49 ms after the click; ghosts cleared within two frames of Back.
- Phone (390×844, touch): tap the LV in the list, tap Inspect (31 ghosted, badge present), no horizontal overflow,
  tap the Heart breadcrumb to return with the LV still selected. The screenshot shows the breadcrumb on one row and
  the badge at bottom-left.

**Regression, `scripts/verify_heart_explorer.cjs --require-clean-browser` on the B4 build:** all checks passed: 32 structures selected from the list and clicked on the model, 3 identical passes; 0 WebGL contexts left live. Its per-pass summaries and per-structure results are identical to the clean gate run at `a888178` ([`b4/logs/b4-regression.txt`](b4/logs/b4-regression.txt) vs [`b4/logs/gate-verify-clean-2.txt`](b4/logs/gate-verify-clean-2.txt)).

### Performance (desktop 1440×900, real GPU)

| Scene | Frames | Median | p95 | Max | Draw calls | Triangles/frame |
|---|---|---|---|---|---|---|
| Idle (render on demand) | — | — | — | — | 0 | 0 |
| Orbit drag, whole heart (baseline) | 351 | 7.0 ms | 14.0 ms | — | 66 | 426,390 |
| First Inspect transition | 84 | 13.9 ms | 14.0 ms | **14.1 ms** | 48 | 277,856 |
| Orbit drag while inspecting | 112 | 13.9 ms | 20.9 ms | — | 48 | 277,856 |
| Inspect again (Enter) | 81 | 13.8 ms | 14.1 ms | 21.0 ms | 48 | 277,856 |

Before the pre-warm and single-sided ghosts (run 1, [`b4/logs/b4-verify-1.txt`](b4/logs/b4-verify-1.txt)), the first transition's slowest frame was
395.8 ms, with 63 draw calls and 432,414 triangles. Medians near 14 ms are locked to the display's refresh rate.
Inspecting costs fewer draw calls than the whole heart because ghosts cast no shadows and cull their back faces.

### Screenshots (`docs/anatomy/b4/`)

| | |
|---|---|
| ![LV selected](b4/b4-01-selected.jpg) | ![Inspecting, anterior](b4/b4-02-inspect-anterior.jpg) |
| LV selected, Inspect offered | Inspecting: the LV in place, the rest faded, provenance badge |
| ![Inspecting, rotated](b4/b4-03-inspect-rotated.jpg) | ![Mid-transition](b4/b4-06-mid-transition.jpg) |
| Rotated: the LV's real basal opening (not a cut) | 220 ms into Inspect, just before Escape interrupts it |
| ![Back](b4/b4-05-back-escape.jpg) | ![Phone](b4/b4-08-phone-inspect.jpg) |
| After Escape: whole heart, LV still selected | Phone 390×844 |

## Limitations and known behaviour

- Only the left ventricle can be inspected. Neighbouring structures are not labelled while inspecting.
- Ghosted chambers and great vessels show their outer shells only (single-sided). This is a rendering choice, not a
  claim about wall thickness.
- The LV mesh has no outflow-tract opening, and the source septum and papillary muscles are not in the served model
  (see the audit and Phase 2B.2-A.2). Inspect shows the mesh as it is and adds nothing.
- Interrupting the move by dragging leaves the orbit where the user stopped it; Reset view re-centres on the LV.
- Reset view while inspecting re-frames the LV from the front; Back keeps the user's current viewing direction.
- Inspect state is not in the URL; a reload returns to the whole heart.
- Double-tap to inspect on touch screens is not guaranteed; the Inspect button is the touch path.
- No clipping, cutaways, cross-sections, tissue layers or blood flow (B5 and later).

## Files

Added: `src/lib/explorer/explorerState.ts`, `src/lib/explorer/engine/ghost.ts`,
`src/lib/explorer/engine/cameraDirector.ts`, `scripts/verify_heart_inspect.cjs`,
`__tests__/heartExplorerState.test.ts`, `__tests__/heartGhost.test.ts`, `__tests__/heartCameraDirector.test.ts`,
this report, `docs/anatomy/b4/*.jpg` and the verifier logs in `docs/anatomy/b4/logs/`.

Changed: `src/lib/explorer/types.ts`, `src/lib/explorer/engine/HeartViewerEngine.ts`,
`src/app/explorer/HeartExplorer.tsx`, `src/app/explorer/HeartViewport.tsx`, `src/app/explorer/explorer.css`,
`__tests__/heartExplorer.test.tsx`.

Untouched: the GLB, the asset build script, Studio, `main`, other worktrees, dependencies and deployment settings.
