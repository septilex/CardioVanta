# Phase D2: exterior fixes, fat and coronary vessels (17 December 2026)

Branch `feature/explorer-redesign`, from D1 `2508966`. Backup ref before D2: `backup/heart-anatomy-v3-pre-d2-2026-12-15`. Steps 1 to 6 were pushed to the branch on 17 December at the owner's request. The last two fix commits are local only. Nothing is merged or deployed.

![Front and back, D1 and D2](screens/phase-d2/front-back.jpg)
![Front left and front right, D1 and D2](screens/phase-d2/oblique.jpg)
![Left and right side, D1 and D2](screens/phase-d2/sides.jpg)
![Close-ups: front interventricular groove, back crux, right AV groove](screens/phase-d2/close-ups.jpg)
![Cut and chamber views after D2](screens/phase-d2/cut-views.jpg)

D1 and D2 use the same page, camera positions and image size. The views are front, back, front left, front right, left side and right side, plus three close-ups.

## What changed

| Step | Commit | Change |
| --- | --- | --- |
| 1 Muscle | `60ac5a8` | Ventricles, atria and caval veins no longer use the Atelier muscle and vessel maps, which had creases, yellow-green patches and long streaks. They use CardioVanta's own `endo-normal` map at low strength and an even dark red. |
| 2 Auricles | `b369c96` | Both auricles are flatter and ear-shaped, with a notched edge, in their own atrium's colour. Sized from Mantini 2023 (right auricle 21.6 ± 3.4 × 26.6 ± 4.3 mm; left 16 to 51 mm long). |
| 3 Fat | `535801d` | New fat, built from the grooves: both AV grooves, both interventricular grooves, around the coronary origins, along the acute margin and lightly at the apex. It is made of lobules with thin edges. There is none on the open right ventricular surface, none on the underside and none inside any chamber. Vessels sit in the fat with their upper surface showing. It is one selectable structure, "Epicardial fat". In cut faces it is its own layer. |
| 4 Arteries | `dd3d9f5` | The coronary arteries were rebuilt as tapered tubes along BodyParts3D centrelines, with smooth joins and tips that taper into the surface. The left tree runs LM, then LAD (diagonals, septal perforators, right ventricular branches, left conus branch) and circumflex (obtuse marginals). The right tree runs RCA, then conus, SA nodal, anterior RV branches, acute marginal, PDA (with septal branches), posterolateral and AV nodal at the crux. Right dominance is recorded in the manifest (`coronaryDominance: "right"`). New structures: SA nodal artery, AV nodal artery, obtuse marginal branches. |
| 5 Veins | `c630790` | The veins were rebuilt the same way. They are slightly wider and flatter than the arteries, in a muted blue-violet. The coronary sinus drains into the right atrium. Feeding it are the great cardiac vein (from the anterior interventricular vein), the left marginal vein, the posterior vein of the left ventricle, the middle cardiac vein, the small cardiac vein (with the right marginal vein) and the oblique vein of the left atrium (new). The anterior cardiac veins drain directly into the right atrium. |
| 6 Small fixes | `7d3482e` | The floating LV papillary muscle (a) now has a foot on the wall (gap 5.79 → 0.44 mm). The ligamentum arteriosum is a short cord from the top of the left pulmonary artery to the underside of the arch. The pulmonary vein openings have clean sleeves and lining. Proportion re-check (below): the right atrium's free side moves in by 3%. |
| Fix | `486048c` | Just past the RCA, the anterior cardiac veins now dive into the right atrial wall. Before, they stopped as a stub on the surface. |
| Fix | `25d2803` | Small lone patches inside the atria take the colour round them. This removes dark triangles inside the right atrium and red shards on its back. The Relations tab contacts were refreshed. |

Still 103 structures: D1's 99 (none removed or renamed in meaning) plus the SA nodal artery, AV nodal artery, obtuse marginal branches and oblique vein of the left atrium. They appear under the existing categories, with no interface change. Every chamber, valve, chord and septum is kept.

## Vessels

All checked by `tools/heart-anatomy-v3/exterior/check.py` on the final build. "Joins" means the two tubes share centreline points, so there is no gap.

The arteries form two trees, one from each coronary opening, each joined to the aorta. The left tree has 9 branches and the right tree has 8. The veins form one tree of 10 branches.

