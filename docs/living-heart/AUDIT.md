# CardioVanta · Living heart audit

**Stage 0 · 20 December 2026 · main at `9ee54dde16d6a3cb47278f73c9f7978612315e56`**

**Keep the existing model.** All 103 structure IDs match one named mesh and one primitive each. The highest-impact work is at the valve attachments, the ventricular walls and the right atrial silhouette. None of the four chambers supplies a closed blood volume, and none of the valves has a validated closed animation pose. Fixing these interfaces before authoring motion will prevent visible separation during a beat.

[Outside](sheets/outside.jpg) · [Surface details](sheets/details.jpg) · [Inside](sheets/inside.jpg) · [Cut](sheets/cuts.jpg) · [Valves](sheets/valves.jpg) · [Selected LV](before/selected-lv.png) · [Performance and delivery log](LIVING-HEART.md)

![Four-chamber and short-axis sections](sheets/cuts.jpg)

## What the images establish

I reviewed all 21 final captures from the production Explorer in Brave. The [selected left ventricle](before/selected-lv.png) reproduces the supplied Outside view at 1920 × 1080. The remaining 20 captures use the existing review camera at 1440 × 900, a 682 × 810 CSS-pixel stage, DPR 2 and a 30° vertical field of view. Each raw PNG is 1364 × 1620. I hid overlay controls, labels and the mascot in the capture tab only. Inside and Cut use their existing named presets. The valve close-ups show only each ring, leaflets or cusps, and available nodules. Surrounding tissue and chords would obscure the opening. No model edits, relighting or painted corrections.

[Camera records](before/cameras.json) give eye and target in Three.js metres, plane equations, visible valve IDs and per-view draw samples. Front is the slightly oblique home pose. Left and right refer to the subject. For comparisons, replay the saved **absolute** eye and target after setting the same preset or group, with the recorded plane, aspect, field of view and DPR. Refitting to a changed bounding box would move the camera.

## Ranked findings

Rank reflects visual impact in the teaching views and on the first screen. “D2” flags evidence carried forward from the [previous report](../explorer-redesign/PHASE-D2.md) where the precise defect cannot be resolved in these views. These are engineering findings. No clinical reviewer has signed off on this composite.

