# Stage 1 · Heart anatomy

[Exterior](comparisons/outside.jpg) · [Details](comparisons/details.jpg) · [Inside](comparisons/inside.jpg) · [Cut](comparisons/cuts.jpg) · [Valves](comparisons/valves.jpg) · [Selected LV](comparisons/selected.jpg)

Each pair uses the absolute camera and, for sections, the clipping equation from [Stage 0](before/cameras.json). The [replay](../../tools/heart-anatomy-v3/review/living.mjs) checks the positions to within one micrometre. The full-page LV pair uses the Explorer's own selection framing. The valve close-ups isolate the rings, leaflets and nodules. The [raw captures](stage-1/) retain their original resolution.

## How the anatomy changed

- **Valves.** The old tricuspid ring took a shortcut across the aperture. A continuous nonplanar path now follows the outer leaflet bases, including the posterior sector. The mitral hinge uses the same fitting method. Both valves are open at rest. Five tapered membranes retain their original IDs. Each chord starts at a papillary insertion and forks unevenly to the free edge, with some finer lone chords and a few struts to the underside of the leaflet (polish pass, 2026-12-21; the counts under “What the measurements establish” describe the earlier, regular fans). Both LV heads support both leaflets. [Tricuspid anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC8469874/) · [Mitral anatomy](https://pmc.ncbi.nlm.nih.gov/articles/PMC8495880/)
- **Outflow valves.** Three cusps per valve share contact curves from the commissures to the centre. The crown follows the hinge and the nodules sit on the meeting edges. Pulmonary cusps are thinner. The [aortic](https://pmc.ncbi.nlm.nih.gov/articles/PMC4734055/) and [pulmonary](https://pmc.ncbi.nlm.nih.gov/articles/PMC9605303/) references support the arrangement. Angular spans come from the D2 cusps. Thickness and strand counts are illustrative.
- **Walls and supports.** Serial sections showed the apparent LV channel alongside a papillary muscle. Widening the lateral root shortens the cleft and keeps the head clear. The other foot is constrained by the LV cast to keep it clear of the RV. The walls retain the source thickness difference, fine LV trabeculae, coarse RV bundles and atrial pectinates. A bridge closes the open strip at the outflow. [Papillary attachments](https://pmc.ncbi.nlm.nih.gov/articles/PMC6702502/) · [RV structure](https://pmc.ncbi.nlm.nih.gov/articles/PMC1860731/)
- **Atria.** A common displacement field shortens the right atrium along the CT comparison axis and carries the nearby attachments with it. The right appendage has more depth and a scalloped free edge. The appendages and atrial walls are joined by sampling the overlapping shells along three axes. Pulmonary venous mouths use a gradual colour transition. [Appendages](https://pmc.ncbi.nlm.nih.gov/articles/PMC10568352/) · [CT cohort](https://zenodo.org/records/4590294)
- **Great vessels.** The left pulmonary arch descends sooner and ends closer to its origin. The aorta and pulmonary tree each have a continuous wall, split back into ID patches with common boundary positions and normals. The [imaging review](https://pmc.ncbi.nlm.nih.gov/articles/PMC3500786/) supports the shorter left course. The exact shortening is a fit to this model.
- **Surface.** Small variations in calibre follow the existing taper. The coronary sinus widens and turns more gradually near the right atrium. The fat sheet fills the anterior entries and crux with clearance for the crossing vessels. Its warmer thin edges mix with muscle colour. [Vessel diameters](https://pmc.ncbi.nlm.nih.gov/articles/PMC7105443/) · [Venous anatomy](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) · [Epicardial fat](https://pmc.ncbi.nlm.nih.gov/articles/PMC8712969/)
- **Sections.** A 128³ map records the distance to the outer and inner wall surfaces in two channels (4 mm at full scale). The existing cap pass samples it for the [endocardial and epicardial bands](https://openstax.org/books/anatomy-and-physiology/pages/19-chapter-review) on either side of the muscle. Band widths are exaggerated for screen readability. The map uses 4 MiB of GPU texture memory and 848,211 bytes compressed, with a 64³ map of the solid fat deposits that a section may show. It adds no draw calls. Edge translucency is approximated with shading, keeping opaque picking and depth passes.

## What the measurements establish

The [ten CT cases](stage-1/proportions.txt) place all eight normalized dimensions inside the sample ranges. Right atrial height changed from 0.938 to 0.788 against 0.636–0.803. Mean radius changed from 0.423 to 0.430 against 0.351–0.434. Length/width is near the upper bound at 0.861 versus 0.862. The ventricular surface lies within the ten-case envelope in 89% of sampled directions.

Both atrial walls are closed individually. The LV, RV and muscular septum close together. Counting oriented edges in the decoded export after welding identical positions gives zero unbalanced edges in each of those three sets and each pooled great arterial tree. The four Blender blood casts are closed volumes with Euler characteristic 2. Gross volumes are RA 58.4, RV 106.5, LA 45.0 and LV 102.3 mL. These construction aids stay out of the GLB. They include space occupied by muscles and cords. Particle paths will need to exclude those structures and account for moving ports.

Using the audit's 0.1 mm projection grid in an 8 mm disc, both semilunar valves cover 20,081 of 20,081 points on the construction meshes. Pulmonary misses fell from 29 to zero. This checks axial visibility only. The closed positions of the mitral and tricuspid valves and a moving seal belong to the animation review.

[Exterior check](stage-1/attachments.txt) reports “everything holds.” Of 493 prior proximity pairs, 19 separated. These include the LV papillary muscle against the RV, moderator band and RV trabeculae, and chords against walls or rings. All coronary branches retain their parents. The checker uses 99 for distances outside its search window. The [contact generator](../../tools/heart-anatomy-v3/explorer/contacts.py) found no missing ID. Proximity alone cannot demonstrate fluid continuity.

The Blender contact check measures the centre of each end ring against the intended surface. All 48 mitral and 72 tricuspid branch tips met their assigned leaflet within 0.001 mm. The largest distances from the centres of the root rings to their assigned papillary surfaces were 0.167 mm for 16 mitral roots and 0.234 mm for 24 tricuspid roots. Both are smaller than the minimum root radius of 0.37 mm. This is a rest-pose attachment check.

## Reproduction

Use Blender 5.2 from the repository root with the D2 file in assets-source/work. Install [the geometry dependencies](../../tools/heart-anatomy-v3/exterior/living-requirements.txt) in a dedicated Python environment. The blend, arrays and CT cases stay local.

```text
blender -b --factory-startup --python tools/heart-anatomy-v3/blender/build_living.py -- extract
python tools/heart-anatomy-v3/exterior/living.py
python tools/heart-anatomy-v3/exterior/layers.py
blender -b --factory-startup --python tools/heart-anatomy-v3/blender/build_living.py -- apply
blender -b --factory-startup --python tools/heart-anatomy-v3/blender/export.py -- 07_living.blend <absolute-work-folder>/living.glb <absolute-work-folder>/living-parts.json
node tools/heart-anatomy-v3/manifest.mjs assets-source/work/living.glb assets-source/work/living-parts.json
blender -b --factory-startup assets-source/work/07_living.blend --python tools/heart-anatomy-v3/explorer/contacts.py
python tools/heart-anatomy-v3/ct/range.py <ten-case-folder> assets-source/work/living.npz
python tools/heart-anatomy-v3/exterior/check.py assets-source/work/living-source.npz assets-source/work/living.npz assets-source/work/stage-parts.json assets-source/work/living-parts.json
```

Use the D2 parts file as stage-parts.json. With the Explorer running, refresh explorer/drawing.mjs and explorer/views.mjs for the model. Rebuild for production measurements. Run review/living.mjs with the local base URL, then review/living_sheets.py on Windows with Segoe UI. The capture accepts PLAYWRIGHT as a file URL to playwright-core and BRAVE as an executable path. See the [delivery log](LIVING-HEART.md) for performance and remaining issues, and the [source register](../heart-anatomy-v3/SOURCES.md) for licences.
