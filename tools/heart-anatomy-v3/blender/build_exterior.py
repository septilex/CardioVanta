"""
Stage 6: the exterior. Reads 05_refined.blend (and the solid vessel casts of 01_sourced.blend), writes 06_exterior.blend.

  blender -b --factory-startup --python build_exterior.py

The shaping itself is exterior/exterior_shape.py, which needs scipy and scikit-image (exterior/requirements.txt). Name a
Python that has them in EXTERIOR_PYTHON. This script only hands the meshes over and takes them back: every object, its
name and its face flags stay. docs/explorer-redesign/PHASE-D1.md says what changes and what it is based on.
"""
import os
import subprocess
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import TOOL, WORK, log, open_blend, save  # noqa: E402

VESSELS = {  # most triangles kept
    "ascending-aorta": 15000, "aortic-arch": 22000, "descending-aorta": 9000, "brachiocephalic-trunk": 6000, "left-common-carotid-artery": 3000,
    "left-subclavian-artery": 3000, "pulmonary-trunk": 14000, "left-pulmonary-artery": 13000, "right-pulmonary-artery": 13000,
    "superior-vena-cava": 7000, "inferior-vena-cava": 7000, "right-superior-pulmonary-vein": 7000, "right-inferior-pulmonary-vein": 7000,
    "left-superior-pulmonary-vein": 7000, "left-inferior-pulmonary-vein": 7000,
}
CASTS = tuple(VESSELS) + ("coronary-sinus",)
AURICLE = 15000
TREES = {"arteries": 76000, "veins": 52000}
FAT = 60000
SMALL = {"lv-papillary-muscle-a": 5000, "ligamentum-arteriosum": 1500}
FLAGS = ("endocardial", "side", "septal")


def arrays(ob):
    me = ob.data
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    M = np.array(ob.matrix_world)
    f, p = np.empty(len(me.loop_triangles) * 3, int), np.empty(len(me.loop_triangles), int)
    me.loop_triangles.foreach_get("vertices", f)
    me.loop_triangles.foreach_get("polygon_index", p)
    return (v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) * 1000, f.reshape(-1, 3), p


def new_mesh(name, v, f):
    me = bpy.data.meshes.new(name)
    me.from_pydata((v / 1000).tolist(), [], f.tolist())
    return me


def decimate(me, most):
    if len(me.polygons) <= most:
        return me
    ob = bpy.data.objects.new("tmp", me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio = most / len(me.polygons)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier="d")
    me = ob.data
    bpy.data.objects.remove(ob)
    return me


def tree_parts(what, most):
    """Thins a whole vessel tree as one surface, then cuts it into its branches: neighbours share their edge exactly, and
    each keeps the normals of the whole, so no seam shows."""
    me = new_mesh(what, new[f"tree:{what}|v"], new[f"tree:{what}|f"])
    me.attributes.new("part", "INT", "FACE").data.foreach_set("value", new[f"tree:{what}|face"].astype(int))
    me = decimate(me, most)
    me.calc_loop_triangles()
    v, f = np.empty(len(me.vertices) * 3), np.empty(len(me.loop_triangles) * 3, int)
    me.vertices.foreach_get("co", v)
    me.loop_triangles.foreach_get("vertices", f)
    part = np.empty(len(me.polygons), int)
    me.attributes["part"].data.foreach_get("value", part)
    poly_ = np.empty(len(me.loop_triangles), int)
    me.loop_triangles.foreach_get("polygon_index", poly_)
    v, f, part = v.reshape(-1, 3), f.reshape(-1, 3), part[poly_]
    n = np.zeros_like(v)
    flat = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], flat)
    n /= np.maximum(np.linalg.norm(n, axis=1), 1e-15)[:, None]
    out = {}
    for k, name in enumerate(new[f"tree:{what}|names"].tolist()):
        used, inv = np.unique(f[part == k], return_inverse=True)
        one = new_mesh(name, v[used] * 1000, inv.reshape(-1, 3))
        for p in one.polygons:
            p.use_smooth = True
        one.normals_split_custom_set_from_vertices(n[used].tolist())
        out[name] = one
    bpy.data.meshes.remove(me)
    return out


