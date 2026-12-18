"""Stage 1 of heart anatomy v3: import, clean, align and split the BodyParts3D heart (Blender 5.2, headless).

  blender -b --factory-startup --python build_sourced.py

1. Import every element file listed in registry_sourced.py; scale mm -> m (the axes already match the Blender frame,
   see common.py).
2. Clean: merge exactly coincident vertices (the OBJ files are split along seams; 0.001 mm closes them), drop small
   detached shells (junk fragments: < 2 % of the part's largest shell and < 60 vertices), make normals point outward.
3. Join the element files of each structure into one object named by its structure id.
4. Align: one rigid transform (rotation + translation, no scaling) from landmarks to the Explorer frame of the HRA
   models, so cameras and cuts sit the same way: LV apex, aortic valve centre, and the four chamber centres.
5. Split the shared ventricular wall (FJ2428) into the LV free wall, the RV free wall and the muscular interventricular
   septum, by the nearest blood pool (BodyParts3D cavity meshes) and the septum's two-sided contact.
Saves assets-source/work/01_sourced.blend and prints diagnostics.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from common import BP3D_OBJ, BP3D_TO_BLENDER, from_model, log, relabel_islands, reset, save, to_model
from registry_sourced import CAVITIES, SOURCED

MERGE_M = 1e-6


def shells_of(bm):
    seen, out = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        stack, comp = [v], [v]
        seen.add(v)
        while stack:
            x = stack.pop()
            for e in x.link_edges:
                o = e.other_vert(x)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
                    comp.append(o)
        out.append(comp)
    return out


def import_clean(fj):
    bpy.ops.wm.obj_import(filepath=os.path.join(BP3D_OBJ, fj + ".obj"), forward_axis="Y", up_axis="Z")
    ob = bpy.context.selected_objects[0]
    ob.name = fj
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(BP3D_TO_BLENDER)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=MERGE_M)
    sh = shells_of(bm)
    big = max(len(s) for s in sh)
    junk = [v for s in sh if len(s) < 0.02 * big and len(s) < 60 for v in s]
    if junk:
        bmesh.ops.delete(bm, geom=junk, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(ob.data)
    bm.free()
    ob.matrix_world = Matrix.Identity(4)
    for m in list(ob.data.materials):
        pass
    ob.data.materials.clear()
    return ob


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def verts_np(ob):
    n = len(ob.data.vertices)
    a = np.empty(n * 3)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def bvh(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t


def kabsch(P, Q):
    """Rigid transform R, t minimising |R p + t - q| (no scaling); also returns the best uniform scale for reference."""
    cp, cq = P.mean(0), Q.mean(0)
    H = (P - cp).T @ (Q - cq)
    U, S, Vt = np.linalg.svd(H)
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    D = np.diag([1, 1, d])
    R = Vt.T @ D @ U.T
    t = cq - R @ cp
    scale = (S * np.diag(D)).sum() / ((P - cp) ** 2).sum()
    return R, t, scale


reset()
objs = {}
src_cache = {}
for sid, (layer, cat, tissue, name, fjs, fma, label) in SOURCED.items():
    if sid in ("right-ventricle", "interventricular-septum", "interatrial-septum"):
        continue  # split below from the imports of FJ2428 (ventricular wall) and the two atrial walls
    parts = [import_clean(fj) for fj in fjs]
    objs[sid] = join(parts, "ventricular-wall" if sid == "left-ventricle" else sid)
cav = {k: join([import_clean(fj)], "cavity-" + k) for k, fj in CAVITIES.items()}
log("imported", len(objs), "structures")

# ---- 4. rigid alignment to the HRA Explorer frame ----
wall = objs["left-ventricle"]
mitral = np.vstack([verts_np(objs["mitral-anterior-leaflet"]), verts_np(objs["mitral-posterior-leaflet"])]).mean(0)
W = verts_np(wall)
apex = W[np.argmax(((W - mitral) ** 2).sum(1))]
aortic = np.vstack([verts_np(objs[k]) for k in ("aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c")]).mean(0)
P = np.array([apex, aortic] + [verts_np(cav[k]).mean(0) for k in ("ra", "la", "rv", "lv")])
HRA_MODEL = {  # model frame, metres: lvSection.ts apex, heart-male.v1.json centroids
    "apex": (0.05423621088266373, -0.040431007742881775, 0.04555666446685791),
    "aortic": (-0.0098, 0.0211, -0.0097),
    "ra": (-0.04, 0.0043, 0.0032),
    "la": (-0.0063, 0.0207, -0.0329),
    "rv": (0.0022, -0.0174, 0.0269),
    "lv": (0.0267, -0.0145, 0.0058),
}
Q = np.array([list(from_model(HRA_MODEL[k])) for k in ("apex", "aortic", "ra", "la", "rv", "lv")])
R, t, s_ref = kabsch(P, Q)
res = np.linalg.norm((P @ R.T + t) - Q, axis=1) * 1000
log("alignment residuals mm", dict(zip(["apex", "aortic", "ra", "la", "rv", "lv"], res.round(1))), "best uniform scale (not applied)", round(s_ref, 3))
M = Matrix(((*R[0], t[0]), (*R[1], t[1]), (*R[2], t[2]), (0, 0, 0, 1)))
for ob in list(objs.values()) + list(cav.values()):
    ob.data.transform(M)
    ob.data.update()

# ---- 5. split the ventricular wall ----
tl, tr = bvh(cav["lv"]), bvh(cav["rv"])


def inside(tree, p):
    """True if p is inside the closed blood-pool surface (outward normals): nearest-point normal test."""
    loc, nrm, _, d = tree.find_nearest(p)
    return loc is not None and (p - loc).dot(nrm) < 0


def faces_into(tree, ob_or_bm_faces, off=0.0008, near_mm=4.0, wall=None):
    """
    Faces of a closed wall that line a blood pool (the endocardial surface). A face qualifies when the ray along its
    outward normal meets the wall again (it faces into an enclosed space) and the space just in front of it is inside
    the pool. Exterior faces send their ray out of the heart; the pool test alone is unreliable because the
    BodyParts3D pool meshes overlap the wall surfaces in places.
    """
    out = set()
    for f in ob_or_bm_faces:
        c = f.calc_center_median()
        if tree.find_nearest(c)[3] * 1000 > near_mm:
            continue
        if wall is not None:
            hit = wall.ray_cast(c + f.normal * 0.0002, f.normal, 0.15)
            if hit[0] is None:
                continue
            probe = c + f.normal * min(hit[3] / 2, 0.005)
        else:
            probe = c + f.normal * off
        if inside(tree, probe):
            out.add(f.index)
    return out

bm = bmesh.new()
bm.from_mesh(wall.data)
bm.faces.ensure_lookup_table()
SEPT_MM = 17.0  # beyond the thickest septum (normal adult <= 12 mm) plus the trabecular layer
ENDO_MM = 3.0
label = {}
wall_tree = BVHTree.FromBMesh(bm)
endo_l, endo_r = faces_into(tl, bm.faces, wall=wall_tree), faces_into(tr, bm.faces, wall=wall_tree)
endo = {f.index: (f.index in endo_l or f.index in endo_r) for f in bm.faces}
for f in bm.faces:
    c = f.calc_center_median()
    dl = tl.find_nearest(c)[3] * 1000
    dr = tr.find_nearest(c)[3] * 1000
    side = "L" if dl < dr else "R"
    e = endo[f.index]
    label[f.index] = "S" if e and max(dl, dr) < SEPT_MM else side
for _ in range(4):  # majority smoothing of the borders
    new = {}
    for f in bm.faces:
        votes = {}
        for e in f.edges:
            for g in e.link_faces:
                if g is not f:
                    votes[label[g.index]] = votes.get(label[g.index], 0) + 1
        best = max(votes, key=votes.get) if votes else label[f.index]
        new[f.index] = best if votes.get(best, 0) >= 2 and best != label[f.index] else label[f.index]
    label = new
# label islands the smoothing leaves (slivers that would float free of their part in a cut view) join their neighbours
log("wall label islands relabelled", relabel_islands(bm, label, 400))
counts = {k: sum(1 for v in label.values() if v == k) for k in "LRS"}
log("wall faces L/R/S", counts)


side_layer = bm.faces.layers.int.new("side")
CODE = {"L": 1, "R": 2, "S": 3}
for f in bm.faces:
    f[side_layer] = CODE[label[f.index]]


def piece(name, keep):
    b = bm.copy()
    lay_side = b.faces.layers.int["side"]
    bmesh.ops.delete(b, geom=[f for f in b.faces if f[lay_side] not in {CODE[k] for k in keep}], context="FACES")
    me = bpy.data.meshes.new(name)
    b.to_mesh(me)
    b.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# endocardial faces are recorded for the paler endocardium colour (export.py reads the attribute)
lay = bm.faces.layers.int.new("endocardial")
for f in bm.faces:
    f[lay] = 1 if endo[f.index] else 0
objs["left-ventricle"] = piece("left-ventricle", "L")
objs["right-ventricle"] = piece("right-ventricle", "R")
objs["interventricular-septum"] = piece("interventricular-septum", "S")
bm.free()
bpy.data.objects.remove(wall)

# wall thickness: epicardial faces of each free wall, distance to their own cavity (median, mm)
for sid, tree in (("left-ventricle", tl), ("right-ventricle", tr)):
    ob = objs[sid]
    d = []
    for p in ob.data.polygons:
        c = Vector(p.center)
        dd = tree.find_nearest(c)[3] * 1000
        if not inside(tree, c + Vector(p.normal) * 0.0008) and dd < 25:
            d.append(dd)
    d = np.array(d)
    log(sid, "epicardial-to-cavity mm: median", round(float(np.median(d)), 1), "p10", round(float(np.percentile(d, 10)), 1), "p90", round(float(np.percentile(d, 90)), 1))

# atria: endocardial faces (inside test) and the interatrial septum, cut out of both atrial walls where the wall faces
# its own cavity and the other atrium's cavity lies within the septal thickness
tra, tla = bvh(cav["ra"]), bvh(cav["la"])
IAS_MM = 9.0
ias_pieces = []
for sid, own, other in (("right-atrium", tra, tla), ("left-atrium", tla, tra)):
    ob = objs[sid]
    b = bmesh.new()
    b.from_mesh(ob.data)
    b.faces.ensure_lookup_table()
    e = faces_into(own, b.faces, near_mm=5.0, wall=BVHTree.FromBMesh(b))
    sept = {f.index for f in b.faces if f.index in e and other.find_nearest(f.calc_center_median())[3] * 1000 < IAS_MM}
    # keep the largest connected septal patch only (stray faces near the other atrium elsewhere are not septum)
    seen, comps = set(), []
    for i in sept:
        if i in seen:
            continue
        stack, comp = [i], []
        seen.add(i)
        while stack:
            j = stack.pop()
            comp.append(j)
            for ed in b.faces[j].edges:
                for g in ed.link_faces:
                    if g.index in sept and g.index not in seen:
                        seen.add(g.index)
                        stack.append(g.index)
        comps.append(comp)
    sept = set(max(comps, key=len)) if comps else set()
    lay = b.faces.layers.int.new("endocardial")
    tag = b.faces.layers.int.new("septal")
    for f in b.faces:
        f[lay] = 1 if f.index in e else 0
        f[tag] = 1 if f.index in sept else 0
    part = b.copy()
    ptag = part.faces.layers.int["septal"]
    bmesh.ops.delete(part, geom=[f for f in part.faces if not f[ptag]], context="FACES")
    bmesh.ops.delete(b, geom=[f for f in b.faces if f[tag]], context="FACES")
    b.to_mesh(ob.data)
    b.free()
    ias_pieces.append(part)
    log(sid, "endocardial faces", len(e), "septal faces", len(sept))
ias = bmesh.new()
for part in ias_pieces:
    me = bpy.data.meshes.new("tmp")
    part.to_mesh(me)
    ias.from_mesh(me)
    bpy.data.meshes.remove(me)
    part.free()
me = bpy.data.meshes.new("interatrial-septum")
ias.to_mesh(me)
ias.free()
ob = bpy.data.objects.new("interatrial-septum", me)
bpy.context.scene.collection.objects.link(ob)
objs["interatrial-septum"] = ob


# ---- trims: long vessel ends cut and capped flat (one plane each, in the model frame) ----
def trim(sid, point_model, normal_model):
    """Removes the part of a vessel beyond the plane (normal points to the removed side) and caps the cut."""
    ob = objs[sid]
    b = bmesh.new()
    b.from_mesh(ob.data)
    co, no = from_model(point_model), from_model(normal_model).normalized()
    geom = b.verts[:] + b.edges[:] + b.faces[:]
    bmesh.ops.bisect_plane(b, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
    bnd = [e for e in b.edges if e.is_boundary]
    if bnd:
        filled = bmesh.ops.holes_fill(b, edges=bnd, sides=0)
        bmesh.ops.triangulate(b, faces=filled["faces"])
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    # drop anything left detached beyond the cut
    b.to_mesh(ob.data)
    b.free()


def lowest(sid):
    V = verts_np(objs[sid])
    return [list(to_model(v)) for v in V]


# IVC: keep 25 mm below its junction with the right atrium (the highest IVC point inside 3 mm of the RA wall)
ra_tree = bvh(objs["right-atrium"])
V = verts_np(objs["inferior-vena-cava"])
near = [v for v in V if ra_tree.find_nearest(Vector(v))[3] < 0.003]
junction_z = min(v[2] for v in near) if near else V[:, 2].max() - 0.02
trim("inferior-vena-cava", to_model((0, 0, junction_z - 0.025)), (0, -1, 0))
# descending aorta: keep 45 mm below the lowest point of the arch
arch_low = verts_np(objs["aortic-arch"])[:, 2].min()
trim("descending-aorta", to_model((0, 0, arch_low - 0.045)), (0, -1, 0))
log("trimmed IVC and descending aorta")

# ---- display names from measured positions (the FMA labels use older attitudinal names) ----
def centroid_model(sid):
    return np.array(list(to_model(Vector(verts_np(objs[sid]).mean(0)))))


def closest_point_to(sid, target_model):
    V = np.array([list(to_model(Vector(v))) for v in verts_np(objs[sid])])
    return V[np.argmin(((V - target_model) ** 2).sum(1))]


aortic_ids = ["aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c"]
root = np.mean([centroid_model(k) for k in aortic_ids], 0)
rca_ostium = closest_point_to("right-coronary-artery", root)
lm_ostium = closest_point_to("left-main-coronary-artery", root)
dist = {k: (np.linalg.norm(centroid_model(k) - rca_ostium), np.linalg.norm(centroid_model(k) - lm_ostium)) for k in aortic_ids}
right = min(aortic_ids, key=lambda k: dist[k][0])
left = min([k for k in aortic_ids if k != right], key=lambda k: dist[k][1])
nonc = [k for k in aortic_ids if k not in (right, left)][0]
names = {right: "Aortic valve: right coronary cusp", left: "Aortic valve: left coronary cusp", nonc: "Aortic valve: non-coronary cusp"}
log("aortic cusps", {k: names[k] for k in aortic_ids}, "ostium distances mm", {k: [round(d * 1000, 1) for d in dist[k]] for k in aortic_ids})
pulm_ids = ["pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c"]
proot = np.mean([centroid_model(k) for k in pulm_ids], 0)
rel = {k: centroid_model(k) - proot for k in pulm_ids}
anterior = max(pulm_ids, key=lambda k: rel[k][2])
rest = sorted([k for k in pulm_ids if k != anterior], key=lambda k: rel[k][0])
names.update({anterior: "Pulmonary valve: anterior cusp", rest[0]: "Pulmonary valve: right cusp", rest[1]: "Pulmonary valve: left cusp"})
log("pulmonary cusps", {k: names[k] for k in pulm_ids})
pa, pb = centroid_model("lv-papillary-muscle-a"), centroid_model("lv-papillary-muscle-b")
# Posteromedial = the medial one, arising from the inferior wall next to the septum; anterolateral = the lateral
# free-wall one (circumflex territory). "More anterior" is not a usable test in this heart's orientation.
# Note: the source label on FJ2418 (lv-papillary-muscle-a) reads "anterolateral head", which its position contradicts.
# Measured as the angle around the LV long axis (mitral centre to apex) from the septum direction.
lv_w = verts_np(objs["left-ventricle"])
mit = np.vstack([verts_np(objs["mitral-anterior-leaflet"]), verts_np(objs["mitral-posterior-leaflet"])]).mean(0)
lv_apex = lv_w[np.argmax(((lv_w - mit) ** 2).sum(1))]
lv_ax = (mit - lv_apex) / np.linalg.norm(mit - lv_apex)

def around_axis(p):
    d = p - mit
    d = d - (d @ lv_ax) * lv_ax
    return d / np.linalg.norm(d)

to_sep = around_axis(verts_np(objs["interventricular-septum"]).mean(0))
sep = {k: float(np.degrees(np.arccos(np.clip(around_axis(verts_np(objs[k]).mean(0)) @ to_sep, -1, 1)))) for k in ("lv-papillary-muscle-a", "lv-papillary-muscle-b")}
pm, al = sorted(sep, key=sep.get)
log("LV papillary angle from the septum around the LV axis (deg)", {k: round(v) for k, v in sep.items()})
names.update({al: "Anterolateral papillary muscle (LV)", pm: "Posteromedial papillary muscle (LV)"})
log("LV papillary", {al: "anterolateral", pm: "posteromedial"}, "centroids", pa.round(4).tolist(), pb.round(4).tolist())
for k, n in names.items():
    objs[k]["display_name"] = n

# landmarks in the model frame for the manifest and later stages
W = np.vstack([verts_np(objs[k]) for k in ("left-ventricle", "interventricular-septum")])
mitral = np.vstack([verts_np(objs["mitral-anterior-leaflet"]), verts_np(objs["mitral-posterior-leaflet"])]).mean(0)
apex = W[np.argmax(((W - mitral) ** 2).sum(1))]
log("LV apex (model frame)", [round(x, 5) for x in to_model(apex)], "mitral centre", [round(x, 5) for x in to_model(mitral)])
for k, ob in cav.items():
    ob.hide_render = True
    ob.hide_set(True)
save("01_sourced.blend")
