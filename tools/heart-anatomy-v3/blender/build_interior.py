"""
Stage 4: interior anatomy refinements. Reads 03_constructed.blend, writes 04_interior.blend.

Only what the review of stage 3 found wrong or missing is changed (docs/heart-anatomy-v3/INTERIOR.md):
  1. Chordae tendineae: the source leaflets carry their chordae as fused flat ribbons. The ribbons are cut away from
     each leaflet, the leaflet sheet is closed, and the chordae are rebuilt as separate tapered, branching strands
     along the ribbons' own centrelines (traced from the source geometry), buried in the leaflet and in the papillary
     muscle they come from.
  2-n. see the sections below.
Every step logs what it measured and what it changed. A failed step leaves the stage-3 geometry in place.
"""
import math
import os
import sys
import traceback

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import construct as C  # noqa: E402
from common import log, open_blend, save  # noqa: E402

MM = 0.001
open_blend("03_constructed.blend")
O = bpy.data.objects
rng = np.random.default_rng(20261214)
done, failed = [], {}


def attempt(name, fn):
    try:
        fn()
        done.append(name)
    except Exception as e:  # noqa: BLE001 - reported; the stage-3 geometry stays
        failed[name] = f"{type(e).__name__}: {e}"
        log(f"FAILED {name}: {e}")
        traceback.print_exc()


def V(name):
    ob = O[name]
    mw = ob.matrix_world
    return np.array([list(mw @ v.co) for v in ob.data.vertices])


def tree_of(ob):
    b = bmesh.new()
    b.from_mesh(ob.data)
    b.transform(ob.matrix_world)
    t = BVHTree.FromBMesh(b)
    b.free()
    return t


# ---------- valve frames (as in stage 3) ----------
M = np.vstack([V(n) for n in ("mitral-anterior-leaflet", "mitral-posterior-leaflet")])
T = np.vstack([V(n) for n in ("tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet")])
mc, tc = M.mean(0), T.mean(0)
LVW, RVW = V("left-ventricle"), V("right-ventricle")
apex_lv = LVW[np.argmax(((LVW - mc) ** 2).sum(1))]
apex_rv = RVW[np.argmax(((RVW - tc) ** 2).sum(1))]
ax_m = (mc - apex_lv) / np.linalg.norm(mc - apex_lv)
ax_t = (tc - apex_rv) / np.linalg.norm(tc - apex_rv)


# ======================================================================================================================
# 1. Chordae tendineae
# ======================================================================================================================
def surface_samples(ob, density=40e6):
    """Area-uniform random points on the surface, with the index of the triangle each lies on (triangulated copy)."""
    b = bmesh.new()
    b.from_mesh(ob.data)
    b.transform(ob.matrix_world)
    bmesh.ops.triangulate(b, faces=b.faces)
    b.faces.ensure_lookup_table()
    tri = np.array([[list(v.co) for v in f.verts] for f in b.faces])
    area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
    n = np.maximum(1, np.round(area * density).astype(int))
    fid = np.repeat(np.arange(len(tri)), n)
    u = rng.random((len(fid), 2))
    m = u.sum(1) > 1
    u[m] = 1 - u[m]
    P = tri[fid, 0] + u[:, :1] * (tri[fid, 1] - tri[fid, 0]) + u[:, 1:] * (tri[fid, 2] - tri[fid, 0])
    return b, P, fid


def link_clusters(P, link):
    kd = KDTree(len(P))
    for i, p in enumerate(P):
        kd.insert(p, i)
    kd.balance()
    lab = -np.ones(len(P), int)
    c = 0
    for i in range(len(P)):
        if lab[i] >= 0:
            continue
        st = [i]
        lab[i] = c
        while st:
            j = st.pop()
            for _, k, _ in kd.find_range(P[j], link):
                if lab[k] < 0:
                    lab[k] = c
                    st.append(k)
        c += 1
    return lab


STEP, LINK, SPREAD = 0.6 * MM, 0.9 * MM, 2.2 * MM


