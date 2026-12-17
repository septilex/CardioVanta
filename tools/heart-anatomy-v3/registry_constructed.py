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
    "epicardial-fat": dict(layer=1, category="fat", tissue="fat", name="Epicardial fat (coronary and interventricular grooves)", refs=["openstax191", "iacobellis-2022", "leo-2019"],
                           basis=B + "fills the atrioventricular and interventricular grooves and lies thinly along the acute margin, at the apex and round the coronary origins, about 1 to 2 mm above the filled groove, thinning out into the muscle; small rounded lobules are modelled, and every vessel keeps its upper side free", note="A moderate amount. Real hearts often carry more, also on the free wall of the right ventricle, which is left bare here."),
    # layer 2
    "ligamentum-arteriosum": dict(layer=2, category="fibrous", tissue="fibrous", name="Ligamentum arteriosum", refs=["openstax191"],
                                  basis=B + "short fibrous cord (about 1.2 mm radius, wider at its ends) from the top of the left pulmonary artery, just past its origin, to the underside of the aortic arch, both ends buried in the vessel walls", note=""),
    # layers 3 and 4: named vessels the source does not contain
    "sinoatrial-nodal-artery": dict(layer=3, category="coronary-artery", tissue="coronaryArtery", name="Sinoatrial nodal artery", refs=["vhl-coronary-arteries"],
                                    basis=B + "thin branch of the first part of the right coronary artery, its origin in most people, drawn over the front of the right atrium under the auricle to the sinoatrial node", note=SCHEMATIC),
    "atrioventricular-nodal-artery": dict(layer=3, category="coronary-artery", tissue="coronaryArtery", name="Atrioventricular nodal artery", refs=["vhl-coronary-arteries"],
                                          basis=B + "thin branch of the right coronary artery at the crux, drawn forward into the septum to the atrioventricular node", note=SCHEMATIC),
    "oblique-vein-of-left-atrium": dict(layer=4, category="cardiac-vein", tissue="cardiacVein", name="Oblique vein of the left atrium (vein of Marshall)", refs=["vhl-coronary-veins", "anderson-cs-2025"],
                                        basis=B + "thin vein drawn down the back of the left atrium to the start of the coronary sinus, where the great cardiac vein ends", note=SCHEMATIC),
    # layer 5
    "crista-terminalis": dict(layer=5, category="internal", tissue="endocardium", name="Crista terminalis", refs=["vhl-crista-terminalis"],
                              basis=B + "muscular ridge (up to 2.7 mm radius on a broad base sunk into the wall) along the lateral right atrial wall from the anterior rim of the SVC orifice to the anterior rim of the IVC orifice", note=""),
    "ra-pectinate-muscles": dict(layer=5, category="internal", tissue="endocardium", name="Pectinate muscles (right atrium and appendage)", refs=["openstax191", "vhl-crista-terminalis", "vhl-right-atrial-appendage"],
                                 basis=B + "38 bundles (0.6–1.15 mm radius) traced over the right atrial lining from the crista terminalis toward the tricuspid annulus and the appendage, fusing where they meet; none within 8 mm of the annulus (smooth vestibule) or behind the crista", note=""),
    "fossa-ovalis": dict(layer=5, category="septum", tissue="fibrous", name="Fossa ovalis (floor)", refs=["openstax191", "vhl-fossa-ovalis"],
                         basis=B + "thin pale floor of a hollow about 12 mm across on the right atrial face of the interatrial septum; the hollow leaves a septal floor of about 1.5 mm", note="It was moved 15 mm along the septum from its first placement so that the whole rim lies on the septum; it now lies 12 mm from the AV node and 15 mm from the tricuspid annulus. Size, depth and floor thickness are constructed, not measured."),
    "limbus-fossae-ovalis": dict(layer=5, category="internal", tissue="endocardium", name="Limbus of the fossa ovalis", refs=[],
                                 basis=B + "C-shaped rim raised about 1.3 mm from the septal plate itself around the fossa, open toward the IVC orifice", note=""),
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
                           basis=B + "four fused muscle strands with an oval section, from the septal band across the cavity to the base of the sourced anterior papillary muscle, with roots spreading into the wall at the septum", note=""),
    "septal-band": dict(layer=6, category="internal", tissue="endocardium", name="Septal band (septomarginal trabecula, septal part)", refs=[],
                        basis=B + "broad flattened muscle ridge (1.6–2.6 mm half-height) sunk into the right ventricular septal surface, from 12 mm below the pulmonary valve to the moderator band", note=""),
    "supraventricular-crest": dict(layer=6, category="internal", tissue="endocardium", name="Supraventricular crest", refs=["vhl-rvot"],
                                   basis=B + "muscular ridge (up to 3.5 mm radius) over the RV roof between the tricuspid and pulmonary annuli, from the top of the septal band to the free wall; separates the inflow from the outflow (infundibulum)", note=""),
    "rv-trabeculae": dict(layer=6, category="internal", tissue="endocardium", name="Trabeculae carneae (right ventricle, coarse)", refs=["openstax191"],
                          basis=B + "77 coarse bundles (0.75–1.75 mm radius, 12–42 mm long) traced over the RV lining toward the apex with smooth random deflection; many fuse with a neighbour and 24 lift off the wall as free bridges; the outflow tract (within 30 mm of the pulmonary valve) is left smooth", note="The pattern follows the described character of the trabeculae; individual bundles do not correspond to a particular heart."),
    # layer 7
    "la-pectinate-muscles": dict(layer=7, category="internal", tissue="endocardium", name="Pectinate muscles (left atrial appendage)", refs=["vhl-laa"],
                                 basis=B + "27 fine bundles (0.4–0.75 mm radius) traced over the lining of the appendage toward its tip; the rest of the left atrial wall stays smooth", note=""),
    "foramen-ovale-valve": dict(layer=7, category="septum", tissue="fibrous", name="Valve of the foramen ovale (septum primum, left atrial side)", refs=[],
                                basis=B + "thin pale skin on the left atrial face of the interatrial septum, opposite the fossa ovalis", note=""),
    # layer 8
    "lv-trabeculae": dict(layer=8, category="internal", tissue="endocardium", name="Trabeculae carneae (left ventricle, fine)", refs=["openstax191"],
                          basis=B + "90 fine bundles (0.45–1.05 mm radius, 9–30 mm long) traced over the LV lining toward the apex with smooth random deflection; many fuse with a neighbour and 20 lift off the wall as free bridges; the upper septum and the outflow are left smooth", note="The pattern follows the described character of the trabeculae; individual bundles do not correspond to a particular heart."),
    # chordae tendineae (blender/build_interior.py)
    "mitral-chordae-tendineae": dict(layer=8, category="internal", tissue="chorda", name="Chordae tendineae of the mitral valve", refs=["vhl-mitral", "vhl-lv-papillary"],
                                     basis=B + "39 tapered, branching strands (0.26 mm radius at the leaflet, up to 0.7 mm near the muscle) rebuilt along the centre lines of the flat chordal ribbons fused to the BodyParts3D leaflets; every strand enters a leaflet, and unmerged strands end inside a papillary muscle", note="Courses come from the source geometry; thickness and cross-section are constructed. Primary, secondary and tertiary chordae are not told apart."),
    "tricuspid-chordae-tendineae": dict(layer=6, category="internal", tissue="chorda", name="Chordae tendineae of the tricuspid valve", refs=["vhl-tricuspid", "vhl-rv-papillary"],
                                        basis=B + "57 tapered, branching strands (0.26 mm radius at the leaflet, up to 0.7 mm near the muscle) rebuilt along the centre lines of the flat chordal ribbons fused to the BodyParts3D leaflets; every strand enters a leaflet, and unmerged strands end inside a papillary muscle", note="Courses come from the source geometry; thickness and cross-section are constructed. Chordae rising directly from the septal wall are not modelled."),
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
    "aortic-annulus": dict(layer=10, category="fibrous", tissue="fibrous", name="Aortic annulus (crown-shaped cusp attachment)", refs=["openstax191"],
                           basis=B + "one continuous crown-shaped fibrous line (0.75 mm radius) along the curved attachments of the three sourced cusps, rising to a commissure between neighbours", note="Commissures are placed midway between the corners of neighbouring cusps, which are 5–9 mm apart in the source."),
    "pulmonary-annulus": dict(layer=10, category="fibrous", tissue="fibrous", name="Pulmonary annulus (crown-shaped cusp attachment)", refs=["openstax191"],
                              basis=B + "one continuous crown-shaped fibrous line (0.75 mm radius) along the curved attachments of the three sourced cusps, rising to a commissure between neighbours", note="Commissures are placed midway between the corners of neighbouring cusps, which are 6–12 mm apart in the source."),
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