| Rank | Evidence | What needs attention |
| --- | --- | --- |
| 1 | [Tricuspid](before/valve-tricuspid.png) and [mitral](before/valve-mitral.png) | The tricuspid attachment doubles back across the aperture in projection. A ray through the elbow hits `tricuspid-annulus` itself. The leaflet edges leave irregular wedges. The mitral opening is a broad straight slit with thick, rounded margins. Both sets look rigid. Reconstruct the hinge paths from the actual [junction][tricuspid] and check leaflet contact over a complete closure. Preserve the open pose for filling. |
| 2 | [Four chambers](before/four-chamber.png) and [LV](before/inside-left-ventricle.png) | The long blind pocket in the left ventricular wall forms a second narrow red channel alongside the main cavity. Inspect its full extent in serial sections before filling it. The chord fans are nearly uniform ivory rods. The mitral attachments are segregated by leaflet and one LV muscle overlaps right-sided structures. See the contact checks below. |
| 3 | [Right side](before/right.png), [front right](before/front-right.png) and [auricle](before/detail-right.png) | The right atrium is tall and bulbous between the caval stumps. D2 measured normalized height **0.938** against **0.636–0.803** in the ten [CT cases][shape], mean 0.702. Mean radius 0.423 is inside 0.351–0.434. At constant normalization the upper limit implies about 14.4% less height. Recompute the frame with [range.py](../../tools/heart-anatomy-v3/ct/range.py) after any changes. The right auricle has a [triangular footprint][atria] but reads like a flat sail, with subdued edge notches, a sharp rear line and a very thin-looking tip. Preserve its [broad hollow attachment][appendage] and all neighbouring joins. |
| 4 | [Front](before/front.png), [anterior groove](before/detail-anterior.png) and [crux](before/detail-crux.png) | Uniform cylindrical stretches, pointed branch ends, sharp forks and little tissue displacement make the vessels look laid on. Veins appear to bridge arteries at abrupt heights. Preserve true crossings. The coronary sinus bends like a pipe at its approach to the right atrium. The small and middle cardiac veins visually coalesce near their ends. Verify the [drainage junctions][veins] before softening the bend. D2 reports 0.01 mm at the atrial join, which measures proximity alone. |
| 5 | [Aortic](before/valve-aortic.png), [pulmonary](before/valve-pulmonary.png) and [RV](before/inside-right-ventricle.png) | Semilunar cusps look like thick cups. Pale ring segments show through their faces and the central nodules appear as beads. Pulmonary cusp margins show daylight. The aortic centre looks shut but there are peripheral slivers. Check for penetration between attachment ridges and cups before thinning the rims. |
| 6 | [Front left](before/front-left.png), [left](before/left.png) and [back](before/back.png) | The left pulmonary artery sweeps in a long, high arch over the atrium. The [imaging reference][pa] supports a shorter left branch and its bronchial relationship. The visible arch alone gives no numeric shortening target. D2 shows two terminal stubs per side. Clarify the right truncation level before treating those as the full three-lobe distribution. The pulmonary trunk to RV boundary is scalloped. Fine transverse seams remain on the aorta, and the caval colour transitions stand out like cut bands. |
| 7 | [Vein entries](before/detail-right.png), [posterior groove](before/detail-crux.png), [left profile](before/left.png) | Two dark pits interrupt the fat where the anterior cardiac veins enter. A bare patch remains at the crux by the sinus bend. Fat between the great cardiac vein and circumflex is uneven, and thin margins are serrated. Maintain [fat in the grooves around the vessels][fat] while leaving entry channels open. Its opaque yellow edge emphasizes the step. |
| 8 | [Pulmonary veins](before/detail-pulmonary-veins.png), [back](before/back.png) and [LA](before/inside-left-atrium.png) | Jagged colour boundaries and dark joins make the pulmonary veins look inserted. D2 assigns the ragged edge to the right pair, a fine dark line to the left pair, a ledge inside the left inferior vein and a rough strip in the atrial cleft. The cleft and exact inner ledge are partly occluded here. Inspect both pairs from the lumen before remeshing. |
| 9 | [RA](before/inside-right-atrium.png), [LA](before/inside-left-atrium.png), [RV](before/inside-right-ventricle.png), [LV](before/inside-left-ventricle.png) | Sharp dark lines and small pale flecks interrupt the atrial lining near the venous joins and valves. The paired ivory discs look pasted on. Rays identify the fossa ovalis and foramen ovale valve over the septum. They are not evidence of a hole. Atrial ridges are sparse in these views. LV free wall looks nearly smooth in the long view, while the RV contains thick isolated-looking ridges. Check [regional muscle distribution][anatomy] in the actual cavities. |
| 10 | [Both sections](sheets/cuts.jpg) | Thick LV and thinner RV are easiest to read in short axis. The cut muscle is a single mottled fill without distinct inner and outer linings. Short-axis chord stubs end abruptly at the plane. The floating crescent above the atria in four-chamber is a grazing section of the descending aorta. Two sample rays hit it 0.26–0.34 mm behind the plane. Its 9,000 triangles form one connected component. Check section treatment before deleting any tissue. |

## Can the cavities contain flow?

**No chamber is ready as a sealed blood domain.** The GLB provides visible walls, attachments, septa and openings. It has no independent blood-pool surfaces. A closed tissue shell can still surround a lumen with openings to other structures. A mesh edge at an ID boundary can also be shared with its neighbour.

I decoded Meshopt positions and indices, welded exactly coincident positions in memory, ignored triangles with repeated welded vertices and counted undirected triangle edges. A one-face edge is a boundary. More than two incident faces indicate non-manifold connectivity. Counts below are edges, not counts of holes. No Boolean union, tolerance-based repair or simulated fluid test was applied.

| Wall ID | Indexed triangles | Collapsed | One face | More than two | Sealed alone? | Interfaces to retain in a derived volume |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `right-atrium` | 80,765 | 402 | 106 | 26 | No | Caval and coronary venous returns, tricuspid opening |
| `right-ventricle` | 14,763 | 0 | 411 | 0 | No | Tricuspid inlet, pulmonary outlet and septum |
| `left-atrium` | 54,815 | 678 | 1 | 24 | No | Four pulmonary venous entries and mitral opening |
| `left-ventricle` | 12,549 | 0 | 377 | 0 | No | Mitral inlet, aortic outlet and septum |

