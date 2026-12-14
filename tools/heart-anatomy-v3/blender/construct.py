"""
Toolkit for the constructed structures of heart anatomy v3 (used by build_constructed.py).

Every constructed shape is a smooth union of spheres: sample points (each with a radius) are turned into a volume
(Geometry Nodes: Points to Volume) and meshed (Volume to Mesh), then lightly smoothed and decimated. Ridges on a wall
(trabeculae, pectinate muscles, crista terminalis) have their sample points on the endocardial surface pushed partly
into the wall, so each ridge grows out of the wall instead of floating in front of it. Free-running structures
(moderator band, tendons, conduction tracts) are sampled along paths whose ends are buried in the walls they join.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from common import log

_TREES = {}


def _gn_tree(voxel):
    """Geometry Nodes group: points (radius attribute 'r') -> volume -> mesh, smooth shaded."""
    key = round(voxel * 1e6)
    if key in _TREES:
        return _TREES[key]
    t = bpy.data.node_groups.new(f"v3-blob-{key}", "GeometryNodeTree")
    t.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    t.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    gi = t.nodes.new("NodeGroupInput")
    go = t.nodes.new("NodeGroupOutput")
    m2p = t.nodes.new("GeometryNodeMeshToPoints")
    rad = t.nodes.new("GeometryNodeInputNamedAttribute")
    rad.data_type = "FLOAT"
    rad.inputs["Name"].default_value = "r"
    p2v = t.nodes.new("GeometryNodePointsToVolume")
    p2v.inputs["Resolution Mode"].default_value = "Size"
    p2v.inputs["Density"].default_value = 1.0
    v2m = t.nodes.new("GeometryNodeVolumeToMesh")
    v2m.inputs["Resolution Mode"].default_value = "Grid"
    v2m.inputs["Threshold"].default_value = 0.5
    v2m.inputs["Adaptivity"].default_value = 0.0
    sm = t.nodes.new("GeometryNodeSetShadeSmooth")
    L = t.links.new
    L(gi.outputs["Geometry"], m2p.inputs["Mesh"])
    L(rad.outputs["Attribute"], m2p.inputs["Radius"])
    L(rad.outputs["Attribute"], p2v.inputs["Radius"])
    L(m2p.outputs["Points"], p2v.inputs["Points"])
    p2v.inputs["Voxel Size"].default_value = voxel
    L(p2v.outputs["Volume"], v2m.inputs["Volume"])
    L(v2m.outputs["Mesh"], sm.inputs["Mesh"])
    L(sm.outputs["Mesh"], go.inputs["Geometry"])
    _TREES[key] = t
    return t


def blob(name, samples, voxel=0.0003, smooth=3, max_tris=None):
    """samples: iterable of (point Vector, radius m). Returns a new mesh object (smooth union of the spheres)."""
    samples = [(Vector(p), float(r)) for p, r in samples]
    if not samples:
        raise ValueError(f"{name}: no samples")
    me = bpy.data.meshes.new(name)
    me.from_pydata([p for p, _ in samples], [], [])
    a = me.attributes.new("r", "FLOAT", "POINT")
    a.data.foreach_set("value", [r for _, r in samples])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("blob", "NODES")
    mod.node_group = _gn_tree(voxel)
    _apply(ob, mod)
    if not len(ob.data.polygons):
        raise RuntimeError(f"{name}: empty volume mesh")
    b = bmesh.new()
    b.from_mesh(ob.data)
    for _ in range(smooth):
        bmesh.ops.smooth_vert(b, verts=b.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.triangulate(b, faces=b.faces)
    b.to_mesh(ob.data)
    b.free()
    if max_tris and len(ob.data.polygons) > max_tris:
        d = ob.modifiers.new("dec", "DECIMATE")
        d.ratio = max_tris / len(ob.data.polygons)
        _apply(ob, d)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def shells(b):
    """Connected pieces of a bmesh, as lists of vertices, largest first."""
    seen, out = set(), []
    for v in b.verts:
        if v in seen:
            continue
        stack, comp = [v], []
        seen.add(v)
        while stack:
            x = stack.pop()
            comp.append(x)
            for e in x.link_edges:
                w = e.other_vert(x)
                if w not in seen:
                    seen.add(w)
                    stack.append(w)
        out.append(comp)
    return sorted(out, key=len, reverse=True)


def keep_shells(ob, keep=1, min_verts=0):
    """Deletes all but the largest `keep` connected pieces (and any under min_verts). Returns the number removed."""
    b = bmesh.new()
    b.from_mesh(ob.data)
    parts = shells(b)
    drop = [v for i, comp in enumerate(parts) if i >= keep or len(comp) < min_verts for v in comp]
    bmesh.ops.delete(b, geom=drop, context="VERTS")
    b.to_mesh(ob.data)
    b.free()
    return sum(1 for i, comp in enumerate(parts) if i >= keep or len(comp) < min_verts)


def _apply(ob, mod):
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=mod.name)


# ---------- surfaces ----------
def surface(ob, keep=None):
    """BVH of an object's faces, optionally only faces passing keep(face) (bmesh face)."""
    b = bmesh.new()
    b.from_mesh(ob.data)
    if keep is not None:
        bmesh.ops.delete(b, geom=[f for f in b.faces if not keep(b, f)], context="FACES")
    b.faces.ensure_lookup_table()
    t = BVHTree.FromBMesh(b)
    pts = np.array([list(f.calc_center_median()) for f in b.faces]) if len(b.faces) else np.zeros((0, 3))
    nrm = np.array([list(f.normal) for f in b.faces]) if len(b.faces) else np.zeros((0, 3))
    area = np.array([f.calc_area() for f in b.faces]) if len(b.faces) else np.zeros(0)
    b.free()
    return Surface(t, pts, nrm, area)


