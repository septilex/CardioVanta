# Phase D2: exterior fixes, fat and coronary vessels

Finished 20 December 2026 on local `main`. Nothing was pushed, merged or deployed.

D2 was done in two parts. Part 1 (17 December) rebuilt the fat and the vessels. Part 2 (20 December) fixed what still looked wrong on the outside. "Before" here means part 1's result, commit `0dfc8f5`.

![Front and back, before and after](screens/phase-d2-part-2/front-back.jpg)
![Front left and front right, before and after](screens/phase-d2-part-2/oblique.jpg)
![Left and right side, before and after](screens/phase-d2-part-2/sides.jpg)
![Close-ups, before and after](screens/phase-d2-part-2/close-ups.jpg)
![Cut and chamber views, after](screens/phase-d2-part-2/cut-and-inside-after.jpg)

Before and after use the same page, camera positions and image size.

## What changed in part 2

| Step | Commit | Already fixed in part 1 | Changed now |
| --- | --- | --- | --- |
| 1 Painted fat, streaks, gloss | `92c4b9d` | Painted fat and the streaks on the caval veins | Outer muscle shines less, with soft wetter and drier areas a few centimetres across. No dirt or fine noise. |
| 2 Auricles | `3850655` | Colour of their own atrium; hollow and joined | Smooth, flattened bodies with the notches only on the free edge. The step where the right auricle met the atrium is gone. The left one is smaller, narrower and hooks round the pulmonary trunk. |
| 3 Fat | `0c9af6a` | One structure; none on the open right ventricle, on the underside or in a chamber | The layer over the grooves is set about a third lower and is uneven, in small lobules. Total fat went from 15.7 to 13.6 ml. Thin edges show the muscle through them. Nothing arches over a vessel. |
| 4 Arteries | `8989807` | Complete and joined, right dominant | The larger arteries lie lower in their grooves. |
| 5 Veins | `dce72eb` | All drain at the right place | They lie lower and run more smoothly; the wiggle in the great cardiac vein is gone. The small cardiac vein now joins the coronary sinus itself. |
| 6 Great vessels | `c829b41` | End directions and joints | The pulmonary trunk was wider than the aorta (1.11 times). It is now 0.83. Each pulmonary artery ends in two lobar branches. All free ends have a slight flare, an oblique cut and a rounded lip. |
| 7 Small fixes | none | Papillary muscle foot, ligamentum arteriosum, pulmonary vein lining | **Skipped:** all fixed in part 1 and still holding. Proportions were measured again (below). |

![Steps 1 to 5, left to right](screens/phase-d2-part-2/steps-1-to-5.jpg)

Step 6 also removed a loose chip of right ventricular muscle (2,088 triangles). It sat 4.5 mm off the ventricle, behind the pulmonary trunk, and touched nothing once the trunk had its proper width.

All 103 structures are kept: the 99 of D1 and the 4 vessels added in part 1. Every chamber, valve, chord and septum is kept. The interface did not change. The small panel pictures and the list of touching parts were made again to match the model.

## Vessels

Checked by `tools/heart-anatomy-v3/exterior/check.py` on the final build. A distance is the gap between the vessel and the place it opens, drains or ends.

| Name | Connected | Correct opening or drainage | Reference link |
| --- | --- | --- | --- |
| Left main coronary artery | yes | opens in the aorta at the left coronary cusp (0.01 mm) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Left anterior descending | yes | from the LM | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Diagonal branches | yes | from the LAD | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Septal perforators | yes | from the LAD, into the septum | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Right ventricular branches of the LAD | yes | from the LAD | none read; course from BodyParts3D |
| Left conus branch (LAD) | yes | from the LAD | none read; course from BodyParts3D |
| Circumflex artery | yes | from the LM | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Obtuse marginal branches | yes | from the circumflex | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Right coronary artery | yes | opens in the aorta at the right coronary cusp (0.02 mm) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Conus branch (RCA) | yes | from the RCA | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Sinoatrial nodal artery | yes | from the RCA; reaches the SA node (0.06 mm) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) ("in three-fifth of the population" from the RCA) |
| Anterior right ventricular branches | yes | from the RCA | none read; course from BodyParts3D |
| Acute marginal artery | yes | from the RCA | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml) |
| Posterior descending artery | yes | from the RCA (right dominant) | [vhlab arterial](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml); [Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation) |
| Septal branches of the PDA | yes | from the PDA | none read separately; course from BodyParts3D |
| Posterolateral branches | yes | from the RCA | [Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation) |
| Atrioventricular nodal artery | yes | from the RCA near the crux; reaches the AV node (0.05 mm) | [Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation) |
| Coronary sinus | yes | drains into the right atrium (0.01 mm) | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Great cardiac vein | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Anterior interventricular vein | yes | into the great cardiac vein | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Left marginal vein | yes | into the great cardiac vein | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Posterior vein of the left ventricle | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Middle cardiac vein | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Small cardiac vein | yes | into the coronary sinus | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml) |
| Right marginal vein | yes | into the small cardiac vein | none read; course from BodyParts3D |
| Oblique vein of the left atrium | yes | into the coronary sinus, at its start | [vhlab venous](https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml); [Anderson 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12861964/) |
| Anterior cardiac veins | yes | directly into the right atrium (0.06 mm) | [Anderson 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12861964/) ("directly to the right atrial chamber") |

