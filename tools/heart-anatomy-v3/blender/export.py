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
    "aorta": "#c27d6e",
    "pulmonaryArtery": "#b98a8c",
    "pulmonaryVein": "#8f4f5b",
    "vena": "#5a4d6e",
    "fat": "#d9b27c",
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


def occlusion(ob, tree):
    """Share of the sky each vertex sees: 28 rays over its outer hemisphere, blocked by any other surface within 14 mm
    (nearer blockers count more). The sunflower directions are fixed, so the result is the same on every export."""
    me = ob.data
    ga = math.pi * (3 - math.sqrt(5))
    out = np.ones(len(me.vertices))
    far = 0.014
    for i, v in enumerate(me.vertices):
        n = v.normal
        if n.length < 0.5:
            continue
        u = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
        w = n.cross(u)
        o = v.co + n * 0.00025
        hit = 0.0
        for k in range(28):
            r = math.sqrt((k + 0.5) / 28)  # cosine weighted
            a = k * ga
            d = tree.ray_cast(o, u * (r * math.cos(a)) + w * (r * math.sin(a)) + n * math.sqrt(1 - r * r), far)[3]
            if d is not None:
                hit += 1 - d / far * 0.7
        out[i] = 1 - hit / 28
    return out


def bake_colours(ob, tissue, ao):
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
    broad = 0.05 if tissue in ("ventricle", "atrium", "vena") else 0.08  # slow drift of tone across a structure
    # pale, thin parts are also looked at on their own: baked shade from their surroundings would turn them grey
    depth = 0.1 if tissue in ("valve", "fibrous", "chorda") else 0.34
    for p in me.polygons:
        c = endo if flag is not None and flag[p.index] else base
        for li in p.loop_indices:
            v = vco[me.loops[li].vertex_index]
            n = noise.noise(v * 180.0) * 0.6 + noise.noise(v * 700.0) * 0.4
            m = noise.noise(v * 38.0) * 0.7 + noise.noise(v * 85.0) * 0.3
            o = ao[me.loops[li].vertex_index]
            tone = np.array([1 + broad * m, 1 + broad * 1.7 * m, 1 + broad * 1.1 * m])  # lighter areas are also warmer
            out[li, :3] = np.clip(c * (1 + var * n) * tone * (1 - depth * (1 - o)), 0, 1)
            out[li, 3] = 1 - 1.6 * depth * (1 - o)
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


def chamber_openings():
    """Where each chamber is opened for the Internal View: a plane near the middle of its blood space, facing the wall
    that is taken away (Blender frame: +X left, +Y posterior, +Z superior), and the radius the camera must fit."""
    # chamber: (toward the viewer, how far beyond the blood space's centre the plane lies, in metres)
    views = {
        "right-atrium": ("cavity-ra", (-1.0, -0.35, 0.08), 0.004),  # the free wall: looks at the septum and the valve
        "right-ventricle": ("cavity-rv", (-0.10, -1.0, 0.12), 0.0106),  # the anterior wall; clear of the aorta, also while it swells with each beat
        "left-atrium": ("cavity-la", (0.10, 1.0, 0.25), 0.004),  # the posterior wall between the pulmonary veins
        "left-ventricle": ("cavity-lv", (0.95, 0.15, 0.10), 0.003),  # the lateral wall: looks at the septum
    }
    # the left ventricle is opened along its long axis, square to the four-chamber plane, so both papillary muscles, the
    # mitral valve and the outflow lie in view
    V_ = {k: np.array([list(v.co) for n in names for v in bpy.data.objects[n].data.vertices]) for k, names in
          {"m": ("mitral-anterior-leaflet", "mitral-posterior-leaflet"), "t": ("tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet"), "w": ("left-ventricle",)}.items()}
    mc, tc = V_["m"].mean(0), V_["t"].mean(0)
    u = V_["w"][np.argmax(((V_["w"] - mc) ** 2).sum(1))] - mc
    n = np.cross(u, np.cross(u, tc - mc))  # in the four-chamber plane, at right angles to the long axis
    views["left-ventricle"] = ("cavity-lv", tuple(n if n @ (mc - tc) > 0 else -n), 0.007)
    out = {}
    for chamber, (name, d, off) in views.items():
        X = np.array([list(v.co) for v in bpy.data.objects[name].data.vertices])
        c, n = (X.min(0) + X.max(0)) / 2, np.array(d) / np.linalg.norm(d)
        rel = X - c
        flat = rel - np.outer(rel @ n, n)
        out[chamber] = {"normal": list(to_model(n)), "pointM": list(to_model(c + n * off)), "targetM": list(to_model(c + n * off)),
                        "distanceM": 0.16, "offMm": 130, "radiusM": float(np.linalg.norm(flat, axis=1).max() + 0.010)}
    # seen a little from the front of its opening, where the fossa ovalis and the valve both face the camera
    out["right-atrium"]["viewFrom"] = list(to_model(np.array((-0.80, -0.72, 0.12))))
    return out


INTERIOR = chamber_openings()


