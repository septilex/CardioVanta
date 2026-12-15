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
    m = g < 1
    print(f"{x} on {y}: {m.sum()} touching points, now median {np.median(h[m]) if m.any() else -1:.2f} mm, 95% {np.percentile(h[m], 95) if m.any() else -1:.2f}; nearest {g.min():.2f} -> {h.min():.2f}")
for n in sorted(ids(pa)):
    if len(a[n + "|v"]) == len(b[n + "|v"]):
        e = a[n + "|f"][:, [0, 1]]
        L = lambda d: np.linalg.norm(d[n + "|v"][e[:, 0]] - d[n + "|v"][e[:, 1]], axis=1)
        r = L(b) / np.maximum(L(a), 1e-6)
        if np.percentile(r, 99) > 1.5 or np.percentile(r, 1) < 0.5:
            print(f"stretched: {n} 1% {np.percentile(r, 1):.2f} 99% {np.percentile(r, 99):.2f}")
