"""Build the 3D Heart Explorer asset from the Human Reference Atlas (HRA) v1.2 male reference organs.

Reads the two original CC BY 4.0 GLB files (heart and blood vasculature), verifies their SHA-256, extracts only
the structures listed in STRUCTURES, repairs geometry defects without changing shape, recentres the model and
writes:

  public/models/explorer/heart-male.<hash>.glb    the derived model (original mesh names preserved)
  src/content/anatomy/heart-male.v1.json          mapping manifest: stable IDs, names, provenance, exclusions
  scripts/explorer/heart-male.v1.build-report.json  identity and junction checks, per-mesh geometry report

Usage:
  python scripts/explorer/build_heart_asset.py --source-dir <dir> [--download]

--download fetches missing source files from the official HRA CDN into --source-dir (keep it outside the repo).
The build fails if a source hash, an orientation check or a junction check does not match.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import struct
import sys
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT_MODEL_DIR = ROOT / "public" / "models" / "explorer"
OUT_MANIFEST = ROOT / "src" / "content" / "anatomy" / "heart-male.v1.json"
OUT_REPORT = Path(__file__).resolve().parent / "heart-male.v1.build-report.json"
RETRIEVED = "2026-12-10"

SOURCES = {
    "heart": {
        "file": "VH_M_Heart.glb",
        "url": "https://cdn.humanatlas.io/hra-releases/v1.2/models/VH_M_Heart.glb",
        "sha256": "b1237e7e765178e9357fd2ea7ccf19d55d0bf9ca55e187886635febe28244c70",
        "title": "3D Reference Organ for Heart, Male",
        "version": "v1.2",
        "creators": ["Kristen Browne", "Heidi Schlehlein"],
        "sourceReviewers": ["Shin Lin"],
        "date": "2022-05-06",
        "doi": "https://doi.org/10.48539/HBM373.VSTV.568",
        "metadata": "https://github.com/hubmapconsortium/ccf-releases/blob/main/v2.0/markdown/ref-organs/3d-vh-m-heart.md",
        "citation": "Kristen Browne; Heidi Schlehlein. 2022. 3D Reference Organ for Heart, Male v1.2. https://doi.org/10.48539/HBM373.VSTV.568",
    },
    "vasculature": {
        "file": "VH_M_Blood_Vasculature.glb",
        "url": "https://cdn.humanatlas.io/hra-releases/v1.2/models/VH_M_Blood_Vasculature.glb",
        "sha256": "a31ebed6d527b1cff31942e3e50d7c074c30b574337f68c4b89e9c88e4309d0d",
        "title": "3D Reference Organ for Blood Vasculature, Male",
        "version": "v1.2",
        "creators": ["Kristen Browne", "Heidi Schlehlein"],
        "sourceReviewers": ["Marc Halushka", "Shin Lin"],
        "date": "2022-05-06",
        "doi": "https://doi.org/10.48539/HBM686.LBDQ.998",
        "metadata": "https://github.com/hubmapconsortium/ccf-releases/blob/main/v2.0/markdown/ref-organs/3d-vh-m-blood-vasculature.md",
        "citation": "Kristen Browne; Heidi Schlehlein. 2022. 3D Reference Organ for Blood Vasculature, Male v1.2. https://doi.org/10.48539/HBM686.LBDQ.998",
    },
}
LIBRARY_CITATION = (
    "Kristen Browne, Heidi Schlehlein, Bruce W. Herr II, Ellen Quardokus, Andreas Bueckle, Katy Börner. 2022. "
    "HuBMAP CCF 3D Reference Object Library. https://humanatlas.io/3d-reference-library"
)

# Lift (mm) is the outward offset applied while a structure is selected. Surface vessels are not lifted: moving them
# off the heart would show a gap that does not exist.
CHAMBER, GREAT, CORONARY, VEIN = "chamber", "great-vessel", "coronary-artery", "cardiac-vein"
LIFT = {CHAMBER: 2.0, GREAT: 1.2, CORONARY: 0.0, VEIN: 0.0}

STRUCTURES = [
    ("right-atrium", "Right atrium", CHAMBER, "heart", ["VH_M_right_cardiac_atrium"], None),
    ("left-atrium", "Left atrium", CHAMBER, "heart", ["VH_M_left_cardiac_atrium"], None),
    ("right-ventricle", "Right ventricle", CHAMBER, "heart", ["VH_M_heart_right_ventricle"], None),
    ("left-ventricle", "Left ventricle", CHAMBER, "heart", ["VH_M_heart_left_ventricle"], None),
    ("ascending-aorta", "Ascending aorta", GREAT, "vasculature", ["VH_M_ascending_aorta"], None),
    ("aortic-arch", "Arch of aorta", GREAT, "vasculature", ["VH_M_aortic_arch"],
     "Shown up to the start of the descending aorta, which is not included."),
    ("brachiocephalic-trunk", "Brachiocephalic trunk", GREAT, "vasculature", ["VH_M_brachiocephalic_artery_a"],
     "Only its first segment is shown."),
    ("left-common-carotid-artery", "Left common carotid artery", GREAT, "vasculature",
     ["VH_M_left_common_carotid_artery_a"], "Only its first segment is shown."),
    ("left-subclavian-artery", "Left subclavian artery", GREAT, "vasculature", ["VH_M_left_subclavian_artery_a"],
     "Only its first segment is shown."),
    ("pulmonary-trunk", "Pulmonary trunk", GREAT, "vasculature", ["VH_M_pulmonary_trunk"], None),
    ("right-pulmonary-artery", "Right pulmonary artery", GREAT, "vasculature", ["VH_M_pulmonary_artery_R"], None),
    ("left-pulmonary-artery", "Left pulmonary artery", GREAT, "vasculature", ["VH_M_pulmonary_artery_L"], None),
    ("right-superior-pulmonary-vein", "Right superior pulmonary vein", GREAT, "vasculature",
     ["VH_M_pulmonary_vein_R_sup"], None),
    ("right-inferior-pulmonary-vein", "Right inferior pulmonary vein", GREAT, "vasculature",
     ["VH_M_pulmonary_vein_R_inf"], None),
    ("left-superior-pulmonary-vein", "Left superior pulmonary vein", GREAT, "vasculature",
     ["VH_M_pulmonary_vein_L_sup"], None),
    ("left-inferior-pulmonary-vein", "Left inferior pulmonary vein", GREAT, "vasculature",
     ["VH_M_pulmonary_vein_L_inf"], None),
    ("superior-vena-cava", "Superior vena cava", GREAT, "vasculature", ["VH_M_superior_vena_cava"], None),
    ("inferior-vena-cava", "Inferior vena cava", GREAT, "vasculature", ["VH_M_inferior_vena_cava_a"],
     "Only the segment next to the heart is shown."),
    ("left-coronary-artery", "Left coronary artery (main stem)", CORONARY, "vasculature",
     ["VH_M_left_coronary_artery"],
     "The short main stem before it divides. In this model it ends about 2.1 mm short of the aortic wall."),
    ("left-anterior-descending-artery", "Left anterior descending artery", CORONARY, "vasculature",
     ["VH_M_left_anterior_descending_artery"], "Also called the anterior interventricular branch."),
    ("diagonal-branches", "Diagonal branches of the left anterior descending artery", CORONARY, "vasculature",
     ["VH_M_diagonal_branch_of_left_anterior_descending_artery",
      "VH_M_diagonal_branch_of_anterior_descending_branch_of_left_coronary_artery"],
     "Two diagonal branches, selected together."),
    ("right-coronary-artery", "Right coronary artery", CORONARY, "vasculature", ["VH_M_right_coronary_artery"],
     "In this model it ends about 2.6 mm short of the aortic wall."),
    ("right-marginal-artery", "Right marginal artery", CORONARY, "vasculature", ["VH_M_right_marginal_artery"],
     None),
    ("posterior-descending-artery", "Posterior descending artery", CORONARY, "vasculature",
     ["VH_M_right_posterior_descending_artery"],
     "In this model it arises from the right coronary artery. Which artery gives this branch varies between people."),
    ("coronary-sinus", "Coronary sinus", VEIN, "vasculature", ["VH_M_coronary_sinus"], None),
    ("great-cardiac-vein", "Great cardiac vein", VEIN, "vasculature", ["VH_M_great_cardiac_vein"], None),
    ("middle-cardiac-vein", "Middle cardiac vein", VEIN, "vasculature", ["VH_M_middle_cardiac_vein"], None),
    ("small-cardiac-vein", "Small cardiac vein", VEIN, "vasculature", ["VH_M_small_cardiac_vein"], None),
    ("posterior-vein-of-left-ventricle", "Posterior vein of the left ventricle", VEIN, "vasculature",
     ["VH_M_posterior_vein_of_left_ventricle"], None),
    ("oblique-vein-of-left-atrium", "Oblique vein of the left atrium", VEIN, "vasculature",
     ["VH_M_oblique_vein_of_left_atrium"], None),
    ("anterior-cardiac-vein", "Anterior cardiac vein", VEIN, "vasculature", ["VH_M_anterior_cardiac_vein"], None),
]

EXCLUDED = [
    ("Heart valves", ["VH_M_mitral_valve", "VH_M_tricuspid_valve", "VH_M_aortic_valve", "VH_M_pulmonary_valve"],
     "Separate meshes in the source, but enclosed by the closed chamber walls, so they cannot be seen or clicked "
     "without a cut-away view."),
    ("Papillary muscles", ["VH_M_papillary_muscle_of_heart_anterior", "VH_M_papillary_muscle_of_heart_anterolateral",
                           "VH_M_papillary_muscle_of_heart_medial", "VH_M_papillary_muscle_of_heart_posterior",
                           "VH_M_papillary_muscle_of_heart_posteromedial"],
     "Inside the ventricles; not visible without a cut-away view."),
    ("Interventricular septum", ["VH_M_interventricular_septum"],
     "Inside the heart between the ventricles; not visible without a cut-away view."),
    ("Circumflex artery", [],
     "The male source has no circumflex mesh. It is not drawn or approximated."),
    ("Left marginal branch", ["VH_M_left_marginal_branch"],
     "A branch of the missing circumflex artery. Without its parent it floats about 28 mm from the left coronary "
     "artery, which would misrepresent the anatomy."),
    ("Descending aorta", ["VH_M_descending_aorta_a", "VH_M_descending_aorta_b"], "Outside the heart region."),
    ("Abdominal inferior vena cava", ["VH_M_inferior_vena_cava_b"], "Outside the heart region."),
    ("Other body vessels", [], "The rest of the whole-body vasculature object is outside the scope of a heart model."),
]

# Expected anatomical relations used as automated identity checks: (mesh A, axis, ">" , mesh B) means the centroid
# of A lies further along the axis than B. Axes: +X body left, +Y superior, +Z anterior.
RELATIONS = [
    ("VH_M_heart_left_ventricle", 0, "VH_M_heart_right_ventricle"),
    ("VH_M_left_cardiac_atrium", 0, "VH_M_right_cardiac_atrium"),
    ("VH_M_right_cardiac_atrium", 1, "VH_M_heart_right_ventricle"),
    ("VH_M_left_cardiac_atrium", 1, "VH_M_heart_left_ventricle"),
    ("VH_M_heart_right_ventricle", 2, "VH_M_left_cardiac_atrium"),
    ("VH_M_superior_vena_cava", 1, "VH_M_right_cardiac_atrium"),
    ("VH_M_right_cardiac_atrium", 1, "VH_M_inferior_vena_cava_a"),
    ("VH_M_pulmonary_vein_L_sup", 0, "VH_M_pulmonary_vein_R_sup"),
    ("VH_M_pulmonary_vein_L_inf", 0, "VH_M_pulmonary_vein_R_inf"),
    ("VH_M_pulmonary_vein_R_sup", 1, "VH_M_pulmonary_vein_R_inf"),
    ("VH_M_pulmonary_vein_L_sup", 1, "VH_M_pulmonary_vein_L_inf"),
    ("VH_M_pulmonary_artery_L", 0, "VH_M_pulmonary_artery_R"),
    ("VH_M_aortic_arch", 1, "VH_M_ascending_aorta"),
    ("VH_M_left_subclavian_artery_a", 0, "VH_M_brachiocephalic_artery_a"),
    ("VH_M_heart_right_ventricle", 2, "VH_M_coronary_sinus"),
]

# Junctions that must be closed (within the tolerance) for the structures to read as connected.
JUNCTIONS = [
    ("VH_M_ascending_aorta", "VH_M_aortic_arch", 0.5),
    ("VH_M_brachiocephalic_artery_a", "VH_M_aortic_arch", 1.5),
    ("VH_M_left_common_carotid_artery_a", "VH_M_aortic_arch", 1.5),
    ("VH_M_left_subclavian_artery_a", "VH_M_aortic_arch", 1.5),
    ("VH_M_pulmonary_trunk", "VH_M_heart_right_ventricle", 1.5),
    ("VH_M_pulmonary_artery_L", "VH_M_pulmonary_trunk", 0.5),
    ("VH_M_pulmonary_artery_R", "VH_M_pulmonary_trunk", 0.5),
    ("VH_M_pulmonary_vein_R_sup", "VH_M_left_cardiac_atrium", 0.5),
    ("VH_M_pulmonary_vein_R_inf", "VH_M_left_cardiac_atrium", 0.5),
    ("VH_M_pulmonary_vein_L_sup", "VH_M_left_cardiac_atrium", 0.5),
    ("VH_M_pulmonary_vein_L_inf", "VH_M_left_cardiac_atrium", 0.5),
    ("VH_M_superior_vena_cava", "VH_M_right_cardiac_atrium", 0.5),
    ("VH_M_inferior_vena_cava_a", "VH_M_right_cardiac_atrium", 0.5),
    ("VH_M_left_coronary_artery", "VH_M_left_anterior_descending_artery", 0.5),
    ("VH_M_diagonal_branch_of_left_anterior_descending_artery", "VH_M_left_anterior_descending_artery", 2.0),
    ("VH_M_diagonal_branch_of_anterior_descending_branch_of_left_coronary_artery",
     "VH_M_left_anterior_descending_artery", 0.5),
    ("VH_M_right_marginal_artery", "VH_M_right_coronary_artery", 0.5),
    ("VH_M_right_posterior_descending_artery", "VH_M_right_coronary_artery", 0.5),
    ("VH_M_great_cardiac_vein", "VH_M_coronary_sinus", 1.5),
    ("VH_M_middle_cardiac_vein", "VH_M_coronary_sinus", 1.0),
    ("VH_M_small_cardiac_vein", "VH_M_coronary_sinus", 1.0),
    ("VH_M_posterior_vein_of_left_ventricle", "VH_M_coronary_sinus", 0.5),
    ("VH_M_oblique_vein_of_left_atrium", "VH_M_coronary_sinus", 0.5),
    ("VH_M_coronary_sinus", "VH_M_right_cardiac_atrium", 0.5),
    ("VH_M_anterior_cardiac_vein", "VH_M_right_cardiac_atrium", 1.0),
]
# Reported, not enforced: known gaps that the UI notes rather than hides or repairs.
REPORTED_GAPS = [
    ("VH_M_left_coronary_artery", "VH_M_ascending_aorta"),
    ("VH_M_right_coronary_artery", "VH_M_ascending_aorta"),
]

CTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2:
        raise SystemExit(f"{path} is not a glTF 2.0 binary")
    offset, doc, binary = 12, None, b""
    while offset < length:
        size, kind = struct.unpack_from("<II", data, offset)
        chunk = data[offset + 8: offset + 8 + size]
        if kind == 0x4E4F534A:
            doc = json.loads(chunk)
        elif kind == 0x004E4942:
            binary = chunk
        offset += 8 + size
    return doc, binary


def accessor(doc, binary, index):
    acc = doc["accessors"][index]
    view = doc["bufferViews"][acc["bufferView"]]
    dtype = np.dtype(CTYPE[acc["componentType"]])
    comps = NCOMP[acc["type"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", 0)
    if stride and stride != dtype.itemsize * comps:
        raise SystemExit("interleaved buffers are not expected in the HRA sources")
    return np.frombuffer(binary, dtype, count=acc["count"] * comps, offset=start).reshape(acc["count"], comps)


def load_meshes(path: Path):
    doc, binary = read_glb(path)
    if doc.get("extensionsRequired"):
        raise SystemExit(f"{path} requires extensions {doc['extensionsRequired']}")
    for node in doc["nodes"]:
        if any(k in node for k in ("matrix", "translation", "rotation", "scale")):
            raise SystemExit(f"{path}: node transforms present; the alignment check assumes none")
    meshes = {}
    for mesh in doc["meshes"]:
        if len(mesh["primitives"]) != 1 or mesh["primitives"][0].get("mode", 4) != 4:
            raise SystemExit(f"{mesh['name']}: expected one triangle primitive")
        prim = mesh["primitives"][0]
        meshes[mesh["name"]] = {
            "positions": accessor(doc, binary, prim["attributes"]["POSITION"]).astype(np.float64),
            "normals": accessor(doc, binary, prim["attributes"]["NORMAL"]).astype(np.float64),
            "indices": accessor(doc, binary, prim["indices"]).reshape(-1, 3).astype(np.int64),
        }
    return meshes


def repair(name, mesh):
    """Drop zero-area triangles and unused vertices; rebuild zero-length normals from adjacent faces."""
    pos, nrm, idx = mesh["positions"], mesh["normals"].copy(), mesh["indices"]
    cross = np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]])
    area2 = np.linalg.norm(cross, axis=1)
    keep = area2 > 1e-12
    dropped = int((~keep).sum())
    idx, cross = idx[keep], cross[keep]
    used = np.unique(idx)
    remap = np.full(len(pos), -1, dtype=np.int64)
    remap[used] = np.arange(len(used))
    pos, nrm, idx = pos[used], nrm[used], remap[idx]
    bad = np.linalg.norm(nrm, axis=1) < 0.5
    repaired = int(bad.sum())
    if repaired:
        acc = np.zeros_like(pos)
        for corner in range(3):
            np.add.at(acc, idx[:, corner], cross)
        lengths = np.linalg.norm(acc[bad], axis=1, keepdims=True)
        nrm[bad] = np.where(lengths > 0, acc[bad] / np.maximum(lengths, 1e-30), [0.0, 1.0, 0.0])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    return {"positions": pos, "normals": nrm, "indices": idx}, {"droppedZeroAreaTriangles": dropped,
                                                                   "rebuiltNormals": repaired,
                                                                   "droppedUnusedVertices": int(len(mesh["positions"]) - len(used))}


def topology(mesh):
    pos, idx = mesh["positions"], mesh["indices"]
    _, welded = np.unique(np.round(pos, 7), axis=0, return_inverse=True)
    t = welded.reshape(-1)[idx]
    edges = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
    _, counts = np.unique(edges, axis=0, return_counts=True)
    return {"boundaryEdges": int((counts == 1).sum()), "nonManifoldEdges": int((counts > 2).sum())}


def nearest_gap_mm(a, b):
    try:
        from scipy.spatial import cKDTree
        return float(cKDTree(b).query(a, k=1)[0].min()) * 1000
    except ImportError:
        best = np.inf
        for chunk in np.array_split(a, max(1, len(a) // 2000)):
            best = min(best, float(np.sqrt(((chunk[:, None, :] - b[None, :, :]) ** 2).sum(-1)).min()))
        return best * 1000


def write_glb(path: Path, meshes: list[tuple[str, dict, dict]], asset_extras: dict):
    buffers, views, accessors, gl_meshes, nodes = bytearray(), [], [], [], []

    def add_view(raw: bytes, target: int):
        while len(buffers) % 4:
            buffers.append(0)
        views.append({"buffer": 0, "byteOffset": len(buffers), "byteLength": len(raw), "target": target})
        buffers.extend(raw)
        return len(views) - 1

    for name, mesh, extras in meshes:
        pos = mesh["positions"].astype(np.float32)
        nrm = mesh["normals"].astype(np.float32)
        idx = mesh["indices"]
        itype, ictype = (np.uint16, 5123) if len(pos) < 65536 else (np.uint32, 5125)
        pv = add_view(pos.tobytes(), 34962)
        nv = add_view(nrm.tobytes(), 34962)
        iv = add_view(idx.astype(itype).tobytes(), 34963)
        accessors.append({"bufferView": pv, "componentType": 5126, "count": len(pos), "type": "VEC3",
                          "min": pos.min(0).tolist(), "max": pos.max(0).tolist()})
        accessors.append({"bufferView": nv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
        accessors.append({"bufferView": iv, "componentType": ictype, "count": int(idx.size), "type": "SCALAR"})
        base = len(accessors) - 3
        gl_meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": base, "NORMAL": base + 1},
                                                         "indices": base + 2, "mode": 4}]})
        nodes.append({"name": name, "mesh": len(gl_meshes) - 1, "extras": extras})
    nodes.append({"name": "CardioVanta_heart_male_v1", "children": list(range(len(nodes)))})
    while len(buffers) % 4:
        buffers.append(0)
    doc = {
        "asset": {"version": "2.0", "generator": "CardioVanta scripts/explorer/build_heart_asset.py",
                  "copyright": "Derived from HRA 3D Reference Organs (HuBMAP), CC BY 4.0. See extras.",
                  "extras": asset_extras},
        "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": gl_meshes,
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buffers)}],
    }
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(buffers))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(buffers), 0x004E4942) + bytes(buffers)
    path.write_bytes(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source-dir", required=True, type=Path)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()

    files = {}
    for key, src in SOURCES.items():
        path = args.source_dir / src["file"]
        if not path.exists() and args.download:
            args.source_dir.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(src["url"], path)
        if not path.exists():
            raise SystemExit(f"missing {path}; pass --download to fetch it from {src['url']}")
        digest = sha256(path)
        if digest != src["sha256"]:
            raise SystemExit(f"{path} SHA-256 {digest} does not match the pinned {src['sha256']}")
        files[key] = load_meshes(path)
        print(f"verified {src['file']} {digest}")

    raw = {}
    for _, _, _, source, mesh_names, _ in STRUCTURES:
        for name in mesh_names:
            if name not in files[source]:
                raise SystemExit(f"{name} not found in the {source} source")
            raw[name] = files[source][name]

    available = set(files["heart"]) | set(files["vasculature"])
    for label, mesh_names, _ in EXCLUDED:
        missing = [m for m in mesh_names if m not in available]
        if missing:
            raise SystemExit(f"excluded entry '{label}' names meshes not in the sources: {missing}")
    if any(m in raw for _, mesh_names, _ in EXCLUDED for m in mesh_names):
        raise SystemExit("a mesh is both selected and excluded")

    centroids = {n: m["positions"].mean(0) for n, m in raw.items()}
    for a, axis, b in RELATIONS:
        if not centroids[a][axis] > centroids[b][axis]:
            raise SystemExit(f"orientation check failed: {a} should lie beyond {b} on axis {'XYZ'[axis]}")
    print(f"orientation checks passed ({len(RELATIONS)})")

    junctions = []
    for a, b, tolerance in JUNCTIONS:
        gap = nearest_gap_mm(raw[a]["positions"], raw[b]["positions"])
        if gap > tolerance:
            raise SystemExit(f"junction check failed: {a} to {b} is {gap:.2f} mm (limit {tolerance})")
        junctions.append({"a": a, "b": b, "gapMm": round(gap, 2), "limitMm": tolerance})
    reported = [{"a": a, "b": b, "gapMm": round(nearest_gap_mm(raw[a]["positions"], raw[b]["positions"]), 2)}
                for a, b in REPORTED_GAPS]
    print(f"junction checks passed ({len(junctions)}); reported gaps: {reported}")

    chambers = np.vstack([raw[n]["positions"] for s in STRUCTURES if s[2] == CHAMBER for n in s[4]])
    origin = (chambers.min(0) + chambers.max(0)) / 2

    quality, out_meshes, structures = {}, [], []
    for sid, label, category, source, mesh_names, note in STRUCTURES:
        pts = []
        for name in mesh_names:
            fixed, report = repair(name, raw[name])
            fixed["positions"] = fixed["positions"] - origin
            report.update(topology(fixed))
            report.update({"triangles": int(len(fixed["indices"])), "vertices": int(len(fixed["positions"]))})
            quality[name] = report
            pts.append(fixed["positions"])
            out_meshes.append((name, fixed, {"sourceFile": SOURCES[source]["file"], "sourceVersion": "v1.2",
                                             "sourceMesh": name, "structureId": sid}))
        allp = np.vstack(pts)
        centre = allp.mean(0)
        structures.append({
            "id": sid, "name": label, "category": category, "meshes": mesh_names,
            "source": source, "liftMm": LIFT[category],
            "centroid": [round(float(v), 6) for v in centre],
            "radius": round(float(np.linalg.norm(allp - centre, axis=1).max()), 6),
            **({"note": note} if note else {}),
        })

    modifications = [
        "Extracted the listed structures from two HRA objects that share one coordinate frame (no registration).",
        "Translated the model so the centre of the four chambers is at the origin (no rotation or scaling).",
        "Removed zero-area triangles and unused vertices (this exposes zero-width seams counted as boundary edges; "
        "nothing visible changes); rebuilt zero-length normals from adjacent faces.",
        "Dropped the source vertex colours (all white) and materials; the viewer assigns its own colours.",
        "Excluded structures listed in the manifest's 'excluded' section.",
    ]
    asset_extras = {"sources": [{k: v for k, v in s.items() if k not in ("file",)} | {"retrieved": RETRIEVED}
                                for s in SOURCES.values()],
                    "license": "CC BY 4.0", "modifications": modifications}

    OUT_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    tmp = OUT_MODEL_DIR / "heart-male.tmp.glb"
    write_glb(tmp, out_meshes, asset_extras)
    digest = sha256(tmp)
    final = OUT_MODEL_DIR / f"heart-male.{digest[:10]}.glb"
    for old in OUT_MODEL_DIR.glob("heart-male.*.glb"):
        if old != tmp and old != final:
            old.unlink()
    tmp.replace(final)

    manifest = {
        "schemaVersion": 1,
        "id": "hra-v1.2-heart-male",
        "title": "Adult male heart (Human Reference Atlas v1.2)",
        "asset": {
            "url": f"/models/explorer/{final.name}", "sha256": digest, "bytes": final.stat().st_size,
            "units": "m", "axes": {"x": "body left", "y": "superior", "z": "anterior"},
            "sourceOffsetM": [round(float(v), 6) for v in origin],
            "triangles": sum(q["triangles"] for q in quality.values()),
            "vertices": sum(q["vertices"] for q in quality.values()),
        },
        "sources": [{k: v for k, v in s.items()} | {"license": "CC BY 4.0",
                                                    "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
                                                    "retrieved": RETRIEVED} for s in SOURCES.values()],
        "libraryCitation": LIBRARY_CITATION,
        "modifications": modifications,
        "review": {"status": "not-reviewed",
                   "note": "Mesh-to-name mapping and geometry have not been reviewed by a qualified anatomist for "
                           "CardioVanta. The source objects' own reviews do not cover this derived model."},
        "structures": structures,
        "excluded": [{"name": n, "meshes": m, "reason": r} for n, m, r in EXCLUDED],
    }
    report = {
        "asset": manifest["asset"]["url"], "sha256": digest,
        "checks": {"orientation": [{"a": a, "axis": "XYZ"[ax], "b": b} for a, ax, b in RELATIONS],
                   "junctions": junctions, "reportedGaps": reported},
        "quality": quality,
    }
    OUT_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    OUT_MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    OUT_REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {final.relative_to(ROOT)} ({final.stat().st_size:,} bytes, {manifest['asset']['triangles']:,} "
          f"triangles), {OUT_MANIFEST.relative_to(ROOT)} and {OUT_REPORT.relative_to(ROOT)}")


if __name__ == "__main__":
    sys.exit(main())
