"""Is the model's outer shape inside the range of all ten healthy hearts?  (shape.py has the source and the frame)

  python -I range.py <folder with 01.vtk ...> <model .npz> [<model .npz> ...]

Every length is in units of the cube root of the heart's own ventricular volume, so size does not matter.
"""
import glob
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape as S  # noqa: E402

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "exterior"))
import field as F  # noqa: E402


def measures(mv, tv, L, V, RA):
    apex = L[np.argmax(((L - mv) ** 2).sum(1))]
    u, e, w, H = S.frame(mv, tv, apex)
    g = S.ventricles(V, mv, u, e, w, H)
    k = (H * (g**2).mean() * np.pi) ** (1 / 3)
    # each direction counts by the share of the sphere it covers, or the two poles decide the answer
    share = np.cos(np.radians(np.arange(17) * 10 - 80))[:, None] * np.ones((1, 24))
    g, ra = g / k, (S.atrium(RA, u, e, w) * share).sum() / share.sum() / k
    tall = np.ptp(RA @ u) / k
    wide = lambda i: (g[:, i] + g[:, (i + 18) % 36])[6:17].max()  # across the body of the ventricles
    a, b = wide(0), wide(9)
    return {"length": H / k, "width (left to right)": a, "depth (front to back)": b, "length / width": H / k / a, "width / depth": a / b,
            "apex width at 90% of the length": 2 * g[18].mean(), "right atrium, mean radius": ra, "right atrium, height": tall}, g


hearts = {}
for f in sorted(glob.glob(os.path.join(sys.argv[1], "*.vtk"))):
    P, C, T = S.read(f)
    pts = lambda *k: P[np.unique(C[np.isin(T, k)])]
    hearts[os.path.basename(f)[:2]] = measures(pts(7).mean(0), pts(8).mean(0), pts(1), pts(1, 2), pts(4))
print(len(hearts), "hearts:", *hearts)
G = np.array([g for _, g in hearts.values()])
for path in sys.argv[2:]:
    d = np.load(path)
    v = lambda n: F.points(d[n + "|v"], d[n + "|f"], 0.5)[0] if n == "right-atrium" else d[n + "|v"]  # as dense as the CT meshes
    L = np.vstack([v("left-ventricle"), v("interventricular-septum")])
    own, g = measures(v("mitral-annulus").mean(0), v("tricuspid-annulus").mean(0), L, np.vstack([L, v("right-ventricle")]), v("right-atrium"))
    print(os.path.basename(path))
    for name, x in own.items():
        a = np.array([m[name] for m, _ in hearts.values()])
        print(f"  {name}: {x:.3f} | ten hearts mean {a.mean():.3f}, range {a.min():.3f} to {a.max():.3f} | {'inside' if a.min() <= x <= a.max() else 'OUTSIDE'}")
    body = slice(4, 20)
    ok = (g[body] >= G[:, body].min(0)) & (g[body] <= G[:, body].max(0))
    print(f"  ventricular surface, 20% to 95% of the length: {100 * ok.mean():.0f}% of directions inside the ten; mean difference from their average {100 * np.abs(g[body] / G[:, body].mean(0) - 1).mean():.1f}%")
    one = [np.mean((h[body] >= np.delete(G, i, 0)[:, body].min(0)) & (h[body] <= np.delete(G, i, 0)[:, body].max(0))) for i, h in enumerate(G)]
    print(f"  the same for each real heart against the other nine: {100 * min(one):.0f}% to {100 * max(one):.0f}%")
