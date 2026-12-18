"""Two small repairs of Phase D2: the foot of one papillary muscle, and the ligamentum arteriosum."""
import numpy as np
from scipy.spatial import cKDTree

import field as F


def papillary_foot(M, name="lv-papillary-muscle-a", above=50.0, fillet=7.0):
    """The muscle touched the wall without growing out of it: its lower part now widens into the wall. Its head, where the
    chordae are attached, keeps its shape."""
    v, f = M.V[name], M.T[name]
    G = F.Grid(v.min(0) - 12, v.max(0) + 12, 0.45)
    own = G.solid((v, f))
    wall = G.solid(*[(M.V[n], M.T[n]) for n in ("left-ventricle", "interventricular-septum", "right-ventricle")])
    low = F.step(np.linalg.norm(G.nodes() - M.V["mitral-annulus"].mean(0), axis=-1), above, above + 12)
    foot = np.maximum(F.smin(own, wall, fillet), -(wall + 1.2))  # the fillet and a root 1.2 mm deep in the wall
    foot = np.maximum(foot, own - 5.5)
    M.V[name], M.T[name] = M.surface(G, own * (1 - low) + np.minimum(foot, own) * low, 200)
    M.PARENT[name] = np.full(len(M.T[name]), -1)
    P, _ = F.points(M.V["interventricular-septum"], M.T["interventricular-septum"], 0.6)
    M.log(f"{name}: {(cKDTree(P).query(M.V[name])[0] < 0.6).sum()} of {len(M.V[name])} points in the wall")


def ligament(M, name="ligamentum-arteriosum"):
    """A short fibrous cord from the top of the left pulmonary artery, just past its origin, to the underside of the aortic
    arch, spreading a little where it joins each."""
    L, A = M.PA, M.AO
    a, b = np.array([5.0, 25.0, 58.0]), np.array([-7.0, 30.0, 64.0])
    a = L.project(L.outer, a[None], rounds=30)[0]
    b = A.project(A.outer, b[None], rounds=30)[0]
    into = lambda G, p: -M.unit_rows(G.gradient(G.outer, p[None]))[0]
    mid = (a + b) / 2 + (0, 0, 0.6)
    P = F.smooth(F.resample([a + 1.2 * into(L, a), a, mid, b, b + 1.2 * into(A, b)], 0.25), 6)
    s = np.arange(len(P)) * 0.25
    e = np.minimum(s, s[-1] - s)
    R = 1.15 + 1.1 * np.exp(-((e / 2.2) ** 2))
    G = F.Grid(P.min(0) - 5, P.max(0) + 5, 0.25)
    M.V[name], M.T[name] = M.surface(G, G.tube(P, R), 50)
    M.PARENT[name] = np.full(len(M.T[name]), -1)
    M.log(f"{name}: {np.linalg.norm(b - a):.1f} mm between {a.round(1).tolist()} and {b.round(1).tolist()}")
