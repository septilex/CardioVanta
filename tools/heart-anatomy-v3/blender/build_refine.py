"""
Stage 5: organic refinement. Reads 04_interior.blend, writes 05_refined.blend.

Replaces constructed shapes that read as artificial (docs/heart-anatomy-v3/INTERIOR.md says why each was changed):
  1. interatrial septum: one closed plate between the source's two faces, fossa ovalis recessed, limbus raised
  2. trabeculae carneae, pectinate muscles, crista: wandering, merging, tapering bundles that grow out of the wall
  3. moderator band and septal band: fused strands with roots in the wall instead of plain tubes
  4. semilunar annuli: crown-shaped, following each cusp's own attachment line
  5. epicardial fat: lens-shaped lobulated deposits lying in the grooves instead of a cord around the vessels
  6. great vessels: the wall closed where one length of vessel meets the next; the pulmonary fork healed and parted cleanly
Nothing here is traced from imaging; placement follows landmarks on the BodyParts3D geometry.
"""
import math
import os
import sys
import traceback

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import construct as C  # noqa: E402
import vessels  # noqa: E402
from common import log, open_blend, save  # noqa: E402
from lining import Lining  # noqa: E402

MM = 0.001
open_blend("04_interior.blend")
O = bpy.data.objects
V = C.verts
rng = np.random.default_rng(20261215)
done, failed = [], {}


def attempt(name, fn):
    try:
        fn()
        done.append(name)
    except Exception as e:  # noqa: BLE001 - reported; the stage-4 geometry stays
        failed[name] = f"{type(e).__name__}: {e}"
        log(f"FAILED {name}: {e}")
        traceback.print_exc()


def replace(sid, ob):
    """Swaps the new mesh into the existing object, so the id and its properties stay."""
    old = O[sid]
    me = old.data
    old.data = ob.data
    old.matrix_world = ob.matrix_world
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    old.data.name = sid
    C.report(old)


ctree = {k: vessels.tree_of(O["cavity-" + k]) for k in ("ra", "la", "rv", "lv")}


def nearer(a, b):
    return lambda bm, f: ctree[a].find_nearest(f.calc_center_median())[3] < ctree[b].find_nearest(f.calc_center_median())[3]


LIN = Lining(O)
S_epi, S_endo = LIN.epicardium, LIN.endocardium
S_ivs_rv = C.surface(O["interventricular-septum"], nearer("rv", "lv"))
S_ivs_lv = C.surface(O["interventricular-septum"], nearer("lv", "rv"))
S_rv = C.mixed_surface([(O["right-ventricle"], LIN.keep("right-ventricle", True)), (O["interventricular-septum"], nearer("rv", "lv"))])
S_lv = C.mixed_surface([(O["left-ventricle"], LIN.keep("left-ventricle", True)), (O["interventricular-septum"], nearer("lv", "rv"))])
S_ra = C.surface(O["right-atrium"], LIN.keep("right-atrium", True))
S_la = C.surface(O["left-atrium"], LIN.keep("left-atrium", True))


def centre(*names):
    return Vector(np.vstack([V(O[n]) for n in names]).mean(0))


def farthest(name, p):
    X = V(O[name])
    return Vector(X[np.argmax(((X - np.array(p)) ** 2).sum(1))])


mc = centre("mitral-anterior-leaflet", "mitral-posterior-leaflet")
tc = centre("tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet")
ac = centre("aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c")
pc = centre("pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c")
apex_lv, apex_rv = farthest("left-ventricle", mc), farthest("right-ventricle", tc)
log("surfaces ready")


# ======================================================================================================================
# 1. Interatrial septum
# ======================================================================================================================
def blur(A, k):
    """Gaussian blur of a 2D array, sigma k cells (edges padded with zeros)."""
    r = int(3 * k)
    g = np.exp(-0.5 * (np.arange(-r, r + 1) / k) ** 2)
    g /= g.sum()
    P = np.pad(A, r)
    P = np.apply_along_axis(lambda x: np.convolve(x, g, "same"), 0, P)
    P = np.apply_along_axis(lambda x: np.convolve(x, g, "same"), 1, P)
    return P[r:-r, r:-r]


