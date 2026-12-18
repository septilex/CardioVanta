"""
Review renders of the v3 heart in Blender (Workbench, no lighting setup needed).

  blender -b <file.blend> --python review_render.py -- <views.json> <outDir>

views.json: [{"name", "show": [ids or "*"], "hide": [ids], "ghost": [ids], "target": [x,y,z] | id, "dir": [x,y,z],
              "dist": m, "clip": m (near clip; cuts the near wall away), "res": [w,h]}]
Distances are in metres in the model frame (the frame export.py uses).
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
views = json.load(open(argv[0], encoding="utf-8"))
out = argv[1]
os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "STUDIO"
sh.color_type = "OBJECT"
sh.show_cavity = True
sh.cavity_type = "BOTH"
sh.show_specular_highlight = True
sc.render.film_transparent = False
if sc.world is None:
    sc.world = bpy.data.worlds.new("rev")
sc.world.color = (0.05, 0.04, 0.045)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
names = {o.name for o in meshes}
PAL = {"chamber": (0.55, 0.2, 0.2), "valve": (0.9, 0.85, 0.75), "internal": (0.75, 0.3, 0.28), "fibrous": (0.95, 0.92, 0.8)}


def colour(o):
    n = o.name
    if "leaflet" in n or "cusp" in n or "chord" in n or "valve" in n:
        return (0.93, 0.88, 0.78, 1)
    if "annulus" in n or "trigone" in n or "fibrosa" in n or "tendon" in n or "membranous" in n:
        return (0.98, 0.95, 0.85, 1)
    if "papillary" in n or "trabecul" in n or "band" in n or "crest" in n or "pectinate" in n or "crista" in n:
        return (0.78, 0.33, 0.3, 1)
    if "fossa" in n or "limbus" in n:
        return (0.9, 0.6, 0.55, 1)
    if "endocardium" in n:
        return (0.85, 0.55, 0.55, 1)
    if "epicardium" in n:
        return (0.95, 0.8, 0.6, 1)
    if "fat" in n:
        return (0.85, 0.7, 0.3, 1)
    if "vein" in n or "vena" in n or "sinus" in n:
        return (0.35, 0.3, 0.55, 1)
    if "artery" in n or "aort" in n or "pulmonary" in n or "branch" in n or "perforator" in n or "coronary" in n:
        return (0.8, 0.45, 0.42, 1)
    return (0.6, 0.22, 0.22, 1)


for o in meshes:
    o.color = colour(o)
cam_data = bpy.data.cameras.new("rev")
cam = bpy.data.objects.new("rev", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam_data.lens = 50


def centre_of(ids):
    X = []
    for i in ids:
        o = bpy.data.objects.get(i)
        if o:
            X.append(np.array([list(o.matrix_world @ v.co) for v in o.data.vertices]).mean(0))
    return Vector(np.mean(X, 0)) if X else Vector()


for v in views:
    show = set(names) if v.get("show", ["*"]) == ["*"] else set(v["show"])
    show -= set(v.get("hide", []))
    ghost = set(v.get("ghost", []))
    for o in meshes:
        o.hide_render = o.name not in show and o.name not in ghost
        if o.name in ghost:
            o.color = (0.6, 0.6, 0.6, 0.15)
        else:
            o.color = colour(o)
    sh.show_xray = False
    t = v.get("target")
    target = Vector(t) if isinstance(t, list) else centre_of([t] if isinstance(t, str) else list(show))
    d = Vector(v["dir"]).normalized()
    cam.location = target + d * v["dist"]
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam_data.clip_start = v.get("clip", 0.005)
    cam_data.clip_end = 2.0
    w, h = v.get("res", [900, 700])
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.filepath = os.path.join(out, v["name"] + ".png")
    bpy.ops.render.render(write_still=True)
    print("[review]", v["name"])