Right dominant, as in the BodyParts3D source and about 70% of people ([Wikipedia, Coronary circulation](https://en.wikipedia.org/wiki/Coronary_circulation)).

The arteries are two trees, one from each coronary opening: 9 branches on the left and 8 on the right. They meet only through the aorta, as in a real heart. The veins are one tree of 10 branches.

## Pulmonary trunk width

| | Pulmonary trunk / ascending aorta |
| --- | --- |
| Before | 1.11 |
| After | 0.83 |
| 813 healthy adults | 0.87 (25.9 mm / 30.0 mm) |

- Healthy widths: [PMC4425684](https://pmc.ncbi.nlm.nih.gov/articles/PMC4425684/).
- Division under the arch, the left artery passing in front of the descending aorta, and the longer right one behind the superior vena cava: [LibreTexts Cardiology 1.5](https://med.libretexts.org/Bookshelves/Medicine/Textbook_of_Cardiology/01:_Anatomy/1.05:_Aorta_Pulmonary_Arteries_and_Coronary_Arteries). Lobar branches: [Wikipedia, Pulmonary artery](https://en.wikipedia.org/wiki/Pulmonary_artery).
- The lobar branches are constructed, not from BodyParts3D. The model's credits say so.

## Auricle and fat references

- **Auricles:** [Mantini 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10568352/). Right: triangular, with irregular margins, 21.6 ± 3.4 × 26.6 ± 4.3 mm. Left: finger-shaped, 16 to 51 mm long. Also the Visible Heart Lab pages on the [right](https://www.vhlab.umn.edu/atlas/right-atrium/right-atrial-appendage/index.shtml) and [left](https://www.vhlab.umn.edu/atlas/left-atrium/left-atrial-appendage/index.shtml) appendages, and [OpenStax 19.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy).
- **Fat:** [OpenStax 19.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy) (fat-filled grooves), [Iacobellis 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8926097/), [Leo 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6657468/), [PMC4978122](https://pmc.ncbi.nlm.nih.gov/articles/PMC4978122/), [PMC5003780](https://pmc.ncbi.nlm.nih.gov/articles/PMC5003780/).
- A real right ventricle often carries much fat on its open surface ([PMC12925773](https://pmc.ncbi.nlm.nih.gov/articles/PMC12925773/)). Leaving it bare is the brief's choice for clarity, not anatomy.
- No readable source was found for fat at the acute margin and the apex. Those follow the brief.
- The dream image was used for mood only.

## Proportions against ten healthy CT hearts

Measured by `tools/heart-anatomy-v3/ct/range.py`. Sizes are divided by the cube root of ventricular volume, so hearts of different size compare fairly.

| Measure | Before | After | Ten hearts: mean | Ten hearts: range | |
| --- | --- | --- | --- | --- | --- |
| Length | 1.220 | 1.220 | 1.160 | 1.089 to 1.248 | inside |
| Width | 1.420 | 1.420 | 1.451 | 1.385 to 1.532 | inside |
| Depth | 1.046 | 1.046 | 1.147 | 0.960 to 1.213 | inside |
| Length / width | 0.859 | 0.859 | 0.801 | 0.720 to 0.862 | inside |
| Width / depth | 1.357 | 1.357 | 1.271 | 1.148 to 1.481 | inside |
| Apex width at 90% of length | 0.496 | 0.496 | 0.539 | 0.420 to 0.691 | inside |
| Right atrium, mean radius | 0.425 | 0.423 | 0.379 | 0.351 to 0.434 | inside |
| Right atrium, height | 0.938 | 0.938 | 0.702 | 0.636 to 0.803 | **outside** |

The right atrium is taller than in all ten hearts. Bringing it inside needs about a 15% reshape. That is not a small adjustment, so it was left.

## Triangles, draw calls and file size

The lag-fix documents set no written limit, so the "before" numbers were used as the limit.

| | Before (the limit) | After |
| --- | --- | --- |
| Triangles in the model | 984,352 | 982,258 |
| File size | 12,696,300 bytes | 12,662,312 bytes |
| Draw calls, Outside | 145 | 145 |
| Draw calls, Inside (left ventricle) | 299 | 295 |
| Draw calls, Cut (four chambers) | 246 | 246 |
| Triangles drawn per frame, Outside | 1,661,274 | 1,657,336 |
| Triangles drawn per frame, Inside | 3,118,339 | 3,056,543 |
| Triangles drawn per frame, Cut | 2,899,282 | 2,890,738 |

Nothing went over. Draw calls were read in Brave at 1440 × 900 while turning the heart, with the old and the new model on the same page.

## Contacts check

Result: "everything holds". Every vessel is joined, every vessel reaches its opening or drainage, and no piece floats.

Of 491 pairs of parts that touched before, 7 no longer do. None is a part coming loose:

- The pulmonary trunk and the right atrium (2.87 mm) and right coronary artery (1.64 mm), and the left auricle's inner muscles and the pulmonary trunk and left pulmonary artery (1.74 mm each): the trunk is narrower now.
- The great cardiac vein and the left inferior pulmonary vein (2.01 mm): its course is smoother.
- The great cardiac vein and the oblique vein: both now meet the coronary sinus instead of each other.
- The fat and the interatrial septum (3.34 mm): the fat is thinner there.

No Jest or other test suite was run, as the brief asked.

## Licences

- **BodyParts3D:** Creative Commons Attribution 4.0 International, from its [licence page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html), last updated 27 February 2025, read again on 20 December 2026. Data version 4.0 (OBJ). Credit: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International".
- **Anatomy Atelier:** its repository has no licence file, and no written permission is on record. Nothing from it is in the app: its six surface maps were removed on 18 December 2026 and replaced by maps CardioVanta generates itself. The old files are still in the project's Git history.
- **Four Sketchfab donor files:** none was downloaded, so none was used.
- **Rodero et al. CT hearts:** [Zenodo 4590294](https://doi.org/10.5281/zenodo.4590294), CC BY 4.0, used for measurements only.

## What still looks wrong

- The right atrium is too tall (above).
- The left pulmonary artery still sweeps in a long arch when seen from the front left.
- The notches on the right auricle are faint, and its back edge shows as a line where it meets the atrium.
- The colour edge where the right pulmonary veins meet the atrium is ragged. The left ones have a thin dark line there.
- There is a small ledge inside the opening of the left inferior pulmonary vein.
- The thinnest edges of the fat are slightly jagged up close. The fat has two small pits where the anterior cardiac veins dive into the right atrium.
- The fat stops short at the bend of the coronary sinus, leaving a small bare patch at the back crux.
- The fat between the great cardiac vein and the circumflex artery is lumpier than elsewhere.
- Veins cross over arteries in several places.
- The small cardiac vein runs so close to the middle cardiac vein at its end that the two look merged.
- A ragged strip remains in the cleft between the two atria.
- The seam between the pulmonary trunk and the right ventricle is slightly rough. Faint seams show along the aorta.
- A long pocket remains in the left ventricular wall, seen in the four-chamber cut.
- No anatomy expert has reviewed the model.

## Every named structure and its mesh

Read from the shipped file: 103 structures, 103 meshes, each mesh named by its structure's ID, none shared and none missing. **No structure is blocked from a clean highlight.** No highlight was built in D2. (The Explorer already makes a selected part glow, from earlier work.)

| Structure | Stable ID | Own mesh | Triangles | What blocks a clean highlight |
| --- | --- | --- | --- | --- |
| Right atrium | `right-atrium` | yes | 80,765 | Nothing in the mesh. Its auricle is part of it and lights up with it. |
| Left atrium | `left-atrium` | yes | 54,815 | Nothing in the mesh. Its auricle is part of it and lights up with it. |
| Left ventricle (free wall) | `left-ventricle` | yes | 12,549 | Nothing. Meets its neighbours along one shared edge. |
| Right ventricle (free wall) | `right-ventricle` | yes | 14,763 | Nothing. Meets its neighbours along one shared edge. |
| Interventricular septum (muscular) | `interventricular-septum` | yes | 7,920 | Nothing. Meets its neighbours along one shared edge. |
| Interatrial septum | `interatrial-septum` | yes | 14,648 | Nothing. Meets its neighbours along one shared edge. |
| Ascending aorta | `ascending-aorta` | yes | 14,998 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Arch of aorta | `aortic-arch` | yes | 22,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Brachiocephalic trunk | `brachiocephalic-trunk` | yes | 6,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Left common carotid artery | `left-common-carotid-artery` | yes | 3,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Left subclavian artery | `left-subclavian-artery` | yes | 3,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Descending aorta (beginning) | `descending-aorta` | yes | 9,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Pulmonary trunk | `pulmonary-trunk` | yes | 14,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Right pulmonary artery | `right-pulmonary-artery` | yes | 13,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Left pulmonary artery | `left-pulmonary-artery` | yes | 13,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Superior vena cava | `superior-vena-cava` | yes | 7,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Inferior vena cava (thoracic end) | `inferior-vena-cava` | yes | 7,000 | Nothing. It runs 1.4 mm on under its neighbour, out of sight. |
| Right superior pulmonary vein | `right-superior-pulmonary-vein` | yes | 7,000 | Nothing. Its edge against the atrium is uneven on the outside. |
| Right inferior pulmonary vein | `right-inferior-pulmonary-vein` | yes | 7,000 | Nothing. Its edge against the atrium is uneven on the outside. |
| Left superior pulmonary vein | `left-superior-pulmonary-vein` | yes | 7,000 | Nothing. Its edge against the atrium is uneven on the outside. |
| Left inferior pulmonary vein | `left-inferior-pulmonary-vein` | yes | 7,000 | Nothing. Its edge against the atrium is uneven on the outside. |
| Left main coronary artery | `left-main-coronary-artery` | yes | 2,200 | Nothing. Shares its cut edge with the vessel it joins. |
| Left anterior descending artery | `left-anterior-descending-artery` | yes | 6,831 | Nothing. Shares its cut edge with the vessel it joins. |
| Diagonal branches | `diagonal-branches` | yes | 9,771 | Nothing. Shares its cut edge with the vessel it joins. |
| Right ventricular branches of the LAD | `lad-right-ventricular-branches` | yes | 3,180 | Nothing. Shares its cut edge with the vessel it joins. |
| Left conus branch (from the LAD) | `lad-conus-branch` | yes | 2,153 | Nothing. Shares its cut edge with the vessel it joins. |
| Septal perforators (from the LAD) | `septal-perforators` | yes | 3,757 | Nothing. Shares its cut edge with the vessel it joins. |
| Circumflex artery | `circumflex-artery` | yes | 5,233 | Nothing. Shares its cut edge with the vessel it joins. |
| Obtuse marginal branches (from the circumflex) | `obtuse-marginal-branches` | yes | 6,221 | Nothing. Shares its cut edge with the vessel it joins. |
| Right coronary artery | `right-coronary-artery` | yes | 12,596 | Nothing. Shares its cut edge with the vessel it joins. |
| Conus branch (from the RCA) | `right-conus-artery` | yes | 2,011 | Nothing. Shares its cut edge with the vessel it joins. |
| Anterior right ventricular branches | `rca-anterior-ventricular-branches` | yes | 3,055 | Nothing. Shares its cut edge with the vessel it joins. |
| Acute marginal (right marginal) artery | `acute-marginal-artery` | yes | 4,253 | Nothing. Shares its cut edge with the vessel it joins. |
| Posterior descending artery | `posterior-descending-artery` | yes | 5,107 | Nothing. Shares its cut edge with the vessel it joins. |
| Septal branches of the PDA | `pda-septal-branches` | yes | 1,657 | Nothing. Shares its cut edge with the vessel it joins. |
| Posterolateral (posterior LV) branches of the RCA | `posterolateral-branches` | yes | 5,539 | Nothing. Shares its cut edge with the vessel it joins. |
| Coronary sinus | `coronary-sinus` | yes | 8,692 | Nothing. Shares its cut edge with the vessel it joins. |
| Great cardiac vein | `great-cardiac-vein` | yes | 5,028 | Nothing. Shares its cut edge with the vessel it joins. |
| Anterior interventricular vein | `anterior-interventricular-vein` | yes | 10,238 | Nothing. Shares its cut edge with the vessel it joins. |
| Left marginal vein | `left-marginal-vein` | yes | 3,797 | Nothing. Shares its cut edge with the vessel it joins. |
| Posterior vein of the left ventricle | `posterior-vein-of-left-ventricle` | yes | 4,834 | Nothing. Shares its cut edge with the vessel it joins. |
| Middle cardiac vein | `middle-cardiac-vein` | yes | 6,358 | Nothing. Shares its cut edge with the vessel it joins. |
| Small cardiac vein | `small-cardiac-vein` | yes | 4,399 | Nothing. Shares its cut edge with the vessel it joins. |
| Right marginal vein | `right-marginal-vein` | yes | 2,917 | Nothing. Shares its cut edge with the vessel it joins. |
| Anterior cardiac veins | `anterior-cardiac-veins` | yes | 4,406 | Nothing. Shares its cut edge with the vessel it joins. |
| Anterior papillary muscle (RV) | `rv-anterior-papillary-muscle` | yes | 882 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Posterior papillary muscle (RV) | `rv-posterior-papillary-muscle` | yes | 692 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Septal papillary muscle (RV) | `rv-septal-papillary-muscle` | yes | 844 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Posteromedial papillary muscle (LV) | `lv-papillary-muscle-a` | yes | 5,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Anterolateral papillary muscle (LV) | `lv-papillary-muscle-b` | yes | 780 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Tricuspid valve: anterior leaflet | `tricuspid-anterior-leaflet` | yes | 2,873 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Tricuspid valve: posterior leaflet | `tricuspid-posterior-leaflet` | yes | 1,946 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Tricuspid valve: septal leaflet | `tricuspid-septal-leaflet` | yes | 1,989 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Mitral valve: anterior leaflet | `mitral-anterior-leaflet` | yes | 2,476 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Mitral valve: posterior leaflet | `mitral-posterior-leaflet` | yes | 1,253 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Aortic valve: right coronary cusp | `aortic-cusp-a` | yes | 920 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Aortic valve: left coronary cusp | `aortic-cusp-b` | yes | 914 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Aortic valve: non-coronary cusp | `aortic-cusp-c` | yes | 316 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Pulmonary valve: right cusp | `pulmonary-cusp-a` | yes | 1,368 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Pulmonary valve: anterior cusp | `pulmonary-cusp-b` | yes | 1,272 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Pulmonary valve: left cusp | `pulmonary-cusp-c` | yes | 996 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Epicardial fat (coronary and interventricular grooves) | `epicardial-fat` | yes | 59,998 | Nothing in the mesh. Its thinnest edges are see-through in colour, so a highlight edge will look ragged there. |
| Ligamentum arteriosum | `ligamentum-arteriosum` | yes | 1,500 | Nothing. Small, and partly hidden between the aortic arch and the left pulmonary artery. |
| Sinoatrial nodal artery | `sinoatrial-nodal-artery` | yes | 1,416 | Nothing. Shares its cut edge with the vessel it joins. |
| Atrioventricular nodal artery | `atrioventricular-nodal-artery` | yes | 1,010 | Nothing. Shares its cut edge with the vessel it joins. |
| Oblique vein of the left atrium (vein of Marshall) | `oblique-vein-of-left-atrium` | yes | 1,331 | Nothing. Shares its cut edge with the vessel it joins. |
| Crista terminalis | `crista-terminalis` | yes | 7,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Pectinate muscles (right atrium and appendage) | `ra-pectinate-muscles` | yes | 33,842 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Fossa ovalis (floor) | `fossa-ovalis` | yes | 1,696 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Limbus of the fossa ovalis | `limbus-fossae-ovalis` | yes | 2,184 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Eustachian valve (valve of the IVC) | `eustachian-valve` | yes | 4,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Thebesian valve (valve of the coronary sinus) | `thebesian-valve` | yes | 3,180 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Tendon of Todaro | `tendon-of-todaro` | yes | 3,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Intervenous tubercle | `intervenous-tubercle` | yes | 2,500 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Moderator band (septomarginal trabecula) | `moderator-band` | yes | 8,996 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Septal band (septomarginal trabecula, septal part) | `septal-band` | yes | 9,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Supraventricular crest | `supraventricular-crest` | yes | 6,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Trabeculae carneae (right ventricle, coarse) | `rv-trabeculae` | yes | 49,528 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Pectinate muscles (left atrial appendage) | `la-pectinate-muscles` | yes | 15,978 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Valve of the foramen ovale (septum primum, left atrial side) | `foramen-ovale-valve` | yes | 2,368 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Trabeculae carneae (left ventricle, fine) | `lv-trabeculae` | yes | 54,494 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Chordae tendineae of the mitral valve | `mitral-chordae-tendineae` | yes | 60,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Chordae tendineae of the tricuspid valve | `tricuspid-chordae-tendineae` | yes | 60,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Nodules of the aortic cusps | `aortic-nodules` | yes | 2,400 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Nodules of the pulmonary cusps | `pulmonary-nodules` | yes | 2,400 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Mitral annulus | `mitral-annulus` | yes | 4,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Tricuspid annulus | `tricuspid-annulus` | yes | 4,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Aortic annulus (crown-shaped cusp attachment) | `aortic-annulus` | yes | 9,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Pulmonary annulus (crown-shaped cusp attachment) | `pulmonary-annulus` | yes | 9,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Right fibrous trigone (central fibrous body) | `right-fibrous-trigone` | yes | 3,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Left fibrous trigone | `left-fibrous-trigone` | yes | 3,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Intervalvular fibrosa (aortic–mitral curtain) | `intervalvular-fibrosa` | yes | 4,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Conus tendon (tendon of the infundibulum) | `conus-tendon` | yes | 2,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Membranous interventricular septum | `membranous-septum` | yes | 3,000 | Nothing. Inside the heart, so only seen in Inside, Cut or Inspect. |
| Sinoatrial node (schematic) | `sa-node` | yes | 2,500 | Nothing. Hidden until its layer is on; schematic. |
| Internodal pathways (schematic) | `internodal-pathways` | yes | 8,000 | Nothing. Hidden until its layer is on; schematic. |
| Atrioventricular node (schematic) | `av-node` | yes | 828 | Nothing. Hidden until its layer is on; schematic. |
| Bundle of His (schematic) | `bundle-of-his` | yes | 2,000 | Nothing. Hidden until its layer is on; schematic. |
| Left bundle branch (schematic) | `left-bundle-branch` | yes | 6,000 | Nothing. Hidden until its layer is on; schematic. |
| Right bundle branch (schematic) | `right-bundle-branch` | yes | 4,000 | Nothing. Hidden until its layer is on; schematic. |
| Purkinje fibres (schematic) | `purkinje-fibres` | yes | 15,000 | Nothing. Hidden until its layer is on; schematic. |
| Fibrous pericardium (opened anteriorly) | `fibrous-pericardium` | yes | 17,658 | Nothing. Hidden until its layer is on. |
| Serous pericardium, parietal layer (opened anteriorly) | `parietal-serous-pericardium` | yes | 17,206 | Nothing. Hidden until its layer is on. |

## Going back

- Each step is its own commit with its own matching model file. To return to the end of any step, check out that commit.
- To undo only an early step, revert its code and rebuild, because every later model file was built on top of it.
- Backup from before part 2: `refs/backup/pre-d2-part2-2026-12-20`. The work files are in `assets-source/work/pre-d2-part2-2026-12-20` (this laptop only, not in Git).

To rebuild:

    EXTERIOR_PYTHON=<python with exterior/requirements.txt> blender -b --factory-startup --python tools/heart-anatomy-v3/blender/build_exterior.py
    bash tools/heart-anatomy-v3/rebuild.sh 06_exterior.blend
    blender -b assets-source/work/06_exterior.blend --factory-startup --python tools/heart-anatomy-v3/explorer/contacts.py

## Part 1, 17 December

Commits `60ac5a8` to `25d2803`, on top of D1 (`2508966`). D1 to the end of part 1 went from 882,233 to 984,352 triangles and from 11.6 to 12.7 MB. The full part 1 report is this file at commit `0dfc8f5`; its pictures are in `screens/phase-d2`.