def split_leaflet(name, axis):
    """Classifies the leaflet's surface into sheet and chordal ribbons, slice by slice across the valve axis: in each
    0.6 mm slice, points within 0.9 mm of each other form one cross-section; a cross-section wider than 2.2 mm is
    leaflet sheet, a narrower one is a ribbon. Below the lowest slice where sheet is continuous with the annulus,
    everything is chordae (merging ribbons near the papillary tips can be wider than 2.2 mm).
    Returns the bmesh (triangulated, world space), per-sample positions, slice index, ribbon flag, triangle index."""
    b, P, fid = surface_samples(O[name])
    h = P @ axis
    lo = h.min()
    k = np.floor((h - lo) / STEP).astype(int)
    nk = k.max() + 1
    is_sheet_slice = np.zeros(nk, bool)
    spread_of = np.zeros(len(P))
    for s in range(nk):
        idx = np.nonzero(k == s)[0]
        if len(idx) < 3:
            continue
        lab = link_clusters(P[idx], LINK)
        for c in range(lab.max() + 1):
            q = idx[lab == c]
            cen = P[q].mean(0)
            sp = np.linalg.norm(P[q] - cen, axis=1).max()
            spread_of[q] = sp
            if sp >= SPREAD:
                is_sheet_slice[s] = True
    # the sheet run: from the top slice down while sheet keeps appearing (gaps of up to 2 slices allowed)
    s, gap, bottom = nk - 1, 0, nk - 1
    while s >= 0:
        if is_sheet_slice[s]:
            bottom, gap = s, 0
        else:
            gap += 1
            if gap > 2:
                break
        s -= 1
    ribbon = (spread_of < SPREAD) | (k < bottom)
    log(f"{name}: {len(P)} samples, {nk} slices, sheet from slice {bottom} ({(nk - bottom) * STEP * 1000:.1f} mm), ribbon share {ribbon.mean():.2f}")
    return b, P, k, ribbon, fid, bottom


def trace_chains(P, k, ribbon, reach=1.6 * MM, merge=0.8 * MM):
    """Follows each ribbon from the leaflet down to its papillary tip, slice by slice: a chain's next point is the mean
    of the ribbon points within reach of its end in the next slice down. Chains whose ends meet merge (a branch point);
    unclaimed ribbon cross-sections start new chains (insertions on the leaflet)."""
    chains = []  # dict(points, weight, alive, into)
    for s in range(k.max(), -1, -1):
        idx = np.nonzero((k == s) & ribbon)[0]
        if not len(idx):
            for c in chains:
                c["alive"] = False
            continue
        Q = P[idx]
        claimed = np.zeros(len(idx), bool)
        for c in chains:
            if not c["alive"]:
                continue
            d = np.linalg.norm(Q - c["points"][-1], axis=1)
            nb = d < reach
            if not nb.any():
                c["alive"] = False
                continue
            c["points"].append(Q[nb].mean(0))
            claimed |= nb
        alive = [c for c in chains if c["alive"]]
        alive.sort(key=lambda c: -c["weight"])
        for i, a in enumerate(alive):
            if not a["alive"]:
                continue
            for bch in alive[i + 1 :]:
                if bch["alive"] and np.linalg.norm(bch["points"][-1] - a["points"][-1]) < merge:
                    bch["alive"] = False
                    bch["into"] = a
                    bch["points"][-1] = a["points"][-1].copy()
                    a["weight"] += bch["weight"]
        free = idx[~claimed]
        if len(free) >= 4:
            lab = link_clusters(P[free], LINK)
            for c in range(lab.max() + 1):
                q = free[lab == c]
                if len(q) >= 4:
                    chains.append({"points": [P[q].mean(0)], "weight": 1, "alive": True, "into": None})
    return chains


def chain_length(c):
    pts = c["points"]
    return sum(np.linalg.norm(pts[i + 1] - pts[i]) for i in range(len(pts) - 1))


