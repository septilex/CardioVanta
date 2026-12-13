# Heart realism build (adult male reference heart): report

Branch `feature/heart-realism-male` (worktree `CardioVanta-heart-realism`), built on the unified B5 commit `66e9e2a`.
All commits are local only: nothing was pushed, merged or deployed. Backup ref: `backup/heart-realism-male-v1-2026-12-13`.
The HRA heart GLB `public/models/explorer/heart-male.016ff701e8.glb` is byte-for-byte unchanged.

## Milestones

| # | Milestone | Status | Commit | Notes |
| --- | --- | --- | --- | --- |
| M1 | Asset pipeline, refined exterior, great vessels, fat, HRA/new toggle | Done | `b857de7` | Node + three.js pipeline (Blender not installed). Voxel 0.5 mm, surface nets, Taubin smoothing, meshopt simplification. |
| M2 | Coronary arteries and cardiac veins | Done | `155d702` | HRA centrelines re-seated on the surface; missing branches constructed. |
| M3 | Internal anatomy, works with the B5 Section tool (capped cuts) | Done | `2ebf704` | Whole-heart cut on the realism heart. Known issue: faint specks near the cut (see below). |
| M4 | Tissue materials and lighting, procedural textures | Done | `a2abac8` | Physical materials, triplanar procedural normal detail, baked AO. |
| M5 | Beating (vertex deformation, 72 bpm), play/pause/speed/rest | Done | `65dc96d` | Rests while a section is shown, pauses under reduced motion. |
| M6 | Blood-flow particles synced to the cycle, red/blue, per-route toggles | Done | `022bcd7` | Two route groups: chambers & great vessels, coronary. |
| M7 | Integration and polish | Partial | `5a983de` | Done: layer toggles (fat, coronary vessels), meshopt compression (18.9 → 6.0 MB), triangle budget, one FPS check, B4/B5 tools still work. Not done: Inspect ghost look on the realism heart is still muddy, and the LV outline is jagged (see below). |
| — | Docs (`SOURCES.md`, this report), test run, backup ref | Done | final commit | |

## What is sourced and what is constructed

Every structure in the manifest (`src/content/anatomy/heart-male-realism.v1.json`) has a `provenance` field.

| Category | Count | Provenance |
| --- | --- | --- |
| Chambers (RA, LA, RV, LV) | 4 | **Derived** from HRA v1.2 surfaces: re-meshed, smoothed union, walls thickened |
| Great vessels | 15 | **Derived** from HRA v1.2 surfaces: thickened shells, open ends rounded |
| Coronary arteries | 9 | 7 **derived** (HRA centrelines re-seated on the surface, textbook calibres); 2 **constructed** (obtuse marginals, septal origins) |
| Cardiac veins | 8 | 7 **derived**, 1 **constructed** (left marginal vein) |
| Epicardial fat | 1 | **Constructed** (procedural, in the grooves) |
| Interior (septa, papillary muscles, moderator band, crista terminalis, pectinate muscles, trabeculae, fossa ovalis) | 10 | **Constructed** from textbook anatomy in a frame measured on the model |
| Valves and chordae | 4 | **Constructed**, closed position |
| Flow routes (M6) | 46 routes | **Constructed**: cavity least-cost paths, HRA great-vessel centrelines, coronary paths |
| Surface colour and detail | — | **Procedural** (no scans, photos or histology) |

None of the constructed geometry is labelled HRA or Visible Human data. The page shows "Composite model ·
HRA-derived + constructed".

**Size.** The model keeps the HRA frame and scale (metres; +X body left, +Y superior, +Z anterior). The four chambers
span 126 × 107 × 107 mm (x × y × z). The textbook targets (about 12 cm base to apex, LV wall 9–12 mm, RV 3–5 mm,
atria 2–3 mm) guided the constructed wall thicknesses (shell half-widths and interior offsets). The mass (300–350 g)
and each wall thickness were **not** measured on the final mesh.

## Simplifications (honest list)

- **Beat:** a simplified illustration, not a simulation. It uses one analytic deformation field: AV-plane descent of 10 mm, inward wall motion that is larger on the inner side, LV twist and a small atrial contraction. Specifically:
  - Normals are not recomputed and shadows use the rest pose.
  - Picking and labels use the rest pose.
  - Valves do not open: they are shown closed throughout.
  - The beat rests while a section is shown.
