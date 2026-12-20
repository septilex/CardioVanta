"""
Stage 6 shaping: the exterior of the heart. Called by blender/build_exterior.py, which hands over every mesh.

  python -I exterior_shape.py <in.npz> <out.npz> [--no-detail]

in.npz / out.npz hold "<object>|v" (millimetres, Blender axes), "<object>|f" (triangles) and, out only, "<object>|p" (for
each face, the face of the input it comes from, -1 if new). Objects named "cast:<vessel>" are the solid BodyParts3D
vessel casts of stage 1.

  1. proportions: one smooth deformation of space, the same for every structure, toward healthy hearts
     (ct/healthy-shape.json). Inside and outside move together, so nothing comes apart.
  2. great vessels: rebuilt as round walls along the middle line of the BodyParts3D casts, widened where they join the
     heart, open at the far ends with a clean oblique cut and a rounded lip.
  3. atria and ventricles: only the outer face moves; chamber linings keep the shape step 1 gave them. The auricles get
     lobes (constructed, not traced).
  4. whatever lies on the surface moves with it.
"""
import json
import os
import sys

import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(os.path.dirname(HERE), "ct")]
import field as F  # noqa: E402
import shape as CT  # noqa: E402

WALLS = ("left-ventricle", "right-ventricle", "interventricular-septum", "right-atrium", "left-atrium", "interatrial-septum")
VENTRICLES, ATRIA = WALLS[:3], WALLS[3:]
CAVITIES = ("cavity-la", "cavity-lv", "cavity-ra", "cavity-rv")
AORTIC = ("ascending-aorta", "aortic-arch", "descending-aorta", "brachiocephalic-trunk", "left-common-carotid-artery", "left-subclavian-artery")
PULMONARY = ("pulmonary-trunk", "left-pulmonary-artery", "right-pulmonary-artery")
CAVAL = ("superior-vena-cava", "inferior-vena-cava")
PV = ("right-superior-pulmonary-vein", "right-inferior-pulmonary-vein", "left-superior-pulmonary-vein", "left-inferior-pulmonary-vein")
SACS = ("fibrous-pericardium", "parietal-serous-pericardium")
log = lambda *a: print("[ext]", *a, flush=True)

src = np.load(sys.argv[1])
V = {k[:-2]: src[k] for k in src.files if k.endswith("|v")}
T = {k[:-2]: src[k] for k in src.files if k.endswith("|f")}
PARENT = {}
TREES = {}
mesh = lambda *names: [(V[n], T[n]) for n in names]
unit = lambda a: np.asarray(a, float) / np.linalg.norm(a)
unit_rows = lambda a: a / np.maximum(np.linalg.norm(a, axis=1), 1e-9)[:, None]


# ---------------------------------------------------------------------------------------------------- 1. proportions
def frame_of_ours():
    mv, tv = V["mitral-annulus"].mean(0), V["tricuspid-annulus"].mean(0)
    L = np.vstack([V["left-ventricle"], V["interventricular-septum"]])
    apex = L[np.argmax(((L - mv) ** 2).sum(1))]
    return mv, CT.frame(mv, tv, apex)


def measure():
    mv, (u, e, w, H) = frame_of_ours()
    r = CT.ventricles(np.vstack([V[n] for n in VENTRICLES]), mv, u, e, w, H)
    return mv, u, e, w, H, r, (H * (r**2).mean() * np.pi) ** (1 / 3)


