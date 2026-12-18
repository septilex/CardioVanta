# Heart Explorer: page redesign

18 December 2026. Branch `feature/explorer-redesign`, one local commit; not pushed, merged or deployed.
The heart asset, its geometry, materials and anatomy, the Inside and Cut camera presets and Assessment Studio are unchanged.

## Reference, before and after

| Reference | After (1440 × 900) |
|---|---|
| ![Reference](screens/page-redesign/reference.webp) | ![After, right ventricle](screens/page-redesign/after-1440-right-ventricle.webp) |

| State | Before | After, 1440 × 900 | After, 1280 × 720 | After, 390 × 844 |
|---|---|---|---|---|
| Nothing selected | (opened on the left ventricle) | ![](screens/page-redesign/after-1440-nothing.webp) | ![](screens/page-redesign/after-1280-nothing.webp) | ![](screens/page-redesign/after-390-nothing.webp) |
| Right ventricle | ![](screens/page-redesign/before-1440-selected.webp) | ![](screens/page-redesign/after-1440-right-ventricle.webp) | ![](screens/page-redesign/after-1280-right-ventricle.webp) | ![](screens/page-redesign/after-390-right-ventricle.webp) |
| Inside | ![](screens/page-redesign/before-1440-inside.webp) | ![](screens/page-redesign/after-1440-inside.webp) | ![](screens/page-redesign/after-1280-inside.webp) | ![](screens/page-redesign/after-390-inside.webp) |
| Cut | ![](screens/page-redesign/before-1440-cut.webp) | ![](screens/page-redesign/after-1440-cut.webp) | ![](screens/page-redesign/after-1280-cut.webp) | ![](screens/page-redesign/after-390-cut.webp) |

Before, right ventricle, at the other sizes: [1280 × 720](screens/page-redesign/before-1280-selected.webp), [390 × 844](screens/page-redesign/before-390-selected.webp).

## Removed

- "Live Heart" toggle and "Heart Rate – bpm".
- Every "Coming soon": the Wall Layers and Blood Flow tabs; the Cardiac Cycle, Blood Flow and Heart Wall Layers cards; the "coming soon" line in the list.
- The whole card row, including "Inside the Heart", with its four images in `public/explorer/cards` and the code that rendered them.
- The tool rail (Rotate, Zoom, Isolate, Cut, Layers, Reset). Isolate is in the panel; zoom, reset and full screen are in the viewport corner.
- The large page header and, on this page only, the shell's breadcrumb row.
- With the rail: the manual layer switches. The conduction system and the pericardium, hidden by default, appear while one of their structures is selected.
- The seven fixed labels and the labels listed per chamber (replaced by the selected structure and its neighbours), the row of part buttons in the Internal View (replaced by "Inside it"), the toast, and "Copy link" (the address already follows the selection).

## What differs from the reference or the brief, and why

1. **Eighth group, "Around the heart".** Epicardial fat and the pericardium fit none of the seven named groups, and would otherwise be reachable only by search. The fibrous skeleton is a subheading under Valves, the conduction system under Inside the chambers.
2. **No "Infundibulum" chip.** The registry has no such structure. The supraventricular crest, which it does have, takes the place.
3. **A second small switch in Inside and Cut** chooses the chamber (four) or the cut (three). Both choices existed before, and the three-button switch alone would have lost them.
4. **A third source for the right ventricle.** The two US government pages do not say outright that its wall is thinner than the left's. OpenStax 19.1, already cited in the registry, does, so the row stays and that page is listed.
5. **"About this part of the model"** stays as a closed row under the sources. It is where each part says whether it is from BodyParts3D or constructed.
6. **No "Show inside" for outer vessels**, and a few tiny inner parts (for example the valve nodules) that no Inside or Cut view shows. Which view shows which part was measured on this model (`heart-anatomy-v3.views.json`).
7. **A chip selects one structure.** "Tricuspid valve" selects one leaflet and "Papillary muscles" one muscle, because the registry holds them separately.
8. **Wider rows and tree items than drawn**, for 44 px touch targets. Label pills and chips look smaller but their touch area is 44 px. Links inside a sentence or next to another link are text-height.
9. **Below about 660 px of viewport width** (1280 and 1366 windows included) the four camera buttons stand in a column and the badge moves to a second line, because the bar does not fit.
10. **The right ventricle is a deeper red than in the reference**, which still shows the old fill. The tint is now slight, as asked.

## Selection look

The saw-tooth edge along the septum is in the mesh: one source wall was cut in two along its triangles. With geometry off limits, the outline now follows a smoothed contour of the shape, so it runs evenly through the teeth. It is burgundy, about 2 px. Vessels, valves and other small parts keep the plain outline, because they are narrower than the smoothing.

Engine changes are limited to this, a hover callback, flying to a structure while the heart is opened, and Reset view returning to the opened view's own position.

## Checks

- Typecheck clean; ESLint clean on the files touched.
- Only the three affected test files were run (content, selection look, navigation). The full suite, verifiers and performance runs were not, as instructed.
- No horizontal or vertical page scroll at the three sizes, at 1366 × 768, or at 1000 × 700 (where the tree is a drawer).
- Labels: 11 structures in each of the three views at 1440 and 390 px (66 cases): never more than three shown, none outside the viewport, overlapping, or crossed by another label's leader.
- Not tested on a physical phone or with a screen reader.

## Left in place

`public/explorer/thumbs` (106 pictures) and the engine's `setGroup` are no longer used by this page. They work and were not on the removal list; they can go if nothing else is planned for them.
