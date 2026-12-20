# Measures which structures touch in the canonical v3 heart, for the Explorer's Relations tab.
# Run in Blender on the refined stage (the file export.py exports), from the repository root:
#   blender -b assets-source/work/05_refined.blend --python tools/heart-anatomy-v3/explorer/contacts.py
# Writes src/content/anatomy/heart-anatomy-v3.contacts.json. The UI treats contacts as mutual (see content.ts).
import os
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),"..","..",".."))
import bpy, json, hashlib, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
M=json.load(open(os.path.join(ROOT,"src/content/anatomy/heart-anatomy-v3.json"),encoding="utf-8"))
ids=[s["id"] for s in M["structures"]]
obs={o.name:o for o in bpy.data.objects if o.type=="MESH"}
missing=[i for i in ids if i not in obs]; print("MISSING",missing)
if missing:
    raise ValueError(missing)
asset=os.path.join(ROOT, "public", M["asset"]["url"].lstrip("/"))
digest=hashlib.sha256(open(asset,"rb").read()).hexdigest()
assert digest==M["asset"]["sha256"]
V={};B={};T={}
for i in ids:
    if i not in obs: continue
    o=obs[i]; mw=o.matrix_world
    v=np.array([list(mw@x.co) for x in o.data.vertices]); V[i]=v; B[i]=(v.min(0),v.max(0))
    T[i]=BVHTree.FromPolygons([tuple(mw@x.co) for x in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])
TH=0.0005
if os.path.basename(bpy.data.filepath) == "07_living.blend":
    # living.py generates four tubes per fan, each consisting of 13 rings of
    # ten vertices. Check the endpoints themselves, not just the nearest chord.
    for valve, muscles, leaflets, support in [
        ("mitral", ["lv-papillary-muscle-a", "lv-papillary-muscle-b"],
         ["anterior", "posterior"], [(0, 1), (1, 0)]),
        ("tricuspid", [f"rv-{s}-papillary-muscle" for s in ["anterior", "posterior", "septal"]],
         ["anterior", "septal", "posterior"], [(1, 0), (0, 2), (2, 1)]),
    ]:
        fans = V[valve+"-chordae-tendineae"].reshape(len(leaflets), 8, 4, 13, 10, 3)
        roots, tips = [], []
        for idx, leaf in enumerate(leaflets):
            for j, fan in enumerate(fans[idx]):
                muscle = muscles[support[idx][j//4]]
                root = Vector(fan[0,0].mean(0))
                roots.append(T[muscle].find_nearest(root)[3] * 1000)
                for branch in fan[1:]:
                    tip = Vector(branch[-1].mean(0))
                    tips.append(T[f"{valve}-{leaf}-leaflet"].find_nearest(tip)[3] * 1000)
        print(valve, len(roots), "roots and", len(tips), "tips, maximum centre distances (mm)",
              round(max(roots), 3), round(max(tips), 3))
        assert max(roots) < .5 and max(tips) < .15
out={}
for a in V:
    res=[]
    for b in V:
        if a==b: continue
        if np.any(B[a][0]-TH>B[b][1]) or np.any(B[b][0]-TH>B[a][1]): continue
        va=V[a]; m=np.all((va>=B[b][0]-TH)&(va<=B[b][1]+TH),axis=1); cand=va[m]
        if len(cand)==0: continue
        if len(cand)>4000: cand=cand[np.random.default_rng(0).choice(len(cand),4000,replace=False)]; scale=m.sum()/4000
        else: scale=1
        n=sum(1 for x in cand if T[b].find_nearest(Vector(x),TH)[0] is not None)
        if n*scale>=15: res.append((b,int(n*scale)))
    res.sort(key=lambda r:-r[1]); out[a]=[{"id":b,"vertices":n} for b,n in res]
json.dump({"model":digest, "method":f"Structures whose surfaces come within 0.5 mm of each other in {os.path.basename(bpy.data.filepath)}, with the number of vertices of the first structure that lie that close; at least 15. Measured geometry, not a textbook relation.","thresholdMm":0.5,"contacts":out},open(os.path.join(ROOT,"src/content/anatomy/heart-anatomy-v3.contacts.json"),"w",encoding="utf-8"),indent=1)
print("LV",[r["id"] for r in out.get("left-ventricle",[])][:12])
print("AO",[r["id"] for r in out.get("ascending-aorta",[])][:12])
