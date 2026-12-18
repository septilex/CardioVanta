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


def relabel_islands(b, label, max_faces, rounds=6):
    """Face labels on a bmesh (dict face index -> label): every edge-connected island of one label that has at most
    max_faces faces and is not the largest island of its label takes the label most common along its border. Splitting
    a mesh by nearest-region labels leaves such islands as slivers and specks detached from their part. Returns the
    number of islands relabelled."""
    b.faces.ensure_lookup_table()
    total = 0
    for _ in range(rounds):
        seen, islands = set(), []
        for f in b.faces:
            if f.index in seen:
                continue
            lab, comp, stack = label[f.index], [], [f]
            seen.add(f.index)
            while stack:
                g = stack.pop()
                comp.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h.index not in seen and label[h.index] == lab:
                            seen.add(h.index)
                            stack.append(h)
            islands.append((lab, comp))
        largest = {}
        for lab, comp in islands:
            largest[lab] = max(largest.get(lab, 0), len(comp))
        changed = 0
        for lab, comp in islands:
            if len(comp) > max_faces or len(comp) == largest[lab]:
                continue
            members = {g.index for g in comp}
            votes = {}
            for g in comp:
                for e in g.edges:
                    for h in e.link_faces:
                        if h.index not in members:
                            votes[label[h.index]] = votes.get(label[h.index], 0) + 1
            if votes:
                new = max(votes, key=votes.get)
                for g in comp:
                    label[g.index] = new
                changed += 1
        total += changed
        if not changed:
            break
    return total


def drop_specks(ob, max_verts=40, frac=0.05):
    """Deletes detached pieces with fewer than max_verts vertices and under frac of the largest piece, and exact
    duplicate pieces (same size and centre within 0.05 mm: overlapping copies flicker). Returns the count removed."""
    b = bmesh.new()
    b.from_mesh(ob.data)
    seen, parts = set(), []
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
        parts.append(comp)
    if len(parts) < 2:
        b.free()
        return 0
    big = max(len(c) for c in parts)
    drop, kept = [], []
    for comp in sorted(parts, key=len, reverse=True):
        centre = sum((v.co for v in comp), Vector()) / len(comp)
        if len(comp) < max_verts and len(comp) < frac * big:
            drop.append(comp)
        elif any(n == len(comp) and (c - centre).length < 0.00005 for n, c in kept):
            drop.append(comp)
        else:
            kept.append((len(comp), centre))
    if not drop:  # leave the mesh untouched (a rewrite would drop custom normals)
        b.free()
        return 0
    bmesh.ops.delete(b, geom=[v for comp in drop for v in comp], context="VERTS")
    b.to_mesh(ob.data)
    b.free()
    return len(drop)