def proportions():
    guide = json.load(open(os.path.join(os.path.dirname(HERE), "ct", "healthy-shape.json")))
    mv, u, e, w, H, r, k = measure()
    ratio = np.array(guide["radius"]) * k / r
    # the broad shape only: near the valves and at the very tip the directions are ill defined; the first three
    # harmonics about the axis leave the local relief of our heart alone
    ratio = np.clip(ratio, 0.7, 1.12)
    ratio[:5], ratio[17:] = ratio[5], ratio[16]
    c = np.fft.rfft(ratio, axis=1)
    c[:, 3:] = 0
    ratio = ndi.gaussian_filter1d(np.fft.irfft(c, 36, axis=1), 2.5, axis=0, mode="nearest")
    ratio = np.clip(1 + 0.75 * (ratio - 1), 0.76, 1.04)
    reach = ndi.gaussian_filter(r, (1, 2), mode=("nearest", "wrap"))
    longer = 0.04 * H
    log("proportions: long axis", round(H, 1), "mm; radius factors", ratio.min().round(2), "to", ratio.max().round(2))
    ra = V["right-atrium"]
    ra_tree = cKDTree(ra)
    vent_tree = cKDTree(np.vstack([V[n] for n in ("right-ventricle", "left-ventricle", "interventricular-septum", "cavity-rv")]))

    def move(p):
        q = p - mv - e * CT.SHIFT * H
        s, a, b = q @ u / H, q @ e, q @ w
        rad, th = np.hypot(a, b), np.degrees(np.arctan2(b, a)) % 360
        at = lambda g: ndi.map_coordinates(np.hstack([g, g[:, :1]]), [np.clip(s, 0, 1) * 20, th / 10], order=1, mode="nearest")
        f, R = at(ratio), np.maximum(at(reach), 12)
        on = F.step(s, -0.10, 0.30)
        # inside: scaled; outside the surface: carried along, dying away over 45 mm
        d = (f - 1) * np.minimum(rad, R) * on * (1 - F.step(rad - R, 0, 45))
        out = p + (e * (a / np.maximum(rad, 1e-6))[:, None] + w * (b / np.maximum(rad, 1e-6))[:, None]) * d[:, None]
        out += u * (longer * F.step(s, 0.1, 1.0) ** 1.0)[:, None]
        # the free wall of the right atrium bulges sideways between the two caval veins
        bulge = np.exp(-(((p[:, 2] - 2) / 20) ** 2)) * F.step(-p[:, 0], 30, 54) * (1 - F.step(ra_tree.query(p, workers=-1)[0], 3, 14))
        out[:, 0] -= 4.5 * bulge
        # the right atrium is taller than in any of the ten healthy hearts: its two ends come toward its middle
        near = 1 - F.step(ra_tree.query(p, workers=-1)[0], 4, 22)
        side = 1 - F.step(p[:, 0], -30, -8)
        z = p[:, 2]
        out[:, 2] += near * side * (7.0 * F.step(z, -14, -50) - 6.0 * F.step(z, 12, 46))
        # and its free side comes in by 3%, away from the ventricles: its size was at the top of all ten (ct/range.py)
        apart = F.step(vent_tree.query(p, workers=-1)[0], 2, 12)
        out -= (0.03 * near * apart * (1 - F.step(out[:, 0], -28, -10)))[:, None] * (out - (-24.0, -4.0, 0.0))
        return out

    for n in V:
        V[n] = move(V[n])
    mv2, u2, e2, w2, H2, r2, k2 = measure()
    log("proportions: long axis now", round(H2, 1), "mm; length per cube root of volume", round(H / k, 3), "->", round(H2 / k2, 3), "healthy", round(guide["length"], 3))
    gap = lambda r, k: float(np.abs(np.array(guide["radius"])[5:17] * k / r[5:17] - 1).mean())
    log("proportions: mean distance of the ventricles' radii from the healthy guide", round(gap(r, k), 3), "->", round(gap(r2, k2), 3))
    return move


# ------------------------------------------------------------------------------------------------------ mesh helpers
def surface(G, d, least=200):
    """Triangles of d = 0, outward wound, without loose crumbs."""
    from skimage.measure import marching_cubes

    v, f, _, _ = marching_cubes(d, 0.0, spacing=(G.h,) * 3, gradient_direction="ascent")
    v = v + G.lo
    lab = components(len(v), f)
    size = np.bincount(lab)
    keep = size[lab] > max(least, 0.02 * size.max())
    f = f[keep[f].all(1)]
    i = np.full(len(v), -1)
    i[keep] = np.arange(keep.sum())
    v, f = v[keep], i[f]
    A = adjacency(len(v), f)
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
    for k in (0.5, -0.53) * 8:  # evens out the grid's steps at cut rims without shrinking
        v = v + k * (A @ v / deg - v)
    vol = (v[f[:, 0]] * np.cross(v[f[:, 1]], v[f[:, 2]])).sum()
    return v, f if vol > 0 else f[:, ::-1]


def adjacency(n, f):
    from scipy.sparse import coo_matrix

    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    e = np.vstack([e, e[:, ::-1]])
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    A.data[:] = 1
    return A


def components(n, f):
    from scipy.sparse.csgraph import connected_components

    return connected_components(adjacency(n, f), directed=False)[1]


