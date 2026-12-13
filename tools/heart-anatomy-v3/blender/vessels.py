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

from common import log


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
    """Like open_end, but keeps only the annulus between the outer and inner boundary loops."""
    b = bm_of(ob)
    geom = b.verts[:] + b.edges[:] + b.faces[:]
    bmesh.ops.bisect_plane(b, geom=geom, plane_co=point, plane_no=normal, clear_outer=True)
    bnd = [e for e in b.edges if e.is_boundary]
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
    made = 0
    if len(loops) >= 2:
        # outer = longest loop, inner = the loop with the largest perimeter after it; fill only the annulus
        loops.sort(key=lambda L: -sum(e.calc_length() for e in L))
        outer, inner = loops[0], loops[1]
        res = bmesh.ops.triangle_fill(b, use_beauty=True, use_dissolve=False, edges=outer + inner, normal=normal)
        inner_verts = {v for e in inner for v in e.verts}
        ic = sum((v.co for v in inner_verts), Vector()) / len(inner_verts)
        # remove triangles that lie inside the inner loop (all three corners on the inner loop and centre near its centre)
        ir = np.mean([(v.co - ic).length for v in inner_verts])
        drop = [f for f in res["geom"] if isinstance(f, bmesh.types.BMFace) and (f.calc_center_median() - ic).length < ir * 0.98 and all(v in inner_verts for v in f.verts)]
        bmesh.ops.delete(b, geom=drop, context="FACES")
        made = len(res["geom"]) - len(drop)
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


def split_back(united, originals, names):
    """Splits a united hollow tree into named segments: each face goes to the nearest original cast."""
    trees = [tree_of(o) for o in originals]
    b = bm_of(united)
    lay = b.faces.layers.int.new("seg")
    for f in b.faces:
        c = f.calc_center_median()
        f[lay] = int(np.argmin([t.find_nearest(c)[3] for t in trees]))
    out = []
    for i, n in enumerate(names):
        p = b.copy()
        pl = p.faces.layers.int["seg"]
        bmesh.ops.delete(p, geom=[f for f in p.faces if f[pl] != i], context="FACES")
        out.append(new_object(n, p))
        p.free()
    b.free()
    return out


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
    for sid, chamber, pool, pool_t, t, free_dirs in venous:
        cast = objs[sid]
        end, axis = end_near(cast, pool_t)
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
        apply_boolean(objs[chamber], lum, "DIFFERENCE")
        for d in free_dirs:
            p, n, _ = extreme_end(cast, d)
            ring_fill_open(wall, p - n * (t + 0.0006), n)
        remove(lum)
        remove(cast)
        wall.name = sid
        wall.data.name = sid
        objs[sid] = wall
        log(f"vessel {sid}: hollow, open into {chamber}; non-manifold edges {nonmanifold(wall)}")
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
        united = unite(segs, names[0] + "-tree")
        # the root: the plane through the cusps' lowest third, normal along the root axis (out of the vessel, toward the ventricle)
        C = np.vstack([np.array([list(v.co) for v in objs[c].data.vertices]) for c in cusps])
        root_c = C.mean(0)
        V = np.array([list(v.co) for v in segs[0].data.vertices])
        axis = root_c - V.mean(0)
        axis /= np.linalg.norm(axis)
        proj = (C - root_c) @ axis
        base = root_c + axis * np.percentile(proj, 85)
        lum = lumen(united, t)
        wall = copy_object(united, names[0] + "-tree-wall")
        apply_boolean(wall, lum, "DIFFERENCE")
        ring_fill_open(wall, Vector(base), Vector(axis))
        for seg, d in free:
            p, n, _ = extreme_end(objs[seg], d)
            ring_fill_open(wall, p - n * (t + 0.0006), n)
        pieces = split_back(wall, segs, [n + "-hollow" for n in names])
        for n, piece in zip(names, pieces):
            remove(objs[n])
            piece.name = n
            piece.data.name = n
            objs[n] = piece
        log(f"tree {names[0]}: hollow, root opened at the cusps, {len(free)} distal ends opened; non-manifold {nonmanifold(wall)}")
        for o in (united, lum, wall):
            remove(o)
