# Phase 2B.2-A.2: engineering decisions for the male heart model

Date: 2026-12-10. Branch: `feat/explorer-aortic-root` (from checkpoint `2e7e065`).

This record covers the 3D Heart Explorer's male reference model, derived from the Human Reference Atlas (HRA) v1.2.
The model is an educational reference. Nothing here has been reviewed by a qualified anatomist or clinician, and
nothing here is a measured-accuracy or clinical claim. Provenance, licence and the full list of changes are in
[`docs/licenses/hra-heart-male.md`](../licenses/hra-heart-male.md).

## Decisions

| # | Topic | Decision | Where it is implemented |
|---|---|---|---|
| 1 | Aortic root | Restore `VH_M_aortic_valve` from HRA v1.2 with its geometry unchanged. Display it as "Aortic root"; the source details keep "aortic valve". It is our educational interpretation: cusps are not separately resolved, and it has not been reviewed by an anatomist. It is not rebuilt, filled, split, moved or smoothed; no sinuses or leaflets are invented and no gaps are closed. It is one selectable structure under Great vessels. The coronary stems keep their original geometry. | `STRUCTURES`, `PRESERVED_MESHES`, `LIFT_OVERRIDE` in `scripts/explorer/build_heart_asset.py` |
| 2 | Circumflex artery | Not drawn, approximated or transferred from another model. The left marginal branch stays hidden. Viewer text: "The circumflex artery is not represented in this male reference model. No replacement geometry has been added." Nothing says or implies that the donor lacked one. | `CIRCUMFLEX_DISCLOSURE`, `EXCLUDED` |
| 3 | Source version | Keep HRA v1.2. | pinned hashes in the build script |
| 4 | Papillary muscles and septum | Stay out of the default anatomy. No reassignment by centroid. | `EXCLUDED` |
| 5 | Left ventricular wall | Geometry preserved. Described as post-mortem, with unknown cardiac phase and preservation state. | `LIMITATIONS` ("Post-mortem reference geometry") |
| 6 | Epicardial fat | Not created; its absence is disclosed. | `EXCLUDED` ("Epicardial fat") |
| 7 | Coronary calibre | Vessel dimensions preserved. | no change to any vessel mesh |
| 8 | LAD | Displayed as "Left anterior descending artery". The HRA source label stays in the technical details and the correction is recorded as a modification. | `DISPLAY_CORRECTIONS`, manifest `displayCorrections` |
| 9 | Dominance | No complete dominance pattern is claimed. | posterior descending artery note |
| 10 | Other labels | Geometry preserved; uncertain names listed below. | this record |
| 11 | Camera views | Front, back, left and right views retained; no ambiguous directional naming. | unchanged |
| 12 | Colours | Current colours kept. Viewer text: "Colours are illustrative educational conventions, not the natural tissue colours of a living heart." | `COLOUR_DISCLOSURE`, first footer paragraph |

## The restored aortic root

| | Value |
|---|---|
| Source file | `VH_M_Heart.glb`, HRA v1.2, SHA-256 `b1237e7e765178e9357fd2ea7ccf19d55d0bf9ca55e187886635febe28244c70` |
| Source node and mesh | `VH_M_aortic_valve` (mesh index 2), no node transform |
| Source label | "aortic valve", `UBERON:0002137` |
| Size | 1,372 vertices, 2,680 triangles |
| Indices SHA-256 (`<u4`) | `ef92ab945ffd487054e50aa6e4416b9fefbf6737a8ce436c18e0a6dddb108de4`, identical in source and derived model |
| Positions SHA-256 (`<f4`, source frame) | `2d58e194151d76ece02a96ad7634340f9bad55b3d89a9aa53e0a7e2ac7f1c555` |
| Change in the derived model | whole-model translation by `sourceOffsetM` [0.018727, 0.476089, 0.037581] m only; largest position difference after undoing it 9.31 × 10⁻¹⁰ m (float32 rounding) |
| Topology (source and derived) | 72 boundary edges, 0 non-manifold edges, Euler characteristic −4 (open rims and two wall openings kept) |
| Repair step | changed nothing: 0 triangles dropped, 0 normals rebuilt, 0 vertices removed |
| Display lift | 0 mm (`LIFT_OVERRIDE`); lifting it would open gaps at its contacts |

The build stops if extraction would change the root's positions or indices, if the repair step would touch it, or if
its position after the offset differs from the source by more than 1 × 10⁻⁶ m.

### Measured contacts (build report, source frame)

| Pair | Distance | Limit |
|---|---|---|
| Aortic root to ascending aorta | 0.00 mm | 0.5 mm |
| Aortic root to left ventricle | 0.23 mm | 0.5 mm |
| Left coronary artery to aortic root | 0.11 mm | 0.5 mm |
| Right coronary artery to aortic root | 0.14 mm | 0.5 mm |
| Left coronary artery to ascending aorta | 2.10 mm | reported only |
| Right coronary artery to ascending aorta | 2.63 mm | reported only |
| Ascending aorta to left ventricle | 12.57 mm | reported only (the root fills this gap) |