| Name | Connected | Correct opening or drainage | Reference link |
| --- | --- | --- | --- |
| Left main coronary artery | yes | opens in the aorta at the left coronary cusp (0.02 mm) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Left anterior descending | yes | from the LM | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Diagonal branches | yes | from the LAD | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Septal perforators | yes | from the LAD, into the septum | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Right ventricular branches of the LAD | yes | from the LAD | none read; course from BodyParts3D |
| Left conus branch (LAD) | yes | from the LAD | none read; course from BodyParts3D |
| Circumflex artery | yes | from the LM | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Obtuse marginal branches | yes | from the circumflex | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Right coronary artery | yes | opens in the aorta at the right coronary cusp (0.02 mm) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Conus branch (RCA) | yes | from the RCA | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Sinoatrial nodal artery | yes | from the RCA; reaches the SA node (0.18 mm) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) ("in three-fifth of the population" from the RCA) |
| Anterior right ventricular branches | yes | from the RCA | none read; course from BodyParts3D |
| Acute marginal artery | yes | from the RCA | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Posterior descending artery | yes | from the RCA (right dominant) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml); [Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation) |
| Septal branches of the PDA | yes | from the PDA | none read separately; course from BodyParts3D |
| Posterolateral branches | yes | from the RCA | [Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation) |
| Atrioventricular nodal artery | yes | from the RCA near the crux; reaches the AV node (0.10 mm) | [Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation) |
| Coronary sinus | yes | drains into the right atrium (0.03 mm) | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Great cardiac vein | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Anterior interventricular vein | yes | into the great cardiac vein | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Left marginal vein | yes | into the great cardiac vein | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Posterior vein of the left ventricle | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Middle cardiac vein | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Small cardiac vein | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Right marginal vein | yes | into the small cardiac vein | none read; course from BodyParts3D |
| Oblique vein of the left atrium | yes | into the coronary sinus, at its start | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml); [Anderson 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12861964/) |
| Anterior cardiac veins | yes | directly into the right atrium (0.05 mm) | [Anderson 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12861964/) ("directly to the right atrial chamber") |

Dominance: right, as in the BodyParts3D source and about 70% of people ([Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation): "Approximately 70% … right-dominant, 20% co-dominant, 10% left-dominant").

## Auricle and fat references

