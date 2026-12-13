"""Import every BodyParts3D heart part and report its topology (closed or open, loose pieces, volume, bounds)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
from common import BP3D_OBJ, BP3D_TO_BLENDER, load_json, log, reset

reset()
parts = load_json("bp3d-heart-parts.json")
for fj, name in parts:
    bpy.ops.wm.obj_import(filepath=os.path.join(BP3D_OBJ, fj + ".obj"), forward_axis="Y", up_axis="Z")
    ob = bpy.context.selected_objects[0]
    ob.name = fj
    ob.matrix_world = BP3D_TO_BLENDER
    bpy.context.view_layer.update()
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    nonman = sum(1 for e in bm.edges if not e.is_manifold)
    bnd = sum(1 for e in bm.edges if e.is_boundary)
    # loose shells
    seen, shells = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, n = [v], 0
        seen.add(v.index)
        while stack:
            x = stack.pop()
            n += 1
            for e in x.link_edges:
                o = e.other_vert(x)
                if o.index not in seen:
                    seen.add(o.index)
                    stack.append(o)
        shells.append(n)
    vol = bm.calc_volume(signed=True) * 1e6
    xs = [v.co for v in bm.verts]
    mn = [min(c[i] for c in xs) * 1000 for i in range(3)]
    mx = [max(c[i] for c in xs) * 1000 for i in range(3)]
    log(
        f"{fj} | {name[:58]:58} | v={len(bm.verts):6} f={len(bm.faces):6} bnd={bnd:5} nonman={nonman:5} "
        f"shells={sorted(shells, reverse=True)[:5]}{'+' if len(shells) > 5 else ''}({len(shells)}) vol={vol:8.2f}cm3 "
        f"min={[round(c) for c in mn]} max={[round(c) for c in mx]}"
    )
    bm.free()