def close_atria(ob, coords, at0, step, m, hi, lo_, hi0, lo0, back):
    """Each atrial wall gets its own septal face back, so it is a closed solid again (the cut faces are filled by
    counting surfaces, and an open wall fills wrongly). Away from the plate's edge those faces, and the walls' outer
    faces between them, are tucked 0.35 mm inside the plate, so only the plate is seen; at its edge they stay where the
    source has them and carry the surface on into the walls."""
    inner = np.clip((blur(m.astype(float), 3) - 0.6) * 4, 0, 1)
    b = bmesh.new()
    b.from_mesh(ob.data)
    parts = C.shells(b)
    ra = min(parts, key=lambda comp: np.mean([ctree["ra"].find_nearest(v.co)[3] - ctree["la"].find_nearest(v.co)[3] for v in comp]))
    ra = set(ra)
    for wall, keep in (("right-atrium", lambda f: f.verts[0] in ra), ("left-atrium", lambda f: f.verts[0] not in ra)):
        s = b.copy()
        s.faces.ensure_lookup_table()
        flags = [keep(f) for f in b.faces]
        bmesh.ops.delete(s, geom=[f for f, k in zip(list(s.faces), flags) if not k], context="FACES")
        tmp = bpy.data.meshes.new("sheet")
        s.to_mesh(tmp)
        s.free()
        me = O[wall].data
        t = bmesh.new()
        t.from_mesh(me)
        before = sum(e.is_boundary for e in t.edges)
        t.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        bmesh.ops.remove_doubles(t, verts=[v for v in t.verts if v.is_boundary], dist=0.01 * MM)
        moved = 0

        def cell(co):
            """The plate cell a point lies over, or None when it is not in the septal part of the wall."""
            a, d, h = coords(co)
            i, j = int(round((a - at0[0]) / step)), int(round((d - at0[1]) / step))
            if not (0 <= i < m.shape[0] and 0 <= j < m.shape[1]) or inner[i, j] <= 0 or not lo0[i, j] - 1.5 * MM < h < hi0[i, j] + 1.5 * MM:
                return None
            return i, j, a, d, h

        for _ in range(3):  # the source faces are ~3 mm wide: split them so they can follow the hollow of the fossa
            edges = [e for e in t.edges if e.calc_length() > 0.9 * MM and not e.is_boundary and cell(e.verts[0].co) and cell(e.verts[1].co)]
            bmesh.ops.subdivide_edges(t, edges=edges, cuts=1, use_grid_fill=True)
            bmesh.ops.triangulate(t, faces=[f for f in t.faces if len(f.verts) > 3])
        for v in t.verts:
            at = cell(v.co)
            if at is None:
                continue
            i, j, a, d, h = at
            g = min(max(h, lo_[i, j] + 0.35 * MM), hi[i, j] - 0.35 * MM)
            if g != h:
                v.co = back(a, d, h + (g - h) * inner[i, j])
                moved += 1
        # beside the plate the walls overlap a little in the source: neither may come out in the other atrium
        near, poked = blur(m.astype(float), 4) > 0.05, 0
        for v in t.verts:
            a, d, h = coords(v.co)
            i, j = int(round((a - at0[0]) / step)), int(round((d - at0[1]) / step))
            if not (0 <= i < m.shape[0] and 0 <= j < m.shape[1]) or not near[i, j]:
                continue
            top_, low_ = min(hi[i, j], hi0[i, j]) - 0.6 * MM, lo0[i, j] + 0.6 * MM
            if wall == "left-atrium" and top_ < h < hi0[i, j] + 6 * MM:
                v.co = back(a, d, top_)
                poked += 1
            elif wall == "right-atrium" and lo0[i, j] - 6 * MM < h < low_:
                v.co = back(a, d, low_)
                poked += 1
        log(wall, "vertices drawn back out of the other atrium", poked)
        log(wall, "open edges", before, "->", sum(e.is_boundary for e in t.edges), "; vertices tucked into the septum", moved)
        t.to_mesh(me)
        t.free()
    b.free()


