"""
Step 2 of 3: square surface patches of the Anatomy Atelier heart (see README.md in this folder).

  blender -b --factory-startup --python bake_patches.py -- <decodedDir> <outDir>

Reads the decoded mesh (decode.mjs), looks at it square-on at clean areas of each tissue and writes, per patch, the
surface colour (<name>.png, unlit) and the surface height (<name>.npy, in model units; from ray casts).
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

src, out = sys.argv[sys.argv.index("--") + 1 :][:2]
os.makedirs(out, exist_ok=True)
N = 512
# name: (direction the patch faces, centre, side length) in the mesh's own units (the heart is 2 units tall, Z up)
PATCHES = {
    "muscle": ((1, 0.0, 0), (0, 0.04, -0.46), 0.30),
    "lobule": ((-1, 0.15, 0), (0, 0.04, -0.02), 0.34),
    "vessel": ((1, -0.1, 0.1), (0, -0.115, 0.69), 0.13),
}

P = np.fromfile(os.path.join(src, "pos.bin"), np.int16).reshape(-1, 4)[:, :3].astype(float) / 32767
I = np.fromfile(os.path.join(src, "idx.bin"), np.uint32).reshape(-1, 3)
UV = np.fromfile(os.path.join(src, "uv.bin"), np.uint16).reshape(-1, 2) / 65535
P = np.c_[P[:, 0], -P[:, 2], P[:, 1]]  # glTF Y-up -> Blender Z-up
bpy.ops.wm.read_factory_settings(use_empty=True)
me = bpy.data.meshes.new("atelier")
me.from_pydata(P.tolist(), [], I.tolist())
me.uv_layers.new().data.foreach_set("uv", np.c_[UV[:, 0], 1 - UV[:, 1]][I.ravel()].ravel())
mat = bpy.data.materials.new("base")
mat.use_nodes = True
tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(os.path.join(src, "img1.webp"))  # base colour
mat.node_tree.nodes.active = tex
me.materials.append(mat)
bpy.context.scene.collection.objects.link(bpy.data.objects.new("atelier", me))
tree = BVHTree.FromPolygons([Vector(p) for p in P], I.tolist())

sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"
sc.world = bpy.data.worlds.new("w")
sh = sc.display.shading
sh.light, sh.color_type, sh.show_cavity, sh.show_shadows = "FLAT", "TEXTURE", False, False
sc.view_settings.view_transform = "Standard"
sc.render.resolution_x = sc.render.resolution_y = N
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
for name, (d, c, size) in PATCHES.items():
    v = Vector(d).normalized()
    q = (-v).to_track_quat("-Z", "Y")
    cam.data.ortho_scale = size
    cam.location = Vector(c) + v * 3
    cam.rotation_euler = q.to_euler()
    sc.render.filepath = os.path.join(out, name + ".png")
    bpy.ops.render.render(write_still=True)
    x, y = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    H = np.full((N, N), math.nan)
    for i in range(N):
        for j in range(N):
            hit = tree.ray_cast(cam.location + x * (((j + 0.5) / N - 0.5) * size) + y * ((0.5 - (i + 0.5) / N) * size), -v)
            if hit[0] is not None:
                H[i, j] = -hit[3]
    np.save(os.path.join(out, name + ".npy"), H)
    print("[atelier]", name, "no surface:", round(float(np.isnan(H).mean()), 4), "relief (units):", round(float(np.nanmax(H) - np.nanmin(H)), 4))