- **Auricles.** [Mantini 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10568352/) gives shape and size. Visible Heart Lab pages for the [right](https://www.vhlab.umn.edu/atlas/right-atrium/right-atrial-appendage/index.shtml) and [left](https://www.vhlab.umn.edu/atlas/left-atrium/left-atrial-appendage/index.shtml) atrial appendages. [OpenStax 19.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy) describes the auricles.
- **Fat.** [OpenStax 19.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy) (fat-filled sulci), [Iacobellis 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8926097/), [Leo 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6657468/), [PMC4978122](https://pmc.ncbi.nlm.nih.gov/articles/PMC4978122/), [PMC5003780](https://pmc.ncbi.nlm.nih.gov/articles/PMC5003780/). [PMC12925773](https://pmc.ncbi.nlm.nih.gov/articles/PMC12925773/) notes that a real right ventricular free wall often carries much fat. The brief's "none on the open RV surface" is a choice for clarity, not anatomy.
- No readable source was found for fat at the acute margin and apex, or for "crux" as the AV nodal artery's exact start. Those follow the brief. StatPearls (captcha), AJR (403) and Radiopaedia (402) could not be read and are not cited.
- The dream image was used for mood only.

## Licences

- **BodyParts3D:** Creative Commons Attribution 4.0 International, per its [licence page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) (last updated 2025/02/27, checked 15 December 2026). Version used: 4.0 OBJ. The credit in the manifest is "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International".
- **Anatomy Atelier:** written permission from the owner is needed before CardioVanta goes public. D2 uses less of it: its muscle maps are off the ventricles, atria and caval veins.
- **Four Sketchfab donor files:** none were in Downloads, so none were used.
- **Rodero et al. CT cohort:** [Zenodo 4590294](https://doi.org/10.5281/zenodo.4590294), CC BY 4.0. Used for measurements only.

## Proportion re-check against the ten healthy CT hearts

Measured by `tools/heart-anatomy-v3/ct/range.py`, scaled by the cube root of ventricular volume.

| Measure | D1 | D2 | Ten hearts | |
| --- | --- | --- | --- | --- |
| Length | 1.220 | 1.220 | 1.089 to 1.248 | inside |
| Width | 1.420 | 1.420 | 1.385 to 1.532 | inside |
| Depth | 1.046 | 1.046 | 0.960 to 1.213 | inside |
| Length / width | 0.859 | 0.859 | 0.720 to 0.862 | inside |
| Width / depth | 1.357 | 1.357 | 1.148 to 1.481 | inside |
| Apex width at 90% of length | 0.496 | 0.496 | 0.420 to 0.691 | inside |
| Right atrium, mean radius | 0.434 | 0.425 | 0.351 to 0.434 | inside, was at the top |
| Right atrium, height | 0.954 | 0.938 | 0.636 to 0.803 | **outside** |

- On the ventricular surface, 91% of directions fall inside the ten hearts, with a mean difference of 8.6% (each real heart against the other nine: 55% to 95%).
- The right atrium radius measure is now area-weighted. The old one jumped between polar bins, and under it D1 read 0.434 against a top of 0.416.
- Small adjustment made: the right atrium's free side moved in by 3%, away from the ventricles. Its cavity went from 83 to 76 ml; the other cavities are unchanged (LV 102, RV 106, LA 52 ml).
- Not fixed: the right atrium is taller than all ten hearts. Bringing it inside needs a reshape of about 15%, which is not a small adjustment. A 6% global try cut the atrium to 69 ml, pushed length/width outside the range and broke the anterior cardiac veins, so it was dropped.

## Triangles and file size

| Build | Structures | Triangles | GLB bytes |
| --- | --- | --- | --- |
| D1 `2508966` | 99 | 882,233 | 11,593,508 |
| Step 1 | 99 | not recounted (material only) | 11,593,508 |
| Step 2 | 99 | not recounted | 11,481,248 |
| Step 3 fat | 99 | 898,753 | 11,699,276 |
| Step 4 arteries | 102 | 939,205 | 12,175,864 |
| Step 5 veins | 103 | 972,415 | 12,580,536 |
| Step 6 small fixes | 103 | 984,349 | 12,698,772 |
| Final `25d2803` | 103 | 984,352 | 12,696,300 |

D1 to D2: +102,119 triangles (+11.6%), +1.10 MB (11.6 → 12.7 MB).

## Contacts check (`exterior/check.py`)

Result: "everything holds".

- Artery and vein trees are connected (above). Each vessel starts at its opening or ends at its drainage point. Nothing floats.
- Valves, chords, papillary muscles, the moderator band, trabeculae, pectinate muscles and the crista terminalis still touch their neighbours (all median 0.36 to 0.68 mm).
- The ligamentum arteriosum touches the arch (0.04 mm) and the left pulmonary artery (0.07 mm).
- Of 474 pairs that touched in D1, 29 are now apart. None of these is a part coming loose:
  - 8 pairs at "99" mm: in D1, stray pieces of the old vessels touched neighbours they do not meet in anatomy (for example LAD with PDA, AIV with the middle cardiac vein). The new trees do not.
  - Fat and the mitral annulus (3.46 mm) and the left superior pulmonary vein (1.45 mm): fat is kept clear of the rings and veins on purpose.
  - Left atrium with the pulmonary annulus and cusp (2.25 and 2.29 mm): an old auricle lump that step 2 removed.
  - Septal perforators with the septum, LV and RV trabeculae (1.2 to 2.3 mm): the new perforators run inside the septum, not on its lining.
  - Vessels and nearby walls (1.2 to 3.5 mm), such as the middle cardiac vein and right atrium (1.34 mm) and the pectinate muscles and RCA (2.51 mm). The new vessels lie on the surface, not in it.
- Jest and other test suites were not run, as the brief asked.

## What still looks wrong

- The great cardiac vein wiggles slightly beside the left pulmonary veins.
- The sleeve edge of the right inferior pulmonary vein is uneven. There is a small ledge inside the left inferior pulmonary vein opening.
- A small ragged strip remains in the cleft between the atria (from D1).
- There are tiny dark dimples on the left auricle tip.
- A long pocket in the LV wall near the septum (from D1).
- Veins cross over arteries in several places. Near the small cardiac vein, the anterior cardiac veins cross or almost merge with it.
- A small cream fat flake sits by the top of the left inferior pulmonary vein.
- The right atrium is taller than in all ten CT hearts (above).
- The arteries are two trees joined through the aorta, one per coronary opening, not one piece.
- Panel thumbnails still show the earlier shape; the interface was not touched.
- Not reviewed by an anatomy expert.

## Rebuild

    EXTERIOR_PYTHON=<python with exterior/requirements.txt> blender -b --factory-startup --python tools/heart-anatomy-v3/blender/build_exterior.py
    bash tools/heart-anatomy-v3/rebuild.sh 06_exterior.blend
    blender -b assets-source/work/06_exterior.blend --factory-startup --python tools/heart-anatomy-v3/explorer/contacts.py

`check.py` and `range.py` compare point dumps of the D1 and D2 blends. The small Blender script that writes those dumps was a scratch tool and is not in git.

**To go back:** reset the branch to `backup/heart-anatomy-v3-pre-d2-2026-12-15` (D1). Copies of the D1 work files are in `assets-source/work/pre-d2-2026-12-15` (not in git).
