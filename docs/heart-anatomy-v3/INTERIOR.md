# Slice 2: the inside of the heart

One heart, `heart-anatomy-v3.glb`. Pictures: [screens/slice2/](screens/slice2/).

## Which resource gave what

| Resource | Compared with v3 | Used for |
|---|---|---|
| Anatomy Atelier `heart.glb` | (Its maps were removed on 18 December 2026.) Richer surface relief and colour. One closed shell with nothing inside; coronary branches do not follow real anatomy; vessel stumps are duplicated; atria are not separate. Named by an AI 3D generator (Tripo) | Surface relief and colour of muscle, fat and great vessels. No geometry |
| Anatomy Atelier viewer code | Six hand-placed hotspots, an uncapped clipping plane. Our engine already has picking on every part, filled cut faces and isolation. `OrganViewer.tsx` was not read | Nothing copied |
| Innerbody heart page | Names chambers, valves, chordae, septa and wall layers. The page text does not mention papillary muscles or trabeculae. All rights reserved | Factual check of names only. No image, text or mesh |
| BodyParts3D v4.0 | Real separate chambers, valves, papillary muscles and coronary vessels | Still the base of the model |
| Human Reference Atlas heart | Basis of v1 and v2 | Not mixed into v3 |

## Gap list and what was done

| Gap before Slice 2 | Now |
|---|---|
| Chordae were flat ribbons fused to the leaflets | Cut away and rebuilt as tapered strands along the ribbons' own courses: 39 mitral, 57 tricuspid |
| Fossa ovalis was a pale patch on a flat wall | 1.5 mm hollow with a 1.5 mm floor and a raised limbus, moved 15 mm along the septum so its rim lies on the septum |
| Interatrial septum was two loose sheets | One closed plate, 4.7 mm median thickness, measured between the two atrial linings |
| Trabeculae and pectinates were evenly laid ropes | Bundles that wander, taper and fuse: 90 LV, 77 RV, 38 RA, 27 LA appendage; 20 LV and 24 RV free bridges |
| Moderator and septal bands were plain tubes | Fused strands rooted in the wall |
| Aortic and pulmonary annuli were flat rings | Crown-shaped lines along the cusp attachments |
| Epicardial fat was a cord around vessels | Lens-shaped lobules lying in the grooves |
| Great arteries were open between wall faces at each join | Walls closed; the pulmonary fork joined, healed and parted along one line |
| No way to look inside a chamber | Internal View: opens each chamber and shows its parts alone |

## Measured on the final build

- Fossa centre: 12.4 mm from the AV node, 15.1 mm from the tricuspid annulus.
- Great artery walls, test rays that find an open wall: pulmonary trunk and branches 0.1 % or less (were 7-18 %), aortic arch 0.3 % (was 17 %). The ascending aorta (5.6 %) and descending aorta (6.6 %) are still open at their ends.
- Every chordal strand enters a leaflet. Strands that do not merge end inside a papillary muscle.

These are checks of the model, not of a patient's anatomy. Positions and sizes of constructed parts are not measured from a real heart.

## Still partial or missing

- Mitral scallops, lunules, interleaflet triangles, Thebesian veins and pericardial sinuses are not modelled. (The SA and AV nodal arteries were added in Phase D2.)
- Wall layers are not separate, because no source separates them reliably.
- Chordae rising straight from the septum are not modelled, and chordal orders are not told apart.
- The membranous septum is a patch laid on the muscular septum.

## Visible flaws

- The four-chamber cut leaves small loose pieces of vessel above the heart.
- A few stray specks of cut colour remain beside the short-axis cut, on the left atrial wall, and on the aorta in the right ventricle view.
- The isolated interventricular septum has a ragged upper and outer edge where it was split from the source wall.
- The isolated moderator band shows star-shaped roots that are buried in the wall in normal use.
- The pulmonary annulus has one deep notch because the source cusps are up to 12 mm apart there.