def joined(a, b):
    """a followed by b, with a's face flags (0 on b)."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(a)
    n = len(bm.faces)
    bm.from_mesh(b)
    bm.faces.ensure_lookup_table()
    for flag in FLAGS:
        lay = bm.faces.layers.int.get(flag)
        if lay is not None:
            for f in bm.faces[n:]:
                f[lay] = 0
    bm.to_mesh(a)
    bm.free()


open_blend("05_refined.blend")
names = [o.name for o in bpy.data.objects if o.type == "MESH"]
data, poly = {}, {}
for n in names:
    data[n + "|v"], data[n + "|f"], poly[n] = arrays(bpy.data.objects[n])
with bpy.data.libraries.load(os.path.join(WORK, "01_sourced.blend")) as (src, dst):
    dst.objects = [n for n in src.objects if n in CASTS]
    wanted = list(dst.objects)
for n, ob in zip(wanted, dst.objects):
    data[f"cast:{n}|v"], data[f"cast:{n}|f"], _ = arrays(ob)
    bpy.data.objects.remove(ob)
assert len(wanted) == len(CASTS), set(CASTS) - set(wanted)
give, take = os.path.join(WORK, "06_in.npz"), os.path.join(WORK, "06_out.npz")
np.savez(give, **data)
subprocess.run([os.environ.get("EXTERIOR_PYTHON", "python"), "-I", os.path.join(TOOL, "exterior", "exterior_shape.py"), give, take], check=True)
new = np.load(take)
in_tree = set()

for what, most in TREES.items():
    for n, me in tree_parts(what, most).items():
        ob = bpy.data.objects.get(n)
        if ob is None:
            ob = bpy.data.objects.new(n, me)
            bpy.context.scene.collection.objects.link(ob)
            names.append(n)
        else:
            stale = ob.data
            ob.data = me
            ob.matrix_world.identity()
            bpy.data.meshes.remove(stale)
        me.name = n
        in_tree.add(n)
        log(f"{n}: {len(me.polygons)} faces of the {what}")

for n in names:
    if n in in_tree:
        continue
    ob = bpy.data.objects[n]
    old = ob.data
    v, f, parent = new[n + "|v"], new[n + "|f"], new[n + "|p"]
    same = n not in VESSELS and len(v) == len(old.vertices) and len(f) == len(poly[n])
    if same:
        local = (np.c_[v / 1000, np.ones(len(v))] @ np.linalg.inv(np.array(ob.matrix_world)).T)[:, :3]
        old.vertices.foreach_set("co", local.ravel())
        me = old
    else:
        me = new_mesh(n, v, f)
        for flag in FLAGS:
            att = old.attributes.get(flag)
            if att is None or n in VESSELS:
                continue
            values = np.empty(len(old.polygons), int)
            att.data.foreach_get("value", values)
            me.attributes.new(flag, "INT", "FACE").data.foreach_set("value", np.where(parent >= 0, values[poly[n][parent]], 0))
        if n in ("left-atrium", "right-atrium"):  # the rim of a vein's opening keeps the shading of the wall around it
            kinds = {}
            for p in me.polygons:
                for key in p.edge_keys:
                    kinds.setdefault(key, set()).add(parent[p.index] >= 0)
            me.attributes.new("sharp_edge", "BOOLEAN", "EDGE").data.foreach_set("value", [len(kinds[e.key]) > 1 for e in me.edges])
        if n in VESSELS:
            me = decimate(me, VESSELS[n])
        if n == "epicardial-fat":
            me = decimate(me, FAT)
        if n in SMALL:
            me = decimate(me, SMALL[n])
        ob.data = me
        ob.matrix_world.identity()
        bpy.data.meshes.remove(old)
    if n + "+auricle|v" in new.files:
        extra = decimate(new_mesh("auricle", new[n + "+auricle|v"], new[n + "+auricle|f"]), AURICLE)
        joined(me, extra)
        bpy.data.meshes.remove(extra)
    for stale in ("custom_normal", "sharp_face"):
        if stale in me.attributes:
            me.attributes.remove(me.attributes[stale])
    me.name = n
    me.update()
    log(f"{n}: {'moved' if same else 'rebuilt'}, {len(me.polygons)} faces")
assert sorted(o.name for o in bpy.data.objects if o.type == "MESH") == sorted(names), "an object was lost or renamed"
save("06_exterior.blend")