def blood_tree():
    import bmesh
    from mathutils.bvhtree import BVHTree

    bm = bmesh.new()
    for n in ("cavity-la", "cavity-lv", "cavity-ra", "cavity-rv"):
        bm.from_mesh(bpy.data.objects[n].data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


BLOOD = blood_tree()
keep = []
for ob in list(bpy.data.objects):
    if ob.type != "MESH" or ob.name not in STRUCTURES:
        bpy.data.objects.remove(ob)
        continue
    keep.append(ob)
WALLS = ("left-ventricle", "right-ventricle", "interventricular-septum", "right-atrium", "left-atrium", "interatrial-septum")


def complete_endocardium():
    """The stage-1 endocardial flag misses patches where the BodyParts3D blood pools do not fill the chambers. Any wall
    face whose outward normal runs across a blood pool to another chamber wall (within 12 cm) lines a chamber, so it is
    flagged too; exterior faces send their ray out of the heart, or across open space to a neighbour (an auricle to the
    ventricle below it)."""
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
            pool = BLOOD.ray_cast(Vector(p.center) + nrm * 0.0003, nrm, 0.12)
            if hit[0] is not None and hit[1].dot(nrm) < 0 and pool[0] is not None and pool[3] < hit[3]:
                flag[p.index] = 1
                added += 1
        if n.endswith("atrium"):  # lone patches of either kind take the colour round them: a few outer faces deep in the
            # cleft between the atria pass the test, and a few lining faces fail it
            for side in (1, 0):
                edge, root = {}, list(range(len(flag)))

                def top(i):
                    while root[i] != i:
                        root[i] = root[root[i]]
                        i = root[i]
                    return i

                for p in me.polygons:
                    if flag[p.index] == side:
                        for k in p.edge_keys:
                            root[top(p.index)] = top(edge.setdefault(k, p.index))
                size = {}
                for i, x in enumerate(flag):
                    if x == side:
                        size[top(i)] = size.get(top(i), 0) + 1
                lone = [i for i, x in enumerate(flag) if x == side and size[top(i)] < 60]
                for i in lone:
                    flag[i] = 1 - side
                added += len(lone) * (1 if side == 0 else -1)
        att.data.foreach_set("value", flag)
        log(f"endocardium {n}: +{added} faces flagged ({sum(flag)}/{len(flag)})")


complete_endocardium()
specks = {ob.name: drop_specks(ob) for ob in keep}
log("detached specks and duplicate pieces removed", {k: v for k, v in specks.items() if v})
import bmesh  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

SACS = ("fibrous-pericardium", "parietal-serous-pericardium")  # wrap the whole heart: they must not shade it
_all = bmesh.new()
for ob in keep:
    if ob.name not in SACS:
        _all.from_mesh(ob.data)
ALL = BVHTree.FromBMesh(_all)
_all.free()
_bare = bmesh.new()  # the walls are too coarse to carry the shade of the thin vessels and the fat lying on them: it comes out as spikes
for ob in keep:
    if ob.name not in SACS and STRUCTURES[ob.name]["category"] not in ("coronary-artery", "cardiac-vein", "fat"):
        _bare.from_mesh(ob.data)
BARE = BVHTree.FromBMesh(_bare)
_bare.free()
def soften_joins():
    # Smooth shading across touching vessel segments without welding their selectable IDs.
    from mathutils.kdtree import KDTree
    for group in [
        # Aorta and pulmonary tree already carry common normals from Stage 7.
        ("left-atrium", "left-inferior-pulmonary-vein","left-superior-pulmonary-vein",
         "right-inferior-pulmonary-vein","right-superior-pulmonary-vein"),
    ]:
        meshes = [bpy.data.objects[n].data for n in group]
        points = [(m,v.co.copy(),v.normal.copy()) for m in meshes for v in m.vertices]
        tree = KDTree(len(points))
        for i,(_,co,_) in enumerate(points):
            tree.insert(co,i)
        tree.balance()
        for m in meshes:
            if m.name in ("left-atrium","right-ventricle"):
                continue
            normals = []
            for v in m.vertices:
                normal = v.normal.copy()
                for _,j,dist in tree.find_range(v.co,.0022):
                    other,_,direction = points[j]
                    if other != m and direction.dot(v.normal)>.45:
                        normal += direction * (.7 * (1 - dist/.0022))
                normals.append(normal.normalized())
            m.normals_split_custom_set_from_vertices(normals)


if stage == "07_living.blend":
    soften_joins()
parts = {}
for ob in keep:
    s = STRUCTURES[ob.name]
    ob.data.name = ob.name
    ao = np.ones(len(ob.data.vertices)) if ob.name in SACS else occlusion(ob, BARE if s["tissue"] in ("ventricle", "atrium") else ALL)
    bake_colours(ob, s["tissue"], ao)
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
    """LV long axis (apex -> mitral annulus centre) and the whole-heart cut planes, in the model frame."""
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
    # Four-chamber: the plane through the LV apex and both inflow valves only grazes this model's atria. This one, 6 mm
    # below the mean of the four cavity centres and tilted 10 degrees from it, opens all four near their widest (section
    # areas, mm2: RA 1154, LA 1046, RV 2298, LV 2405). It was picked by scanning elevation, azimuth and depth.
    elevation, azimuth = np.radians([64, 50])
    n = np.array([np.sin(azimuth) * np.cos(elevation), np.sin(elevation), np.cos(azimuth) * np.cos(elevation)])
    four_point = np.array([-.0056, -.00495, -.00083]) - .006 * n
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
        "interior": INTERIOR,
        "fourChamber": {"normal": n.tolist(), "pointM": four_point.tolist(), "targetM": target.tolist(), "distanceM": 0.28, "offMm": 130},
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
