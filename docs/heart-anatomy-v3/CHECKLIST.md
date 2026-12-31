# Heart anatomy v3: structure checklist

Present: **yes** (built and visible), **partial** (present with a stated shortfall), **no** (not modelled).
Sourced = BodyParts3D v4.0 geometry (CC BY 4.0), "derived" when it was split, hollowed or opened. Constructed = modelled
in Blender (`build_constructed.py`, `build_interior.py` and `build_refine.py` in `tools/heart-anatomy-v3/blender/`) from landmarks measured on the sourced geometry,
following the cited description. Screenshots are in [screens/](screens/).

References: **OS1** = [OpenStax A&P 2e, 19.1 Heart Anatomy](https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy);
**OS2** = [OpenStax A&P 2e, 19.2 Cardiac Muscle and Electrical Activity](https://openstax.org/books/anatomy-and-physiology-2e/pages/19-2-cardiac-muscle-and-electrical-activity);
**VHL/…** = [Atlas of Human Cardiac Anatomy, Visible Heart Lab, University of Minnesota](https://www.vhlab.umn.edu/atlas/) page;
**BP3D** = [BodyParts3D v4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html). "—" = no reference found on 13 December 2026. The panel texts have had their own sources since 31 December 2026 ([SOURCES.md](SOURCES.md)).

| # | Structure | Present | Sourced / Constructed | Reference | Screenshot |
|---|---|---|---|---|---|
| 1 | Exterior form (four chambers, auricles) | yes | Sourced | BP3D; OS1 | v3-anterior, v3-posterior |
| 1 | Apex, base, coronary sulcus, anterior and posterior interventricular sulci | yes | Sourced (form) | OS1 | v3-anterior, v3-posterior |
| 1 | Epicardial fat | yes (D2: AV and interventricular grooves, coronary origins, acute margin, light at the apex; none on the open RV surface or underside) | Constructed | OS1; fat references in PHASE-D2.md | v3-anterior, v3-posterior |
| 2 | Ascending aorta, arch, brachiocephalic trunk, left common carotid, left subclavian, descending aorta | yes (hollow, opened) | Sourced, derived (hollowed; descending aorta trimmed) | OS1 | layer2-great-vessels-superior |
| 2 | Pulmonary trunk, right and left pulmonary arteries | yes (hollow, opened) | Sourced, derived (hollowed) | OS1 | layer2-great-vessels-superior |
| 2 | Superior and inferior venae cavae | yes (hollow, open into the RA) | Sourced, derived (hollowed; IVC trimmed) | OS1 | layer2-great-vessels-superior, v3-posterior |
| 2 | Four pulmonary veins | yes (hollow, open into the LA) | Sourced, derived (hollowed) | VHL/pulmonary-vein-ostia | v3-posterior |
| 2 | Sinuses of Valsalva | partial (as shaped in the source root; not a separate part) | Sourced | — | v3-valve-plane |
| 2 | Sinotubular junction | partial (as shaped in the source; not a separate part) | Sourced | — | layer2-great-vessels-superior |
| 2 | Ligamentum arteriosum | yes | Constructed | OS1 | layer2-great-vessels-superior |
| 3 | Left main, LAD, diagonals, septal perforators, conus branches, circumflex and obtuse marginals, RCA, acute marginal, PDA, posterolateral branches | yes (D2: continuous tapered trees from the two coronary openings) | Sourced (BodyParts3D centrelines), rebuilt | VHL coronary arterial page | v3-anterior, v3-posterior |
| 3 | Variants marked | partial (right dominant, PDA from the RCA; recorded as `coronaryDominance` in the manifest, not shown in the panel) | Sourced | Wikipedia, Coronary circulation | v3-posterior |
| 3 | SA nodal and AV nodal arteries | yes (D2: from the RCA; reach the SA and AV nodes) | Constructed | VHL coronary arterial page; Wikipedia, Coronary circulation | phase-d2 sheets |
| 4 | Coronary sinus, great, middle and small cardiac veins, anterior interventricular, left marginal, posterior LV, right marginal, anterior cardiac veins | yes (coronary sinus hollow, opens into the RA) | Sourced | OS1 (coronary sinus) | v3-posterior, v3-open-ra |
| 4 | Oblique vein of the left atrium | yes (D2: into the start of the coronary sinus) | Constructed | VHL coronary venous page; Anderson 2025 | phase-d2 sheets |
| 4 | Smallest cardiac (Thebesian) veins | no | — | — | — |
| 5 | Sinus venarum | partial (smooth posterior wall present; not a separate part) | Sourced | — | v3-open-ra |
| 5 | Pectinate muscles | yes | Constructed | OS1; VHL/crista-terminalis | v3-open-ra |
| 5 | Crista terminalis | yes | Constructed | VHL/crista-terminalis | v3-open-ra |
| 5 | Right auricle (appendage) | partial (part of the sourced RA wall; pectinates built into it) | Sourced | VHL/right-atrial-appendage | v3-anterior |
| 5 | SVC, IVC and coronary sinus openings | yes | Sourced, derived (orifices cut) | VHL/inferior-vena-cava-ostium; VHL/coronary-sinus-ostium | v3-open-ra |
| 5 | Eustachian valve | yes | Constructed | — | v3-open-ra |
| 5 | Thebesian valve | yes | Constructed | VHL/coronary-sinus-ostium | v3-open-ra |
| 5 | Fossa ovalis | yes (1.5 mm hollow with a thin pale floor) | Constructed | OS1; VHL/fossa-ovalis | slice2/internal-right-atrium-septum |
| 5 | Limbus of the fossa ovalis | yes | Constructed | — | slice2/internal-right-atrium-septum |
| 5 | Intervenous tubercle | yes | Constructed | — | v3-open-ra |
| 5 | Tendon of Todaro | yes | Constructed | — (the VHL triangle-of-Koch page returned 404) | v3-open-ra |
| 5 | Triangle of Koch | partial (a region bounded by built parts; no mesh of its own) | — | — | v3-open-ra |
| 5 | Tricuspid annulus | yes | Constructed | OS1 | v3-valve-plane, v3-skeleton |
| 6 | Inflow and outflow tracts, infundibulum | partial (regions divided by the supraventricular crest; not separate parts) | Sourced | VHL/rvot-right-ventricle-outflow-tract | v3-open-rv |
| 6 | Supraventricular crest | yes | Constructed | VHL/rvot-right-ventricle-outflow-tract | v3-open-rv |
| 6 | Septal band | yes | Constructed | — | v3-open-rv |
| 6 | Moderator band | yes | Constructed | OS1; VHL/moderator-band | v3-inspect-moderator-band |
| 6 | Coarse trabeculae | yes (77 bundles, 24 free bridges) | Constructed | OS1 | slice2/internal-right-ventricle-trabeculae |
| 6 | Anterior, posterior and septal papillary muscles | yes | Sourced | VHL/papillary-muscles (RV) | v3-open-rv |
| 6 | Chordae tendineae | yes (57 strands; those rising straight from the septum are not modelled) | Constructed along the source's courses | OS1; VHL | slice2/internal-right-ventricle-chordae |
| 6 | Tricuspid anterior, posterior and septal leaflets | yes | Sourced | OS1 | v3-open-rv, v3-valve-plane |
| 6 | Tricuspid commissures | partial (gaps between the sourced leaflets; not labelled) | Sourced | — | v3-valve-plane |
| 7 | Smooth atrial wall | yes | Sourced | — | v3-open-la |
| 7 | Four pulmonary vein openings | yes | Sourced, derived (orifices cut) | VHL/pulmonary-vein-ostia | v3-open-la |
| 7 | Left atrial appendage | partial (part of the sourced LA wall) | Sourced | VHL/left-atrial-appendage | v3-anterior |
| 7 | Pectinate muscles of the appendage | yes | Constructed | VHL/left-atrial-appendage | v3-open-la |
| 7 | Septum primum (valve of the foramen ovale), LA side | yes | Constructed | — | v3-open-la |
| 7 | Mitral annulus | yes | Constructed | OS1 | v3-valve-plane, v3-skeleton |
| 8 | Inflow and outflow tracts | partial (regions; not separate parts) | Sourced | — | v3-open-lv |
| 8 | Fine trabeculae with a smooth upper septum | yes (90 bundles, 20 free bridges) | Constructed | OS1 | slice2/internal-left-ventricle-trabeculae |
| 8 | Anterolateral and posteromedial papillary muscles | yes (named from measured position: angle from the septum around the LV axis; part a = posteromedial, part b = anterolateral; the FMA label of part a conflicts, see FIXES.md) | Sourced | VHL/papillary-muscles (LV) | fix/after-inspect-posteromedial-papillary |
| 8 | Chordae tendineae | yes (39 strands; primary, secondary and tertiary not told apart) | Constructed along the source's courses | OS1; VHL | slice2/internal-left-ventricle-chordae |
| 8 | Mitral anterior and posterior leaflets | yes | Sourced | VHL/mitral-valve | v3-inspect-anterior-mitral-leaflet |
| 8 | Scallops A1–A3, P1–P3 | no (leaflets not segmented) | — | — | — |
| 8 | Mitral commissures | partial (gaps between the sourced leaflets; not labelled) | Sourced | — | v3-valve-plane |
| 8 | Aortic–mitral continuity | partial (intervalvular fibrosa built over the short arc where the annuli are within 9 mm) | Constructed | — | v3-skeleton |
| 8 | LV wall thicker than RV | yes (median free wall 9.0 mm vs 3.4 mm, measured) | Sourced | — | v3-short-axis |
| 9 | Aortic right, left and non-coronary cusps | yes (named by nearest coronary ostium) | Sourced | VHL/aortic-valve | v3-inspect-aortic-ncc |
| 9 | Pulmonary right, left and anterior cusps | yes | Sourced | OS1 | v3-valve-plane |
| 9 | Nodules (Arantius) | yes | Constructed | — | v3-valve-plane |
| 9 | Lunules; interleaflet triangles | no | — | — | — |
| 9 | Coronary ostia | yes (opened through the aortic wall) | Sourced, derived | — | v3-valve-plane |
| 10 | Interatrial septum | yes (one closed plate) | Sourced, derived (rebuilt between the source's two faces) | OS1; VHL/interatrial-septum | slice2/internal-right-atrium-septum |
| 10 | Interventricular septum, muscular | yes | Sourced, derived (split from the ventricular wall) | OS1; VHL/interventricular-septum | v3-four-chamber, v3-short-axis |
| 10 | Membranous septum | partial (fibrous patch laid on the sourced muscular septum) | Constructed | — | v3-skeleton |
| 10 | Mitral and tricuspid annuli | yes | Constructed | OS1 | v3-skeleton |
| 10 | Aortic and pulmonary annuli | yes (crown-shaped, along the cusp attachments) | Constructed | OS1 | slice2/internal-right-ventricle-outflow |
| 10 | Right fibrous trigone (central fibrous body), left fibrous trigone | yes | Constructed | OS1 | v3-skeleton |
| 10 | Conus tendon | yes | Constructed | — | v3-skeleton |
| 10 | Intervalvular fibrosa | partial (short) | Constructed | — | v3-skeleton |
| 11 | Epicardium, myocardium, endocardium as layers on cut faces | no (one colour per tissue on cut faces; the endocardial surface is tinted) | — | OS1 | v3-four-chamber |
| 11 | SA node, internodal pathways, AV node, bundle of His, left and right bundle branches, Purkinje fibres | yes (schematic placement from references; toggle, hidden by default) | Constructed | OS2 | v3-conduction |
| 12 | Fibrous pericardium | yes (simplified reflections; opened anteriorly; toggle, hidden by default) | Constructed | OS1 | v3-pericardium |
| 12 | Serous pericardium, parietal layer | yes | Constructed | OS1 | v3-pericardium |
| 12 | Serous pericardium, visceral layer (epicardium) | partial (the heart's outer surface; no separate part) | Sourced | OS1 | v3-anterior |
| 12 | Transverse and oblique sinuses | no | — | — | — |
