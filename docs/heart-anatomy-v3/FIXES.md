# Heart anatomy v3: defect fixes (2026-12-14)

Defect-fixing session on `feature/heart-anatomy-v3`. No structures were added. Backup taken first:
`backup/heart-anatomy-v3-prefix-2026-12-14` = `888b87a`.

Screenshots are in [screens/fix/](screens/fix/):

- `before-*.png`: the 13 fixed camera presets on the original build.
- `after-*.png`: the same presets on the fixed build.
- `before-x-*.png` and `after-x-*.png`: extra angles (aorta seam, vessel ends, side views).

The presets are defined in `tools/heart-anatomy-v3/review/presets.json`.

| # | Defect | Status | Root cause | Change |
|---|---|---|---|---|
| 1 | Fat or other outer geometry inside chambers | Fixed | Build script. The wall-lining flag was incomplete where the walls are thin, so fat spheres crossed the atrial and RV walls. The pericardium filled voids that connect to the outside through vessel openings. Vein ends protruded into the atria. | Fat spheres are pushed out or shrunk to stay at least 1 mm off a completed lining. Fat pieces under about 6 mm are dropped. Chamber-fill points keep the pericardium out of the chambers. Vein ends are trimmed at the atrial wall. |
| 2 | Floating rings, slivers and specks in cut views | Partial | Build script. Mislabelled wall islands after smoothing; split-back fragments; duplicate pieces; detached specks. | Wall islands are relabelled. Specks and duplicates are removed at export. |
| 3 | Seam between ascending aorta and arch | Partial | Source mesh. The BodyParts3D segments touch end to end, as flat caps of different radii. | Segment ends overlap into the arch. The tree is voxel-remeshed and the junctions smoothed. Split-back pieces share a one-ring overlap and the united normals, so no crack shows. |
| 4 | Vessel ends pointed, faceted or wrongly capped | Partial | Build script. Ends were cut about 2.6 mm from a rounded tip, through the crumpled lumen. One plane cuts three arch branches, and the fill paired the wrong loops. | Ends are cut 2t + 2 mm from the tip (t = wall thickness). Each outer loop is paired with the loop nested inside it. |
| 5 | Info panel overflowing horizontally in Inspect at 1440 px | Fixed | UI. The source line was set to `nowrap`. | The line now wraps. Page width at 1440 px: 1440 (was 1705). |
| 6 | LV papillary naming | Fixed | Source label versus position. FJ2418, labelled "anterolateral head", arises next to the septum on the inferior wall. | Names are assigned by the angle from the septum around the LV axis: part a at 11° = posteromedial, part b at 152° = anterolateral. The manifest records the conflict with the source label. |
| — | Layers reappearing after Inspect | Fixed | UI. The ID-pick pass restored parts it had not hidden. | It now restores only the parts it hid. |

## What remains (partial items)

- **Defect 2.** The rings left in the cut views are genuine vessel cross-sections, kept on purpose:
  - descending aorta;
  - right pulmonary artery;
  - left pulmonary artery;
  - left superior pulmonary vein.

  The four vessel openings are preserved. The coronary sinus ostium shows as a small purple sliver in the opened RA.
- **Defect 3:**
  - A faint line remains at the ascending aorta–arch junction.
  - A collar remains where the wider arch end meets the descending aorta. A lofted taper was tried and removed: the coarse source casts gave no reliable axis, and the taper stuck out as a fin. Stronger smoothing changed nothing visible. A clean fix needs the junction rebuilt along a centreline.
- **Defect 4:**
  - The small pulmonary vein ends stay slightly polygonal, because the source casts have about 8–10 sides around.
  - The SVC near its free end shows streaky shading from long source triangles.

## Asset after the fixes

- 97 structures.
- 592,061 triangles (was 490,082). The aortic and pulmonary trees are voxel-remeshed.
- 7,499,928 bytes (meshopt; was 6,267,472).

Not reviewed by an anatomy expert.