All 29 junction checks pass. The two coronary stems end next to the two openings in the root's wall, but whether
those openings are the coronary ostia has not been confirmed, and the Explorer does not say they are.

## Uncertain names in the source (decision 10)

Geometry is unchanged in every case. Names shown in the Explorer differ from the source only where listed under
"Display corrections" in the licence document.

| Source mesh | Source label | Concern | Treatment |
|---|---|---|---|
| `VH_M_aortic_valve` | aortic valve | Geometry covers the root region; cusps not resolved. | Shown as "Aortic root"; source label kept. |
| `VH_M_left_anterior_descending_artery` | Anterior descending branch of left pulmonary artery (FMA:8636) | Label names a pulmonary-artery branch; the mesh runs in the anterior interventricular groove. | Shown as "Left anterior descending artery"; source label kept. |
| `VH_M_papillary_muscle_of_heart_anterior` | Anterior papillary muscle of left ventricle (FMA:7264) | The Phase 2B.2-A.1 geometry review placed this mesh in the right ventricle. | Excluded. |
| `VH_M_papillary_muscle_of_heart_medial` | Septal papillary muscle of right ventricle (FMA:7262) | Mesh name and label do not match by naming scheme; position unreviewed. | Excluded. |
| `VH_M_papillary_muscle_of_heart_posterior` | Posterior papillary muscle of right ventricle (FMA:7261) | Source `representation_of` IRI is `fma72611`, which does not match the ontology ID. | Excluded. |
| `VH_M_papillary_muscle_of_heart_anterolateral` | Anterolateral head of lateral papillary muscle of left ventricle (FMA:7265) | Source `representation_of` IRI is `fma72655`, which does not match the ontology ID. | Excluded. |
| `VH_M_papillary_muscle_of_heart_posteromedial` | Posteromedial head of posterior papillary muscle of left ventricle (FMA:7267) | Mapping to individual muscles unreviewed. | Excluded. |
| `VH_M_interventricular_septum` | interventricular septum | Overlaps the ventricle walls. | Excluded. |
| `VH_M_left_marginal_branch` | Left marginal artery (FMA:3902) | Its parent, the circumflex, is not represented; it sits about 28 mm from the left coronary artery. | Excluded. |
| `VH_M_diagonal_branch_of_left_anterior_descending_artery` and `VH_M_diagonal_branch_of_anterior_descending_branch_of_left_coronary_artery` | Diagonal branch of anterior descending branch of left coronary artery (FMA:3860), both | Two meshes with one label. | Shown together as one structure. |

## Implementation notes

- **Structure count**: 31 → 32. The 31 earlier structure IDs are unchanged; the new ID is `aortic-root`.
- **Traceability**: every structure now carries `sourceLabels` (mesh, label, ontology ID) in the manifest, and every
  node in the model file carries `sourceLabel` and `sourceOntologyId`. The details panel shows the source label
  wherever the display name differs.
- **Pick IDs**: the GPU picking colour used one channel (`red = 8k/255`), which holds 31 IDs; ID 32 would only have
  worked through clamping. It now uses red and green (`k % 32` and `floor(k / 32)`, steps of 8), exact up to 1,023
  structures (`src/lib/explorer/engine/pickId.ts`).
- **Model file**: `heart-male.016ff701e8.glb` (SHA-256 `016ff701e8debcfb448cdc56451264d9f8737db8ff3b48f27a1fc26eb95635ad`,
  3,893,252 bytes) replaces `heart-male.90a8203eb7.glb`, which stays recoverable from Git (`git show
  2e7e065:public/models/explorer/heart-male.90a8203eb7.glb`) and is listed under `previousAssets`.
- **Reproducibility**: `build_heart_asset.py --check` rebuilds into a temporary folder and compares the model,
  manifest and report byte for byte. The Jest test runs it when `HRA_SOURCE_DIR` points at the pinned sources.
- **Exclusion text**: the valve entry now names only the mitral, tricuspid and pulmonary valves; new entries for the
  circumflex artery and epicardial fat; the papillary-muscle and septum entries state the reasons above.

## Remaining concerns

- No anatomist has reviewed the aortic-root interpretation, the LAD correction or the exclusions.
- Whether the root's wall openings are the coronary ostia is unconfirmed.
- The circumflex gap leaves the left coronary tree incomplete; the model cannot show coronary dominance.
- The source is one post-mortem donor; wall thickness and vessel calibre may differ from a living heart.
- Browser verification: one earlier run (pass 1) timed out waiting for the view to come to rest after a model click on
  the left pulmonary artery; the same click passed in every other pass. It did not recur in the next three full runs
  (9 passes). The cause is not known; the script now records the camera, selection and label state and a screenshot
  if it happens again.
- The verification script's side views were named "left" and "right" the wrong way round (the view after the first
  9 arrow presses shows the patient's right side). They are now named anterior, patient-right, posterior and
  patient-left. The Explorer's interface does not name these views.
- In CI the rebuild test is skipped (no HRA sources) and the Git-history test is skipped (shallow checkout). Both
  run locally.
