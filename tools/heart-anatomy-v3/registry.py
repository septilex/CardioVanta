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
STRUCTURES["interatrial-septum"]["split"] = "the faces of the right and left atrial walls that line their own atrium and lie within 9 mm of the other atrium's blood pool (the largest such patch on each side)"
for sid in ("right-atrium", "left-atrium"):
    STRUCTURES[sid]["split"] = "less the septal faces, which form the interatrial septum"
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
