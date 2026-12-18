# Heart anatomy v3: report

> **Slice 2 (15 December 2026)** rebuilt much of the interior and added Internal View. See [INTERIOR.md](INTERIOR.md). The sections below are updated; "Checks run" and "Notes" describe the first build.

- Port 3400: `CardioVanta-heart-realism` (realism v1). Port 3410: `CardioVanta-heart-realism-refinement` (realism v2). Both left running and untouched.
- v3 folder: `C:\AntiGravity Projects\CardioVanta-heart-anatomy-v3`, branch `feature/heart-anatomy-v3` (from `a0e5d9d`).
- Blender: 5.2.5 LTS (build date 2026-11-24), portable, `C:\Tools\Blender-5.2.5\blender.exe`; not installed system-wide, not in Git.
- Command: `node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3420`. URL: http://127.0.0.1:3420/explorer?model=anatomy-v3 (Anatomy v3 is the default model).
- Asset: `public/models/explorer/heart-anatomy-v3.glb`: 99 structures (60 from BodyParts3D, 39 constructed), 792,496 triangles, 10,150,848 bytes (meshopt), sha256 `20de6b4b2f48...`. Before Slice 2: 97 structures, 592,061 triangles, 7,499,928 bytes.
- Build: `blender/build_sourced.py` → `build_vessels.py` → `build_constructed.py` → `build_interior.py` → `build_refine.py`, then `rebuild.sh 05_refined.blend` (export, manifest). Sources and references: [SOURCES.md](SOURCES.md).

## Complete, partial, missing

[CHECKLIST.md](CHECKLIST.md) has 71 rows: **49 present, 16 partial, 6 missing**.

- **Complete:**
  - BodyParts3D exterior, chambers, septa, coronary arteries and cardiac veins.
  - Hollow great vessels that open into their chambers and valves; coronary ostia.
  - RA interior: crista, pectinates, Eustachian and Thebesian valves, limbus, intervenous tubercle, tendon of Todaro.
  - RV interior: moderator band, septal band, supraventricular crest, coarse trabeculae.
  - LAA pectinates; fine LV trabeculae with a smooth upper septum; cusp nodules.
  - Fibrous skeleton: AV annuli, trigones, conus tendon.
  - Schematic conduction system (toggle, hidden by default).
  - Fibrous and parietal pericardium, opened anteriorly (toggle, hidden by default).
- **Partial:**
  - Epicardial fat in the grooves only.
  - Short intervalvular fibrosa.
  - Membranous septum laid on the muscular septum.
  - Sinuses of Valsalva and sinotubular junction only as shaped in the source.
  - Auricles, inflow and outflow tracts, and the triangle of Koch are regions, not separate parts.
  - Dominance is noted in the checklist only.
- **Missing:**
  - Mitral scallops A1–A3 and P1–P3.
  - Lunules and interleaflet triangles.
  - SA and AV nodal arteries.
  - Oblique vein of the LA and Thebesian veins.
  - Epicardium, myocardium and endocardium as separate layers on cut faces.
  - Transverse and oblique pericardial sinuses.

## Explorer

- Layer-grouped list, hover, select and Inspect on every part.
- Panel shows: a verbatim cited excerpt or "Description pending", a plain provenance line, and Source details.
- Layers: fat, coronary, conduction and pericardium.
- Cuts: four-chamber, short-axis and valve plane.
- Internal View: opens each of the four chambers and shows its valve, chordae, papillary muscles, trabeculae or septum alone.
- Flow and heartbeat are hidden for v3, with the note "Animation is on the v2 model".
- HRA, v1 and v2 are still selectable. Their assets are unchanged. Their cut, inspect and layer behaviour is the same as before.

## Slice 2 checks

- The GLB reopens in Blender with all 99 meshes.
- On port 3420, 33 Internal View steps passed: 11 each at 1440, 820 and 390 px wide, with no console errors and no sideways overflow.
- All four chambers, their 18 part groups and the three cuts were captured and looked at ([screens/slice2/](screens/slice2/)).
- Jest: 576 passed, 1 skipped. Three suites cannot start because the Prisma client is not generated here. ESLint is clean on the changed files; `tsc` shows only Prisma errors.
- Not run: a production build, because it rewrites `next-env.d.ts`.

## Checks run

- Blender headless smoke test passed: bpy plus a glTF export.
- Each stage logs the parts it built; nothing failed.
- The GLB loads on port 3420.
- Exterior, opened chambers, the three cuts, conduction and pericardium were inspected once, plus the five Inspect views (screens/v3-*). Defects found were fixed:
  - exploded pericardium shells;
  - patchy endocardium;
  - pericardium caps showing while hidden;
  - finger-like fat;
  - broken septal patches;
  - "donor" wording.
- `tsc` reports no new errors (the Prisma ones are pre-existing).
- No Jest, lint or perf runs, per the brief.

## Notes

- Layers were built by one stage script and committed in groups:
  - foundation;
  - great vessels;
  - UI and cuts;
  - constructed layers;
  - docs.
- Blockers: none.
- References that could not be read:
  - NCBI StatPearls (captcha);
  - the VHL triangle-of-Koch page (404).
- Not reviewed by an anatomy expert.
- Backups:
  - `backup/heart-anatomy-v3-base-2026-12-13` = `a0e5d9d`;
  - `backup/heart-anatomy-v3-final-2026-12-14` = the final commit before the defect fixes;
  - `backup/heart-anatomy-v3-prefix-2026-12-14` = the same commit, taken at the start of the defect session.