- **Flow:** particles follow constructed centrelines, with speed profiles timed to the cycle (filling in diastole, ejection in systole, coronary arteries mostly diastolic, veins systolic). It is not CFD. Particle density, speeds and colours are illustrative, and the routes pass the closed valve leaflets. Chamber particles show faintly through the walls (an "x-ray" pass). Coronary particles show only on vessels facing the viewer. Flow is hidden while inspecting.
- **Interior:** built in a frame measured on the model (cavities, valve openings, ventricular axes), from textbook anatomy, and not reviewed by an anatomist. The fossa ovalis is shallow because the septum is about 12 mm thick at that point.
- **Section:** the whole-heart cut face is one flat tissue colour with procedural detail, with no myocardium, fat or vessel-wall layers.
- **Materials:** procedural vertex colour, baked AO and triplanar normal maps, all at a single scale.
- **Fat:** a procedural layer in the grooves, not patient-specific.

## Known issues

1. **Section specks.** Faint fat-coloured specks scatter around the cut in the realism section view. They come from the epicardial-fat material's own fragments (proved by hiding the fat and by colour tests). Ruled out:
   - cap pixels;
   - stray components and NaNs;
   - face side;
   - ghosting;
   - interpolation (centroid clip varyings are already in).

   The search was time-boxed and the cause is not fixed.
2. **Inspect on the realism heart.** The ghosted surroundings look muddy brown. The LV selection outline is jagged because the LV piece includes inner surfaces (trabeculae).
3. **Panel overlap.** The beat/flow/layers panel covers the lower part of the heart at small viewport heights.
4. The Prisma type errors from `tsc` were there before this work (`__tests__/prisma-research.test.ts`, `src/lib/prismaResearch.ts`).

## Budget and performance

- 691,458 triangles and 51 structures (budget 1–1.5 M).
- GLB 6.0 MB, meshopt-compressed (EXT_meshopt_compression plus KHR_mesh_quantization 8-bit normals). Uncompressed it was 18.9 MB.
- Procedural textures 3.1 MB (5 PNG normal maps, 512²). Flow routes 244 KB JSON.
- Compression adds no new dependency. The encoder is `meshoptimizer`, already installed through `@types/three`, and the decoder ships with three.js.
- One FPS check, Explorer page at 1440 × 900 on integrated Intel UHD graphics (D3D11), with the beat playing and both flow groups on: **44 fps**.

## Tests

The existing jest suite was run once at the end (`npx jest`): **571 passed, 4 failed, 3 skipped** (42 of 43 suites).
All 4 failures are in `__tests__/prisma-research.test.ts` (3) and `__tests__/ssr-evaluations.test.tsx` (1), with
"@prisma/client did not initialize yet. Please run prisma generate". The Prisma client was never generated in this
worktree; these failures have nothing to do with the heart work. `prisma generate` was not run. All explorer, section
(B5) and inspect (B4) suites pass. `tsc` is clean apart from the Prisma typing errors that were there before.

## How to switch back

- In the Explorer, use the **HRA donor heart** toggle above the viewer, or open `/explorer?model=hra`. The HRA asset and manifest are unchanged.
- To remove the realism heart, revert the branch's commits. Everything new lives in:
  - `tools/heart-realism/`
  - `src/lib/explorer/engine/realism/`
  - `public/models/explorer/heart-male-realism-*`
  - `public/models/explorer/realism-textures/`
  - `src/content/anatomy/heart-male-realism.v1.json`
  - the `variant === "realism"` branches in the engine and the Explorer.

## Rebuilding

```
node --max-old-space-size=6000 tools/heart-realism/build.mjs   # asset + manifest (voxel stages cached in .cache)
node tools/heart-realism/textures.mjs                          # procedural normal maps
node --max-old-space-size=6000 tools/heart-realism/flow.mjs    # flow routes
node tools/heart-realism/compress.mjs                          # re-compress a served asset (build.mjs already compresses)
```

## Commits

- Base: `66e9e2a` (unified B5); Stage 3A `8fc97a8`; earlier backup `backup/unified-b5-lv-section-2026-12-12`.
- M1 `b857de7`, M2 `155d702`, M3 `2ebf704`, M4 `a2abac8`, M5 `65dc96d`, M6 `022bcd7`, M7 `5a983de`, and the final docs commit (see `git log`).
- Backup ref: `backup/heart-realism-male-v1-2026-12-13`.

## Top 5 next improvements

1. **Fix the section specks** in the epicardial-fat material. Next steps: test the fat mesh for coincident inner faces, and render the fat with its own stencil-capped pass.
2. **Opening valves.** Animate the leaflets with the cycle (AV valves open in diastole, semilunar valves in systole), so flow no longer passes closed leaflets.
3. **Anatomist review** of the constructed interior and coronary branches, then measure wall thickness and mass on the mesh against the reference targets.
4. **Realism-specific Inspect look:** a cleaner ghost material, and an outline from the outer surface only.
5. **Deformed normals and shadows** for the beat (analytic normal transform, deformed depth material), and picking against the deformed pose.
