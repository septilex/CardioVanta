"""
Everything that lies on the outside of the muscle: the coronary arteries and the cardiac veins as two joined trees
(vessel_paths.py), the openings of the coronary arteries in the aorta, and the epicardial fat in the grooves around them.
"""
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

import field as F
import vessel_paths as VP

FINE = 0.3
NORMAL = 1.35  # veins: how much flatter than wide


class Course:
    """One laid-out branch: points 0.25 mm apart, radii, outward directions."""

    def __init__(self, key, name, parent, P, R, N):
        self.key, self.name, self.parent, self.P, self.R, self.N = key, name, parent, P, R, N


def traced(V, T, spec):
    """Middle line of a vessel mesh between the points nearest to a and b of one of its pieces."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components, dijkstra

    v, f = V[spec.mesh], T[spec.mesh]
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    w = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1) + 1e-6
    A = coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v),) * 2).tocsr()
    lab = connected_components(A)[1]
    da, db = np.linalg.norm(v - spec.a, axis=1), np.linalg.norm(v - spec.b, axis=1)
    best = min(np.unique(lab), key=lambda k: da[lab == k].min() + db[lab == k].min())
    ok = lab == best
    i, j = np.argmin(np.where(ok, da, 1e9)), np.argmin(np.where(ok, db, 1e9))
    if da[i] + db[j] > 9:
        raise SystemExit(f"{spec.mesh}: no piece from {spec.a} to {spec.b} ({da[i]:.1f}, {db[j]:.1f} mm off)")
    g, pre = dijkstra(A, indices=i, return_predecessors=True)
    h = dijkstra(A, indices=j)
    path = [j]
    while path[-1] != i:
        path.append(pre[path[-1]])
    path = np.array(path[::-1])
    main = np.nonzero(ok & (g + h < g[j] + 7))[0]  # not the side branches
    rings = [np.abs(g[main] - t) < 1.5 for t in np.arange(0, g[j] + 1e-6, 2.0)]
    return np.array([v[main][r].mean(0) for r in rings if r.any()])


def build(M, G, Q):
    V, T, PARENT, log = M.V, M.T, M.PARENT, M.log
    old = {n: V[n].copy() for n in V}
    X = G.nodes()

    def carried(other, d):
        q = [(X[..., i] - other.lo[i]) / other.h for i in range(3)]
        return ndi.map_coordinates(np.clip(d, -12, 30), q, order=1, mode="constant", cval=30)

    aorta, trunk = carried(M.AO, M.AO.outer), carried(M.PA, M.PA.outer)
    muscle = np.minimum(Q["atria"], Q["vent"])
    bed = G.blur(F.smin(Q["atria"], Q["vent"], 9.0), 0.8)  # the surface with its groove between atria and ventricles filled
    arteries = np.minimum(aorta, trunk)
    solid = np.minimum(muscle, arteries)

    def lay(P, R, how, others=(), start=None):
        """Draws a course onto the surface (or just clear of it), smoothly, and away from vessels already there."""
        n = len(P)
        k = np.arange(n)
        left = n - 1 - k
        # the larger a vessel, the deeper it lies in its groove; the tip sinks into the muscle
        want = R * (0.3 - 0.45 * F.step(R, 0.45, 1.1) - 0.25 * F.step(R, 1.9, 2.6)) - 1.7 * R * (1 - F.step(left, 0, 6))
        on = np.ones(n) if how == "surface" else np.zeros(n)
        if how.startswith("deep "):
            on = F.step(k, float(how[5:]) - 8, float(how[5:]))
        hold = F.step(k, 0, 3) if start is not None else np.ones(n)
        lift = np.zeros(n)
        for step in range(45):
            if step % 4 == 0 and step:  # keeps the points evenly spaced, so a course never bunches up
                P = F.resample(P, 1.0)
                P = np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(P)), P[:, i]) for i in range(3)], 1)
            Z = F.smooth(P, 2.6)
            if how != "inside":
                g = G.gradient(bed, Z)
                g /= np.maximum((g * g).sum(1), 0.2)[:, None]
                Z = Z + g * (np.clip(want + lift - G.at(bed, Z), -1.5, 1.5) * on)[:, None]
                for wall, gap, where in ((solid, 0.55, 1 - on), (arteries, 0.8, F.step(k, 3, 9))):
                    g = M.unit_rows(G.gradient(wall, Z))
                    Z = Z + g * (np.clip(gap * R - G.at(wall, Z), 0, 1.0) * where * 0.7)[:, None]
            if others and how != "inside":
                N = M.unit_rows(G.gradient(bed, Z))
                upward = G.gradient(Q["vent"], Z)  # in the groove above the ventricles the vein takes the atrial side
                upward -= N * (upward * N).sum(1)[:, None]
                lift_now = np.zeros(n)
                for tree, r_other, skip in others:
                    d, j = tree.query(Z)
                    gap = r_other[j] + R + 0.35 - d
                    away = Z - tree.data[j]
                    away -= N * (away * N).sum(1)[:, None]
                    along = np.gradient(Z, axis=0)
                    side = M.unit_rows(np.cross(N, along))
                    side *= np.sign((away * side).sum() + 1e-6)  # elsewhere it keeps to the side it is mostly on
                    away += 0.7 * upward + 0.9 * side * (1 - F.step(np.linalg.norm(upward, axis=1), 0.2, 0.6))[:, None]
                    far = np.linalg.norm(away, axis=1)
                    push = np.clip(gap, 0, 1.2) * F.step(k, skip, skip + 5)
                    beside = F.step(far, 0.25, 0.9)
                    Z = Z + M.unit_rows(away) * (0.5 * push * beside)[:, None]
                    if step > 25:  # what cannot be passed beside is crossed above
                        lift_now = np.maximum(lift_now, push)
                if step > 25:
                    lift = np.minimum(np.maximum(lift, 0.0) + 0.35 * ndi.gaussian_filter1d(lift_now, 4.0), 3.5)
            P = P + (Z - P) * hold[:, None]
            if start is not None:
                P[0] = start
        return P

    def tree(specs, barrier=()):
        done = {}
        for key, name, parent, course, r0, r1, how in specs:
            pts = []
            for c in course:
                if isinstance(c, VP.T):
                    pts.append(traced(old, T, c))
                elif isinstance(c, str):
                    pts.append(old[c].mean(0)[None])
                else:
                    pts.append(np.array(c, float)[None])
            P = np.vstack(pts)
            start = None
            if parent in done:
                q = done[parent]
                early = q.P[6:]  # not at the very root of the parent
                start = early[np.argmin(((early - P[0]) ** 2).sum(1))]
                P = np.vstack([start[None], P[1:] if np.linalg.norm(P[0] - start) < 3 and len(P) > 2 else P])
            P = F.resample(P, 1.0)
            t = np.linspace(0, 1, len(P))
            R = r0 + (r1 - r0) * t**0.85
            others = [(b[0], b[1], 0) for b in barrier]
            # own kin: only courses that are neither parent nor a sibling leaving beside it
            P = lay(P, R, how, others, start)
            if parent == "right atrium" and how == "surface":  # just past the artery it crosses it dives into the atrial wall
                first = max(int(np.argmin(cKDTree(art["rca"].P).query(P[:30])[0])) - 6, 0)
                P, R = P[first:], R[first:]
                dive = (np.maximum(G.at(Q["atria"], P), 0) + 1.8 * R) * (1 - F.step(np.arange(len(P)), 0, 4.5))
                P = P - M.unit_rows(G.gradient(bed, P)) * dive[:, None]
            P, R = F.resample(P, 0.25, R)
            P = F.smooth(P, 22 if key == "gcv" else 5)
            if key == "obl":  # the back of the atrium dips beside the veins, a little under the smoothed surface
                P = P - M.unit_rows(G.gradient(bed, P)) * 0.4 * F.step(np.arange(len(P)), 12, 40)[:, None]
            if key == "san":  # past the auricle it runs within the atrial wall to the node
                P = P - M.unit_rows(G.gradient(bed, P)) * 1.5 * F.step(np.linspace(0, 1, len(P)), 0.45, 0.62)[:, None]
            N = M.unit_rows(G.gradient(bed, P))
            done[key] = Course(key, name, parent, P, R, N)
        return done

    art = tree(VP.ARTERIES)
    barrier = [(cKDTree(np.vstack([c.P for c in art.values()])), np.concatenate([c.R for c in art.values()]))]
    vein = tree(VP.VEINS, barrier)
    for nm, tr in (("arteries", art), ("veins", vein)):
        log(nm + ":", "; ".join(f"{c.key} {len(c.P) * 0.25:.0f} mm, off the muscle {np.median(G.at(muscle, c.P)):.1f}" for c in tr.values()))
    ostia(M, art)
    sweep(M, G, art, "arteries", flat=1.0)
    sweep(M, G, vein, "veins", flat=NORMAL)
    M.COURSES = (art, vein)
    return fat(M, G, Q, art, vein, aorta, trunk, muscle, bed)


def ostia(M, art):
    """The two coronary arteries open into the aortic sinuses: their first stretch runs back through the wall."""
    AO = M.AO
    d = AO.part["ascending-aorta"]
    for key in ("lm", "rca"):
        c = art[key]
        # back from the first point to the lumen, square to the wall
        p = c.P[0]
        way = -M.unit_rows(AO.gradient(AO.outer, p[None]))[0]
        a = float(AO.at(AO.outer, p[None])[0])
        run = np.arange(0.25, max(a + 2.4, 0.5), 0.25)
        back = p + way * run[:, None]
        c.P = F.smooth(np.vstack([back[::-1], c.P]), 4)
        c.R = np.r_[np.full(len(back), c.R[0]), c.R]
        s = np.arange(len(c.P)) * 0.25
        c.R = c.R + 0.5 * np.exp(-((s / 2.5) ** 2))
        c.N = np.vstack([np.repeat(c.N[:1], len(back), 0), c.N])
        c.mouth = True
        n = int(8 / 0.25)
        d = np.maximum(d, -AO.tube(np.vstack([c.P[0] + way * 2.0, c.P[:n]]), np.r_[c.R[0], c.R[:n]] - 0.6))
        M.log(f"{c.name}: opening in the aortic wall at {c.P[0].round(1).tolist()}")
    n = "ascending-aorta"
    M.V[n], M.T[n] = M.surface(AO, d)
    M.PARENT[n] = np.full(len(M.T[n]), -1)


def sweep(M, G, courses, what, flat):
    """One closed surface for a whole tree, with fillets at the forks, then cut into its named branches without a gap."""
    P = np.vstack([c.P for c in courses.values()])
    g = F.Grid(P.min(0) - 6, P.max(0) + 6, FINE)
    d = np.full(g.n, 9.0, np.float32)
    own = np.full(g.n, 9.0, np.float32)
    lab = np.zeros(g.n, np.int16)
    names = sorted({c.name for c in courses.values()})
    for c in courses.values():
        lo = np.maximum(((c.P.min(0) - c.R.max() - 2.5 - g.lo) / g.h).astype(int), 0)
        hi = np.minimum(((c.P.max(0) + c.R.max() + 2.5 - g.lo) / g.h).astype(int) + 2, g.n)
        s = tuple(slice(a, b) for a, b in zip(lo, hi))
        x = np.stack(np.meshgrid(*[g.axes[i][s[i]] for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
        dist, j = cKDTree(c.P).query(x, workers=-1, distance_upper_bound=c.R.max() * 1.4 + 2.4)
        hit = np.isfinite(dist)
        q = np.full(len(x), 9.0, np.float32)
        away = x[hit] - c.P[j[hit]]
        up = (away * c.N[j[hit]]).sum(1)
        q[hit] = np.sqrt(np.maximum((away**2).sum(1) + (flat**2 - 1) * up**2, 0)) - c.R[j[hit]] * flat**0.4
        q = q.reshape(d[s].shape)
        k = float(np.clip(1.1 * c.R[0], 0.5, 1.4))
        mine = q - 2.0 * (c.name == VP.CS)  # the mouths of its tributaries belong to the coronary sinus
        near = mine < own[s]
        lab[s] = np.where(near, names.index(c.name), lab[s])
        own[s] = np.minimum(own[s], mine)
        d[s] = F.smin(d[s], q, k)
    for c in courses.values():
        if getattr(c, "mouth", False):  # open into the aorta
            n = int(7 / 0.25)
            way = M.unit(c.P[0] - c.P[4])
            lumen = g.tube(np.vstack([c.P[0] + way * 3, c.P[:n]]), np.r_[c.R[0], c.R[:n]] - 0.6).astype(np.float32)
            q = [(a - M.AO.lo[i]) / M.AO.h for i, a in enumerate(np.meshgrid(*g.axes, indexing="ij", sparse=True))]
            wall = ndi.map_coordinates(M.AO.outer, np.broadcast_arrays(*q), order=1, mode="constant", cval=20).astype(np.float32)
            d = np.maximum(np.maximum(d, -lumen), -(wall + 1.8))
        if c.parent == "right atrium" and c.name == VP.CS:  # open into the right atrium
            n = int(11 / 0.25)
            way = M.unit(c.P[0] - c.P[8])
            lumen = g.tube(np.vstack([c.P[0] + way * 9, c.P[:n]]), np.r_[c.R[0], c.R[:n]] - 0.7).astype(np.float32)
            d = np.maximum(d, -lumen).astype(np.float32)
            s = tuple(slice(max(int((c.P[0][i] - 9 - g.lo[i]) / g.h), 0), int((c.P[0][i] + 9 - g.lo[i]) / g.h) + 2) for i in range(3))
            x = np.stack(np.meshgrid(*[g.axes[i][s[i]] for i in range(3)], indexing="ij"), -1) - c.P[0]
            d[s] = np.where(np.linalg.norm(x, axis=-1) < 9, np.maximum(d[s], x @ way), d[s])
    v, f = M.surface(g, d, 60)
    size = np.bincount(M.components(len(v), f))
    M.log(f"{what}: one surface, {len(f)} triangles, pieces {sorted(size.tolist(), reverse=True)[:5]}")
    i = np.round((v[f].mean(1) - g.lo) / g.h).astype(int)
    face = lab[tuple(np.clip(i, 0, np.array(g.n) - 1).T)]
    M.TREES[what] = (v, f, face, names)
    for k, n in enumerate(names):  # for the checks and previews; Blender splits the thinned tree itself
        u, inv = np.unique(f[face == k], return_inverse=True)
        M.V[n], M.T[n] = v[u], inv.reshape(-1, 3)
        M.PARENT[n] = np.full(len(M.T[n]), -1)


# where the fat lies: course, from and to (share of its length), half-width at both ends, height over the filled groove
FAT = [
    ("rca", 0.0, 1.0, 7.5, 6.5, 1.0), ("lcx", 0.0, 1.0, 7.5, 6.5, 1.0), ("gcv", 0.0, 1.0, 6.5, 6.5, 0.9), ("cs", 0.0, 1.0, 6.5, 7.0, 0.9), ("lm", 0.0, 1.0, 6.5, 7.0, 0.9),
    ("lad", 0.0, 0.97, 8.5, 5.4, 1.4), ("aiv", 0.0, 0.85, 7.0, 4.6, 1.3), ("pda", 0.0, 0.95, 7.5, 5.0, 1.35), ("mcv", 0.0, 0.75, 6.5, 4.6, 1.25),
    ("am", 0.0, 0.8, 5.5, 3.4, 1.1), ("con", 0.0, 0.35, 4.5, 2.5, 0.8), ("pl", 0.0, 0.2, 5.0, 2.5, 0.8), ("om1", 0.0, 0.15, 5.0, 2.5, 0.8), ("d1", 0.0, 0.15, 4.5, 2.2, 0.8),
]


def fat(M, G, Q, art, vein, aorta, trunk, muscle, bed):
    """
    Fat fills the grooves the vessels run in and thins out to nothing on the muscle: the two grooves between the
    ventricles, the one between atria and ventricles, the coronary origins, the acute margin and, lightly, the apex.
    https://pmc.ncbi.nlm.nih.gov/articles/PMC8926097/ , https://pmc.ncbi.nlm.nih.gov/articles/PMC6657468/
    Small rounded lobules; every vessel keeps its upper side free.
    """
    all_ = {**art, **vein}
    g = F.Grid((-56, -66, -62), (70, 56, 46), 0.5)
    take = lambda d: ndi.map_coordinates(np.clip(d, -12, 30), np.broadcast_arrays(*[((a - G.lo[i]) / G.h) for i, a in enumerate(np.meshgrid(*g.axes, indexing="ij", sparse=True))]), order=1, mode="nearest").astype(np.float32)
    covers = np.minimum(Q["left-atrium"], Q["right-atrium"])
    floor = take(np.minimum.reduce([muscle, aorta, trunk, covers]))
    height = take(G.blur(F.smin(bed, np.minimum(aorta, trunk), 6.0), 0.6))
    band = np.argwhere((height > -4) & (height < 6) & (floor > -1.5))
    x = g.lo + band * g.h
    h = height[tuple(band.T)]
    lining, beyond = G.at(Q["blood"], x), G.at(Q["pulmonary veins"], x)  # none in a chamber, none on the pulmonary veins
    for n, gap in (("la", 3.2), ("lv", 2.0), ("ra", 1.2), ("rv", 1.2)):
        lining = np.minimum(lining, G.at(G.solid((M.V["cavity-" + n], M.T["cavity-" + n])), x) - gap + 0.5)
    for n in ("mitral-annulus", "tricuspid-annulus"):  # the walls are thin at the valve rings
        lining = np.minimum(lining, cKDTree(M.V[n]).query(x, workers=-1, distance_upper_bound=30)[0] - 3.0)
    lay = np.full(len(x), -6.0)
    rng = np.random.default_rng(3)
    wave = ndi.gaussian_filter(rng.standard_normal(G.n).astype(np.float32), 3.2 / G.h)
    wave = G.at(wave / wave.std(), x)  # an uneven margin
    deep = ndi.gaussian_filter(rng.standard_normal(G.n).astype(np.float32), 5.0 / G.h)
    deep = np.clip(1 + 0.28 * G.at(deep / deep.std(), x), 0.4, 1.5)  # and an uneven amount
    lines = [(all_[k].P, a, b, w0, w1, high) for k, a, b, w0, w1, high in FAT]
    lines.append((all_["lad"].P[int(0.9 * len(all_["lad"].P)) :], 0.0, 1.0, 6.0, 6.0, 1.0))  # the apex
    for P, a, b, w0, w1, high in lines:
        P = P[int(a * len(P)) : int(np.ceil(b * len(P)))]
        u = np.linspace(0, 1, len(P))
        on = P - M.unit_rows(G.gradient(bed, P)) * G.at(bed, P)[:, None]  # its course on the filled surface
        dist, j = cKDTree(on).query(x, workers=-1, distance_upper_bound=14)
        hit = np.isfinite(dist)
        l = np.sqrt(np.maximum(dist[hit] ** 2 - h[hit] ** 2, 0)) + 1.5 * wave[hit]
        w = (w0 + (w1 - w0) * u)[j[hit]]
        top = deep[hit] * high * (1 - 0.5 * u[j[hit]] ** 2 * (w1 < w0)) * np.clip(1 - (np.maximum(l, 0) / w) ** 2, 0, 1) ** 1.15
        top = np.where(l > w, -0.9 * (l - w), top)  # its edge runs out flat on the muscle
        lay[hit] = np.maximum(lay[hit], top)
    # lobules: rounded cells about 3.5 mm wide with creases between them
    seeds = np.argwhere(np.ones(tuple((np.array(g.n) * g.h / 3.4).astype(int) + 1))) * 3.4 + g.lo
    seeds = seeds + rng.uniform(-1.5, 1.5, seeds.shape)
    d2, _ = cKDTree(seeds).query(x, k=2, workers=-1)
    crease = F.step(d2[:, 1] - d2[:, 0], 0.0, 2.2)
    full = F.step(lay, -0.1, 0.8)
    lay = lay + full * (0.6 * crease - 0.4)
    # the vessels lie in it with their upper side free
    cap = np.full(len(x), 99.0)
    hole = np.full(len(x), 99.0)
    for c in all_.values():
        if np.median(G.at(muscle, c.P)) < -1.5:
            continue
        at = G.at(bed, c.P)
        tip = 1 - F.step(np.arange(len(at))[::-1], 20, 36)
        at = at + 4 * np.clip(-at - 0.45 * c.R, 0, None) * tip  # a tip that sinks into the muscle does not pull the fat down with it
        dist, j = cKDTree(c.P).query(x, workers=-1, distance_upper_bound=9)
        hit = np.isfinite(dist)
        flat = NORMAL if c.key in vein else 1.0
        R = c.R[j[hit]]
        l = np.sqrt(np.maximum(dist[hit] ** 2 - (h[hit] - at[j[hit]]) ** 2, 0))
        cap[hit] = np.minimum(cap[hit], at[j[hit]] + 0.35 * R / flat + 0.8 * np.maximum(l - R, 0))
        along = M.unit_rows(np.gradient(c.P, axis=0))
        square = M.unit_rows(c.N - along * (c.N * along).sum(1)[:, None])  # outward, square to the course
        up = ((x[hit] - c.P[j[hit]]) * square[j[hit]]).sum(1)
        hole[hit] = np.minimum(hole[hit], np.sqrt(np.maximum(dist[hit] ** 2 + (flat**2 - 1) * up**2, 0)) - R * flat**0.4)
        side = np.sqrt(np.maximum(dist[hit] ** 2 - up**2, 0))  # and nothing arches over it, however deep its groove
        hole[hit] = np.minimum(hole[hit], np.maximum(side - 0.9 * R, 0.4 * R / flat - up))
    top = h - np.minimum(lay, cap)
    d = np.full(g.n, 4.0, np.float32)
    d[tuple(band.T)] = np.maximum.reduce([top, -(floor[tuple(band.T)] + 0.9), -(hole + 0.12), 0.5 - lining, 1.5 - beyond])
    d = ndi.gaussian_filter(d, 0.45 / g.h)
    n = "epicardial-fat"
    M.V[n], M.T[n] = M.surface(g, d, 500)
    M.PARENT[n] = np.full(len(M.T[n]), -1)
    M.log(f"fat: {len(M.T[n])} triangles, {float((d < 0).sum()) * g.h**3 / 1000:.1f} ml")
    X = G.nodes()
    q = [(X[..., i] - g.lo[i]) / g.h for i in range(3)]
    return ndi.map_coordinates(d, q, order=1, mode="constant", cval=20.0)