def septum():
    ob = O["interatrial-septum"]
    X = V(ob)
    c = X.mean(0)
    _, E = np.linalg.eigh((X - c).T @ (X - c))
    n, u, w = E[:, 0], E[:, 1], E[:, 2]
    fo = V(O["fossa-ovalis"]).mean(0)
    if (V(O["cavity-ra"]).mean(0) - c) @ n < 0:
        n = -n  # +n points into the right atrium
    tree = C.surface(ob).tree
    step = 0.55 * MM
    Y = (X - c) @ np.stack([u, w], 1)
    lo, hi = Y.min(0) - 4 * MM, Y.max(0) + 4 * MM
    nu, nw = np.ceil((hi - lo) / step).astype(int)
    Cv, N, Uv, Wv = Vector(c), Vector(n), Vector(u), Vector(w)

    def at(i, j, h):
        return Cv + Uv * (lo[0] + i * step) + Wv * (lo[1] + j * step) + N * h

    top, bot, known, sil = (np.zeros((nu, nw)) for _ in range(4))
    for i in range(nu):
        for j in range(nw):
            a = tree.ray_cast(at(i, j, 0.03), -N, 0.06)
            b = tree.ray_cast(at(i, j, -0.03), N, 0.06)
            if a[0] is None or b[0] is None:
                continue
            sil[i, j] = 1
            ha, hb = 0.03 - a[3], -0.03 + b[3]
            if 1.5 * MM < ha - hb < 12 * MM:  # only where both faces of the wall are present
                top[i, j], bot[i, j], known[i, j] = ha, hb, 1
    w1, w2 = blur(known, 3) + 1e-9, blur(known, 10) + 1e-9
    t = np.clip(w1 * 2.5, 0, 1)  # narrow blur near the data, wide blur where the source has gaps

    def fill(A):
        return t * blur(A * known, 3) / w1 + (1 - t) * blur(A * known, 10) / w2

    # where the source strip ends, the septum goes on between the atrial walls themselves: measure their linings there
    # (the face turned to its own atrium nearest the level expected from the neighbouring columns)
    T, B = fill(top), fill(bot)
    sides = [(C.mixed_surface([(O["right-atrium"], None), (ob, nearer("ra", "la"))]).tree, 1, T, top), (C.mixed_surface([(O["left-atrium"], None), (ob, nearer("la", "ra"))]).tree, -1, B, bot)]
    near_strip = blur(sil, 5) > 0.15
    for i, j in zip(*np.nonzero(near_strip)):
        got = []
        for t_, sg, expect, _ in sides:
            p, best_h = at(i, j, 0.03), None
            while True:
                hit = t_.ray_cast(p, -N, 0.06)
                if hit[0] is None:
                    break
                h = (hit[0] - Cv).dot(N)
                if hit[1].dot(N) * sg > 0.2 and abs(h - expect[i, j]) < 7 * MM and (best_h is None or abs(h - expect[i, j]) < abs(best_h - expect[i, j])):
                    best_h = h
                p = hit[0] - N * 1e-5
            got.append(best_h)
        if None not in got and 1.5 * MM < got[0] - got[1] < 14 * MM:
            top[i, j], bot[i, j], known[i, j] = got[0], got[1], 1
        else:
            known[i, j] = 0
    w1, w2 = blur(known, 1.6) + 1e-9, blur(known, 8) + 1e-9
    t = np.clip(w1 * 2, 0, 1)
    T = t * blur(top * known, 1.6) / w1 + (1 - t) * blur(top * known, 8) / w2
    B = t * blur(bot * known, 1.6) / w1 + (1 - t) * blur(bot * known, 8) / w2
    log("septum: columns measured on both linings", int(known.sum()))
    thick, mid = np.clip(T - B, 2.2 * MM, 12 * MM), (T + B) / 2
    m = blur(sil, 3.2) > 0.42  # the source strip's silhouette, its ragged outline closed and smoothed
    log("septum: grid", int(nu), int(nw), "columns with both faces", int(known.sum()), "thickness mm p10/50/90", [round(float(x) * 1000, 1) for x in np.percentile(thick[m], [10, 50, 90])])
    # fossa: a hollow on the right-atrial side with a 1.3 mm floor; limbus: 1.3 mm proud of the septum around it, open
    # toward the IVC
    f2 = np.array([(fo - c) @ u, (fo - c) @ w])
    R = 6.2 * MM
    iu, jw = np.meshgrid(np.arange(nu), np.arange(nw), indexing="ij")
    gu, gw = lo[0] + iu * step, lo[1] + jw * step
    # stage 3 placed the fossa beside the strip's edge. Its centre moves to the nearest place where the whole rim lies on
    # the septum and the fossa stays clear of the AV node and the septal leaflet (the triangle of Koch lies between them)
    outside = np.stack([gu[~m], gw[~m]], 1)
    node, leaf = V(O["av-node"]), V(O["tricuspid-annulus"])

    def score(q):
        p = np.array(Cv + Uv * q[0] + Wv * q[1])
        need = ((np.linalg.norm(outside - q, axis=1).min(), R + 3.2 * MM), (np.linalg.norm(node - p, axis=1).min(), R + 6 * MM), (np.linalg.norm(leaf - p, axis=1).min(), R + 8 * MM))
        i, j = int(round((q[0] - lo[0]) / step)), int(round((q[1] - lo[1]) / step))
        return sum(min(0.0, have - want) for have, want in need) * 4 - 0.25 * np.linalg.norm(q - f2) - 1.5 * max(0.0, wide[i, j] - 4.5 * MM)

    wide = blur(thick, 4)  # the fossa is where the septum is thin
    cand = [q for q in np.stack([gu[m], gw[m]], 1)[::3] if np.linalg.norm(q - f2) < 20 * MM]
    best = cand[int(np.argmax([score(q) for q in cand]))]
    p_ = np.array(Cv + Uv * best[0] + Wv * best[1])
    log("fossa centre to AV node", round(float(np.linalg.norm(node - p_, axis=1).min()) * 1000, 1), "mm, to the tricuspid annulus", round(float(np.linalg.norm(leaf - p_, axis=1).min()) * 1000, 1), "mm")
    log("fossa centre moved", round(float(np.linalg.norm(best - f2)) * 1000, 1), "mm along the septum; room to its edge", round(float(np.linalg.norm(outside - best, axis=1).min()) * 1000, 1), "mm")
    f2 = best
    m = blur((m | (np.hypot(gu - f2[0], gw - f2[1]) < R + 3.6 * MM)).astype(float), 2.5) > 0.5
    ivc = V(O["inferior-vena-cava"]).mean(0) - c
    di = np.array([ivc @ u, ivc @ w]) - f2
    di /= np.linalg.norm(di)
    du, dw = gu - f2[0], gw - f2[1]
    r = np.hypot(du, dw * 0.85)  # slightly oval, long axis along the septum
    s = np.clip((R + 1.2 * MM - r) / (2.6 * MM), 0, 1)
    hollow = s * s * (3 - 2 * s)
    hi_, lo_ = mid + thick / 2, mid - thick / 2
    floor = np.maximum(lo_ + 1.3 * MM, hi_ - 4.5 * MM) + 0.25 * MM * np.clip(1 - r / R, 0, 1)
    log("fossa depth mm", round(float((hi_ - floor)[r < 0.5 * R].mean()) * 1000, 1), "floor thickness mm", round(float((floor - lo_)[r < 0.5 * R].mean()) * 1000, 1))
    ang = (du * di[0] + dw * di[1]) / np.maximum(r, 1e-6)
    rim = 1.3 * MM * np.exp(-(((r - R - 1.9 * MM) / (1.5 * MM)) ** 2)) * np.clip((0.75 - ang) / 0.7, 0, 1)
    hi0, lo0 = hi_.copy(), lo_.copy()
    hi_ = hi_ * (1 - hollow) + np.minimum(floor, hi_) * hollow + rim
    e = np.clip((blur(m.astype(float), 1.5) - 0.5) * 2, 0, 1) ** 0.5  # rounded edge
    mid = (hi_ + lo_) / 2
    hi_, lo_ = mid + (hi_ - mid) * e, mid + (lo_ - mid) * e

    def sheet(mask, a_, b_, name):
        """A closed plate over the masked cells between heights b_ and a_."""
        b = bmesh.new()
        vt, vb = {}, {}
        for i, j in zip(*np.nonzero(mask)):
            vt[i, j], vb[i, j] = b.verts.new(at(i, j, a_[i, j])), b.verts.new(at(i, j, b_[i, j]))
        cells = {(i, j) for i, j in vt if all(k in vt for k in ((i + 1, j), (i, j + 1), (i + 1, j + 1)))}
        for i, j in cells:
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            b.faces.new([vt[k] for k in q])
            b.faces.new([vb[k] for k in reversed(q)])
            for k, nb in enumerate(((i, j - 1), (i + 1, j), (i, j + 1), (i - 1, j))):
                if nb not in cells:
                    p0, p1 = q[k], q[(k + 1) % 4]
                    b.faces.new([vt[p1], vt[p0], vb[p0], vb[p1]])
        bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context="VERTS")
        bmesh.ops.triangulate(b, faces=b.faces)
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.02 * MM)
        bmesh.ops.recalc_face_normals(b, faces=b.faces)
        rim_v = [vt[k] for k in vt if vt[k].is_valid and any((k[0] + i, k[1] + j) not in vt for i in (-1, 0, 1) for j in (-1, 0, 1))]
        rim_v += [vb[k] for k in vb if vb[k].is_valid and any((k[0] + i, k[1] + j) not in vb for i in (-1, 0, 1) for j in (-1, 0, 1))]
        for _ in range(10):  # the outline follows grid cells: smooth the steps away
            bmesh.ops.smooth_vert(b, verts=rim_v, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for _ in range(2):
            bmesh.ops.smooth_vert(b, verts=b.verts, factor=0.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        log(name, "open edges", sum(x.is_boundary for x in b.edges), "pieces", len(C.shells(b)))
        me = bpy.data.meshes.new(name)
        b.to_mesh(me)
        b.free()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        C.keep_shells(o, 1)
        return o

    plate = sheet(m, hi_, lo_, "ias-new")
    if len(plate.data.polygons) > 14000:
        d = plate.modifiers.new("d", "DECIMATE")
        d.ratio = 14000 / len(plate.data.polygons)
        C._apply(plate, d)
    att = plate.data.attributes.new("endocardial", "INT", "FACE")
    att.data.foreach_set("value", [1] * len(plate.data.polygons))
    close_atria(ob, lambda p: ((np.array(p) - c) @ u, (np.array(p) - c) @ w, (np.array(p) - c) @ n), at0=lo, step=step, m=m, hi=hi_, lo_=lo_, hi0=hi0, lo0=lo0, back=lambda a, b_, h: Cv + Uv * a + Wv * b_ + N * h)
    replace("interatrial-septum", plate)
    # selectable skins lying 0.12-0.2 mm proud of the plate, so the regions can be picked without a second wall
    replace("fossa-ovalis", sheet(m & (r < R - 0.3 * MM), hi_ + 0.12 * MM, hi_ - 0.5 * MM, "fossa-new"))
    replace("foramen-ovale-valve", sheet(m & (r < R + 0.8 * MM), lo_ + 0.4 * MM, lo_ - 0.12 * MM, "fov-new"))
    lm = m & (np.abs(r - R - 1.9 * MM) < 2.1 * MM) & (ang < 0.55)
    edge = np.clip(blur(lm.astype(float), 1.0) * 2 - 1, 0, 1)
    replace("limbus-fossae-ovalis", sheet(lm, hi_ + (0.25 * edge - 0.05) * MM, hi_ - 0.5 * MM, "limbus-new"))


attempt("interatrial septum", septum)


# ======================================================================================================================
# 2. Trabeculae and pectinate muscles
# ======================================================================================================================
def wobble(p, scale, seed):
    q = Vector(p) * scale + Vector((seed, seed * 1.7, -seed))
    return Vector((noise.noise(q), noise.noise(q + Vector((31, 7, 3))), noise.noise(q + Vector((5, 17, 41)))))


def grow(sid, S, seeds, along, accept, length, radius, spacing, lift=0.0, lift_share=0.0, wander=0.7, voxel=0.00028, max_tris=40000, seed=1.0):
    """Muscle bundles traced over a chamber lining. From each seed a bundle is followed both ways along `along`
    (direction at a point) deflected by smooth noise, stepping on the wall; it stops outside `accept`, and where it meets
    an earlier bundle it bends into it and fuses. Each bundle is thicker in the middle and sits on a broad base sunk into
    the wall; a share of them lift off the wall between their ends (the free bridges of real trabeculae)."""
    placed, samples, n_done, bridges, fused = np.zeros((0, 3)), [], 0, 0, 0
    st = 0.8 * MM
    for s0 in seeds:
        s0 = Vector(s0)
        if len(placed) and np.min(np.linalg.norm(placed - np.array(s0), axis=1)) < spacing:
            continue
        L = rng.uniform(*length)
        sides = []
        for sg in (1, -1):
            p, path, d_prev, ended = s0.copy(), [], None, False
            for _ in range(int(L / 2 / st)):
                loc, nrm, _ = S.near(p)
                a = along(loc) * sg
                a = a - nrm * a.dot(nrm)
                k = wobble(loc, 110, seed) * 2.0 * wander * sg
                k = k - nrm * k.dot(nrm)
                d = a.normalized() + k if a.length > 1e-9 else k
                if d_prev is not None:
                    d = d.normalized() * 0.45 + d_prev * 0.55
                if d.length < 1e-6:
                    break
                d_prev = d.normalized()
                q = S.near(loc + d_prev * st)[0]
                if (q - loc).length < 0.25 * st or not accept(q):
                    break
                path.append(q)
                p = q
                if len(placed) and len(path) > 3:
                    dd = np.linalg.norm(placed - np.array(q), axis=1)
                    j = int(dd.argmin())
                    if dd[j] < spacing * 0.5:
                        path.append(Vector(placed[j]))
                        ended = True
                        break
            fused += ended
            sides.append((path, ended))
        path = list(reversed(sides[1][0])) + [s0] + sides[0][0]
        if sum((path[i + 1] - path[i]).length for i in range(len(path) - 1)) < length[0] * 0.55:
            continue
        path = C.smooth_path(C.resample(path, 0.4 * MM), 4, 3)
        n = len(path)
        r0 = radius[0] + (radius[1] - radius[0]) * rng.random() ** 1.6
        up = lift * rng.uniform(0.6, 1.0) if rng.random() < lift_share and n * 0.4 * MM > 9 * MM else 0.0
        bridges += up > 0
        e0, e1 = 0.62 if sides[1][1] else 0.3, 0.62 if sides[0][1] else 0.3
        for i, q in enumerate(path):
            t = i / (n - 1)
            loc, nrm, _ = S.near(q)
            end = e0 * (1 - t) + e1 * t
            r = r0 * (end + (1 - end) * math.sin(math.pi * t) ** 0.45) * (1 + 0.22 * noise.noise(q * 260 + Vector((seed, 0, 0))))
            h = up * max(0.0, math.sin(math.pi * min(1.0, max(0.0, (t - 0.18) / 0.64)))) ** 1.3
            dip = 0.75 * max(0.0, 1 - min(t, 1 - t) * n * 0.4 * MM / (3.5 * MM)) ** 1.5  # both ends run down into the wall
            samples.append((loc + nrm * (h - (0.35 + dip) * r), r))
            if h < 0.4 * r:  # broad base blending into the wall
                side = nrm.cross((path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized())
                for sg in (-1, 1):
                    samples.append((loc - nrm * r * 0.72 + side * sg * r * 0.75, r * 0.85))
        placed = np.vstack([placed, np.array([list(q) for q in path[::2]])])
        n_done += 1
    log(f"{sid}: {n_done} bundles, {fused} ends fused into a neighbour, {bridges} free bridges, {len(samples)} samples")
    replace(sid, C.blob(sid + "-new", samples, voxel=voxel, smooth=3, max_tris=max_tris))


def frac(p, base, apex):
    return (Vector(p) - base).dot(apex - base) / (apex - base).length_squared


def lv_trabeculae():
    def ok(p):  # fine trabeculae over the apical two thirds; the upper septum and the outflow (vestibule) stay smooth
        p = Vector(p)
        return frac(p, mc, apex_lv) > (0.6 if S_ivs_lv.near(p)[2] < 0.5 * MM else 0.36) + 0.06 * noise.noise(p * 90)

    pts, _ = S_lv.sample(2.6 * MM, rng, np.array([ok(c) for c in S_lv.c]))
    h = np.array([frac(p, mc, apex_lv) for p in pts])
    grow("lv-trabeculae", S_lv, pts[np.argsort(-h + rng.random(len(h)) * 0.5)], lambda p: apex_lv - p, ok, (9 * MM, 30 * MM), (0.45 * MM, 1.05 * MM), 2.3 * MM,
         lift=1.5 * MM, lift_share=0.28, wander=0.8, voxel=0.00025, max_tris=55000, seed=3.1)


def rv_trabeculae():
    def ok(p):  # coarse trabeculae; the outflow tract (within 30 mm of the pulmonary valve) stays smooth
        p = Vector(p)
        return frac(p, tc, apex_rv) > 0.3 + 0.06 * noise.noise(p * 80) and (p - pc).length > 30 * MM

    pts, _ = S_rv.sample(3.6 * MM, rng, np.array([ok(c) for c in S_rv.c]))
    h = np.array([frac(p, tc, apex_rv) for p in pts])
    grow("rv-trabeculae", S_rv, pts[np.argsort(-h + rng.random(len(h)) * 0.6)], lambda p: apex_rv - p, ok, (12 * MM, 42 * MM), (0.75 * MM, 1.75 * MM), 3.6 * MM,
         lift=2.6 * MM, lift_share=0.34, wander=0.95, max_tris=50000, seed=7.7)


svc_c, ivc_c = centre("superior-vena-cava"), centre("inferior-vena-cava")


def crista_path():
    """The centre line of the stage-3 crista, averaged in 14 steps from the IVC to the SVC and smoothed."""
    X = V(O["crista-terminalis"])
    h = (X - np.array(ivc_c)) @ np.array((svc_c - ivc_c).normalized())
    e = np.linspace(h.min(), h.max(), 15)
    P = [Vector(X[(h >= a) & (h <= b)].mean(0)) for a, b in zip(e, e[1:]) if ((h >= a) & (h <= b)).any()]
    path, _ = C.on_surface(C.smooth_path(P, 2, 2), S_ra, step=0.5 * MM)
    path = path[int(0.12 * len(path)) :]  # the stage-3 ridge zigzags over the IVC rim: stop short of it
    return C.smooth_path(path, 8, 3)


CR = crista_path()


def crista():
    s, n = [], len(CR)
    for i, q in enumerate(CR):
        t = i / (n - 1)
        loc, nrm, _ = S_ra.near(q)
        r = (1.2 + 1.5 * math.sin(math.pi * t) ** 0.6) * MM * (1 + 0.1 * noise.noise(q * 150))
        side = nrm.cross((CR[min(i + 1, n - 1)] - CR[max(i - 1, 0)]).normalized())
        s += [(loc - nrm * 0.35 * r, r), (loc - nrm * 0.75 * r + side * 0.8 * r, 0.85 * r), (loc - nrm * 0.75 * r - side * 0.8 * r, 0.85 * r)]
    replace("crista-terminalis", C.blob("crista-new", s, voxel=0.0003, max_tris=7000))


def ra_pectinates():
    """From the crista forward over the lateral and anterior wall toward the tricuspid annulus and the appendage, like
    the teeth of a comb; the vestibule (8 mm above the annulus) and the wall behind the crista stay smooth."""
    ring = np.array(V(O["tricuspid-annulus"])[::12])
    crn = np.array([list(p) for p in CR])
    sept = vessels.tree_of(O["interatrial-septum"])
    fwd = Vector(V(O["ra-pectinate-muscles"]).mean(0) - crn.mean(0)).normalized()

    def near_crista(p):
        return int(np.linalg.norm(crn - np.array(p), axis=1).argmin())

    def ok(p):
        p = Vector(p)
        i = near_crista(p)
        return ((p - CR[i]).dot(fwd) > -0.5 * MM and np.linalg.norm(ring - np.array(p), axis=1).min() > 8 * MM and sept.find_nearest(p)[3] > 9 * MM
                and (p - svc_c).length > 18 * MM and 0.02 < i / len(CR) < 0.98)

    def along(p):  # away from the nearest point of the crista, so the bundles leave it roughly at right angles
        v = p - CR[near_crista(p)]
        return v if v.length > 3 * MM else fwd

    seeds = [S_ra.near(CR[i] + fwd * 4 * MM)[0] for i in range(6, len(CR) - 6, 5)]
    pts, _ = S_ra.sample(3.2 * MM, rng, np.array([ok(c) for c in S_ra.c]))
    d = np.array([np.linalg.norm(crn - p, axis=1).min() for p in pts])
    seeds += [Vector(p) for p in pts[np.argsort(d)]]
    grow("ra-pectinate-muscles", S_ra, seeds, along, ok, (14 * MM, 46 * MM), (0.6 * MM, 1.15 * MM), 2.9 * MM, wander=0.35, max_tris=34000, seed=11.3)


def la_pectinates():
    old = V(O["la-pectinate-muscles"])
    region = vessels.tree_of(O["la-pectinate-muscles"])
    tip = Vector(old[np.argmax(np.linalg.norm(old - V(O["left-atrium"]).mean(0), axis=1))])

    def ok(p):
        return region.find_nearest(Vector(p))[3] < 3.0 * MM

    pts, _ = S_la.sample(2.2 * MM, rng, np.array([ok(c) for c in S_la.c]))
    grow("la-pectinate-muscles", S_la, pts, lambda p: tip - p, ok, (6 * MM, 20 * MM), (0.4 * MM, 0.75 * MM), 1.9 * MM, wander=0.8, voxel=0.00022, max_tris=16000, seed=5.5)


attempt("crista terminalis", crista)
attempt("lv trabeculae", lv_trabeculae)
attempt("rv trabeculae", rv_trabeculae)
attempt("ra pectinates", ra_pectinates)
attempt("la pectinates", la_pectinates)


# ======================================================================================================================
# 3. Moderator band and septal band
# ======================================================================================================================
def centreline(sid, k=14):
    X = V(O[sid])
    c = X.mean(0)
    _, E = np.linalg.eigh((X - c).T @ (X - c))
    h = (X - c) @ E[:, 2]
    e = np.linspace(h.min(), h.max(), k)
    return C.smooth_path([Vector(X[(h >= a) & (h <= b)].mean(0)) for a, b in zip(e, e[1:]) if ((h >= a) & (h <= b)).any()], 1, 2)


def moderator():
    """Same course as stage 3 (septal band to the base of the anterior papillary muscle); now four fused strands that
    spread into the wall at the septum and around the papillary base."""
    P = C.resample(centreline("moderator-band"), 0.4 * MM)
    n = len(P)
    ax = (P[-1] - P[0]).normalized()
    u = ax.cross(Vector((0, 0, 1))).normalized()
    w = ax.cross(u)
    s = []
    for k in range(4):
        for i, q in enumerate(P):
            t = i / (n - 1)
            flare = abs(2 * t - 1) ** 3
            a = k * math.pi / 2 + 0.4 + 1.3 * t
            off = (0.75 + 2.2 * flare) * MM
            side = u * math.cos(a) * off * 1.5 + w * math.sin(a) * off * 0.8  # oval section, not a round tube
            s.append((q + side + wobble(q, 120, k * 9.0) * 0.5 * MM, (0.95 + 0.5 * flare) * MM))
    for p in (P[0], P[-1]):  # roots running on into the wall
        if S_rv.near(p)[2] > 6 * MM:
            continue  # this end is on the papillary muscle, not the wall
        for k in range(5):
            a = k * 2 * math.pi / 5
            path, _ = C.on_surface([p, S_rv.near(p + (u * math.cos(a) + w * math.sin(a)) * 7 * MM)[0]], S_rv, step=0.4 * MM, bury=0.4 * MM)
            s += C.tube(path, 1.35 * MM, 0.5 * MM)
    replace("moderator-band", C.blob("mod-new", s, voxel=0.0003, max_tris=9000))


def septal_band():
    P, _ = C.on_surface(centreline("septal-band", 10), S_ivs_rv, step=0.5 * MM)
    P = C.smooth_path(P, 5, 3)
    s, n = [], len(P)
    for i, q in enumerate(P):
        t = i / (n - 1)
        loc, nrm, _ = S_ivs_rv.near(q)
        side = nrm.cross((P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized())
        r = (1.6 + 1.0 * math.sin(math.pi * t) ** 0.6) * MM
        for sg in (-1, -0.35, 0.35, 1):
            o = side * sg * r * 1.35 + wobble(q + side * sg * 0.01, 130, 2.0) * 0.5 * MM
            s.append((loc + o - nrm * r * (0.35 + 0.35 * abs(sg)), r * (1 - 0.3 * abs(sg))))
    replace("septal-band", C.blob("sb-new", s, voxel=0.0003, max_tris=9000))


attempt("moderator band", moderator)
attempt("septal band", septal_band)


# ======================================================================================================================
# 4. Semilunar annuli: crown-shaped
# ======================================================================================================================
def crown(sid, cusps, centre_, vessel):
    """The fibrous support of a semilunar valve follows the cusps' curved attachment, rising to a commissure between
    neighbours: three joined scallops, not a flat ring. Per cusp and angular bin: the outer, lower border point."""
    ax = (centre(vessel) - centre_).normalized()
    u = ax.cross(Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0))).normalized()
    w = ax.cross(u)
    curves = []
    for nm in cusps:
        X = V(O[nm]) - np.array(centre_)
        h, a, b = X @ np.array(ax), X @ np.array(u), X @ np.array(w)
        rad, th0 = np.hypot(a, b), math.atan2(b.mean(), a.mean())
        th = np.mod(np.arctan2(b, a) - th0 + math.pi, 2 * math.pi) - math.pi
        outer = rad > 0.6 * rad.max()
        a0, a1 = np.quantile(th[outer], [0.04, 0.96])
        e = np.linspace(a0, a1, 14)
        P = []
        for x, y in zip(e, e[1:]):
            idx = np.nonzero(outer & (th >= x) & (th <= y))[0]
            if len(idx):
                P.append(X[idx[np.argmax(rad[idx] - 0.9 * h[idx])]])
        tops = [X[idx[np.argmax(h[idx] + rad[idx])]] for idx in (np.nonzero(outer & (th < a0 + 0.3))[0], np.nonzero(outer & (th > a1 - 0.3))[0])]
        curves.append((th0 % (2 * math.pi), P, tops))
    curves.sort(key=lambda c: c[0])
    # one closed line: each commissure is the mean of the two neighbouring cusps' upper corners
    loop, com = [], []
    for k, (_, P, tops) in enumerate(curves):
        comm = (tops[1] + curves[(k + 1) % 3][2][0]) / 2
        com.append(round(float(np.linalg.norm(tops[1] - curves[(k + 1) % 3][2][0])) * 1000, 1))
        loop += [centre_ + Vector(p) for p in P[1:-1]] + [centre_ + Vector(comm)]
    path = C.resample(C.closed(loop), 0.4 * MM)[:-1]
    n = len(path)
    for _ in range(9):
        path = [sum((path[(i + j) % n] for j in range(-4, 5)), Vector()) / 9 for i in range(n)]
    hh = [(q - centre_).dot(ax) for q in path]
    log(sid, "one closed line,", round(n * 0.4, 0), "mm; crown height", round((max(hh) - min(hh)) * 1000, 1), "mm; neighbouring cusp corners were apart by (mm)", com)
    replace(sid, C.blob(sid + "-new", [(q, 0.75 * MM) for q in path], voxel=0.00022, max_tris=9000))


attempt("aortic annulus", lambda: crown("aortic-annulus", ["aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c"], ac, "ascending-aorta"))
attempt("pulmonary annulus", lambda: crown("pulmonary-annulus", ["pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c"], pc, "pulmonary-trunk"))


# ======================================================================================================================
# 5. Epicardial fat
# ======================================================================================================================
def fat():
    """The same grooves as stage 3. Around each groove vessel the fat spreads over the epicardium in a band whose height
    falls to nothing at its edge and varies with smooth noise (lobules); it fills in beside the vessels, which stay
    visible on top. Nothing is placed within 1 mm of a chamber lining."""
    atria = vessels.tree_of(O["right-atrium"]), vessels.tree_of(O["left-atrium"])
    septum_t = vessels.tree_of(O["interventricular-septum"])
    cs_end = vessels.end_near(O["coronary-sinus"], ctree["ra"])[0]

    def in_av(v):
        return min(t.find_nearest(v)[3] for t in atria) < 10 * MM

    def in_iv(v):
        return septum_t.find_nearest(v)[3] < 9 * MM and (v - apex_lv).length > 15 * MM and (v - apex_rv).length > 15 * MM

    groups = (
        (("right-coronary-artery", "circumflex-artery", "coronary-sinus", "great-cardiac-vein", "small-cardiac-vein", "left-main-coronary-artery"), 6.5, 2.5, in_av),
        (("left-anterior-descending-artery", "anterior-interventricular-vein", "posterior-descending-artery", "middle-cardiac-vein"), 5.0, 1.9, in_iv),
    )
    cells, grid = {}, 0.8 * MM
    for names, half, height, ok in groups:
        for nm in names:
            X = V(O[nm])
            for v in X[rng.permutation(len(X))[:2600]]:
                v = Vector(v)
                if not ok(v) or (nm == "coronary-sinus" and (v - cs_end).length < 11 * MM):
                    continue
                loc, nrm, d = S_epi.near(v)
                if loc is None or d > 7 * MM:
                    continue
                a = nrm.cross(Vector((0, 0, 1)) if abs(nrm.z) < 0.9 else Vector((1, 0, 0))).normalized()
                b = nrm.cross(a)
                wide = half * MM * (1 + 0.35 * noise.noise(loc * 60))
                for _ in range(28):
                    r, t = wide * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi)
                    q, qn, qd = S_epi.near(loc + a * r * math.cos(t) + b * r * math.sin(t))
                    if q is None or qd > 3.5 * MM:
                        continue
                    key = tuple((np.array(q) / grid).round().astype(int))
                    h = height * MM * (1 - (r / wide) ** 2) ** 0.8
                    if key not in cells or h > cells[key][0]:
                        cells[key] = (h, q, qn)
    s, near_lining, chamber = [], 0, 0
    for h, q, qn in cells.values():
        h *= 0.95 + 0.35 * noise.noise(q * 150) + 0.14 * noise.noise(q * 420)
        if h < 0.3 * MM:
            continue
        r = max(1.3 * MM, 0.62 * h)
        c = q + qn * (h - r)
        clear = S_endo.near(c)[2]
        if clear < r + 1.0 * MM:
            r = clear - 1.0 * MM
            near_lining += 1
            if r < 0.6 * MM:
                continue
        if LIN.in_chamber(c):
            chamber += 1
            continue
        s.append((c, r))
        if h > 2 * r:
            s.append((q + qn * (h * 0.25), r))
    log("fat:", len(s), "samples from", len(cells), "cells; reduced near a lining", near_lining, "; in a chamber, dropped", chamber)
    ob = C.blob("fat-new", s, voxel=0.0005, smooth=10, max_tris=44000)
    log("fat specks removed", C.keep_shells(ob, keep=10**6, min_verts=250))
    replace("epicardial-fat", ob)


attempt("epicardial fat", fat)

# ---------------------------------------------------------------------------------------------------------------- joints
def rims(bm):
    """The open rims of a mesh: closed runs of boundary edges, each as its vertices in order along the faces' winding."""
    nxt = {}
    for e in bm.edges:
        if e.is_boundary:
            l = e.link_loops[0]
            nxt.setdefault(l.vert, []).append(l.link_loop_next.vert)
    out = []
    while nxt:
        v = start = next(iter(nxt))
        run = []
        while v in nxt:
            run.append(v)
            w = nxt[v].pop()
            if not nxt[v]:
                del nxt[v]
            v = w
        if v is start and len(run) >= 20:
            out.append(run)
    return out


def close_joints():
    """Where one length of a great vessel meets the next, the source-derived wall is open between its outer and inner
    rim, so a cut through the vessel could not tell wall from blood. A ring of wall joins the two rims; the lumen stays
    open. Rims without a partner (the valve roots, openings into the atria) are left as they are."""
    for sid in ("ascending-aorta", "aortic-arch", "descending-aorta", "brachiocephalic-trunk", "left-common-carotid-artery",
                "left-subclavian-artery", "pulmonary-trunk", "left-pulmonary-artery", "right-pulmonary-artery"):
        me = O[sid].data
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
        R = rims(bm)
        P = [np.array([list(v.co) for v in r]) for r in R]
        pairs = []
        for i in range(len(R)):
            for j in range(i + 1, len(R)):
                D = np.linalg.norm(P[i][:, None] - P[j][None], axis=2)
                pairs.append((max(np.median(D.min(0)), np.median(D.min(1))), i, j))
        used, joined = set(), []
        for gap, i, j in sorted(pairs):
            if gap > 6 * MM or i in used or j in used:
                continue
            used |= {i, j}
            a, b = R[i], R[j][::-1]  # the rims run opposite ways round the vessel; walk them together
            k = int(np.argmin([(a[0].co - v.co).length for v in b]))
            b = b[k:] + b[:k]
            x = y = 0
            while x < len(a) or y < len(b):
                a0, a1, b0, b1 = a[x % len(a)], a[(x + 1) % len(a)], b[y % len(b)], b[(y + 1) % len(b)]
                if y >= len(b) or (x < len(a) and (a1.co - b0.co).length <= (b1.co - a0.co).length):
                    tri, x = (a1, a0, b0), x + 1
                else:
                    tri, y = (a0, b0, b1), y + 1
                if len(set(tri)) == 3 and not bm.faces.get(tri):
                    bm.faces.new(tri)
            joined.append(float(round(gap / MM, 2)))
        wrong = sum(1 for e in bm.edges if len(e.link_faces) == 2 and not e.is_contiguous)
        still = sum(1 for e in bm.edges if e.is_boundary)
        log(f"joints {sid}: rims {[len(r) for r in R]} joined at wall gaps (mm) {joined}; open edges left {still}, wrongly wound {wrong}")
        bm.to_mesh(me)
        bm.free()
        me.update()


def pulmonary_tree():
    """The pulmonary trunk and its two branches were hollowed as one tube, then parted along different lines outside and
    inside, which left a seam on the surface and no closed wall at the fork. They are joined again, the seam is healed,
    and the tube is parted once more along one line that both faces share."""
    ids = ("pulmonary-trunk", "left-pulmonary-artery", "right-pulmonary-artery")
    size = {i: len(O[i].data.polygons) for i in ids}
    trees = {i: vessels.tree_of(O[i]) for i in ids}
    bm = bmesh.new()
    for i in ids:
        bm.from_mesh(O[i].data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    for d in (0.3, 0.6, 1.0, 1.5):
        bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.is_boundary], dist=d * MM)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=40)
    open_ = sum(1 for e in bm.edges if e.is_boundary)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    me = bpy.data.meshes.new("pulmonary-tree")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("pulmonary-tree", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    for kind, opts in (("REMESH", {"mode": "VOXEL", "voxel_size": 0.4 * MM}), ("SMOOTH", {"factor": 0.5, "iterations": 4}), ("DECIMATE", {"ratio": 1.0})):
        m = ob.modifiers.new(kind, kind)
        for k, v in opts.items():
            setattr(m, k, v)
        if kind == "DECIMATE":
            ob.data.calc_loop_triangles()
            m.ratio = min(1.0, sum(size.values()) / len(ob.data.loop_triangles))
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_apply(modifier=m.name)
    log("pulmonary tree: open edges after healing", open_, "; faces", len(ob.data.polygons), "was", sum(size.values()))
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    label = {}
    for f in bm.faces:
        p = f.calc_center_median()
        best = min(ids, key=lambda i: trees[i].find_nearest(p)[3])
        label[f.index] = best
    # each inner face takes the part of the outer wall it backs onto
    tree = vessels.tree_of(ob)
    outer = {}
    bm.normal_update()
    for f in bm.faces:
        p, nrm = f.calc_center_median(), f.normal
        hit = tree.ray_cast(p - nrm * 0.02 * MM, -nrm, 4 * MM)  # through the wall to its other face
        outer[f.index] = (hit[2], (hit[3] or 0)) if hit[0] is not None else None
    lumen = {}
    for f in bm.faces:
        p = f.calc_center_median()
        hit = tree.ray_cast(p + f.normal * 0.05 * MM, f.normal, 60 * MM)
        lumen[f.index] = hit[0] is not None and hit[1].dot(f.normal) < 0 and hit[3] < 45 * MM
    for f in bm.faces:
        if lumen[f.index] and outer[f.index] is not None and not lumen.get(outer[f.index][0], True):
            label[f.index] = label[outer[f.index][0]]
    for _ in range(12):  # straighten the dividing line
        new = {}
        for f in bm.faces:
            votes = {}
            for e in f.edges:
                for g in e.link_faces:
                    votes[label[g.index]] = votes.get(label[g.index], 0) + (1.5 if g is f else 1)
            for v in f.verts:
                for g in v.link_faces:
                    votes[label[g.index]] = votes.get(label[g.index], 0) + 0.5
            new[f.index] = max(votes, key=votes.get)
        label = new
    for i in ids:
        part = bm.copy()
        part.faces.ensure_lookup_table()
        bmesh.ops.delete(part, geom=[f for f in part.faces if label[f.index] != i], context="FACES")
        me = bpy.data.meshes.new(i + "-new")
        part.to_mesh(me)
        part.free()
        new = bpy.data.objects.new(i + "-new", me)
        bpy.context.scene.collection.objects.link(new)
        replace(i, new)
    bm.free()
    bpy.data.objects.remove(ob)


attempt("pulmonary tree", pulmonary_tree)
attempt("vessel joints", close_joints)

log("stage 5 done:", done)
log("stage 5 failed:", failed)
save("05_refined.blend")