Pooling both ventricles with the muscular septum reduces 1,214 single-sided edges to 82. The two atria plus interatrial septum retain 107 boundary and 50 over-shared edges. These results constrain the repair. They cannot distinguish every intended port from an accidental gap. The ten named cardiac vein surfaces pool to zero boundary edges, yet [the sweep generator](../../tools/heart-anatomy-v3/exterior/epicardium.py) subtracts a local lumen over approximately the first 11 mm of the coronary sinus course. Its closed outer envelope does not establish a traversable venous tree.

**Proposed check after repair.** Derive a temporary blood-facing boundary per chamber. Close only identified [anatomical ports][anatomy] for a containment check, retaining the [coronary sinus return][veins]. Flood from an interior point with the ports closed, then reopen each intended connection separately. Reject exterior escape, left–right shortcuts and blocked passages. Repeat at contraction and relaxation before deriving flow paths. Keep these analysis surfaces separate from the 103 selectable render meshes.

## Can the leaflets close?

![The four isolated valves](sheets/valves.jpg)

The GLB contains no morph targets or animation clips. All leaflets or cusps intersect their own annular mesh somewhere. None has demonstrated a continuous seal around the whole orifice or a working hinge. The two open atrioventricular valves are compatible with a [filling pose][cycle]. A gap at rest does not prove a leaflet is too short.

| Valve | Current contact and clearance | Missed central samples | Closure assessment |
| --- | --- | ---: | --- |
| Mitral | Minimum leaflet-to-leaflet distance 0.341 mm | 6,983 / 20,081 | Open. Needs a closing pose and continuous edge contact. |
| Tricuspid | Anterior to septal 0.429 mm. Posterior touches both. Ring comes within 0.97 mm of its projected centre. | 4,075 / 20,081 | Open. Resolve the inward ring bend before estimating leaflet reach. |
| Aortic | All three cusp pairs touch. Nodules touch the cusps. | 0 / 20,081 | Central coverage only. Peripheral and through-plane seal unverified. |
| Pulmonary | A to B 0.108 mm. C touches A and B. | 29 / 20,081 | Small visible gaps even with the nodules included. No closed pose. |

**Measurement limits.** Minimum surface distances use triangle BVHs in the decoded rest pose. Zero includes intersection. For each annulus, fit a plane through the vertex mean using the least-variance axis. Project its ring, cusps or leaflets and any nodules onto that plane. Count uncovered 0.1 mm grid points in a common 8 mm radius disc. This diagnostic disc is independent of the true orifice boundary. A missed point shows a straight sightline through those structures. Coverage cannot exclude a curved leak, and these fractions have no clinical flow interpretation. Each semilunar cusp is individually closed by the edge test. All five atrioventricular leaflet meshes have boundary and over-shared edges.

### Attachment risks beyond the close-ups

- All seven connected mitral chord groups and all nine tricuspid groups intersect at least one matching papillary muscle and one leaflet. This leaves individual branched tips unverified. In the mitral set, **four groups connect muscle A only to the anterior leaflet and three connect B only to the posterior leaflet**. The [normal chordal distribution][mitral] supports both leaflets from each papillary group. Trace each tip before assigning motion.
- `lv-papillary-muscle-a` contacts the interventricular septum, LV trabeculae and also the RV wall, RV trabeculae and moderator band. It is 0.203 mm from the separately named LV wall. Check the distal extent of the muscle and the wall ID partition in serial slices. The intersection alone cannot establish how much protrudes into a chamber.
- One right and three left pectinate components do not touch any other mesh or sibling component. Nearest atrial surface distances are 0.562 mm on the right and 0.528, 0.595 and 0.145 mm on the left. For each, 27 of 27 rays from a sampled vertex gave odd parity against its atrium. This suggests buried fragments. The atrial topology precludes a definitive inside/outside classification. Check them before assuming they float in the lumen.

## Why the heart looks this way

The [canonical viewport](../../src/app/explorer/unified/CanonicalViewport.tsx) already selects the light-stage realism renderer. [Studio grading](../../src/lib/explorer/engine/realism/studio.ts) overrides the [tissue defaults](../../src/lib/explorer/engine/realism/tissue.ts). The model uses nonmetallic physical materials, baked vertex colour and occlusion, procedural surface detail, a tiled 32³ rest-space noise texture, tinted wrapped diffuse light, a thin-edge term and a broken wet coat.