class Surface:
    def __init__(self, tree, centres, normals, areas):
        self.tree, self.c, self.n, self.a = tree, centres, normals, areas

    def near(self, p):
        loc, nrm, _, d = self.tree.find_nearest(Vector(p))
        return loc, nrm, d

    def sample(self, spacing, rng, mask=None):
        """Roughly even random points on the surface (dart throwing over face centres weighted by area)."""
        idx = np.arange(len(self.c)) if mask is None else np.nonzero(mask)[0]
        if not len(idx):
            return np.zeros((0, 3)), np.zeros((0, 3))
        area = self.a[idx].sum()
        n = int(area / (spacing * spacing) * 1.6) + 1
        pick = rng.choice(idx, size=min(n * 4, 200000), p=self.a[idx] / area)
        out, nout = [], []
        for i in pick:
            p = self.c[i]
            if out and np.min(np.linalg.norm(np.array(out) - p, axis=1)) < spacing:
                continue
            out.append(p)
            nout.append(self.n[i])
            if len(out) >= n:
                break
        return np.array(out), np.array(nout)


def mixed_surface(parts):
    """One BVH over several (object, keep) pairs."""
    b = bmesh.new()
    for ob, keep in parts:
        t = bmesh.new()
        t.from_mesh(ob.data)
        if keep is not None:
            bmesh.ops.delete(t, geom=[f for f in t.faces if not keep(t, f)], context="FACES")
        me = bpy.data.meshes.new("tmp")
        t.to_mesh(me)
        t.free()
        b.from_mesh(me)
        bpy.data.meshes.remove(me)
    b.faces.ensure_lookup_table()
    s = Surface(BVHTree.FromBMesh(b), np.array([list(f.calc_center_median()) for f in b.faces]), np.array([list(f.normal) for f in b.faces]), np.array([f.calc_area() for f in b.faces]))
    b.free()
    return s


def endocardial(b, f):
    lay = b.faces.layers.int.get("endocardial")
    return lay is not None and f[lay] == 1


def facing(point, toward=True):
    """keep() for faces whose normal points toward (or away from) a point."""
    P = Vector(point)

    def k(b, f):
        return ((P - f.calc_center_median()).dot(f.normal) > 0) == toward
    return k


def near_to(tree, mm):
    def k(b, f):
        return tree.find_nearest(f.calc_center_median())[3] * 1000 < mm
    return k


def both(*ks):
    def k(b, f):
        return all(x(b, f) for x in ks)
    return k


