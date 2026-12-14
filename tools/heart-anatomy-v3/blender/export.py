"""Export heart anatomy v3 to GLB (Blender 5.2, headless).

  blender -b --factory-startup --python export.py -- <stage.blend> <out.glb> <parts.json>

Every object whose name is a registry id is exported as one mesh with that name. Colours are baked into vertex
colours (COLOR_0; the Explorer's tissue shader uses them as albedo and the alpha as occlusion), with a paler
endocardium on faces flagged `endocardial`. Materials are plain restrained PBR for other glTF viewers. Meshopt
compression is applied by Blender's own exporter. Writes a parts JSON (per-mesh vertex/triangle counts, centroid,
radius in the model frame) for the manifest builder.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import bpy
import numpy as np
from mathutils import Color, Vector, noise

from common import WORK, args, drop_specks, log, to_model
from registry import STRUCTURES

TINT = {
    "ventricle": "#74302d",
    "atrium": "#6f2b33",
    "auricle": "#682732",
    "endocardium": "#9a4840",
    "aorta": "#c99083",
    "pulmonaryArtery": "#b98a8c",
    "pulmonaryVein": "#8f4f5b",
    "vena": "#5a4d6e",
    "fat": "#d8b05a",
    "coronaryArtery": "#c23a2e",
    "cardiacVein": "#4f3f72",
    "valve": "#dcc2ad",
    "papillary": "#83332d",
    "chorda": "#e4d6c4",
    "fibrous": "#e6dccb",
    "conduction": "#e0a43a",
    "pericardium": "#d9cbb8",
    "serous": "#e9d6cf",
}
ROUGH = {"fat": 0.75, "valve": 0.5, "chorda": 0.45, "fibrous": 0.6, "pericardium": 0.55}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def tint(hexs):
    h = hexs.lstrip("#")
    return [srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)]


def bake_colours(ob, tissue):
    me = ob.data
    base = np.array(tint(TINT[tissue]))
    endo = np.array(tint(TINT["endocardium"]))
    flag = None
    if "endocardial" in me.attributes and tissue in ("ventricle", "atrium", "auricle"):
        flag = [0] * len(me.polygons)
        me.attributes["endocardial"].data.foreach_get("value", flag)
    if "Color" in me.color_attributes:
        me.color_attributes.remove(me.color_attributes["Color"])
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    out = np.empty((len(me.loops), 4))
    vco = [v.co for v in me.vertices]
    var = 0.06
    for p in me.polygons:
        c = endo if flag is not None and flag[p.index] else base
        for li in p.loop_indices:
            v = vco[me.loops[li].vertex_index]
            n = noise.noise(v * 180.0) * 0.6 + noise.noise(v * 700.0) * 0.4
            out[li, :3] = np.clip(c * (1 + var * n), 0, 1)
            out[li, 3] = 1.0
    col.data.foreach_set("color", out.ravel())
    me.color_attributes.active_color = col
    mat = bpy.data.materials.get("v3-" + tissue) or bpy.data.materials.new("v3-" + tissue)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Roughness"].default_value = ROUGH.get(tissue, 0.55)
    attr = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Color"
    mat.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    me.materials.clear()
    me.materials.append(mat)


a = args()
stage, out, parts_out = a[0], a[1], a[2]
bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, stage))
keep = []
for ob in list(bpy.data.objects):
    if ob.type != "MESH" or ob.name not in STRUCTURES:
        bpy.data.objects.remove(ob)
        continue
    keep.append(ob)
WALLS = ("left-ventricle", "right-ventricle", "interventricular-septum", "right-atrium", "left-atrium", "interatrial-septum")


def complete_endocardium():
    """The stage-1 endocardial flag misses patches where the BodyParts3D blood pools do not fill the chambers. Any wall
    face whose outward normal runs across a cavity to another chamber wall (within 12 cm) lines a chamber, so it is
    flagged too; exterior faces send their ray out of the heart."""
    import bmesh
    from mathutils.bvhtree import BVHTree

    union = bmesh.new()
    for n in WALLS:
        if n in bpy.data.objects:
            union.from_mesh(bpy.data.objects[n].data)
    tree = BVHTree.FromBMesh(union)
    union.free()
    for n in WALLS:
        ob = bpy.data.objects.get(n)
        if ob is None:
            continue
        me = ob.data
        att = me.attributes.get("endocardial") or me.attributes.new("endocardial", "INT", "FACE")
        flag = [0] * len(me.polygons)
        att.data.foreach_get("value", flag)
        added = 0
        for p in me.polygons:
            if flag[p.index]:
                continue
            nrm = Vector(p.normal)
            hit = tree.ray_cast(Vector(p.center) + nrm * 0.0003, nrm, 0.12)
            if hit[0] is not None and hit[1].dot(nrm) < 0:
                flag[p.index] = 1
                added += 1
        att.data.foreach_set("value", flag)
        log(f"endocardium {n}: +{added} faces flagged ({sum(flag)}/{len(flag)})")


complete_endocardium()
specks = {ob.name: drop_specks(ob) for ob in keep}
log("detached specks and duplicate pieces removed", {k: v for k, v in specks.items() if v})
parts = {}
for ob in keep:
    s = STRUCTURES[ob.name]
    ob.data.name = ob.name
    bake_colours(ob, s["tissue"])
    for p in ob.data.polygons:
        p.use_smooth = True
    V = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get("co", V)
    V = V.reshape(-1, 3)
    c = V.mean(0)
    r = float(np.sqrt(((V - c) ** 2).sum(1)).max())
    ob.data.calc_loop_triangles()
    parts[ob.name] = {
        "vertices": len(ob.data.vertices),
        "triangles": len(ob.data.loop_triangles),
        "centroid": list(to_model(c)),
        "radius": r,
    }
    if "display_name" in ob:
        parts[ob.name]["name"] = ob["display_name"]


def model_verts(name):
    ob = bpy.data.objects[name]
    V = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get("co", V)
    V = V.reshape(-1, 3)
    return np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1)  # Blender -> model frame


def frame():
    """LV long axis (apex -> mitral annulus centre) and the apical four-chamber plane, in the model frame."""
    lv = np.vstack([model_verts("left-ventricle"), model_verts("interventricular-septum")])
    mit = np.vstack([model_verts(k) for k in ("mitral-anterior-leaflet", "mitral-posterior-leaflet")])
    tri = np.vstack([model_verts(k) for k in ("tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet")])
    apex = lv[np.argmax(((lv - mit.mean(0)) ** 2).sum(1))]

    def annulus_centre(L):
        u = L.mean(0) - apex
        u /= np.linalg.norm(u)
        proj = (L - apex) @ u
        return L[proj >= np.percentile(proj, 75)].mean(0)  # the leaflets' basal quarter (chordae excluded)

    mc, tc = annulus_centre(mit), annulus_centre(tri)
    u = (apex - mc) / np.linalg.norm(apex - mc)
    extent = float(((apex - lv) @ u).max() * 1000)
    n = np.cross(mc - apex, tc - apex)
    n /= np.linalg.norm(n)
    if n[2] < 0:
        n = -n  # toward the viewer's (anterior) side, which the cut removes
    allv = np.vstack([model_verts(k) for k in ("left-ventricle", "right-ventricle", "right-atrium", "left-atrium")])
    target = (allv.min(0) + allv.max(0)) / 2
    log("frame: LV long axis", round(float(np.linalg.norm(apex - mc) * 1000), 1), "mm; extent", round(extent, 1), "mm")
    # short axis: across the LV at mid-ventricle (papillary level), the basal part removed, seen from the base
    L = float(np.linalg.norm(apex - mc))
    sa_point = mc + u * (0.48 * L)
    # valve plane: best-fit plane through the four valve centres, the atrial side (and the arterial roots) removed
    ac = np.vstack([model_verts(k) for k in ("aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c")]).mean(0)
    pc = np.vstack([model_verts(k) for k in ("pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c")]).mean(0)
    C4 = np.array([mc, tc, ac, pc])
    c4 = C4.mean(0)
    vn = np.linalg.svd(C4 - c4)[2][2]
    if vn @ (-u) < 0:
        vn = -vn  # toward the atria, which the cut removes
    vp_point = c4 + vn * 0.002
    return {
        "shortAxis": {"normal": (-u).tolist(), "pointM": sa_point.tolist(), "targetM": sa_point.tolist(), "distanceM": 0.22, "offMm": 130},
        "valvePlane": {"normal": vn.tolist(), "pointM": vp_point.tolist(), "targetM": vp_point.tolist(), "distanceM": 0.22, "offMm": 130},
        "apexM": apex.tolist(),
        "baseCentreM": mc.tolist(),
        "tricuspidCentreM": tc.tolist(),
        "extentMm": extent,
        "fourChamber": {"normal": n.tolist(), "pointM": apex.tolist(), "targetM": target.tolist(), "distanceM": 0.28, "offMm": 130},
    }


parts["_frame"] = frame()
for ob in keep:
    ob.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_texcoords=False,
    export_normals=True,
    export_materials="EXPORT",
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
    export_extras=False,
    export_meshopt_compression_enable=True,
)
with open(parts_out, "w", encoding="utf-8", newline="\n") as f:
    json.dump(parts, f, indent=1)
tri = sum(p["triangles"] for k, p in parts.items() if not k.startswith("_"))
log("exported", len(parts) - 1, "meshes", tri, "triangles", os.path.getsize(out), "bytes ->", out)
