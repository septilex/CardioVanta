"""Outer shape of healthy hearts, as the proportion guide for stage 6 (blender/build_exterior.py).

  python -I shape.py <folder with 01.vtk ...> <out.json>      (numpy only)

Source: Rodero et al., "Virtual cohort of adult healthy four-chamber heart meshes from CT images", Zenodo 4590294,
CC BY 4.0, https://doi.org/10.5281/zenodo.4590294. The meshes stay outside the repository; only averaged radii are kept.

Each heart gets the same frame: origin at the mitral centre, u to the LV apex, e toward the tricuspid centre, w = u x e.
The ventricles' outer surface is described by its distance from a line parallel to u (shifted toward the RV), the right
atrium by its distance from its own centre. Every heart is scaled to the same ventricular volume first.
"""
import glob
import json
import os
import sys

import numpy as np

S = np.linspace(0.0, 1.0, 21)  # along the long axis, share of its length
TH = np.arange(36) * 10.0  # degrees about it, 0 = toward the RV
EL, AZ = np.linspace(-80, 80, 17), np.arange(24) * 15.0  # directions from the right atrium's centre
SHIFT = 0.22


def read(path):
    t = open(path)
    while True:
        l = t.readline()
        if l.startswith("POINTS"):
            n = int(l.split()[1])
            P = np.fromfile(t, sep=" ", count=3 * n).reshape(-1, 3)
        elif l.startswith("CELL_TYPES"):
            np.fromfile(t, sep=" ", count=int(l.split()[1]))
        elif l.startswith("CELLS"):
            a, b = map(int, l.split()[1:3])
            C = np.fromfile(t, sep=" ", count=b, dtype=int).reshape(a, 5)[:, 1:]
        elif l.startswith("LOOKUP_TABLE"):
            return P, C, np.fromfile(t, sep=" ", count=len(C), dtype=int)


def frame(mv, tv, apex):
    u = apex - mv
    H = np.linalg.norm(u)
    u = u / H
    e = tv - mv
    e = e - (e @ u) * u
    e /= np.linalg.norm(e)
    return u, e, np.cross(u, e), H


def outer(coord, r, keys, shape):
    """Largest radius per direction bin; empty bins filled from their neighbours."""
    g = np.full(shape, np.nan)
    i = np.ravel_multi_index(keys, shape)
    for k in np.unique(i):
        g.flat[k] = np.percentile(r[i == k], 98)
    for _ in range(40):
        bad = np.isnan(g)
        if not bad.any():
            break
        P = np.pad(g, ((1, 1), (0, 0)), constant_values=np.nan)
        near = np.stack([P[:-2], P[2:], np.roll(g, 1, 1), np.roll(g, -1, 1)])
        with np.errstate(all="ignore"):
            fill = np.nanmean(near, 0)
        g[bad] = fill[bad]
    return g


def ventricles(X, mv, u, e, w, H):
    q = X - mv - e * SHIFT * H
    s, a, b = q @ u / H, q @ e, q @ w
    m = (s > -0.02) & (s < 1.02)
    i = np.clip(np.round(s[m] * 20).astype(int), 0, 20)
    j = np.round(np.degrees(np.arctan2(b[m], a[m])) / 10).astype(int) % 36
    return outer(None, np.hypot(a[m], b[m]), (i, j), (21, 36))


def atrium(X, u, e, w):
    c = (X.min(0) + X.max(0)) / 2
    q = X - c
    r = np.linalg.norm(q, axis=1)
    el = np.degrees(np.arcsin(q @ u / r))
    i = np.clip(np.round((el + 80) / 10).astype(int), 0, 16)
    j = np.round(np.degrees(np.arctan2(q @ w, q @ e)) / 15).astype(int) % 24
    return outer(None, r, (i, j), (17, 24))


if __name__ == "__main__":
    rows = {}
    for f in sorted(glob.glob(os.path.join(sys.argv[1], "*.vtk"))):
        P, C, T = read(f)
        pts = lambda *k: P[np.unique(C[np.isin(T, k)])]
        mv, tv = pts(7).mean(0), pts(8).mean(0)
        L, V = pts(1), pts(1, 2)
        apex = L[np.argmax(((L - mv) ** 2).sum(1))]
        u, e, w, H = frame(mv, tv, apex)
        g = ventricles(V, mv, u, e, w, H)
        vol = H * (g**2).mean() * np.pi
        k = vol ** (1 / 3)
        rows[os.path.basename(f)[:2]] = dict(length=H / k, radius=g / k, ra=atrium(pts(4), u, e, w) / k, slender=H / k)
    order = sorted(rows, key=lambda n: -rows[n]["slender"])
    print("length / cube root of volume:", {n: round(rows[n]["slender"], 3) for n in order})
    use = order[:4]
    out = {
        "source": "Rodero et al., Zenodo 4590294, CC BY 4.0, https://doi.org/10.5281/zenodo.4590294",
        "note": "Averaged outer radii of the four most slender of ten healthy hearts, in units of the cube root of ventricular volume. No mesh is kept.",
        "hearts": use, "measured": order,
        "length": float(np.mean([rows[n]["length"] for n in use])),
        "lengthAll": float(np.mean([rows[n]["length"] for n in order])),
        "radius": np.mean([rows[n]["radius"] for n in use], 0).round(4).tolist(),
        "rightAtrium": np.mean([rows[n]["ra"] for n in rows], 0).round(4).tolist(),
    }
    json.dump(out, open(sys.argv[2], "w", newline="\n"))