# ---------- paths ----------
def resample(points, step):
    P = [Vector(p) for p in points]
    out = [P[0]]
    for a, b in zip(P, P[1:]):
        L = (b - a).length
        n = max(1, int(math.ceil(L / step)))
        out += [a.lerp(b, i / n) for i in range(1, n + 1)]
    return out


def smooth_path(P, k=2, it=2):
    P = [Vector(p) for p in P]
    for _ in range(it):
        Q = P[:]
        for i in range(1, len(P) - 1):
            lo, hi = max(0, i - k), min(len(P), i + k + 1)
            Q[i] = sum(P[lo:hi], Vector()) / (hi - lo)
        P = Q
    return P


def on_surface(points, surf, step=0.0006, bury=0.0, rounds=3):
    """Projects a polyline onto a surface (nearest points, smoothed, re-projected). Returns (points, normals); with bury,
    each point moves that far behind the surface (against the face normal), so a ridge built on it grows out of the wall."""
    P = resample(points, step)
    for _ in range(rounds):
        P = [surf.near(p)[0] for p in P]
        P = smooth_path(P, k=3, it=1)
    out, nrm = [], []
    for p in P:
        loc, n, _ = surf.near(p)
        out.append(loc - n * bury)
        nrm.append(n)
    return out, nrm


def tube(points, r0, r1=None, step=None):
    """Samples along a path with radius tapering r0 -> r1 (spacing a third of the radius)."""
    r1 = r0 if r1 is None else r1
    step = step or min(r0, r1) / 3
    P = resample(points, step)
    n = len(P)
    return [(p, r0 + (r1 - r0) * (i / max(1, n - 1))) for i, p in enumerate(P)]


def spindle(points, r_mid, r_end):
    """Samples along a path, thickest in the middle (muscle bundles)."""
    P = resample(points, min(r_mid, r_end) / 3)
    n = len(P)
    return [(p, r_end + (r_mid - r_end) * math.sin(math.pi * i / max(1, n - 1))) for i, p in enumerate(P)]


def ring(points_xyz, centre, axis, bins=48, pick="outer"):
    """An annulus-like loop through a point cloud: per angular bin about the axis, the point furthest from (or nearest
    to) the axis; returns a closed, smoothed loop."""
    C, A = np.array(centre), np.array(axis) / np.linalg.norm(axis)
    X = np.array(points_xyz)
    rel = X - C
    h = rel @ A
    radial = rel - np.outer(h, A)
    u = np.cross(A, [1, 0, 0] if abs(A[0]) < 0.9 else [0, 1, 0])
    u /= np.linalg.norm(u)
    v = np.cross(A, u)
    ang = np.arctan2(radial @ v, radial @ u)
    dist = np.linalg.norm(radial, axis=1)
    loop = []
    for i in range(bins):
        lo, hi = -math.pi + 2 * math.pi * i / bins, -math.pi + 2 * math.pi * (i + 1) / bins
        m = (ang >= lo) & (ang < hi)
        if not m.any():
            continue
        j = np.nonzero(m)[0][np.argmax(dist[m]) if pick == "outer" else np.argmin(dist[m])]
        loop.append(X[j])
    L = [Vector(p) for p in loop]
    for _ in range(3):  # cyclic smoothing
        L = [(L[i - 1] + L[i] * 2 + L[(i + 1) % len(L)]) / 4 for i in range(len(L))]
    return L


def closed(L):
    return list(L) + [L[0]]


def network(pts, nrm, link_mm, k=2, bury=0.0):
    """Edges between each point and its k nearest neighbours within link_mm (trabecular meshwork)."""
    edges = set()
    for i, p in enumerate(pts):
        d = np.linalg.norm(pts - p, axis=1)
        order = np.argsort(d)[1 : k + 1]
        for j in order:
            if d[j] * 1000 <= link_mm:
                edges.add((min(i, j), max(i, j)))
    return sorted(edges)


def verts(ob):
    return np.array([list(v.co) for v in ob.data.vertices])


def pca_axis(X):
    Xc = X - X.mean(0)
    w, V = np.linalg.eigh(Xc.T @ Xc)
    return V[:, 0], V[:, 2]  # smallest, largest variance directions


def report(ob):
    log(f"  {ob.name}: {len(ob.data.polygons)} tris")
