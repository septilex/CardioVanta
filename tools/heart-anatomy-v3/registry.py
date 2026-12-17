"""The heart anatomy v3 structure registry: sourced (BodyParts3D) plus constructed (Blender, from cited references).

STRUCTURES[id] = {layer, category, tissue, name, kind, fjs, fma, source_label, builder, refs, hidden}
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from registry_constructed import CONSTRUCTED
from registry_sourced import SOURCED

STRUCTURES = {}
for sid, (layer, cat, tissue, name, fjs, fma, label) in SOURCED.items():
    STRUCTURES[sid] = {
        "layer": layer,
        "category": cat,
        "tissue": tissue,
        "name": name,
        "kind": "sourced",
        "fjs": fjs,
        "fma": fma,
        "source_label": label,
    }
# Split from one source mesh: provenance "derived" (same geometry, cut into pieces).
SPLIT = "cut from the single BodyParts3D ventricular wall along the nearest blood pool (left or right ventricular cavity); faces touching both cavities form the septum"
for sid in ("left-ventricle", "right-ventricle", "interventricular-septum"):
    STRUCTURES[sid]["split"] = SPLIT
STRUCTURES["interatrial-septum"]["split"] = "rebuilt as one closed plate (blender/build_refine.py) between two sets of source faces: the faces of the right and left atrial walls that line their own atrium and lie within 9 mm of the other atrium's blood pool (the largest such patch on each side); its ragged outline is smoothed and closed, and the fossa ovalis is hollowed on its right side, so its thickness follows the source but its edge and the fossa are constructed"
for sid in ("right-atrium", "left-atrium"):
    STRUCTURES[sid]["split"] = "less the septal faces, which form the interatrial septum; the orifices of the veins that enter it are cut through the wall (blender/vessels.py)"
for sid in ("tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet", "mitral-anterior-leaflet", "mitral-posterior-leaflet"):
    STRUCTURES[sid]["split"] = "less the flat chordal ribbons fused to it in the source, which are rebuilt as a separate structure (blender/build_interior.py); the openings they left are closed"
# Hollowed (blender/vessels.py): the source models these vessels as solid casts of the lumen.
WALL_MM = {"superior-vena-cava": 1.2, "inferior-vena-cava": 1.2, "coronary-sinus": 0.7, "right-superior-pulmonary-vein": 0.9,
           "right-inferior-pulmonary-vein": 0.9, "left-superior-pulmonary-vein": 0.9, "left-inferior-pulmonary-vein": 0.9,
           "ascending-aorta": 2.0, "aortic-arch": 2.0, "descending-aorta": 2.0, "brachiocephalic-trunk": 2.0,
           "left-common-carotid-artery": 2.0, "left-subclavian-artery": 2.0, "pulmonary-trunk": 1.4,
           "right-pulmonary-artery": 1.4, "left-pulmonary-artery": 1.4}
for sid, mm in WALL_MM.items():
    STRUCTURES[sid]["split"] = f"hollowed: the source's solid lumen cast became a {mm} mm wall (typical adult value) around an open lumen, opened at its cut ends and into its chamber or valve"
    if sid in ("pulmonary-trunk", "left-pulmonary-artery", "right-pulmonary-artery"):
        STRUCTURES[sid]["split"] += "; trunk and branches were then joined, resampled at 0.4 mm and parted again along one line (blender/build_refine.py)"
    elif sid in ("ascending-aorta", "aortic-arch", "descending-aorta", "brachiocephalic-trunk", "left-common-carotid-artery", "left-subclavian-artery"):
        STRUCTURES[sid]["split"] += "; the wall is closed where it meets the next length of vessel (blender/build_refine.py)"
STRUCTURES["ascending-aorta"]["split"] += "; the left and right coronary ostia are cut through its wall"
# Laid out again on the reshaped heart (exterior/epicardium.py, Phase D2).
for sid, s in STRUCTURES.items():
    if s["category"] in ("coronary-artery", "cardiac-vein"):
        what, page = ("arterial", "vhl-coronary-arteries") if s["category"] == "coronary-artery" else ("venous", "vhl-coronary-veins")
        s["split"] = f"rebuilt: its middle line was taken from the source, laid in the groove or on the surface of the reshaped heart and swept into a tapering tube, joined without a gap to the rest of one continuous {what} tree; widths are typical values, gaps between the source's pieces are bridged"
        s["refs"] = [page]
DOMINANCE = {
    "right-coronary-artery": "Right dominant: it gives the posterior descending artery and goes on to the back of the left ventricle",
    "posterior-descending-artery": "Right dominant: it springs from the right coronary artery",
    "posterolateral-branches": "Right dominant: they spring from the right coronary artery",
    "circumflex-artery": "Right dominant heart: it ends in the left atrioventricular groove before the crux",
}
for sid, text in DOMINANCE.items():
    STRUCTURES[sid]["split"] += ". " + text
for sid in ("left-main-coronary-artery", "right-coronary-artery"):
    STRUCTURES[sid]["split"] += ". It opens into its aortic sinus through the wall"
STRUCTURES["coronary-sinus"]["split"] += ". It opens into the right atrium"
STRUCTURES["anterior-cardiac-veins"]["split"] += ". They drain straight into the right atrium"
STRUCTURES["anterior-cardiac-veins"]["refs"] += ["anderson-cs-2025"]
STRUCTURES["lv-papillary-muscle-a"]["split"] = "its foot widened into the wall it stands on (exterior/small_parts.py); its head is as sourced"
for sid in ("right-atrium", "left-atrium"):
    STRUCTURES[sid]["refs"] = [*STRUCTURES[sid].get("refs", []), "mantini-2023"]  # the auricles, exterior/auricles.py
for sid, c in CONSTRUCTED.items():
    STRUCTURES[sid] = {"kind": "constructed", **c}

LAYERS = [
    (1, "Layer 1 · Exterior form"),
    (2, "Layer 2 · Great vessels"),
    (3, "Layer 3 · Coronary arteries"),
    (4, "Layer 4 · Cardiac veins"),
    (5, "Layer 5 · Right atrium interior"),
    (6, "Layer 6 · Right ventricle interior"),
    (7, "Layer 7 · Left atrium interior"),
    (8, "Layer 8 · Left ventricle interior"),
    (9, "Layer 9 · Semilunar valves"),
    (10, "Layer 10 · Septa and fibrous skeleton"),
    (11, "Layer 11 · Wall layers and conduction"),
    (12, "Layer 12 · Pericardium"),
]

if __name__ == "__main__":
    import json

    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "registry.json")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"layers": [{"id": i, "label": l} for i, l in LAYERS], "structures": STRUCTURES}, f, indent=1)
    print("wrote", out, len(STRUCTURES), "structures")
