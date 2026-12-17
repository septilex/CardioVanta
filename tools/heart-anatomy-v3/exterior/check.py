"""python -I check.py <stage 5 npz> <stage 6 npz> <stage 5 parts.json> <stage 6 parts.json>: what the reshaping did to the inside."""
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "ct")]
import field as F  # noqa: E402
import shape as CT  # noqa: E402

a, b = np.load(sys.argv[1]), np.load(sys.argv[2])
pa, pb = (json.load(open(p)) for p in sys.argv[3:5])
ids = lambda p: {k for k in p if not k.startswith("_")}
print("structures", len(ids(pa)), len(ids(pb)), "same names", ids(pa) == ids(pb), "| triangles", *(sum(p[k]["triangles"] for k in ids(p)) for p in (pa, pb)))
vol = lambda d, n: abs((d[n + "|v"][d[n + "|f"][:, 0]] * np.cross(d[n + "|v"][d[n + "|f"][:, 1]], d[n + "|v"][d[n + "|f"][:, 2]])).sum()) / 6000
for c in ("lv", "rv", "ra", "la"):
    print(f"cavity {c}: {vol(a, 'cavity-' + c):.0f} -> {vol(b, 'cavity-' + c):.0f} ml")


def gap(d, x, y):
    P, _ = F.points(d[y + "|v"], d[y + "|f"], 0.6)
    return cKDTree(P).query(d[x + "|v"])[0]


# structures that touch: how many of their points lay within 1 mm of the partner, and how far those points are from it now
for x, y in (("mitral-anterior-leaflet", "mitral-annulus"), ("mitral-posterior-leaflet", "mitral-annulus"), ("mitral-chordae-tendineae", "mitral-anterior-leaflet"),
             ("mitral-chordae-tendineae", "lv-papillary-muscle-a"), ("mitral-chordae-tendineae", "lv-papillary-muscle-b"), ("lv-papillary-muscle-a", "left-ventricle"), ("lv-papillary-muscle-b", "left-ventricle"),
             ("tricuspid-septal-leaflet", "tricuspid-annulus"), ("tricuspid-chordae-tendineae", "rv-anterior-papillary-muscle"), ("rv-anterior-papillary-muscle", "right-ventricle"), ("moderator-band", "interventricular-septum"),
             ("aortic-cusp-a", "aortic-annulus"), ("aortic-annulus", "ascending-aorta"), ("pulmonary-cusp-a", "pulmonary-annulus"), ("pulmonary-annulus", "pulmonary-trunk"), ("lv-trabeculae", "left-ventricle"),
             ("ra-pectinate-muscles", "right-atrium"), ("crista-terminalis", "right-atrium"), ("left-anterior-descending-artery", "epicardial-fat"), ("right-coronary-artery", "ascending-aorta"), ("left-main-coronary-artery", "ascending-aorta"),
             ("ligamentum-arteriosum", "aortic-arch"), ("ligamentum-arteriosum", "left-pulmonary-artery"), ("coronary-sinus", "right-atrium")):
    g, h = gap(a, x, y), gap(b, x, y)
    if len(g) != len(h):  # rebuilt, so its points are not the same ones
        print(f"{x} on {y}: rebuilt; nearest {g.min():.2f} -> {h.min():.2f}")
        continue
    m = g < 1
    print(f"{x} on {y}: {m.sum()} touching points, now median {np.median(h[m]) if m.any() else -1:.2f} mm, 95% {np.percentile(h[m], 95) if m.any() else -1:.2f}; nearest {g.min():.2f} -> {h.min():.2f}")
for n in sorted(ids(pa)):
    if len(a[n + "|v"]) == len(b[n + "|v"]):
        e = a[n + "|f"][:, [0, 1]]
        L = lambda d: np.linalg.norm(d[n + "|v"][e[:, 0]] - d[n + "|v"][e[:, 1]], axis=1)
        r = L(b) / np.maximum(L(a), 1e-6)
        if np.percentile(r, 99) > 1.5 or np.percentile(r, 1) < 0.5:
            print(f"stretched: {n} 1% {np.percentile(r, 1):.2f} 99% {np.percentile(r, 99):.2f}")

# ---- the vessel trees (Phase D2)
import vessel_paths as VP  # noqa: E402

bad = []
say = lambda ok, text: (print(("ok    " if ok else "WRONG ") + text), None if ok else bad.append(text))