| Surface | Roughness / coat strength | Visible limit |
| --- | --- | --- |
| Ventricle and atrium | 0.57 / 0.46, coat roughness 0.30 | Very similar grades, `#7c2224` and `#7a2329`. Broad highlights flatten the difference in wall character. |
| Great vessels and coronary branches | 0.52 / 0.36 and 0.52 / 0.42 | Arterial and venous colours differ more than their surface response. Constant-width highlights emphasize tubular stretches. |
| Fat | 0.56 / 0.28 | A distance estimate grades thin edges into muscle colour, reaching full fat at 1.8 mm. This is a colour blend. Thin edges still look opaque. |
| Leaflets, chords and fibrous tissue | 0.52 / 0.34, 0.50 / 0.36, 0.55 / 0.30 | Closely spaced ivory grades and no thickness-driven transmission make the rims, cords and rings hard to separate. |
| Papillary tissue and lining | 0.50 / 0.42 | Soft mottling competes with the stronger cut texture. The cut material cannot describe the [three wall layers][anatomy] by itself. |

**Lighting and output.** The antialiased transparent WebGL canvas uses sRGB output, ACES filmic mapping and exposure 1.12. A warm directional key at 2.3 with a 1024² PCF shadow, rim at 1.5, hemisphere fill at 0.45 and a prefiltered four-panel environment at 0.5 light the heart. A soft elliptical shadow grounds it on ivory. The camera-relative rig keeps the anterior surface legible but tends to repeat the same highlight across unlike tissues. Preserve those useful starting points. The shape of the groove, vein contact and leaflet edges will control more of the result than increasing gloss.

## Renderer and interaction constraints

- **Frame loop.** [HeartViewerEngine](../../src/lib/explorer/engine/HeartViewerEngine.ts) loads the Meshopt GLB with GLTFLoader and builds a group per stable ID. A coalesced `requestRender` schedules one animation frame. Camera, transitions, part changes and resize can request another. Delta time is capped at 100 ms. Once settled, the loop sleeps. The stage caps pixel ratio at the minimum of device DPR, 2 and √(2,600,000 / CSS area). Camera motion can step to 0.75 or 0.55 resolution, then restore full resolution at rest.
- **Camera.** Damped OrbitControls, an interruptible [camera director](../../src/lib/explorer/engine/cameraDirector.ts) and a rest detector manage framing. Reduced motion bypasses animated travel. Section framing samples the retained geometry. Do not refit every beat or the apparent heart size will stay fixed.
- **Selection.** [AnchorFinder](../../src/lib/explorer/engine/anchors.ts) raycasts visible, retained surfaces with [incrementally built BVHs](../../src/lib/explorer/engine/rayTrees.ts). A separate ID pass supports visibility and a [depth-aware outline](../../src/lib/explorer/engine/outline.ts). The selected material receives a warm tint and other colours dim. Isolate fades context and uses depth copies. Label positions settle after movement. Full visibility readback during every pulse would reintroduce work removed by the lag fixes.
- **Inside and Cut.** Both use [sections](../../src/lib/explorer/engine/section.ts) of the same model. Bounding boxes reject fully removed parts. Intersected structures use front/back stencil work and plane caps, grouping open contours where needed. Muscle, fat and plain caps describe the slice. An apparent detached cap can therefore be a legitimate intersection. Outside can omit enclosed parts. A moving surface needs bounds covering the full beat for both optimizations.
- **Asset provenance.** The [drawing](../../src/content/anatomy/heart-anatomy-v3.drawing.json) and [visibility](../../src/content/anatomy/heart-anatomy-v3.views.json) data still identify `1faf10c0…`. The served model hashes to `108bc83d…`. [Contact metadata](../../src/content/anatomy/heart-anatomy-v3.contacts.json) names `05_refined.blend`, while D2 describes a rebuild from `06_exterior.blend`. The name alone cannot establish the data’s age. Recompute and stamp all three against the final export before relying on visibility, adjacency or section defaults.

## Stage 3 proposal for review

**Keep one normalized phase and one source of deformation per vertex.** The current viewport passes `animated: false`. Simply enabling [the older beat path](../../src/lib/explorer/engine/realism/beat.ts) would start playback for most visitors, suppress motion in sections and look for valve morphs the v3 file lacks. The engine also treats continuing part motion as an unsettled view, which would delay labels indefinitely.