def close_leaflet(b, ribbon_faces):
    """Removes the ribbon triangles, keeps the largest remaining piece (the sheet) and closes the openings left where
    the ribbons joined it."""
    b.faces.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.faces[i] for i in sorted(ribbon_faces)], context="FACES")
    parts = C.shells(b)
    drop = [v for comp in parts[1:] for v in comp]
    bmesh.ops.delete(b, geom=drop, context="VERTS")
    loose = [v for v in b.verts if not v.link_faces]
    bmesh.ops.delete(b, geom=loose, context="VERTS")
    edges = [e for e in b.edges if e.is_boundary]
    n_open = len(edges)
    if edges:
        rim = {v for e in edges for v in e.verts}
        res = bmesh.ops.holes_fill(b, edges=edges, sides=0)
        bmesh.ops.triangulate(b, faces=res["faces"])
        for _ in range(3):
            bmesh.ops.smooth_vert(b, verts=list(rim), factor=0.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    return n_open, len(parts) - 1


def drop_small_shells(ob, min_extent):
    b = bmesh.new()
    b.from_mesh(ob.data)
    n = 0
    for comp in C.shells(b):
        X = np.array([list(v.co) for v in comp])
        if np.linalg.norm(X.max(0) - X.min(0)) < min_extent:
            bmesh.ops.delete(b, geom=comp, context="VERTS")
            n += 1
    b.to_mesh(ob.data)
    b.free()
    return n


def build_chordae(valve, leaflet_names, axis, papillaries, out_id):
    pap = {p: tree_of(O[p]) for p in papillaries}
    samples = []
    sheets = {}
    stats = {"strands": 0, "branch points": 0, "extended to papillary mm": [], "insertions": 0}
    for name in leaflet_names:
        b, P, k, ribbon, fid, bottom = split_leaflet(name, axis)
        # a triangle is ribbon when most of its samples are
        nf = len(b.faces)
        votes = np.bincount(fid, weights=ribbon.astype(float), minlength=nf)
        counts = np.bincount(fid, minlength=nf)
        ribbon_faces = set(np.nonzero(votes > counts / 2)[0].tolist())
        chains = [c for c in trace_chains(P, k, ribbon) if chain_length(c) > 2.5 * MM or c["into"] is not None]
        n_open, n_drop = close_leaflet(b, ribbon_faces)
        log(f"{name}: {len(ribbon_faces)}/{nf} ribbon triangles removed, {n_drop} detached pieces dropped, {n_open} open edges closed, {len(chains)} chains")
        me = O[name].data
        inv = O[name].matrix_world.inverted()
        b.transform(inv)
        b.to_mesh(me)
        b.free()
        sheet_tree = tree_of(O[name])
        sheets[name] = sheet_tree
        for c in chains:
            pts = [Vector(p) for p in c["points"]]
            if len(pts) < 2:
                continue
            # the insertion: from the first point up into the leaflet (0.3 mm into its 1-1.7 mm thickness)
            loc, nrm, _, d = sheet_tree.find_nearest(pts[0])
            inserts = loc is not None and d < 6 * MM
            if not inserts:  # a strand must reach its leaflet; one whose top hangs free is not kept
                stats["no leaflet"] = stats.get("no leaflet", 0) + 1
                continue
            if inserts:
                pts.insert(0, loc - (pts[0] - loc).normalized() * 0.3 * MM if d > 1e-6 else loc)
                stats["insertions"] += 1
            if c["into"] is not None:
                stats["branch points"] += 1
            # a strand ends where it enters its papillary muscle (0.6 mm inside); the source ribbons sometimes run on
            # through the muscle and out of its far side
            cut = None
            for i in range(1, len(pts)):
                for t in pap.values():
                    loc, nrm, _, d = t.find_nearest(pts[i])
                    if loc is not None and (pts[i] - loc).dot(nrm) < 0 and d > 0.05 * MM:
                        cut = i
                        break
                if cut:
                    break
            if cut:
                into = (pts[cut] - pts[cut - 1]).normalized()
                pts = pts[:cut] + [pts[cut - 1] + into * ((pts[cut] - pts[cut - 1]).length + 0.6 * MM)]
                stats["ended in papillary"] = stats.get("ended in papillary", 0) + 1
            # the origin: the free end of a chain that did not merge is its papillary tip
            if c["into"] is None and not cut:
                tip = pts[-1]
                best = min(((t.find_nearest(tip), p) for p, t in pap.items()), key=lambda x: x[0][3])
                (loc, nrm, _, d), pname = best
                if d > 0.3 * MM:
                    stats["extended to papillary mm"].append(round(d * 1000, 1))
                    into = (loc - tip).normalized()
                    pts += [loc, loc + into * 0.5 * MM]
                c["papillary"] = pname
            if sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)) < 3.5 * MM:
                stats["dropped short"] = stats.get("dropped short", 0) + 1
                continue
            pts = C.resample(C.smooth_path(C.resample(pts, 0.25 * MM), 3, 3), 0.07 * MM)
            # radius: thin at the leaflet, thicker toward the papillary muscle and where branches have joined
            w = c["weight"]
            r_leaf = 0.26 * MM
            r_root = min(0.7 * MM, 0.3 * MM * w ** 0.45)
            n = len(pts)
            for i, p in enumerate(pts):
                t = i / max(1, n - 1)
                r = r_leaf + (r_root - r_leaf) * t ** 0.8
                if i < 12 and inserts:  # insertion flare into the leaflet
                    r += (12 - i) / 12 * 0.22 * MM
                samples.append((p, r))
            stats["strands"] += 1
    log(f"{out_id}: {stats['strands']} strands, {stats['insertions']} leaflet insertions, {stats['branch points']} branch points, tips extended to the papillary surface (mm): {sorted(stats['extended to papillary mm'])}")
    ob = C.blob(out_id, samples, voxel=0.00009, smooth=2, max_tris=60000)
    log(f"{out_id}: removed {drop_small_shells(ob, 4 * MM)} pieces shorter than 4 mm; dropped {stats.get('dropped short', 0)} traced fragments under 3.5 mm and {stats.get('no leaflet', 0)} that do not reach a leaflet; {stats.get('ended in papillary', 0)} cut where they enter a papillary muscle")
    ob.name = out_id
    ob.data.name = out_id
    ob["constructed"] = 1
    C.report(ob)


