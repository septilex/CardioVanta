# Heart anatomy v3: source model shortlist

Date: 2026-12-13. Time-boxed source search (Step 1).

## Decision

**Base model: BodyParts3D v4.0 heart (CC BY 4.0).**

- It is the only freely licensed candidate found with:
  - separate leaflets and cusps;
  - papillary muscles;
  - chordae;
  - a detailed, split and named coronary tree.
- Every part carries an FMA id.
- CC BY needs attribution only, so no licence approval is required.

Z-Anatomy is not used. Its heart is the same BodyParts3D-derived geometry with a sparser coronary tree, and it is CC BY-SA, which would need approval. HRA remains the source for the v1 and v2 models and is not reused for v3.

## Renders

All three are rendered offline with [tools/heart-anatomy-v3/review/compare.html](../../tools/heart-anatomy-v3/review/compare.html). Each shows an anterior view, a long-axis cut, and the valve plane from above with the atria clipped. Pale = valve tissue, red = myocardium and arteries, violet = veins. Blood-pool "cavity" meshes are hidden.

| # | Candidate | Render |
|---|---|---|
| 1 | BodyParts3D 4.0 (isa tree, obj_99) | [screens/shortlist-1-bodyparts3d.png](screens/shortlist-1-bodyparts3d.png) |
| 2 | Z-Anatomy `CardioVascular41.fbx` | [screens/shortlist-2-z-anatomy.png](screens/shortlist-2-z-anatomy.png) (its frame differs, and nearby systemic vessels were not filtered out) |
| 3 | HRA male heart (in repo, the base of v1 and v2) | [screens/shortlist-3-hra.png](screens/shortlist-3-hra.png) |

## Must-have comparison

Key: yes = clearly present; part = present but limited; no = absent.

| Must-have | BodyParts3D | Z-Anatomy | HRA |
|---|---|---|---|
| Full exterior | yes, two atrial walls plus one combined ventricular wall mesh | yes, same source | yes |
| Four cavities with real wall thickness | yes: atrial walls are separate shells; the ventricular wall is one shell including the septum | yes, same | yes |
| Separate leaflets and cusps | yes: 3 tricuspid, 2 mitral, 3 aortic, 3 pulmonary | yes, same | no: each valve is one blob |
| Papillary muscles | part: RV anterior, posterior and septal; LV has 2 meshes (see note) | part, same | no |
| Chordae | part: modelled as fans fused to the leaflet meshes | part, same | no |
| Trabeculae, moderator band | no: the inner ventricular wall has only coarse relief | no | no |
| Septa | part: the IVS is inside the ventricular shell and the IAS is inside the atrial walls; neither is a separate part | part | part |
| Great-vessel openings | yes: aorta, pulmonary trunk and branches, SVC, IVC, 4 pulmonary veins | yes | yes |
| Coronary arteries | yes: LM, LAD with diagonals, right-anterior and septal branches, Cx, RCA with conus, marginal and posterior branches, PDA with septals | part: main trunks only | part: main trunks |
| Cardiac veins | yes: CS, GCV, AIV, LMV, PVLV, MCV, SCV, right marginal, anterior cardiac | part | yes |
| Split, named, ontology ids | yes, with FMA ids | yes, names only | yes, with HRA and UBERON ids |

Note on the LV papillary muscles: BodyParts3D labels FJ2418 as the "anterolateral head of lateral papillary muscle" and FJ2429 as the "lateral papillary muscle". Z-Anatomy names the second one "Inferior papillary muscle of left ventricle", which is the posteromedial muscle. I will check positions at integration before assigning names.

## Gaps that need modelling (not in any free candidate)

- Trabeculae carneae and the septomarginal trabecula (moderator band).
- Pectinate muscles, crista terminalis, sulcus terminalis.
- Fossa ovalis and limbus; Eustachian and Thebesian valves; tendon of Todaro.
- Supraventricular crest.
- Fibrous skeleton: trigones, conus tendon, intervalvular fibrosa.
- Conduction system.
- Pericardium.
- Epicardial fat.
- Separate epicardial and endocardial layers.
- Some named branches: SA nodal and AV nodal arteries, oblique vein of the LA, left atrial branches.

These need Blender (see REPORT). They will be marked **missing** until they are properly modelled.

## Other sources checked

| Source | Result |
|---|---|
| NIH 3D (3d.nih.gov) | Heart entries are CT or MRI patient prints (Public Domain) without leaflets or chordae. The valve-only entries are CC BY-NC, which is not allowed. |
| Sketchfab downloadables, licence `by` or `cc0` (API search, 2026-12-13) | Exterior art models only ("Realistic Human Heart" and similar). None advertises chordae or papillary muscles. Downloading needs an account token. |
| AnatomyTOOL.org | Links to Sketchfab-hosted whole-heart models; no interior anatomy listed. |
| Paid: TurboSquid "Medical Grade Adult Heart Lung Anatomy", CGTrader "3d model of heart interior anatomy" and "realistic human heart anatomy model", Zygote cardiovascular | Product pages refused automated fetches (403, 202-empty, 500), so prices and terms are not verified. CGTrader's general Royalty Free terms allow use in apps only if end users cannot download or extract the model, which is hard to guarantee for a web GLB. Not purchased, and not needed, because a free source covers most must-haves. |

## Links

- BodyParts3D licence (CC BY 4.0, updated 2025-02-27): https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html
- BodyParts3D download: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- Z-Anatomy (CC BY-SA 4.0): https://github.com/Z-Anatomy/Models-of-human-anatomy and https://github.com/LluisV/Z-Anatomy
- NIH 3D heart entry example: https://3d.nih.gov/entries/3DPX-002636
- CGTrader terms: https://www.cgtrader.com/pages/terms-and-conditions
