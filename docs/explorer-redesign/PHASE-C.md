# Phase C: best free heart geometry

Research and comparison only, 2026-12-15. The canonical GLB, the Blender production scripts, the interface, V1, V2 and Assessment Studio are unchanged. Nothing here is integrated.

Licence notes are a reading of the published terms, not legal advice.

## Recommendation

**Keep our segmented heart and reshape it, using real donor hearts as the guide.** No free model can replace it: the realistic ones are single fused surfaces with nothing to select, and the ones with separate parts are smoother than ours or come from the same source.

| Question | Answer |
|---|---|
| 1. Best exterior | **HH229** (Visible Heart Labs, University of Minnesota) for auricles, vessel roots and surface. Not for overall shape: the lab lists this heart as hypertrophic. |
| 2. Best internal anatomy | **HH229** for trabeculae and wall relief. **Ours** for separate valves, chordae and papillary muscles. |
| 3. Best coronary and venous anatomy | **Ours** for named arteries and veins. **S-20-29** (Human Organ Atlas) as the guide for natural, continuous courses. |
| 4. Best overall | **Our BodyParts3D heart as the base, HH229 as the main shape guide.** |

## Screenshots

Blender renders with the same lighting. Each heart is scaled to fit, so sizes are not comparable. The cut view of HH229 shows its front half from behind, so left and right are swapped compared with the others.

![From the front](screens/phase-c/01-front.jpg)
![From the back](screens/phase-c/02-back.jpg)
![Cut open](screens/phase-c/03-internal.jpg)
![Close-ups](screens/phase-c/04-details.jpg)
![Coronary vessels](screens/phase-c/05-coronary.jpg)

## Geometry opened in Blender

| | Ours (v3) | HH229 | Human Organ Atlas: LADAF-2021-17, S-20-29, S-20-28 | Z-Anatomy | Human Reference Atlas, male v1.3 | Healthy CT heart 12 |
|---|---|---|---|---|---|---|
| Shape and proportions | Plausible; left ventricle slightly wide | Real, but broad and thick-walled | Real; fixed and partly distorted | As ours | Simplified | **Real, healthy** |
| Atrial and ventricular surface | Smooth with relief maps | **Natural** | Natural, torn and noisy | Smooth | Very smooth | Very smooth |
| Auricles | Smooth flaps | **Real lobes** | Real folds | Smooth | Barely formed | Barely formed |
| Coronary arteries | **Named**; gaps where they pass under fat | None separate | **Real courses** on S-20-29; not separate | Fewer branches than ours | None | None |
| Cardiac veins | **Named** | Not separate | Not separate | Fewer than ours | None | None |
| Great vessels | Complete; some ends and joins poor | Real roots, cut short | Real roots, cut short | Complete, plain tubes | Openings only | Short stubs |
| Chambers | Yes, smooth walls | **Yes, real relief** | Yes, finest detail | Yes, smooth | Yes, smooth | Yes, smooth |
| Valves, chordae, papillary muscles | **All separate** | Real, fused to the wall | Real, fused | Separate | Valves and papillary muscles; no chordae | None |
| Trabeculae | Separate strands | **Real network** | Real network | None found | None | None |
| Selectable parts | **99** | 0 (cut into 4 blocks) | 0 | 42 pieces loaded | 14 | 24 regions, not all anatomical |
| Triangles | 792k in the GLB | 1.06M | 1.89M / 300k / 300k | 308k | 164k | 311k |
| Mesh quality | 78 of 103 working parts closed | No holes; needs light repair | Many holes and loose fragments | Mostly open surfaces | 9 of 14 closed | No holes |

Notes:

- **HH229** is one donor heart, published as five sets of blocks cut along different planes. The blocks fit back into a whole heart in millimetres. Identification text is embossed on the outside, and the cut faces have evenly sized round holes that look like sockets for joining the printed blocks. Neither is anatomy; both must be removed.
- **Proportions.** Left ventricle width divided by length: ours 0.77, Z-Anatomy 0.80, healthy CT heart 0.71, Reference Atlas 0.64. Ours should be slimmed slightly. This compares single hearts, not a population average. The dream image is taller and more pointed than any of these, so matching it exactly would not be anatomical.
- **Human Organ Atlas donors.** S-20-28 was 84 and S-20-29 was 80; both died with COVID-19, and S-20-29 had acute right heart failure. I found no health record for LADAF-2021-17. I inspected simplified surfaces made by the Heart Explorer project, not the original scans, which are far more detailed.
- **Z-Anatomy** states that its model derives from BodyParts3D, our existing source. It adds no heart detail we lack.