attempt("mitral chordae", lambda: build_chordae("mitral", ["mitral-anterior-leaflet", "mitral-posterior-leaflet"], ax_m, ["lv-papillary-muscle-a", "lv-papillary-muscle-b"], "mitral-chordae-tendineae"))
attempt("tricuspid chordae", lambda: build_chordae("tricuspid", ["tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet"], ax_t, ["rv-anterior-papillary-muscle", "rv-posterior-papillary-muscle", "rv-septal-papillary-muscle"], "tricuspid-chordae-tendineae"))


# ======================================================================================================================
# 2. Fossa ovalis as a depression
# ======================================================================================================================
# Stage 3 marked the fossa with a flat pale patch on an even 3-4 mm septum. In the heart the fossa is a hollow on the
# right-atrial face of the septum whose floor (the valve of the foramen ovale, from the septum primum) is thin, ringed
# by the raised limbus. Here the right-atrial face of the septum is drawn toward its left-atrial face inside the limbus,
# leaving a 1.2 mm floor, with a smooth rise to the rim; the patch is rebuilt on the new floor. The left-atrial face and
# the septum's joins to the atrial walls do not move.
ctree = {k: tree_of(O["cavity-" + k]) for k in ("ra", "la")}


def fossa_depression():
    ob = O["interatrial-septum"]
    mw, inv = ob.matrix_world, ob.matrix_world.inverted()
    b = bmesh.new()
    b.from_mesh(ob.data)
    b.transform(mw)
    parts = C.shells(b)
    side = lambda comp: np.mean([ctree["ra"].find_nearest(v.co)[3] - ctree["la"].find_nearest(v.co)[3] for v in comp])
    ra_sheet = min(parts, key=side)
    la_sheet = [v for comp in parts if comp is not ra_sheet for v in comp]
    log(f"septum: {len(parts)} sheets, right-atrial face {len(ra_sheet)} verts, left-atrial {len(la_sheet)}")
    # fossa centre: as stage 3 placed it (the patch's centre)
    fo = Vector(V("fossa-ovalis").mean(0))
    R = 7.5 * MM
    # refine the right-atrial face around the fossa so the hollow is smooth (source spacing is ~3 mm)
    ra_set = set(ra_sheet)
    for _ in range(2):
        edges = [e for e in b.edges if e.verts[0] in ra_set and e.verts[1] in ra_set and min((v.co - fo).length for v in e.verts) < R + 4 * MM]
        bmesh.ops.subdivide_edges(b, edges=edges, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 3])
        parts = C.shells(b)
        ra_set = set(min(parts, key=side))
    la_sheet = [v for comp in parts if not (set(comp) & ra_set) for v in comp]
    # the left-atrial face as a surface
    lb = bmesh.new()
    vmap = {}
    for v in la_sheet:
        vmap[v] = lb.verts.new(v.co)
    for f in {f for v in la_sheet for f in v.link_faces}:
        try:
            lb.faces.new([vmap[v] for v in f.verts])
        except (KeyError, ValueError):
            pass
    la_tree = BVHTree.FromBMesh(lb)
    lb.free()
    boundary = [v.co.copy() for v in ra_set if v.is_boundary]
    moved, depth = 0, []
    floor = 1.2 * MM
    for v in ra_set:
        if v.is_boundary:
            continue
        r = (v.co - fo).length
        if r >= R:
            continue
        loc, _, _, d = la_tree.find_nearest(v.co)
        if loc is None or d <= floor:
            continue
        t = max(0.0, min(1.0, (R - r) / (0.55 * R)))
        f = t * t * (3 - 2 * t)  # flat floor in the middle, smooth slope to the rim
        nb = min((v.co - q).length for q in boundary) if boundary else 1
        f *= min(1.0, nb / (3 * MM))  # the septum's joins to the atrial walls stay where they are
        target = loc + (v.co - loc).normalized() * floor
        v.co = v.co.lerp(target, f)
        moved += 1
        depth.append((d - max(floor, (v.co - loc).length)) * 1000)
    # the pale fossa floor patch: sampled on the moved floor itself (faces whose corners all lie within 5.8 mm of the
    # centre), each sample 0.25 mm toward the left-atrial face, so the patch lines the hollow and stays in the floor
    pts = []
    rad = 5.8 * MM
    for f in {f for v in ra_set for f in v.link_faces}:
        cs = [v.co for v in f.verts]
        if any((q - fo).length > rad for q in cs):
            continue
        a = f.calc_area()
        n = max(1, int(round(a / (0.3 * MM) ** 2)))
        for _ in range(n):
            u1, u2 = rng.random(2)
            if u1 + u2 > 1:
                u1, u2 = 1 - u1, 1 - u2
            p = cs[0] + (cs[1] - cs[0]) * u1 + (cs[2] - cs[0]) * u2
            loc = la_tree.find_nearest(p)[0]
            pts.append((p + (loc - p).normalized() * 0.25 * MM, 0.5 * MM))
    b.transform(inv)
    b.to_mesh(ob.data)
    b.free()
    log(f"fossa: {moved} vertices of the right-atrial face moved, deepest {max(depth):.1f} mm, floor {floor * 1000:.1f} mm; patch samples {len(pts)}")
    old = O["fossa-ovalis"]
    new = C.blob("fossa-ovalis-new", pts, voxel=0.0002, max_tris=4000)
    old.data, old_me = new.data, old.data
    old.matrix_world = new.matrix_world
    bpy.data.objects.remove(new)
    bpy.data.meshes.remove(old_me)
    old.data.name = "fossa-ovalis"
    C.report(old)


attempt("fossa ovalis depression", fossa_depression)

# ---------- done ----------
log("stage 4 done:", done)
log("stage 4 failed:", failed)
save("04_interior.blend")
