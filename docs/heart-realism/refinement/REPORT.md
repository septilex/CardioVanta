# Heart realism refinement (R1–R4): report

Branch `feature/heart-realism-refinement`, worktree `CardioVanta-heart-realism-refinement`. Starting point `d2d5640`
(backup ref `backup/heart-realism-refinement-start-2026-12-13`).

The refined model is a new asset, `heart-male-realism-v2`. Its manifest is
`src/content/anatomy/heart-male-realism.v2.json` and its GLB is `public/models/explorer/heart-male-realism-v2.0666a48864.glb`.
The v1 composite heart and the HRA donor heart are unchanged and can still be chosen: the Explorer switch, or
`?model=realism-v1` / `?model=hra`.

## Commits

| Stage | Commit | Contents |
| --- | --- | --- |
| Step 0 | `3c8c407` | Fixed review presets (`tools/heart-realism/review/presets.mjs`), capture script, baseline screenshots |
| R1 | `bbc6ea7` | Exterior: tissue look, fat, vessels, ghosting |
| R2 | `7e1b2ee` | One clock for the beat, the valves and the flow; streak particles; x-ray shell |
| R3 | `9298113` | Slab valves, chordae fan, per-tissue section caps, four-chamber cut, closure and wall checks |
| R4 | `6421f0d` | Compact toolbar, collapsible section panel, label avoidance, plain-language provenance |
| Final | `385c369` | Single-layer x-ray shell (performance), manifest limitations, sources and licence ledger |

## Screenshots

Each stage was captured with the same 9 presets at 1440 × 900, in `before/`, `after-R1/` … `after-R4/`. The presets are:
`1-anterior`, `2-posterior`, `3-aiv-groove`, `4-four-chamber`, `5-short-axis`, `6-valve-plane`, `7-lv-inspect`,
`8a-flow-chambers` and `8b-flow-coronary`.

Notes on the captures:
- `before/4-four-chamber` and `after-R1|R2/4-four-chamber` show the whole heart from the four-chamber camera, because
  the cut did not exist until R3.
- The `extra-*` files are close-ups taken with the same tooling: the valves at two beat phases, the coronary flow, and
  the four-chamber cut.
- The layout checks are in `after-R3/layout/` (1280 × 720, the state before R4) and `after-R4/layout/` (1280 × 720 and
  1366 × 768).

Re-run with:
`PLAYWRIGHT_CORE=<playwright-core dir> node tools/heart-realism/review/capture.mjs docs/heart-realism/refinement/<dir>`.

## Items

### R1: exterior

