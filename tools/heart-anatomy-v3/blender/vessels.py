"""
Great vessels as hollow tubes that open into their chambers (called from build_sourced.py).

BodyParts3D models each great vessel as a solid cast of its lumen, sealed at both ends, and the chamber walls as
shells the casts plug. Here each vessel tree becomes a wall of realistic thickness around an open lumen:
  1. vessels that meet end to end (aorta with its arch branches; pulmonary trunk with its branches) are united first,
     so the lumen runs through the junctions;
  2. the lumen = the cast shrunk by the wall thickness (vertices moved inward along their normals, lightly smoothed);
     at the chamber end it is pushed 5 mm further along the vessel's axis so it passes through the chamber wall;
  3. vessel wall = cast - lumen - chamber blood pool (exact booleans), so the chamber end is open;
     chamber wall = chamber wall - lumen, which cuts the orifice through the atrial wall;
  4. free (cut or distal) ends are opened by removing a thin slice and closing the rim between the outer and inner
     surfaces; the aortic and pulmonary roots are opened at the level of their valve cusps;
  5. united trees are split back into their named segments by the nearest original segment.
Wall thicknesses (mm) are typical adult values: aorta 2.0, pulmonary arteries 1.4, venae cavae 1.2, pulmonary veins
0.9, coronary sinus 0.7.
"""
import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from common import log, relabel_islands


def bm_of(ob):
    b = bmesh.new()
    b.from_mesh(ob.data)
    return b


def tree_of(ob):
    b = bm_of(ob)
    t = BVHTree.FromBMesh(b)
    b.free()
    return t


