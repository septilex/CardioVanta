# Phase D1: exterior heart (15 December 2026)

The same heart with 99 separate structures, with a reshaped exterior. Not pushed, merged or deployed. D2 has not started.

![Before, after and the design reference](screens/phase-d1/dream.jpg)
![Front and back](screens/phase-d1/front-back.jpg)
![Sides](screens/phase-d1/sides.jpg)
![Oblique](screens/phase-d1/oblique.jpg)

Before and after use the same page, camera angles and size (`tools/heart-anatomy-v3/review/exterior.mjs`).

## What changed

| Part | Change | Based on |
| --- | --- | --- |
| Whole heart | Ventricles up to 22% slimmer from top to bottom, long axis 4% longer, right atrium shorter and rounder. Inside and outside move together. | Averaged healthy CT hearts |
| Great vessels | Aorta and its branches, pulmonary artery and caval veins rebuilt as round, smooth walls with open square ends. Pulmonary veins shortened to single stubs. | Middle lines of the BodyParts3D vessels |
| Vessel roots | Widened where they join the heart. The right superior pulmonary vein now turns behind the right atrium instead of running into it. | Constructed |
| Auricles | Both have lobes; the right one now reaches in front of the aorta. | Constructed. Not traced from a donor |
| Atrial and ventricular surface | Evened out. The crista terminalis no longer shows through the right atrium. | Our own geometry |

## Sources

| Source | Licence | Use in D1 |
| --- | --- | --- |
| Healthy CT cohort, Rodero et al., [Zenodo 4590294](https://doi.org/10.5281/zenodo.4590294) | CC BY 4.0 | Measurements only. Ten hearts measured; the guide averages the four most slender, because they are closest to the design reference. |
| BodyParts3D | CC BY 4.0 | All geometry that is not constructed |
| Human Organ Atlas hearts | CC BY 4.0 | Looked at for lobe size |
| HH229, Visible Heart Labs website copy | No open licence shown | Looked at only. Thickened heart; no shape or measurement taken |
| Anatomy Atelier | No licence file; permission reported by the project owner | Surface maps, as before. No new use |

**Gap: the four donor files** (HH229 Valves Vessels, HH229 Long Axis, Heart0191, Heart 0235) were not in `CardioVanta-phase-c-inspect` or in Downloads. Their Sketchfab pages show CC BY 4.0, but downloading needs the owner's sign-in. Nothing in D1 depends on them.

## Checks

| Check | Before | After |
| --- | --- | --- |
| Structures and names | 99 | the same 99 |
| Long axis per cube root of ventricular volume (guide 1.208) | 1.158 | 1.219 |
| Mean distance of ventricular radii from the guide | 13.5% | 8.1% |
| Left and right ventricular cavity | 98 and 117 ml | 102 and 106 ml |
| Right and left atrial cavity | 85 and 52 ml | 83 and 52 ml |
| Triangles | 792,496 | 882,233 |
| File size | 10.2 MB | 11.6 MB |

- Valves, cords, papillary muscles, septa and ridges that touched their neighbours still do (`exterior/check.py`).
- All four chamber views and three cuts open, with no page errors.
- Jest: 577 passed, 1 skipped. Three suites cannot start because the Prisma client is not generated here, as before.

## Known limits

- Fat is still in raised slabs and the coronary arteries are still in pieces. That is D2, and it is now the largest difference from the design reference.
- The heart is wider and lies flatter than the design reference. That lean matches the CT hearts, so it was kept.
- The auricles are hollow but not opened into their atria.
- The edge between the two right pulmonary veins is slightly uneven close up.
- One left ventricular papillary muscle stands clear of the wall. It did before D1 too.
- Panel thumbnails still show the earlier shape; the interface was not touched.
- Not reviewed by an anatomy expert.

## Rebuild

    EXTERIOR_PYTHON=<python with exterior/requirements.txt> blender -b --factory-startup --python tools/heart-anatomy-v3/blender/build_exterior.py
    bash tools/heart-anatomy-v3/rebuild.sh 06_exterior.blend
    blender -b assets-source/work/06_exterior.blend --python tools/heart-anatomy-v3/explorer/contacts.py

**To go back:** revert this commit. Stage 5 is unchanged, and copies of the earlier files are in `assets-source/work/pre-d1-2026-12-15` (not in git).