| Item | Implemented | Quality met? | Screenshot |
| --- | --- | --- | --- |
| Epicardium: smooth and glossy, no striations or speckle, low-frequency mottling | Grain textures removed from the muscle. Colour variation is two broad noise bands (38 mm and 14 mm). | yes | after-R1/1-anterior, 3-aiv-groove |
| Material: clearcoat over a medium-roughness base, wrap/scatter term, no transmission, faint normals at most | Clearcoat 0.28 over roughness 0.64, wrapped and tinted diffuse term, no transmission, no muscle normal map | yes | after-R1/3-aiv-groove |
| Fat: fills the AV and IV grooves, builds up at the coronary origins, lobulated, pale yellow and matte, soft edges, arteries buried proximally and emerging distally | Groove fat with soft colour blending into the wall. A hidden fat shell under the whole epicardium (it caused the orange cast) was removed. Arteries dive at their origins and distal ends. | partial: lobulation is subtle | after-R1/1-anterior, 2-posterior |
| Vessels: continuous, smooth taper, natural branch angles with fillets, sitting on or in the surface | The isolated arc on the RV is gone (anterior cardiac veins now run to the RA). Murray taper and branch flares. Ends dive into the surface. | partial: branch angles were not reviewed one by one | after-R1/3-aiv-groove |
| Great vessels: smooth adventitia, arteries pale pink, veins muted blue-violet | Yes | yes | after-R1/1-anterior |
| No texture seams | Only triplanar detail maps remain (endocardium, fat, valve) | yes | after-R1/* |
| Inspect ghost: neutral grey-ivory, low opacity, no flicker | Fresnel ivory shell computed in the shader, in a fixed draw order | partial: see known issue 1 | after-R1/7-lv-inspect |
| Smooth selection outline | Structure borders are cut along smooth iso-lines (`isoSplit`) | yes | after-R1/7-lv-inspect |

### R2: heartbeat and blood flow on one clock

| Item | Implemented | Quality met? | Screenshot |
| --- | --- | --- | --- |
| 72 bpm: systole about 0.3 s, diastole about 0.5 s, atrial contraction at the end of diastole; labelled simplified | `beat.ts: cycle()` gives named phases. The caption reads "… simplified educational animation, not a haemodynamic simulation". | yes | after-R2/8a-flow-chambers |
| Mitral/tricuspid open in filling (including atrial contraction) and close at the start of systole; aortic/pulmonary open in ejection only | Each valve (and the chordae) has an "open" morph target driven by the clock. They never open together. | yes (a morph between two poses, not a hinge) | after-R2/extra-valves-systole, extra-valves-filling |
| No particle crosses a closed valve | Particles are held short of the AV and semilunar crossings while those valves are closed. Tested over 6 beats (`__tests__/heartFlow.test.ts`). The crossing point is where the route leaves the atrial (or ventricular) cavity label, which is at the annulus. | yes | after-R2/extra-valves-systole |
| Deformation: base toward a stable apex, walls thicken, atria before ventricles, one field for everything, normals follow, coherent rest pose | One shared shader field. Normals are recomputed from it (`beatNormal`). | yes | after-R2/1-anterior |
| Particles: along centrelines within the path radius, fade at path ends, streaks along their velocity, depth-tested, never painted on the outside, visible through an x-ray shell | Instanced screen-space streaks with end fades. Chamber flow turns the walls into a single fresnel layer; coronary flow opens only the vessel tubes. | yes | after-R4/8a-flow-chambers, after-R2/extra-coronary-close |
| Coronary particles inside the tubes, mostly in diastole | Arterial speed peaks in diastole, venous speed in systole | yes | after-R2/extra-coronary-close |
| Legend kept, flow off by default, beat paused by default with reduced motion | Yes | yes | after-R4/8b-flow-coronary |

### R3: interior and section

| Item | Implemented | Quality met? | Screenshot |
| --- | --- | --- | --- |
| LV wall clearly thicker than RV; walls blend into the septa and annuli | Measured on the voxel model (`review/walls.mjs`) at 30/50/70 % apex to base. LV free wall 14.8/15.8/16.0 mm; septum 18.8/17.5/12.5 mm; RV free wall 8.3/7.3/8.5 mm. The walls are one extracted surface. | yes (absolute values are thick, see known issue 4) | after-R3/5-short-axis |
| RV: coarse trabeculae and moderator band. LV: finer trabeculae, smooth outflow tract. | Present (relief networks, band from the septum to the anterior papillary muscle) | yes | after-R3/extra-four-chamber-right-heart |
| Papillary muscles: LV 2, RV anterior, posterior and small septal; grown from the wall with blended bases | Smooth-union cones from the wall | yes | after-R3/extra-four-chamber-left-heart |
| Chordae: thin, tapering, fanning from the papillary tips to the free edges | Each head has short trunks (0.55 → 0.42 mm radius) that divide into up to 4 branches (0.38 → 0.2 mm) to the free edge and rough zone | yes | after-R3/extra-four-chamber-left-heart, after-R4/extra-valves-filling-xray |
| Leaflets: thickness, curvature, slightly translucent edge, coaptation. Mitral 2, tricuspid 3, aortic and pulmonary 3 cusps with sinuses, coronary ostia in the right and left sinuses. | Closed slabs, about 0.6–1.1 mm thick, thicker at the free edge. The edge is paler, the hinge pinker. Leaflet and cusp counts, sinuses and ostia are as specified. | partial: the edge only looks translucent through colour; it is not optically translucent | after-R3/6-valve-plane |
| A reference for each anatomical claim in the metadata | `provenance.references` on every constructed interior structure and valve (6 publications, listed in `../SOURCES.md`). Tested in `__tests__/heartProvenanceText.test.ts`. | yes | n/a |
| Section caps per tissue (myocardium, fat, vessel wall, valve) with a subtle cut texture | Sequential stencil groups: myocardium (fine muscle texture), fat (fat texture), coronary arteries (pink), veins (violet), valves, chordae | partial: the great-vessel walls share the myocardium colour | after-R3/4-four-chamber, 6-valve-plane |
| Meshes closed | `review/closure.mjs`: all 24 capped surface sets have 0 boundary edges. The wall and fat have 1,833 and 205 non-manifold edges where surfaces touch; parity capping is unaffected. | yes | n/a |
| Specks removed | 68 sealed pockets (170 mm³) filled before extraction | partial: the dark dots left in the RV part of the short-axis cut are open intertrabecular recesses, which are anatomical | after-R4/5-short-axis |
| Slider behaviour kept | Unchanged; the section tests pass (24) | yes | after-R4/5-short-axis |
| Four-chamber cut (needed by preset 4) | Long-axis plane through the LV apex and both AV valve centres, under More → Cut | yes | after-R3/4-four-chamber |

### R4: layout

| Item | Implemented | Quality met? | Screenshot |
| --- | --- | --- | --- |
| Collapsible section panel | Collapses to title, slider and position; the chevron shows the description | yes | after-R4/layout/1280x720-d-section |
| One compact toolbar with an overflow drawer | Play, speed, Rest, Flow (Chambers, Coronary), More. Layers and the four-chamber cut are in the drawer. The status and legend are a caption at the top left. | yes | after-R4/layout/1280x720-a-overview, 1280x720-e-flow-drawer |
| Nothing over the heart centre or the active label at 1280 × 720 and 1366 × 768; "Left ventricle" pill no longer under the toolbar | The label tries the other positions around its point when it would overlap a panel | yes | after-R3/layout/1280x720-b-selected (before), after-R4/layout/1280x720-b-selected, 1366x768-b-selected |
| Plain-language provenance, raw mesh names behind "Source details" | The badge reads "Shape from the HRA donor heart · interior from textbook anatomy". The details panel gives one plain sentence and a "Source details" disclosure with the basis, mesh names and references. | yes | after-R4/layout/1280x720-b-selected |
| Ivory/burgundy shell and dark viewport, no glow or neon | Unchanged palette | yes | after-R4/layout/* |

## Size, triangles, performance

- **v2 GLB.** 5,040,652 bytes (5.0 MB, meshopt and quantised), against a budget of 8 MB. 612,694 triangles, 317,480
  vertices and 51 structures, against a budget of about 800 K triangles.
- **v2 flow routes.** 252 KB.
- **For comparison.** v1 was 5.96 MB and the HRA heart is 3.89 MB.
- **FPS.** Measured once in the configuration of the earlier 44 fps check: Explorer at 1440 × 900, Intel UHD Graphics
  through ANGLE D3D11, beat playing, both flow groups on.

  | Configuration | Frames per second |
  | --- | --- |
  | Beat playing, both flow groups on | 45.1 |
  | Beat playing, no flow | 44.7 |
  | Beat playing, coronary flow only | 39.0 |

  Before the single-layer x-ray change, the both-flows figure was 28.2 fps.

## Build and tests

- **Type check and lint.** `tsc` is clean apart from the Prisma files. `eslint` on every touched file shows only the
  `react-hooks/set-state-in-effect` error in `HeartExplorer.tsx`, which is identical at `d2d5640`.
- **Production build (`next build`).** The code compiled, then the build failed its type check, on Prisma files only:
  `src/lib/prisma.ts`, `src/lib/prismaResearch.ts` and two Prisma test files.

  Cause: this worktree was installed with `npm ci --ignore-scripts`, so the Prisma client was never generated. This was
  not changed; generating it is a separate decision.
- **Full Jest, run once.** 42 suites pass and 3 fail. 567 tests pass and 1 is skipped. The three failing suites are
  `prisma-research`, `prisma-postgres.integration` and `ssr-evaluations`. All three fail at import with
  `Cannot find module '.prisma/client/default'`, the same missing generated client. No heart or Explorer test fails.

  The brief expected 4 pre-existing Prisma failures; here they appear as these 3 suite-level failures.
- **New and updated tests.** `heartFlow.test.ts` (the valve gate and the cycle), `heartSection.test.ts`
  (multi-group caps) and `heartProvenanceText.test.ts`.

## Known issues

1. **LV in Inspect.** The ghosted septum leaves an irregular opening in the LV piece, because the septum is a separate
   structure (after-R4/7-lv-inspect). This is unchanged from R1.
2. **Section caps.** The great-vessel walls (aorta, pulmonary trunk) use the myocardium cap colour. They are pieces of
   the one wall surface and are not closed by themselves, so they cannot be capped separately.
3. **Valve motion.** The valves move as a blend between a closed and an open pose, not a physical hinge. The flow gate
   is at the cavity-label boundary at each annulus.
4. **Wall thickness.** It comes from the HRA donor surfaces and was not altered. The LV free wall is about 15–16 mm and
   the RV about 7–8 mm, which is thicker than typical textbook values (LV 8–12 mm, RV 3–5 mm). This is stated in the
   manifest limitations.
5. **Toolbar drawer.** When open, the drawer covers part of the lower left of the view. It is closed by default and the
   centre stays clear.
6. **Citations.** The published references were written from memory, without a lookup in this session. Check them
   before publication (also noted in `../SOURCES.md`).
7. **Production build.** It cannot finish in this worktree until the Prisma client is generated (see above).