def apply_boolean(ob, cutter, op):
    mod = ob.modifiers.new("bool", "BOOLEAN")
    mod.operation = op
    mod.solver = "EXACT"
    mod.object = cutter
    mod.use_hole_tolerant = True  # the atrial walls are open shells
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def new_object(name, b):
    me = bpy.data.meshes.new(name)
    b.to_mesh(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def copy_object(ob, name):
    c = ob.copy()
    c.data = ob.data.copy()
    c.name = name
    bpy.context.scene.collection.objects.link(c)
    return c


def solid_shell(cast, name, t):
    """A closed hollow wall: the cast surface plus an inner surface offset inward by t (Solidify, even thickness)."""
    ob = copy_object(cast, name)
    mod = ob.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = t
    mod.offset = -1.0
    mod.use_even_offset = True
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return ob


def volume(ob):
    b = bm_of(ob)
    v = abs(b.calc_volume())
    b.free()
    return v


def nonmanifold(ob):
    b = bm_of(ob)
    n = sum(not e.is_manifold for e in b.edges)
    b.free()
    return n


def lumen(cast, t, end_push=None):
    """The cast shrunk by t (m). end_push: (end point, direction, radius): vertices within radius of the end point move
    a further 5 mm along direction, so the lumen runs through the chamber wall."""
    b = bm_of(cast)
    b.normal_update()
    for v in b.verts:
        v.co -= v.normal * t
    bmesh.ops.smooth_vert(b, verts=b.verts, factor=0.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if end_push:
        p, d, r = end_push
        for v in b.verts:
            w = 1 - min(1, (v.co - p).length / r)
            if w > 0:
                v.co += d * (0.005 * w ** 0.5)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    ob = new_object(cast.name + "-lumen", b)
    b.free()
    return ob


def open_end(ob, point, normal, t):
    """Opens a sealed end: removes everything beyond the plane (normal points out of the vessel) and closes the rim
    between the outer and inner surfaces with a flat ring."""
    b = bm_of(ob)
    geom = b.verts[:] + b.edges[:] + b.faces[:]
    bmesh.ops.bisect_plane(b, geom=geom, plane_co=point, plane_no=normal, clear_outer=True)
    bnd = [e for e in b.edges if e.is_boundary]
    if bnd:
        res = bmesh.ops.triangle_fill(b, use_beauty=True, use_dissolve=False, edges=bnd, normal=normal)
        # triangle_fill also fills the lumen when the loops are nested; drop faces whose centre is inside the inner loop
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(ob.data)
    b.free()


def ring_fill_open(ob, point, normal):
    """Like open_end, but keeps only the annulus between each outer boundary loop and the loop nested inside it."""
    b = bm_of(ob)
    geom = b.verts[:] + b.edges[:] + b.faces[:]
    bmesh.ops.bisect_plane(b, geom=geom, plane_co=point, plane_no=normal, clear_outer=True)
    # only the loops the cut made (an open chamber end elsewhere on the same wall is also a boundary)
    bnd = [e for e in b.edges if e.is_boundary and all(abs((v.co - point).dot(normal)) < 1e-5 for v in e.verts)]
    if not bnd:
        b.free()
        return 0
    # boundary loops
    loops, seen = [], set()
    for e in bnd:
        if e in seen:
            continue
        loop, stack = [], [e]
        seen.add(e)
        while stack:
            x = stack.pop()
            loop.append(x)
            for v in x.verts:
                for f in v.link_edges:
                    if f.is_boundary and f not in seen:
                        seen.add(f)
                        stack.append(f)
        loops.append(loop)
    # one plane can cut several branches (the brachiocephalic plane also cuts the carotid and the subclavian):
    # each outer loop is paired with the loop nested inside it (its lumen), and only the annulus between them filled
    def info(L):
        vs = {v for e in L for v in e.verts}
        c = sum((v.co for v in vs), Vector()) / len(vs)
        return vs, c, float(np.mean([(v.co - c).length for v in vs])), sum(e.calc_length() for e in L)
    loops = sorted(loops, key=lambda L: -sum(e.calc_length() for e in L))
    meta = [info(L) for L in loops]
    used, made = set(), 0
    for i, outer in enumerate(loops):
        if i in used:
            continue
        _, oc, orad, _ = meta[i]
        inner_i = next((j for j in range(i + 1, len(loops)) if j not in used and (meta[j][1] - oc).length < 0.6 * orad and meta[j][2] < orad), None)
        if inner_i is None:
            continue
        used |= {i, inner_i}
        inner = loops[inner_i]
        inner_verts, ic, ir, _ = meta[inner_i]
        res = bmesh.ops.triangle_fill(b, use_beauty=True, use_dissolve=False, edges=outer + inner, normal=normal)
        # remove triangles that lie inside the inner loop (all three corners on the inner loop and centre near its centre)
        drop = [f for f in res["geom"] if isinstance(f, bmesh.types.BMFace) and (f.calc_center_median() - ic).length < ir * 0.98 and all(v in inner_verts for v in f.verts)]
        bmesh.ops.delete(b, geom=drop, context="FACES")
        made += len(res["geom"]) - len(drop)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(ob.data)
    b.free()
    return made


def end_near(cast, target_tree, k=60):
    """The vessel's end that meets a chamber: centroid of the k cast vertices nearest the chamber, and the axis
    direction pointing into the chamber."""
    V = np.array([list(v.co) for v in cast.data.vertices])
    d = np.array([target_tree.find_nearest(Vector(v))[3] for v in V])
    idx = np.argsort(d)[:k]
    end = V[idx].mean(0)
    c = V.mean(0)
    axis = end - c
    axis /= np.linalg.norm(axis)
    return Vector(end), Vector(axis)


def extreme_end(cast, direction, k=40):
    """The end of a vessel furthest along a direction: (centroid of the k extreme vertices, direction)."""
    V = np.array([list(v.co) for v in cast.data.vertices])
    d = np.array(direction) / np.linalg.norm(direction)
    idx = np.argsort(-(V @ d))[:k]
    return Vector(V[idx].mean(0)), Vector(d), float((V @ d).max())


def free_end_planes(ob_by_dir, t):
    """[(point, normal)] of the planes that open the free ends; normal points out of the vessel. The cut lies 2t + 2 mm
    from the cast's tip: the casts' tips are rounded and the inward-offset lumen is crumpled within about t of the tip,
    so a cut nearer the tip gives a ragged, faceted rim; this far down both surfaces are straight tube."""
    out = []
    for cast, d in ob_by_dir:
        p, n, _ = extreme_end(cast, d)
        out.append((p - n * (2 * t + 0.002), n))
    return out


def split_back(united, originals, names):
    """Splits a united hollow tree into named segments. Each vertex gets its distance to every original cast; the
    distance fields are diffused over the surface first, so the borders between segments run as smooth curves rather
    than following the jagged nearest-cast boundary on a dense mesh. Faces take the label most of their corners have;
    islands are given to their neighbours. Each piece also keeps one ring of faces beyond its border: two separately
    exported meshes leave a hairline crack along a shared border, and the overlap (identical faces, identical
    colour and normals) hides it. Custom normals come from the united wall, so the border shows no shading crease."""
    trees = [tree_of(o) for o in originals]
    b = bm_of(united)
    b.verts.ensure_lookup_table()
    b.faces.ensure_lookup_table()
    n = len(b.verts)
    D = np.array([[t.find_nearest(v.co)[3] for t in trees] for v in b.verts])
    E = np.array([[e.verts[0].index, e.verts[1].index] for e in b.edges])
    deg = np.bincount(E.ravel(), minlength=n).astype(float)[:, None]
    for _ in range(25):
        acc = np.zeros_like(D)
        np.add.at(acc, E[:, 0], D[E[:, 1]])
        np.add.at(acc, E[:, 1], D[E[:, 0]])
        D = 0.5 * D + 0.5 * np.where(deg > 0, acc / np.maximum(deg, 1), D)
    vlab = D.argmin(1)
    label = {}
    for f in b.faces:
        votes = np.bincount([vlab[v.index] for v in f.verts], minlength=len(trees))
        label[f.index] = int(votes.argmax())
    log(f"split {names[0]}: label islands relabelled", relabel_islands(b, label, 200))
    b.normal_update()
    vn = b.verts.layers.float_vector.new("united_normal")
    for v in b.verts:
        v[vn] = v.normal
    out = []
    for i, name in enumerate(names):
        own = {f.index for f in b.faces if label[f.index] == i}
        ring = {g.index for fi in own for v in b.faces[fi].verts for g in v.link_faces}
        p = b.copy()
        p.faces.ensure_lookup_table()
        bmesh.ops.delete(p, geom=[f for f in p.faces if f.index not in ring], context="FACES")
        ob = new_object(name, p)
        p.free()
        me = ob.data
        att = me.attributes["united_normal"]
        nrm = np.empty(len(me.vertices) * 3)
        att.data.foreach_get("vector", nrm)
        me.attributes.remove(att)
        for poly in me.polygons:
            poly.use_smooth = True
        me.normals_split_custom_set_from_vertices([tuple(x) for x in nrm.reshape(-1, 3)])
        out.append(ob)
    b.free()
    return out


def trim_at_wall(wall, cast, chamber, end, axis):
    """Cuts a vein flush with the chamber wall it drains into. BodyParts3D leaves an opening in the atrial wall where
    each vein attaches and the cast runs on into the chamber, so without this its sealed end stands inside the
    chamber as a stub. The chamber-wall vertices touching the cast (within 1.5 mm) form a band around the vessel on
    the wall surface. The cut plane is fitted to that band (so it follows the wall where a vein meets it obliquely),
    placed at the band's inner edge (90th percentile toward the chamber), and the rim is closed as an annulus.
    Returns (depth from the end point in mm, angle between plane normal and vessel axis in degrees) or None."""
    ct = tree_of(cast)
    W = np.array([list(v.co) for v in chamber.data.vertices])
    band = W[np.array([ct.find_nearest(Vector(w))[3] for w in W]) < 0.0015]
    if len(band) < 20:
        return None
    a = np.array(axis)
    n = np.linalg.svd(band - band.mean(0))[2][2]
    if n @ a < 0:
        n = -n
    if n @ a < 0.5:  # band too irregular to give a wall plane (more than 60 degrees off the axis): cut across the axis
        n = a
    h = float(np.percentile((band - np.array(end)) @ n, 90))
    n0 = len(wall.data.vertices)
    keep = wall.data.copy()
    ring_fill_open(wall, end + Vector(n) * h, Vector(n))
    if len(wall.data.vertices) < 0.5 * n0:  # the plane took the vessel itself: keep the untrimmed wall
        wall.data = keep
        return None
    bpy.data.meshes.remove(keep)
    return round(h * 1000, 1), round(float(np.degrees(np.arccos(min(1.0, n @ a)))))


def overlap_ends(seg, hub, reach=0.003, near=0.0015):
    """BodyParts3D casts of neighbouring segments only touch end to end (flat caps in one plane, sometimes with a gap
    under 1 mm), and an exact union of touching solids leaves a ledge with cracks along the join. The end of `seg` that
    meets `hub` is stretched `reach` further along its own axis, into the hub, so the two overlap. Returns the number of
    vertices moved."""
    ht = tree_of(hub)
    V = np.array([list(v.co) for v in seg.data.vertices])
    d = np.array([ht.find_nearest(Vector(x))[3] for x in V])
    contact = V[d < near]
    if len(contact) < 3:
        return 0
    c = contact.mean(0)
    body = V[(np.linalg.norm(V - c, axis=1) < 0.015)]
    axis = c - body.mean(0)
    if np.linalg.norm(axis) < 1e-6:
        return 0
    axis /= np.linalg.norm(axis)
    t = (V - c) @ axis
    w = np.clip((t + 0.004) / 0.004, 0, 1)
    moved = V + np.outer(w, axis) * reach
    seg.data.vertices.foreach_set("co", moved.ravel())
    seg.data.update()
    return int((w > 0).sum())


def remesh(ob, voxel=0.0006, max_faces=18000):
    """Even, dense surface (voxel remesh) for a united vessel tree: the BodyParts3D casts are coarse (3-4 mm triangles
    at the junctions and free ends), too coarse to smooth a junction or to open an end with a round rim. Decimated
    back to max_faces. Returns the face count."""
    mod = ob.modifiers.new("remesh", "REMESH")
    mod.mode = "VOXEL"
    mod.voxel_size = voxel
    mod.adaptivity = 0.0
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if len(ob.data.polygons) > max_faces:
        d = ob.modifiers.new("dec", "DECIMATE")
        d.ratio = max_faces / len(ob.data.polygons)
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_apply(modifier=d.name)
    return len(ob.data.polygons)


def smooth_junctions(united, segs, band=0.008, rounds=30):
    """BodyParts3D models each segment of a vessel tree as its own cast, and neighbouring casts differ in radius where
    they meet, so the united tree has a step (a ledge) at each junction. Vertices within `band` of a junction (points
    lying on two casts at once) are smoothed, which turns the step into a short taper. Returns the count smoothed."""
    trees = [tree_of(o) for o in segs]
    b = bm_of(united)
    D = np.sort(np.array([[t.find_nearest(v.co)[3] for t in trees] for v in b.verts]), 1)
    J = np.array([list(v.co) for v, row in zip(b.verts, D) if row[1] < 0.0006])
    if not len(J):
        b.free()
        return 0
    from mathutils.kdtree import KDTree
    kd = KDTree(len(J))
    for i, x in enumerate(J):
        kd.insert(x, i)
    kd.balance()
    sel = [v for v in b.verts if kd.find(v.co)[2] < band]
    for _ in range(rounds):
        bmesh.ops.smooth_laplacian_vert(b, verts=sel, lambda_factor=0.5, lambda_border=0.0, use_x=True, use_y=True, use_z=True, preserve_volume=False)
    b.to_mesh(united.data)
    b.free()
    return len(sel)


def unite(objs, name):
    base = copy_object(objs[0], name)
    for o in objs[1:]:
        apply_boolean(base, o, "UNION")
    return base


def remove(ob):
    bpy.data.objects.remove(ob, do_unlink=True)


def process(objs, cav):
    """Hollows and opens the great vessels; cuts the caval, coronary sinus and pulmonary vein orifices."""
    ra_c, la_c = cav["ra"], cav["la"]
    ra_t, la_t = tree_of(ra_c), tree_of(la_c)

    # ---- veins into the atria (separate vessels) ----
    venous = [
        ("superior-vena-cava", "right-atrium", ra_c, ra_t, 0.0012, [(0, 0, 1)]),
        ("inferior-vena-cava", "right-atrium", ra_c, ra_t, 0.0012, [(0, 0, -1)]),
        ("coronary-sinus", "right-atrium", ra_c, ra_t, 0.0007, []),
        ("right-superior-pulmonary-vein", "left-atrium", la_c, la_t, 0.0009, [(-1, 0, 0)]),
        ("right-inferior-pulmonary-vein", "left-atrium", la_c, la_t, 0.0009, [(-1, 0, 0)]),
        ("left-superior-pulmonary-vein", "left-atrium", la_c, la_t, 0.0009, [(1, 0, 0)]),
        ("left-inferior-pulmonary-vein", "left-atrium", la_c, la_t, 0.0009, [(1, 0, 0)]),
    ]
    chamber_objs = {c: copy_object(objs[c], c + "-intact") for c in ("right-atrium", "left-atrium")}  # before any orifice is cut
    for sid, chamber, pool, pool_t, t, free_dirs in venous:
        cast = objs[sid]
        end, axis = end_near(cast, pool_t)
        planes = free_end_planes([(cast, d) for d in free_dirs], t)
        lum = lumen(cast, t, end_push=(end, axis, 0.012))
        wall = copy_object(cast, sid + "-wall")
        apply_boolean(wall, lum, "DIFFERENCE")
        expected = volume(cast) - volume(lum)
        if volume(wall) < 0.3 * expected:
            # the exact boolean fails on some casts (self-touching seams): build the wall as an inward solidified
            # shell instead and open the chamber end with a plane through the junction
            remove(wall)
            wall = solid_shell(cast, sid + "-wall", t)
            ring_fill_open(wall, end + axis * 0.002, axis)
            log(f"vessel {sid}: boolean wall failed; solidified shell, chamber end opened by a plane at the junction")
        # remove the part of the wall that protrudes into the chamber, unless the BodyParts3D blood pool overlaps
        # most of the vessel (then the lumen, pushed through the chamber wall, is what opens the end)
        trial = copy_object(wall, sid + "-trial")
        apply_boolean(trial, pool, "DIFFERENCE")
        v0, v1 = volume(wall), volume(trial)
        if v1 > 0.6 * v0:
            remove(wall)
            wall = trial
        else:
            remove(trial)
            log(f"vessel {sid}: blood pool overlaps {100 - 100 * v1 / max(v0, 1e-12):.0f}% of the wall; pool not subtracted")
        cut = trim_at_wall(wall, cast, chamber_objs[chamber], end, axis)
        log(f"vessel {sid}: chamber end trimmed at the wall (depth mm, tilt deg): {cut}")
        apply_boolean(objs[chamber], lum, "DIFFERENCE")
        for q, n in planes:
            ring_fill_open(wall, q, n)
        remove(lum)
        remove(cast)
        wall.name = sid
        wall.data.name = sid
        objs[sid] = wall
        log(f"vessel {sid}: hollow, open into {chamber}; non-manifold edges {nonmanifold(wall)}")
    for o in chamber_objs.values():
        remove(o)
    log("atrial walls after orifices: non-manifold", nonmanifold(objs["right-atrium"]), nonmanifold(objs["left-atrium"]))

    # ---- arterial trees (united, hollowed, opened at the valve level and the distal ends, split back) ----
    trees = [
        (["ascending-aorta", "aortic-arch", "descending-aorta", "brachiocephalic-trunk", "left-common-carotid-artery", "left-subclavian-artery"],
         ["aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c"], 0.0020,
         [("descending-aorta", (0, 0, -1)), ("brachiocephalic-trunk", (0, 0, 1)), ("left-common-carotid-artery", (0, 0, 1)), ("left-subclavian-artery", (1, 0, 0.6))]),
        (["pulmonary-trunk", "right-pulmonary-artery", "left-pulmonary-artery"],
         ["pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c"], 0.0014,
         [("right-pulmonary-artery", (-1, 0, 0)), ("left-pulmonary-artery", (1, 0.4, 0))]),
    ]
    for names, cusps, t, free in trees:
        segs = [objs[n] for n in names]
        hub = objs[names[1]] if names[0] == "ascending-aorta" else None
        if hub is not None:  # every aortic segment meets the arch end to end
            for seg in segs:
                if seg is not hub:
                    log(f"overlap {seg.name} into the arch: vertices moved", overlap_ends(seg, hub))
        united = unite(segs, names[0] + "-tree")
        log(f"tree {names[0]}: remeshed to", remesh(united), "faces")
        log(f"tree {names[0]}: junction vertices smoothed", smooth_junctions(united, segs, band=0.010, rounds=40))
        # the root: the plane through the cusps' lowest third, normal along the root axis (out of the vessel, toward the ventricle)
        C = np.vstack([np.array([list(v.co) for v in objs[c].data.vertices]) for c in cusps])
        root_c = C.mean(0)
        V = np.array([list(v.co) for v in segs[0].data.vertices])
        axis = root_c - V.mean(0)
        axis /= np.linalg.norm(axis)
        proj = (C - root_c) @ axis
        base = root_c + axis * np.percentile(proj, 85)
        planes = free_end_planes([(objs[seg], d) for seg, d in free], t)
        lum = lumen(united, t)
        wall = copy_object(united, names[0] + "-tree-wall")
        apply_boolean(wall, lum, "DIFFERENCE")
        log(f"tree {names[0]}: volume mm3 solid {volume(united) * 1e9:.0f} lumen {volume(lum) * 1e9:.0f} wall {volume(wall) * 1e9:.0f}; non-manifold solid {nonmanifold(united)} lumen {nonmanifold(lum)}")
        ring_fill_open(wall, Vector(base), Vector(axis))
        for q, n in planes:
            ring_fill_open(wall, q, n)
        pieces = split_back(wall, segs, [n + "-hollow" for n in names])
        for n, piece in zip(names, pieces):
            remove(objs[n])
            piece.name = n
            piece.data.name = n
            objs[n] = piece
        log(f"tree {names[0]}: hollow, root opened at the cusps, {len(free)} distal ends opened; non-manifold {nonmanifold(wall)}")
        for o in (united, lum, wall):
            remove(o)