def normals(v, f):
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    N = np.zeros_like(v)
    for i in range(3):
        np.add.at(N, f[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]


def refine(v, f, parent, long, per_vertex):
    """Halves every edge for which long(edge vertex pairs) holds; neighbours are split to match."""
    e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    E, inv = np.unique(e, axis=0, return_inverse=True)
    inv = inv.reshape(3, -1).T  # per face: ids of edges ab, bc, ca
    cut = long(E)
    if not cut.any():
        return v, f, parent, per_vertex
    mid = np.full(len(E), -1)
    mid[cut] = len(v) + np.arange(cut.sum())
    m = mid[inv]
    v2 = np.vstack([v, v[E[cut]].mean(1)])
    per2 = [np.concatenate([x, x[E[cut]].all(1) if x.dtype == bool else x[E[cut]].mean(1)]) for x in per_vertex]
    out, par = [], []
    code = (m >= 0) @ np.array([1, 2, 4])
    for c in range(8):
        s = code == c
        if not s.any():
            continue
        a, b, d, (ab, bc, ca) = f[s, 0], f[s, 1], f[s, 2], m[s].T
        t = {0: [(a, b, d)], 1: [(a, ab, d), (ab, b, d)], 2: [(a, b, bc), (a, bc, d)], 4: [(a, b, ca), (ca, b, d)],
             3: [(ab, b, bc), (a, ab, bc), (a, bc, d)], 6: [(bc, d, ca), (a, b, bc), (a, bc, ca)], 5: [(a, ab, ca), (ab, b, d), (ab, d, ca)],
             7: [(a, ab, ca), (ab, b, bc), (ca, bc, d), (ab, bc, ca)]}[c]
        for tri in t:
            out.append(np.stack(tri, 1))
            par.append(parent[s])
    return v2, np.vstack(out), np.concatenate(par), per2


# ------------------------------------------------------------------------------------------------------ 2. vessels
def root_plane(cusps, cast):
    """The plane stage 2 opened the root at."""
    C = np.vstack([src[c + "|v"] for c in cusps])
    c = C.mean(0)
    ax = unit(c - src["cast:" + cast + "|v"].mean(0))
    return c + ax * np.percentile((C - c) @ ax, 85), ax


def join(*paths):
    P = np.vstack(paths)
    return F.smooth(F.resample(P, 1.0), 5)


def cut_at(path, test):
    i = np.nonzero(test(path))[0]
    return path[: i[0] + 1] if len(i) else path


def along(path, p):
    return int(np.argmin(((path - np.asarray(p)) ** 2).sum(1)))


def capped(path, lean=(0, 0, 0), reach=None):
    """Plane closing the far end of a vessel (positive beyond it). `lean` tips the cut that way, so it reads as a section;
    with `reach` the plane only counts that near the end, so it spares the other branches of the same vessel."""
    t = unit(unit(path[-1] - path[-5]) + np.array(lean, float))
    if reach is None:
        return lambda X: (X - path[-1]) @ t
    return lambda X: np.where(((X - path[-1]) ** 2).sum(-1) < reach**2, (X - path[-1]) @ t, -99.0)


def flared(n, radius, by=0.09, over=6):
    """Radii of a vessel of n points whose last few millimetres widen a little."""
    return np.broadcast_to(radius, n) * (1 + by * F.step(np.arange(n), n - 1 - over, n - 1))


def line(name, a, b, ax):
    v, f = V["cast:" + name], T["cast:" + name]
    pick = lambda w: v[np.argsort(v[:, ax])[:8] if w == "lo" else np.argsort(v[:, ax])[-8:]].mean(0)
    return F.centreline(v, f, pick(a), pick(b))[0]


def parts(G, outer, inner, t, named):
    """named: part -> (joints, ends). Joints are shared with a neighbour, ends are cut with a rounded lip."""
    X = G.nodes().reshape(-1, 3)
    grid = lambda c: c if isinstance(c, np.ndarray) else c(X).reshape(G.n)
    for n, (joints, ends) in named.items():
        g = np.maximum.reduce([grid(c) for c in joints])
        dip = 0.02 * np.clip(g, 0, None) + 0.35 * np.clip(g, 0, None) ** 2
        d = np.maximum.reduce([outer + dip, -(inner + t) + dip, g - TUCK])
        for c in ends:
            d = F.smax(d, grid(c), 1.3)
        G.part = {**getattr(G, "part", {}), n: d}
        V[n], T[n] = surface(G, d)
        PARENT[n] = np.full(len(T[n]), -1)
        log(f"vessel {n}: {len(T[n])} triangles")


TUCK = 1.4  # each length of vessel runs on this far under its neighbour, dipping, so the joint shows no gap or groove


def aorta():
    G = F.Grid((-58, -32, 0), (34, 82, 108), 0.6)
    X = G.nodes()
    root = G.solid(*mesh("cast:ascending-aorta"))
    asc, arch, desc = line("ascending-aorta", "lo", "hi", 2), line("aortic-arch", "lo", "hi", 1), line("descending-aorta", "hi", "lo", 2)
    asc, arch = asc[along(asc, (-11, -3, 24)) :], arch[along(arch, (-18, -2, 63)) :]
    asc = asc[: along(asc, (-15, -5, 37)) + 1]
    main = join(asc, arch[: along(arch, (-3, 42, 70)) + 1], desc[along(desc, (-5, 54, 55)) :])
    main = cut_at(main, lambda p: (p[:, 2] < 12) & (p[:, 1] > 30))
    s = np.arange(len(main)) / len(main)
    R = np.interp(s, [0, 0.2, 0.45, 0.62, 0.8, 1], [13.0, 13.0, 12.2, 11.0, 9.8, 9.3])
    tube = G.tube(main, flared(len(main), R, 0.06))
    w = F.step(X[..., 2], 22, 34)
    trunk = np.where(X[..., 1] > 22, tube, root * (1 - w) + tube * w)
    branch = {}
    for n, r, top in (("brachiocephalic-trunk", 6.4, 99), ("left-common-carotid-artery", 4.4, 98), ("left-subclavian-artery", 4.8, 98)):
        p = cut_at(line(n, "lo", "hi", 2), lambda p: p[:, 2] > top)
        k = np.arange(len(p))
        branch[n] = (p, G.tube(p, flared(len(p), r + 2.6 * np.exp(-np.clip(k - 7, 0, None) / 4.0))))
    d = trunk
    for _, b in branch.values():
        d = F.smin(d, b, 4.0)
    G.outer = d
    base, ax = root_plane(("aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c"), "ascending-aorta")
    i, j = along(main, (-17, -6, 50)), along(main, (-4, 50, 62))
    plane = lambda q: (lambda t: (lambda Y: (Y - main[q]) @ t))(unit(main[q + 2] - main[q - 2]))
    up, down = plane(i), plane(j)
    sides = [np.minimum.reduce([b for n, (_, b) in branch.items()])]
    on_branch = trunk - sides[0]  # positive where a branch is nearer than the aorta itself
    P = {
        "ascending-aorta": ([lambda Y: np.where(Y[:, 1] < 25, up(Y), 99)], [lambda Y: (Y - base) @ ax]),
        "aortic-arch": ([lambda Y: np.where(Y[:, 1] < 25, -up(Y), down(Y)), on_branch], []),
        "descending-aorta": ([lambda Y: np.where(Y[:, 1] > 25, -down(Y), 99)], [capped(main, (-0.1, 0.3, 0))]),
    }
    for n, (p, b) in branch.items():
        other = [c for m, (_, c) in branch.items() if m != n]
        P[n] = ([-on_branch, b - np.minimum.reduce(other)], [capped(p, (0, -0.35, 0))])
    parts(G, d, d, 2.0, P)
    return G


def pulmonary():
    G = F.Grid((-76, -50, 8), (62, 72, 78), 0.6)
    X = G.nodes()
    root = G.solid(*mesh("cast:pulmonary-trunk"))
    tr = line("pulmonary-trunk", "lo", "hi", 2)
    le, ri = line("left-pulmonary-artery", "lo", "hi", 0), line("right-pulmonary-artery", "hi", "lo", 0)
    tr = tr[along(tr, (9, -28, 34)) : along(tr, (5, -14, 44)) + 1]
    valve = V["pulmonary-annulus"].mean(0)
    tr = np.vstack([[valve - 0.35 * (tr[4] - valve), valve], tr[4:]])
    left = join(tr, le[along(le, (5, 8, 52)) :])
    right = join(tr, ri[along(ri, (-9, 11, 51)) :])
    left, right = left[: along(left, (31, 51, 35)) + 1], right[: along(right, (-57, 28, 31)) + 1]
    right[:, 1] += 3.0 * F.step(-right[:, 0], 12, 34)  # clear of the superior vena cava in front of it
    # Width: 0.83 of the ascending aorta, as in healthy adults (0.87 in https://pmc.ncbi.nlm.nih.gov/articles/PMC4425684/).
    # Each artery ends just past its first division, in the two branches for the upper and the lower lung (constructed).
    left, right = left[: along(left, (17, 41, 48)) + 1], right[: along(right, (-47, 25, 36)) + 1]
    low_l, up_l = join(left[-14:], [(23, 46, 42), (28, 51, 35)]), join(left[-14:-4], [(20, 42, 53), (27, 45, 59)])
    low_r, up_r = join(right[-14:], [(-54, 28, 31), (-60, 32, 25)]), join(right[-14:-4], [(-51, 26, 43), (-58, 29, 49)])
    rl = np.interp(np.arange(len(left)), [0, 12, 30, 52, 68, 999], [12.6, 11.4, 10.8, 9.4, 8.4, 7.8])
    rr = np.interp(np.arange(len(right)), [0, 12, 30, 52, 76, 999], [12.6, 11.4, 10.8, 9.2, 8.2, 7.6])
    twig = lambda p, r: G.tube(p, flared(len(p), np.interp(np.arange(len(p)), [0, 14, 22], [r + 1.0, r + 0.3, r])))
    L = F.smin(G.tube(left, rl), F.smin(twig(low_l, 6.2), twig(up_l, 4.9), 2.0), 3.0)
    R = F.smin(G.tube(right, rr), F.smin(twig(low_r, 6.2), twig(up_r, 4.9), 2.0), 3.0)
    root = root + 0.6 + 14 * F.step((X - valve) @ unit(tr[6] - valve), 8, 20)  # the cast only at the valve
    inner = F.smin(F.smin(L, R, 4.0), root, 2.0)
    foot = G.tube(left[:22], np.interp(np.arange(22), [0, 10, 21], [16.0, 14.0, 9.5]))  # widens where it leaves the right ventricle
    d = F.smin(inner, foot, 4.0)
    G.outer = d
    base, ax = root_plane(("pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c"), "pulmonary-trunk")
    i = along(left, (4, -5, 49))
    t = unit(left[i + 2] - left[i - 2])
    fork = lambda Y: (Y - left[i]) @ t
    to_right = lambda Y: -5.0 - Y[:, 0]
    parts(G, d, inner, 1.5, {
        "pulmonary-trunk": ([fork], [lambda Y: (Y - base) @ ax]),
        "left-pulmonary-artery": ([lambda Y: -fork(Y), to_right], [capped(low_l, (0, 0.3, 0), 15), capped(up_l, (0, 0.2, 0), 13)]),
        "right-pulmonary-artery": ([lambda Y: -fork(Y), lambda Y: -to_right(Y)], [capped(low_r, (0, 0.3, 0), 15), capped(up_r, (0, 0.2, 0), 13)]),
    })
    return G


if __name__ == "__main__":
    move = proportions()
    AO = aorta()
    PA = pulmonary()
    if "--stop" not in sys.argv:
        import surface_shape

        surface_shape.run(sys.modules[__name__])
    # a chip of muscle 4.5 mm off the right ventricle that only the wider trunk used to touch
    n = "right-ventricle"
    one = np.unique(V[n].round(3), axis=0, return_inverse=True)[1].ravel()
    lab = components(one.max() + 1, one[T[n]])[one][T[n][:, 0]]
    main = lab == np.bincount(lab).argmax()
    log(f"{n}: {int((~main).sum())} triangles of loose chips left out")
    PARENT[n], T[n] = PARENT.get(n, np.arange(len(T[n])))[main], T[n][main]
    used, inv = np.unique(T[n], return_inverse=True)
    V[n], T[n] = V[n][used], inv.reshape(-1, 3)
    out = {}
    for n in V:
        if not n.startswith("cast:"):
            out[n + "|v"], out[n + "|f"], out[n + "|p"] = V[n], T[n], PARENT.get(n, np.arange(len(T[n])))
    for what, (v, f, face, names) in TREES.items():  # the whole trees, cut into the branches of `names` by `face`
        out.update({f"tree:{what}|v": v, f"tree:{what}|f": f, f"tree:{what}|face": face, f"tree:{what}|names": np.array(names)})
    np.savez(sys.argv[2], **out)