1. Start still. Advance phase in the existing frame callback by elapsed seconds × BPM × speed / 60, modulo one. The requested 72 BPM gives 833.33 ms per cycle, with 40–120 BPM available. Freeze on pause, document invisibility or offscreen intersection. Reset the timestamp on resume. Reduced motion uses explicit phase steps. Publish phase changes at boundaries and keep per-frame values out of React.
2. Use the [Wiggers diagram][wiggers] and [cycle description][cycle] to order atrial squeeze, both valve sets shut during pressure rise, semilunar opening for ejection, both sets shut during pressure fall, then atrioventricular opening for rapid and slower filling. Phase durations at different rates and right–left offsets remain to be sourced and calibrated before animation. No numeric phase split was chosen in this audit.
3. Author Blender shape keys on the existing separate meshes. Share an attachment displacement wherever structures meet, including fat, vessels, ring hinges and chord ends. Use independent atrial and ventricular modes, [base descent and regional shortening][motion], [LV twist with small net apical motion][cmr] and separate inner and outer displacement to demonstrate [wall thickening][wall]. Calibrate the RV separately. Validate valve edge contact and chord length at intermediate poses. Give the roots and thin valve structures local corrective poses. No whole-heart scaling.
4. Apply the same sampled positions and corrected normals to colour, depth, shadow, ghost, outline, ID and stencil passes. Include the deformation state in shadow invalidation. Keep the plane fixed while the walls pass through it. Cache conservative swept bounds. The rest BVH cannot see shader displacement. Use a small depth-tested ID read on click for moving surfaces and track selected label points by triangle and barycentric weights. Re-evaluate only those anchor vertices each frame. Separate camera rest from playback.
5. Start with two packed displacement fields, local valve deltas and shared phase uniforms. Use a lower-resolution camera path and fewer corrections on phones only if contact quality holds. Do not enable continuous offscreen work, per-frame BVH rebuilds or a full-screen effect by default.

### Cost and risk

| Quantity | Estimate at the current 497,190 vertices |
| --- | ---: |
| Two float32 XYZ displacement fields, positions only | 11,932,560 bytes uncompressed |
| Two signed byte XYZ fields | 2,983,140 bytes uncompressed |
| Two RGBA8 fields, allowing one auxiliary byte per field | 3,977,520 bytes uncompressed |
| Remaining transfer allowance at 18,000,000 bytes after today’s GLB | 5,337,688 bytes |
| Allowance after two raw RGBA8 fields, before headers, normals, valve corrections or flow | 1,360,168 bytes |

These are storage estimates. GPU allocation, wire size after compression and frame time must be measured separately. A shared signed range of ±D mm gives a maximum per-axis rounding error of D/254 mm. Shared contact vertices need identical quantization. Test the smallest leaflet clearances before choosing precision. If byte precision fails, reserve higher precision for affected structures. Two field samples and blends per submitted vertex per pass should add zero steady draws to an existing pass. Moving shadows, additional picking and any missing normal corrections are the main unpriced costs. At 144 Hz the frame interval is 6.94 ms. The current 7.0 ms orbit p95 makes 7.7 ms the 10% comparison limit, with refresh-rate motion still the goal.

The [delivery log](LIVING-HEART.md) records baseline timings and draw ceilings. [Sources and licences](../heart-anatomy-v3/SOURCES.md) cover the anatomical comparisons. This review makes no changes to the model, application or interface. Stage 1 awaits review.

[shape]: https://zenodo.org/records/4590294
[atria]: https://academic.oup.com/europace/article/27/7/euaf134/8218933
[appendage]: https://www.vhlab.umn.edu/atlas/right-atrium/right-atrial-appendage/index.shtml
[veins]: https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml
[fat]: https://pmc.ncbi.nlm.nih.gov/articles/PMC4278038/
[pa]: https://pmc.ncbi.nlm.nih.gov/articles/PMC3500786/
[anatomy]: https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy
[mitral]: https://pmc.ncbi.nlm.nih.gov/articles/PMC7461701/
[tricuspid]: https://doi.org/10.3390/jcdd8090107
[cycle]: https://openstax.org/books/anatomy-and-physiology-2e/pages/19-3-cardiac-cycle
[wiggers]: https://www.lumen.luc.edu/lumen/meded/medicine/medclerk/2004_05/level1/cardiac_clinical/the%20cardiac%20exam%207-2021.pdf#page=5
[cmr]: https://pmc.ncbi.nlm.nih.gov/articles/PMC2929230/
[motion]: https://pmc.ncbi.nlm.nih.gov/articles/PMC1951787/
[wall]: https://pmc.ncbi.nlm.nih.gov/articles/PMC9052489/
