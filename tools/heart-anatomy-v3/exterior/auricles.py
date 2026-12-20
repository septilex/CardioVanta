"""
The two auricles: flattened, hollow, ear-shaped pouches with a smooth surface and a notched free edge.

Each is drawn as a flat outline (its middle line with half-widths, in the pouch's own two directions) and laid on what
lies behind it: its atrium and the great artery it leans on. Constructed, not traced. Shape, position and size follow
Mantini et al. 2023 (https://pmc.ncbi.nlm.nih.gov/articles/PMC10568352/): the right one a large isosceles triangle with
irregular margins, 16-29 mm high on a base of 20-36 mm, its upper margin round the first part of the ascending aorta; the
left one a narrower finger, 16-51 mm long, along the left side of the pulmonary trunk.
"""
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

import field as F

AURICLES = {
    "right-atrium": {
        # across the front of the heart: the directions are body-left and up
        "line": [(-43, 22), (-36, 23), (-28, 25), (-20, 27.5), (-12, 30)],
        "half": [13.5, 12.5, 9.8, 6.8, 3.4],
        "thick": 7.0, "lobe": 6.4, "notch": 2.5, "free": 10, "seed": 5,
    },
    "left-atrium": {
        # round the pulmonary trunk: the directions are along its surface (mm, 0 = its left side, minus = forward) and up
        "line": [(15, 26), (7, 26.5), (0, 25), (-6, 21.5), (-9.5, 16.5), (-10, 11.5)],
        "half": [5.6, 5.4, 5.7, 5.5, 4.5, 2.6],
        "thick": 5.6, "lobe": 5.4, "notch": 2.3, "free": 9, "seed": 11,
    },
}
WALL = 2.0


def outline(p, A):
    """Distance inside (positive) the plain outline at flat points p, the same inside the notched one, a furrow pattern
    running in from the notches, how far (0 to 1) the pouch has risen from its atrium, and where it still opens into it."""
    line, half = F.resample(np.array(A["line"], float), 0.25, np.array(A["half"], float))
    line = F.smooth(line, 10)
    tree = cKDTree(line)
    d, i = tree.query(p, workers=-1)
    inside = half[i] - d
    # where along the edge: up one side, round the tip, back down the other
    t = np.gradient(line, axis=0)[i]
    side = np.sign(t[:, 0] * (p - line[i])[:, 1] - t[:, 1] * (p - line[i])[:, 0])
    at = i * 0.25
    end = at.max()
    over = np.clip(((p - line[-1]) @ unit(line[-1] - line[-9])), 0, None)
    along = np.where(side > 0, end - at, -(end - at))
    turn = np.arctan2(d * side, over + 1e-6) * half[-1]
    along = np.where(over > 0, turn, along + side * half[-1] * np.pi / 2)
    rng = np.random.default_rng(A["seed"])
    marks = np.cumsum(A["lobe"] * rng.uniform(0.7, 1.35, 60))
    marks = marks - marks[30] + 0.3 * A["lobe"]
    k = np.clip(np.searchsorted(marks, along), 1, 59)
    x = (along - marks[k - 1]) / (marks[k] - marks[k - 1])  # 0 and 1 at the notches
    arch = np.sqrt(np.clip(1 - (2 * x - 1) ** 2, 0, 1))
    depth = rng.uniform(0.55, 1.25, 61)
    cut = (1 - arch) * A["notch"] * (depth[k - 1] * (1 - x) + depth[k] * x)
    root = F.step(at, 1.0, A["free"])  # no notches where the pouch leaves the atrium
    return inside, inside - cut * root, (1 - arch) * root, F.step(at, 0.0, 15.0), 1 - F.step(at, 8.0, 18.0)


def unit(a):
    return a / np.linalg.norm(a)


def even(M, G, d):
    """The same surface with true distances outside it (a filled grid's are stepped, which shows as ripples)."""
    v, f = M.surface(G, d, 400)
    P, _ = F.points(v, f, 0.35)
    out = d.copy()
    s = (d > 0.3) & (d < 14)
    out[s] = cKDTree(P).query(G.lo + np.argwhere(s) * G.h, workers=-1)[0]
    return out


def build(M, G, now, blood, vent):
    """Adds "<atrium>+auricle" to the meshes. Returns the outer field of each, atrium included."""
    X = G.nodes()
    now = even(M, G, now)

    def carried(other):  # a vessel's field, read on this grid
        q = [(X[..., i] - other.lo[i]) / other.h for i in range(3)]
        return ndi.map_coordinates(np.clip(other.outer, -12, 30), q, order=1, mode="nearest")

    out = {}
    for n, A in AURICLES.items():
        artery = carried(M.AO if n == "right-atrium" else M.PA)
        if n == "right-atrium":
            flat = np.stack([X[..., 0], X[..., 2]], -1)
            near = (X[..., 1] < 2) & (X[..., 1] > -56) & (X[..., 0] < 2) & (X[..., 2] > -4)
        else:
            c = np.array([4.0, -22.0])
            flat = np.stack([np.arctan2(X[..., 1] - c[1], X[..., 0] - c[0]) * 19.0, X[..., 2]], -1)
            near = (X[..., 0] > 2) & (X[..., 2] > 0) & (np.hypot(X[..., 0] - c[0], X[..., 1] - c[1]) < 50)
        behind = F.smin(F.smin(now, artery + 0.5, 9.0), vent + 0.5, 4.0)  # what it lies on, hollows bridged
        behind = G.blur(behind, 1.5)
        p = flat[near]
        plain, e, furrow, rises, root = outline(p, A)
        dome = lambda x: np.sqrt(np.clip(1 - (1 - np.clip(x, 0, 1)) ** 2, 0, 1))
        # one smooth, flattened body; only its rim follows the notches. Near the atrium its sides slope out flat.
        body = dome(plain / (0.8 * A["thick"] + 7 * (1 - rises)))
        high = A["thick"] * rises * body * (0.35 + 0.65 * dome(e / 2.6)) * (1 - 0.06 * furrow * (1 - F.step(e, 1, 6)))
        h = behind[near]
        # a rounded slab between the surface behind and `high`, closed by the outline
        d = np.full(G.n, 99.0)
        # where it has not risen yet it stays under the atrium, so the blend below leaves no step there
        d[near] = np.maximum.reduce([h - high + 3.2 * (1 - F.step(high, 0.0, 3.0)), -e * 0.8, 0.2 - h - 6 * root])
        d = ndi.gaussian_filter(np.clip(d, -8, 8), 0.55 / G.h)
        whole = F.smin(now, d, 3.0)
        rise = now - whole
        shell = np.maximum(whole + 1.5 * np.clip(0.3 - rise, 0, None), -(whole + WALL))
        # it stands on the atrial wall: nothing reaches the chamber lining or the artery behind it
        shell = np.maximum.reduce([shell, 0.06 - rise, -(now + 1.6), 0.4 - blood, 0.25 - artery])
        v, f = M.surface(G, shell, 400)
        M.log(f"auricle of {n}: {len(f)} triangles, {v.min(0).round()} to {v.max(0).round()}")
        M.V[n + "+auricle"], M.T[n + "+auricle"], M.PARENT[n + "+auricle"] = v, f, np.full(len(f), -1)  # joined in Blender
        out[n] = whole
    return out
