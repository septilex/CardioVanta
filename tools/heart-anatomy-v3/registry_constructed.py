"""Constructed structures of heart anatomy v3: modelled in Blender (blender/build_constructed.py) from cited references.

id: {layer, category, tissue, name, refs: [keys of references.json 'sources'], basis, note}
refs lists only pages that describe or name the structure; an empty list means no reference was found and the panel
shows "Description pending". Only structures that were actually built appear in the manifest; anything not built is
reported as missing in docs/heart-anatomy-v3/CHECKLIST.md.
"""

B = "Blender: "
SCHEMATIC = "Schematic placement from references; not traced from imaging."

CONSTRUCTED = {
    # layer 1
    "epicardial-fat": dict(layer=1, category="fat", tissue="fat", name="Epicardial fat (coronary and interventricular grooves)", refs=["openstax191"],
                           basis=B + "smooth union of spheres (3.4 mm radius in the coronary sulcus, 2.6 mm in the interventricular sulci) centred 1 mm under the epicardium beneath the sourced coronary vessels, so the vessels lie half embedded", note="Fat outside the grooves (apex, acute margin) is not modelled."),
    # layer 2
    "ligamentum-arteriosum": dict(layer=2, category="fibrous", tissue="fibrous", name="Ligamentum arteriosum", refs=["openstax191"],
                                  basis=B + "fibrous cord (1.4–1.8 mm radius) from the top of the pulmonary bifurcation to the concavity of the aortic arch, both ends buried in the vessel walls", note=""),
    # layer 5
    "crista-terminalis": dict(layer=5, category="internal", tissue="endocardium", name="Crista terminalis", refs=["vhl-crista-terminalis"],
                              basis=B + "muscular ridge (up to 2.6 mm radius, 1 mm buried in the wall) along the lateral right atrial wall from the anterior rim of the SVC orifice to the anterior rim of the IVC orifice", note=""),
    "ra-pectinate-muscles": dict(layer=5, category="internal", tissue="endocardium", name="Pectinate muscles (right atrium and appendage)", refs=["openstax191", "vhl-crista-terminalis", "vhl-right-atrial-appendage"],
                                 basis=B + "eleven parallel ridges (0.7–1.1 mm radius) running from the crista terminalis toward the tricuspid annulus, stopping short of it (smooth vestibule), plus bundles from the upper crista into the appendage", note=""),
    "fossa-ovalis": dict(layer=5, category="septum", tissue="fibrous", name="Fossa ovalis (floor)", refs=["openstax191", "vhl-fossa-ovalis"],
                         basis=B + "thin pale patch (6.5 mm radius) on the right atrial face of the sourced interatrial septum, between the septal centre and the IVC orifice", note="Shown as a paler floor framed by the limbus; the septum itself is not thinned."),
    "limbus-fossae-ovalis": dict(layer=5, category="internal", tissue="endocardium", name="Limbus of the fossa ovalis", refs=[],
                                 basis=B + "C-shaped muscular rim (up to 2 mm radius) 8.5 mm around the fossa centre, open toward the IVC orifice", note=""),
    "eustachian-valve": dict(layer=5, category="valve", tissue="valve", name="Eustachian valve (valve of the IVC)", refs=[],
                             basis=B + "crescentic fold (up to 7 mm high) on the anterior half of the IVC orifice rim, rising into the right atrium", note=""),
    "thebesian-valve": dict(layer=5, category="valve", tissue="valve", name="Thebesian valve (valve of the coronary sinus)", refs=["vhl-cs-ostium"],
                            basis=B + "small crescentic fold (up to 3.5 mm high) on the half of the coronary sinus orifice rim that faces the IVC", note=""),
    "tendon-of-todaro": dict(layer=5, category="fibrous", tissue="fibrous", name="Tendon of Todaro", refs=[],
                             basis=B + "fibrous cord (0.55 mm radius) under the right atrial septal endocardium from the septal end of the Eustachian valve to the central fibrous body", note="With the coronary sinus orifice and the septal tricuspid leaflet attachment it bounds the triangle of Koch (a region, not a separate part)."),
    "intervenous-tubercle": dict(layer=5, category="internal", tissue="endocardium", name="Intervenous tubercle", refs=[],
                                 basis=B + "low ridge (up to 2.4 mm radius) on the posterior right atrial wall midway between the SVC and IVC orifices", note=""),
    # layer 6
    "moderator-band": dict(layer=6, category="internal", tissue="endocardium", name="Moderator band (septomarginal trabecula)", refs=["openstax191", "vhl-moderator-band"],
                           basis=B + "muscular band (1.8 mm radius mid-span, 2.7 mm at the ends) from the septal band, 55 % of the way from the tricuspid valve to the RV apex, across the cavity to the base of the sourced anterior papillary muscle", note=""),
    "septal-band": dict(layer=6, category="internal", tissue="endocardium", name="Septal band (septomarginal trabecula, septal part)", refs=[],
                        basis=B + "ridge (up to 3.2 mm radius) on the right ventricular septal surface from 12 mm below the pulmonary valve to the moderator band, with anterior and posterior limbs at its upper end", note=""),
    "supraventricular-crest": dict(layer=6, category="internal", tissue="endocardium", name="Supraventricular crest", refs=["vhl-rvot"],
                                   basis=B + "muscular ridge (up to 3.5 mm radius) over the RV roof between the tricuspid and pulmonary annuli, from the top of the septal band to the free wall; separates the inflow from the outflow (infundibulum)", note=""),
    "rv-trabeculae": dict(layer=6, category="internal", tissue="endocardium", name="Trabeculae carneae (right ventricle, coarse)", refs=["openstax191"],
                          basis=B + "network of ridges (0.9–1.3 mm radius, 6.5 mm spacing) on the apical 60 % of the RV endocardium, leaving the outflow tract smooth", note=""),
    # layer 7
    "la-pectinate-muscles": dict(layer=7, category="internal", tissue="endocardium", name="Pectinate muscles (left atrial appendage)", refs=["vhl-laa"],
                                 basis=B + "fine ridge network (0.5–0.75 mm radius) within 16 mm of the appendage tip; the rest of the left atrial wall stays smooth", note=""),
    "foramen-ovale-valve": dict(layer=7, category="septum", tissue="fibrous", name="Valve of the foramen ovale (septum primum, left atrial side)", refs=[],
                                basis=B + "thin pale patch (7 mm radius) on the left atrial face of the interatrial septum opposite the fossa ovalis", note=""),
    # layer 8
    "lv-trabeculae": dict(layer=8, category="internal", tissue="endocardium", name="Trabeculae carneae (left ventricle, fine)", refs=["openstax191"],
                          basis=B + "network of fine ridges (0.6–0.85 mm radius, 4.8 mm spacing) on the apical part of the LV; the upper (basal) septum is left smooth", note=""),
    # layer 9
    "aortic-nodules": dict(layer=9, category="valve", tissue="valve", name="Nodules of the aortic cusps", refs=[],
                           basis=B + "1.1 mm thickening at the middle of each sourced aortic cusp's free edge (the free-edge point nearest the valve axis)", note=""),
    "pulmonary-nodules": dict(layer=9, category="valve", tissue="valve", name="Nodules of the pulmonary cusps", refs=[],
                              basis=B + "1.1 mm thickening at the middle of each sourced pulmonary cusp's free edge", note=""),
    # layer 10
    "mitral-annulus": dict(layer=10, category="fibrous", tissue="fibrous", name="Mitral annulus", refs=["openstax191"],
                           basis=B + "fibrous ring (1.2 mm radius) through the outermost basal points of the sourced mitral leaflets", note=""),
    "tricuspid-annulus": dict(layer=10, category="fibrous", tissue="fibrous", name="Tricuspid annulus", refs=["openstax191"],
                              basis=B + "fibrous ring (1.1 mm radius) through the outermost basal points of the sourced tricuspid leaflets", note=""),
    "aortic-annulus": dict(layer=10, category="fibrous", tissue="fibrous", name="Aortic annulus (basal ring)", refs=["openstax191"],
                           basis=B + "ring (1.1 mm radius) through the lowest points of the sourced aortic cusps", note="A basal ring only; the crown-shaped cusp attachments are not modelled."),
    "pulmonary-annulus": dict(layer=10, category="fibrous", tissue="fibrous", name="Pulmonary annulus (basal ring)", refs=["openstax191"],
                              basis=B + "ring (1.0 mm radius) through the lowest points of the sourced pulmonary cusps", note="A basal ring only."),
    "right-fibrous-trigone": dict(layer=10, category="fibrous", tissue="fibrous", name="Right fibrous trigone (central fibrous body)", refs=["openstax191"],
                                  basis=B + "fibrous mass (4 mm radius) where the mitral, tricuspid and aortic annuli meet", note=""),
    "left-fibrous-trigone": dict(layer=10, category="fibrous", tissue="fibrous", name="Left fibrous trigone", refs=["openstax191"],
                                 basis=B + "fibrous mass (3 mm radius) at the left end of the aortic–mitral continuity", note=""),
    "intervalvular-fibrosa": dict(layer=10, category="fibrous", tissue="fibrous", name="Intervalvular fibrosa (aortic–mitral curtain)", refs=[],
                                  basis=B + "fibrous sheet between the mitral annulus and the aortic annulus where they lie within 9 mm of each other", note="Short in this model: the sourced annuli are close over only a short arc."),
    "conus-tendon": dict(layer=10, category="fibrous", tissue="fibrous", name="Conus tendon (tendon of the infundibulum)", refs=[],
                         basis=B + "fibrous band (1 mm radius) between the nearest points of the pulmonary and aortic annuli", note=""),
    "membranous-septum": dict(layer=10, category="septum", tissue="fibrous", name="Membranous interventricular septum", refs=[],
                              basis=B + "fibrous patch (5 mm radius) on the left ventricular face of the top of the sourced septum, 5 mm below the aortic annulus point nearest the tricuspid annulus", note="Laid on the sourced septum; the muscle there is not removed."),
    # layer 11 (conduction: schematic)
    "sa-node": dict(layer=11, category="conduction", tissue="conduction", name="Sinoatrial node (schematic)", refs=["openstax192"],
                    basis=B + "spindle (1.6 mm radius) under the epicardium at the junction of the SVC and the right atrium, over the top of the crista terminalis", note=SCHEMATIC),
    "internodal-pathways": dict(layer=11, category="conduction", tissue="conduction", name="Internodal pathways (schematic)", refs=["openstax192"],
                                basis=B + "three tracts (anterior, middle, posterior; 0.55 mm radius) on the right atrial endocardium from the SA node to the AV node", note=SCHEMATIC),
    "av-node": dict(layer=11, category="conduction", tissue="conduction", name="Atrioventricular node (schematic)", refs=["openstax192"],
                    basis=B + "small spindle at the apex of the triangle of Koch, next to the central fibrous body", note=SCHEMATIC),
    "bundle-of-his": dict(layer=11, category="conduction", tissue="conduction", name="Bundle of His (schematic)", refs=["openstax192"],
                          basis=B + "tract (0.9 mm radius) from the AV node through the central fibrous body to the crest of the septum below the membranous septum", note=SCHEMATIC),
    "left-bundle-branch": dict(layer=11, category="conduction", tissue="conduction", name="Left bundle branch (schematic)", refs=["openstax192"],
                               basis=B + "fan of three tracts down the LV septal surface toward both papillary muscles and the apex", note=SCHEMATIC),
    "right-bundle-branch": dict(layer=11, category="conduction", tissue="conduction", name="Right bundle branch (schematic)", refs=["openstax192"],
                                basis=B + "tract down the RV septal surface to the moderator band, then within it to the anterior papillary muscle", note=SCHEMATIC),
    "purkinje-fibres": dict(layer=11, category="conduction", tissue="conduction", name="Purkinje fibres (schematic)", refs=["openstax192"],
                            basis=B + "sparse subendocardial network (0.32 mm radius) over the apical halves of both ventricles", note=SCHEMATIC),
    # layer 12
    "fibrous-pericardium": dict(layer=12, category="pericardium", tissue="pericardium", name="Fibrous pericardium (opened anteriorly)", refs=["openstax191"],
                                basis=B + "1 mm shell about 8 mm outside the heart and the roots of the great vessels; the anterior part is removed to open the sac", note="Reflections onto the great vessels are simplified; the transverse and oblique sinuses are not modelled."),
    "parietal-serous-pericardium": dict(layer=12, category="pericardium", tissue="serous", name="Serous pericardium, parietal layer (opened anteriorly)", refs=["openstax191"],
                                        basis=B + "0.4 mm shell lining the fibrous pericardium; the visceral layer is the epicardium (the heart's outer surface)", note="Reflections onto the great vessels are simplified."),
}
