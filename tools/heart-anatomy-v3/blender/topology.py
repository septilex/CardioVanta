"""Diagnostic: genus (openings) of chamber walls; whether vessels are hollow; how vessel ends meet the chambers."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
from mathutils.bvhtree import BVHTree

from common import WORK, log

bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "01_sourced.blend"))


def stats(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    V, E, F = len(bm.verts), len(bm.edges), len(bm.faces)
    # shells
    seen, shells = set(), 0
    for v in bm.verts:
        if v in seen:
            continue
        shells += 1
        stack = [v]
        seen.add(v)
        while stack:
            x = stack.pop()
            for e in x.link_edges:
                o = e.other_vert(x)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
    chi = V - E + F
    bnd = sum(e.is_boundary for e in bm.edges)
    vol = bm.calc_volume(signed=True) * 1e6
    bm.free()
    return chi, shells, bnd, vol


for name in ["right-atrium", "left-atrium", "left-ventricle", "superior-vena-cava", "inferior-vena-cava", "ascending-aorta", "pulmonary-trunk",
             "right-superior-pulmonary-vein", "coronary-sinus", "right-coronary-artery", "great-cardiac-vein"]:
    ob = bpy.data.objects[name]
    chi, shells, bnd, vol = stats(ob)
    # for closed surfaces: chi = 2*shells - 2*genus_total
    genus = (2 * shells - chi) / 2 if bnd == 0 else None
    log(f"{name:32} chi={chi} shells={shells} boundary={bnd} genus_total={genus} vol={vol:.2f}cm3")

# hollowness test for vessels: cast a ray from the centroid of the vessel in several directions; count hits
for name in ["superior-vena-cava", "ascending-aorta", "right-coronary-artery", "coronary-sinus", "right-superior-pulmonary-vein"]:
    ob = bpy.data.objects[name]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    tree = BVHTree.FromBMesh(bm)
    # a point inside the material near the middle: centroid of vertices
    import mathutils
    c = sum((v.co for v in bm.verts), mathutils.Vector()) / len(bm.verts)
    hits = []
    for d in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0)]:
        p, n = c.copy(), mathutils.Vector(d)
        k = 0
        for _ in range(8):
            h = tree.ray_cast(p, n, 0.2)
            if h[0] is None:
                break
            k += 1
            p = h[0] + n * 1e-5
        hits.append(k)
    log(f"{name:32} ray crossings from centroid {hits} (1 each = solid lumen; 2+ = hollow wall)")
    bm.free()