def pieces(names):
    """Connected pieces of several meshes taken together; points at the same place count as one."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    v = np.vstack([b[n + "|v"] for n in names])
    at = np.r_[0, np.cumsum([len(b[n + "|v"]) for n in names])]
    f = np.vstack([b[n + "|f"] + k for n, k in zip(names, at)])
    _, one = np.unique(np.round(v, 3), axis=0, return_inverse=True)
    one = one.ravel()
    e = one[np.vstack([f[:, :2], f[:, 1:]])]
    lab = connected_components(coo_matrix((np.ones(len(e)), e.T), (one.max() + 1,) * 2))[1][one]
    return [sorted({n for n, i, j in zip(names, at, at[1:]) if (lab[i:j] == k).any()}) for k in np.unique(lab[np.unique(f)])]


made = {}


def surface(n):
    if n not in made:
        made[n] = cKDTree(F.points(b[n + "|v"], b[n + "|f"], 0.4)[0])
    return made[n]


near = lambda x, y: surface(y).query(b[x + "|v"], workers=-1)[0].min()
shared = lambda x, y: len({*map(tuple, np.round(b[x + "|v"], 3).tolist())} & {*map(tuple, np.round(b[y + "|v"], 3).tolist())})
trees = {}
for what, specs in (("arteries", VP.ARTERIES), ("veins", VP.VEINS)):
    names = sorted({s[1] for s in specs})
    trees[what] = names
    p = pieces(names)
    say(len(p) == (2 if what == "arteries" else 1), f"{what}: {len(names)} named branches in {len(p)} piece(s): " + " | ".join(f"{len(x)} branches" for x in p))
    owner = {s[0]: s[1] for s in specs}
    for n in names:
        ups = sorted({owner.get(s[2], s[2]) for s in specs if s[1] == n} - {n})
        for u in ups:
            if u == "aorta":
                cusps = {c: surface(c).query(b[n + "|v"])[0].min() for c in ("aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c")}
                c = min(cusps, key=cusps.get)
                say(near(n, "ascending-aorta") < 0.5, f"{n} opens in the wall of the aorta ({near(n, 'ascending-aorta'):.2f} mm), nearest cusp {pb[c].get('name', c) if isinstance(pb[c], dict) else c}")
            elif u == "right atrium":
                say(near(n, "right-atrium") < 0.5, f"{n} ends in the wall of the right atrium ({near(n, 'right-atrium'):.2f} mm)")
            else:
                say(shared(n, u) > 3, f"{n} joins {u} along {shared(n, u)} shared points")
for n, goal in (("sinoatrial-nodal-artery", "sa-node"), ("atrioventricular-nodal-artery", "av-node")):
    say(near(n, goal) < 1.5, f"{n} reaches {goal} ({near(n, goal):.2f} mm)")

# every two structures that touched before still do
both = sorted(ids(pa) & ids(pb))
one = lambda p: p[np.unique(np.round(p / 0.4).astype(int), axis=0, return_index=True)[1]]  # one point per 0.4 mm
samples = {n: tuple(one(F.points(d[n + "|v"], d[n + "|f"], 0.5)[0]) for d in (a, b)) for n in both}


def closest(p, tree, box, most):
    p = p[((p > box.min(0) - most) & (p < box.max(0) + most)).all(1)]
    return min(tree.query(p, workers=-1, distance_upper_bound=most)[0].min(), 99.0) if len(p) else 99.0


kd = {n: tuple(cKDTree(p) for p in samples[n]) for n in both}
count, apart = 0, []
for i, x in enumerate(both):
    for y in both[i + 1 :]:
        P, Q = samples[x][0], samples[y][0]
        if (P.max(0) + 0.5 < Q.min(0)).any() or (Q.max(0) + 0.5 < P.min(0)).any() or "pericard" in x + y:
            continue
        s, t = (x, y) if len(P) < len(Q) else (y, x)
        if closest(samples[s][0], kd[t][0], samples[t][0], 0.5) < 0.5:
            count += 1
            now = closest(samples[s][1], kd[t][1], samples[t][1], 4.0)
            if now > 0.9:
                apart.append((x, y, round(float(now), 2)))
print(f"{count} pairs of structures touched before; now apart: {len(apart)}")
for x in apart:
    print("  apart:", *x)
del samples, kd

# nothing floats: every piece of every structure touches another structure
names, kept = sorted(ids(pb)), {}


def one_mm(m):
    if m not in kept:
        p = F.points(b[m + "|v"], b[m + "|f"], 0.6)[0]
        kept[m] = p[np.unique(np.round(p / 0.5).astype(int), axis=0, return_index=True)[1]]
    return kept[m]


for n in names:
    v, f = b[n + "|v"], b[n + "|f"]
    _, one = np.unique(np.round(v, 3), axis=0, return_inverse=True)
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = one.ravel()[np.vstack([f[:, :2], f[:, 1:]])]
    lab = connected_components(coo_matrix((np.ones(len(e)), e.T), (one.max() + 1,) * 2))[1][one.ravel()]
    size = np.bincount(lab[f[:, 0]], minlength=lab.max() + 1)
    lo, hi = v.min(0) - 2, v.max(0) + 2
    P = []
    for m in names:
        if m != n and "pericard" not in m:
            w = b[m + "|v"]
            if (w.max(0) > lo).all() and (w.min(0) < hi).all():
                p = one_mm(m)
                P.append(p[((p > lo) & (p < hi)).all(1)])
    if not P or "pericard" in n:
        continue
    d = cKDTree(np.vstack(P)).query(v, workers=-1, distance_upper_bound=30)[0]
    loose = [(int(size[k]), round(float(d[lab == k].min()), 2)) for k in np.unique(lab) if size[k] > 20 and d[lab == k].min() > 0.8]
    if loose:
        say(False, f"{n}: {len(loose)} piece(s) stand clear, (triangles, mm): {loose[:6]}")
print("everything holds" if not bad else f"{len(bad)} to look at")