Also opened and not useful: Voxel-Man Visible Human (CC BY 4.0, 1 mm steps, no valves or coronaries), an atrial model and a left atrium from Zenodo (CC BY 4.0, smooth), and ImageCAS-X coronaries (licence problem, below).

## Found but not inspected

Their geometry was not opened, so they are leads, not recommendations. Sketchfab requires a signed-in account to download.

| Model | Licence shown | Why it matters |
|---|---|---|
| [HH229 Valves Vessels](https://sketchfab.com/3d-models/df4a149755444023aeb63629b76fd546) | CC BY 4.0 | Preview shows valves, chordae, coronary arteries and veins in separate colours. **Most valuable file to obtain.** |
| [Heart0191](https://sketchfab.com/3d-models/7b21cc55145e4e55ab3f6944941303b1) | CC BY 4.0 | Titled a healthy tissue model; possible better guide for overall shape |
| [Heart 0235](https://sketchfab.com/3d-models/b347198a3f744efe8c1c9e28ffd79d4c) | CC BY 4.0 | Donor with no history of heart conditions |
| [Tricuspid valve, heart 0536](https://sketchfab.com/3d-models/0642eefa765741f2af7ff9bbedac9c60) | CC BY 4.0 | Real valve detail |
| [NIH 3D heart 3DPX-022787](https://3d.nih.gov/entries/3DPX-022787) | Public Domain | The file server refused the download |
| [University of Dundee hearts](https://sketchfab.com/3d-models/a3f0ea2030214a6bbaa97e7357eebd58) | CC BY-NC-SA 4.0 | Sculpted, with coronaries and veins; licence rules it out |
| [CU Anschutz donor hearts](https://sketchfab.com/3d-models/966a2b20ded2402ab5fa49e685582d7e) | CC BY-NC-SA 4.0 | Also states educational use only |
| ["Human Heart" by Rudy27](https://sketchfab.com/3d-models/2edbedffae6b49ee97f919a8528329ba) | CC BY 4.0 | Closest preview to the dream image, but gives no origin. **Do not use** unless its author can show where it came from. |

## Licences

| Source | Licence | Modify | Combine with ours | Public Vercel site | Commercial later | Conditions |
|---|---|---|---|---|---|---|
| [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) (current base) | CC BY 4.0 | Yes | Yes | Yes | Yes | Credit |
| [Visible Heart Labs on Sketchfab](https://sketchfab.com/VisibleHeartLabs), CC BY items only | CC BY 4.0 | Yes | Yes | Yes | Yes | Credit. Most of the lab's models are **NonCommercial**: check each one. |
| [HH229 files on the lab's website](https://www.vhlab.umn.edu/atlas/echocardiography-tutorial/exam-views-models.shtml) | No CC licence shown; page offers them for printing, and the atlas allows "educational purposes" for its images and videos | Unclear | Unclear | Unclear | Unclear | **Inspection only.** Ship work based on the CC BY Sketchfab copies. |
| [Human Organ Atlas](https://human-organ-atlas.esrf.fr/): [LADAF-2021-17](https://doi.org/10.15151/ESRF-DC-1634390196), [S-20-29](https://doi.org/10.15151/ESRF-DC-1773964017), [S-20-28](https://doi.org/10.15151/ESRF-DC-1966163810) | CC BY 4.0 ([project paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC12324500/)) | Yes | Yes | Yes | Yes | Cite each dataset DOI; credit [Heart Explorer](https://github.com/o-zhu/human-heart-scan-explorer) if its surfaces are used |
| [Healthy CT hearts](https://zenodo.org/records/4590294) | CC BY 4.0 | Yes | Yes | Yes | Yes | Credit |
| [Human Reference Atlas](https://cdn.humanatlas.io/digital-objects/ref-organ/heart-male/v1.3/assets/3d-vh-m-heart.glb) | CC BY 4.0 | Yes | Yes | Yes | Yes | Credit |
| [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) | [CC BY-SA 4.0; NonCommercial for material shared from 2027](https://docs.google.com/document/d/1peWW_7IiVgTTAwcI_auv38YSJ6qGWRuTMxzzhkRpXIk/) | Yes | Only if our combined heart becomes CC BY-SA | Yes | Yes, under ShareAlike | Its authors also say an app that includes the model must share the app's code |
| [ImageCAS-X coronaries](https://zenodo.org/records/23894668) | Labelled CC BY 4.0, but made from [ImageCAS scans](https://www.kaggle.com/datasets/xiaoweixumedicalai/imagecas) marked **CC BY-NC 4.0** | Conflict | **No** | **No** | **No** | Avoid unless the owners clarify |
| Anatomy Atelier | No licence file; creator's permission, as recorded in [SOURCES.md](../heart-anatomy-v3/SOURCES.md) | Surface maps only | As now | As now | Confirm with the creator | Keep the current credit; notify the creator on publication |
| Innerbody | All rights reserved | No | No | No | No | Factual reference only |

- **Attribution (BY):** name the creator, link the source and licence, and say what we changed. Our existing credits area can hold this.
- **ShareAlike (SA):** a heart that includes SA geometry must be released under the same licence. One small part is enough to trigger this.
- **NonCommercial (NC):** a free, public site can still count as commercial, for example if it promotes a product or business. NC would also block selling CardioVanta later. Avoid it.

## What can be combined with our heart

All CC BY sources above can be combined, with credit. Donor geometry should be used to **reshape our existing parts**, not added as another heart.

| Our part | Guide |
|---|---|
| Right atrium, both auricles, atrial surface | HH229, checked against LADAF-2021-17 |
| Ventricle inner walls, trabeculae, papillary muscle bases | HH229 |
| Roots of the aorta, pulmonary trunk and venae cavae | HH229 |
| Coronary courses | S-20-29, keeping our named branches |
| Left ventricle proportions | Healthy CT hearts |

## What must still be built

- Continuous coronary arteries and veins that join, taper and pass under fat.
- Fat that follows the grooves with thin, irregular edges. No source has separate fat.
- Clean great-vessel ends, hollow openings, and the aortic and brachiocephalic joins.
- Fossa ovalis, pectinate muscles, crista terminalis, chordae joins and valve thickness as separate parts.
- The conduction system, which remains schematic.
- Matching edges between neighbouring parts, so cuts stay clean.

## Phase D plan

Improve the existing heart in the existing Blender project. Keep all 99 structure names, the coordinate frame and one canonical GLB.

1. **Outside.** Align HH229 to our heart. Reshape the atria, auricles, vessel roots and ventricle surface towards it, and slim the left ventricle slightly using the healthy CT hearts.
2. **Vessels and fat.** Join the coronary tree along natural courses, then rebuild the fat around it.
3. **Inside.** Transfer the trabecular relief to our ventricle walls, then refit the valves, chordae and papillary muscles.

Each step ends with before and after captures, checks that all 99 parts still select, isolate and cut correctly, a file-size and speed check, and your approval before the next.

**Needed first:** the CC BY Sketchfab copies of HH229 Valves Vessels, [HH229 Long Axis](https://sketchfab.com/3d-models/41f9608657fb4513a95b4f7b9261caa6), Heart0191 and Heart 0235. The owner must download them while signed in to Sketchfab. If Long Axis does not match the inspected HH229 geometry, the plan should be reviewed before work starts.

## Method and limits

- Downloads and inspection scripts are in `C:\Users\praji\CardioVanta-phase-c-inspect`, outside the repository. The folder can be deleted after Phase D.
- Blender 5.2.5, with scripts embedded in downloaded files disabled. Our heart was viewed from a copy of the working Blender file, with the pericardium and cavity helpers hidden.
- Sketchfab was searched through its public listing, so unlisted or poorly tagged models may be missing. The NIH Heart Library's individual models could not be listed.
- The judgements of anatomical quality are visual. A clinician or anatomist has not reviewed them.

## Image credits

BodyParts3D, © The Database Center for Life Science, CC BY 4.0. HH229: Visible Heart Laboratories, University of Minnesota (rendered from the lab's website files for this internal comparison; confirm terms before publishing these pictures). LADAF-2021-17 and S-20-29: Human Organ Atlas Collaboration / ESRF, CC BY 4.0, surfaces by Heart Explorer (Oliver Zhu). Z-Anatomy, CC BY-SA 4.0; its renders here remain under that licence. Human Reference Atlas male heart: Kristen Browne / HuBMAP, CC BY 4.0. Healthy CT heart 12: Zenodo record 4590294, CC BY 4.0. All were recoloured, cut or cropped for comparison.
