"""Shared helpers for the heart anatomy v3 Blender pipeline (run with Blender 5.2 LTS, headless).

Frames:
- Explorer model frame (glTF): metres, +X toward the body's left, +Y superior, +Z anterior.
- Blender scene frame used here: metres, +X left, +Y posterior, +Z superior. The glTF exporter's +Y-up conversion
  (x, y, z) -> (x, z, -y) turns it into the model frame exactly.
- BodyParts3D OBJ files are millimetres in the same axes as the Blender frame, so importing them only scales by 0.001.
"""
import json
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.dirname(HERE)
REPO = os.path.dirname(os.path.dirname(TOOL))
SRC = os.path.join(REPO, "assets-source")
BP3D_OBJ = os.path.join(SRC, "bodyparts3d", "heart_obj")
WORK = os.path.join(SRC, "work")
os.makedirs(WORK, exist_ok=True)

BP3D_TO_BLENDER = Matrix.Scale(0.001, 4)


def to_model(v):
    """Blender scene coordinates -> Explorer model frame."""
    return Vector((v[0], v[2], -v[1]))


def from_model(v):
    """Explorer model frame -> Blender scene coordinates."""
    return Vector((v[0], -v[2], v[1]))


def log(*a):
    print("[v3]", *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_json(name):
    with open(os.path.join(TOOL, name), encoding="utf-8") as f:
        return json.load(f)


def save_json(name, data):
    with open(os.path.join(TOOL, name), "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=1)


def obj_bmesh(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    return bm


def mesh_object(name, bm, collection=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def world_verts(obj):
    mw = obj.matrix_world
    return [mw @ v.co for v in obj.data.vertices]


def save(name):
    path = os.path.join(WORK, name)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    log("saved", path)


def open_blend(name):
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, name))


def args():
    return sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
