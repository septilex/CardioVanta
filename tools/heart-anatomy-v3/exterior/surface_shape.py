"""Steps 2 (veins) to 4 of exterior_shape.py: vein joins, outer faces of the chambers, auricles, and what lies on them."""
import numpy as np
from scipy.spatial import cKDTree

import auricles
import epicardium
import field as F
import small_parts

VEINS = {  # radius at the free end, extra radius at the mouth, wall
    "superior-vena-cava": (11.2, 1.4, 1.6), "inferior-vena-cava": (11.4, 1.6, 1.6),
    "right-superior-pulmonary-vein": (5.8, 1.6, 1.4), "right-inferior-pulmonary-vein": (5.8, 1.6, 1.4),
    "left-superior-pulmonary-vein": (6.0, 2.2, 1.4), "left-inferior-pulmonary-vein": (6.0, 2.2, 1.4),
}
INSIDE_ATRIA = ("crista-terminalis", "ra-pectinate-muscles", "la-pectinate-muscles", "sa-node", "internodal-pathways")


def clip(M, name, field):
    """Cuts a mesh along field = 0 (one value per point) and keeps the negative side, so the edge is an even line."""
    v, f, parent = M.V[name], M.T[name], M.PARENT[name]
    e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    E, inv = np.unique(e, axis=0, return_inverse=True)
    inv = inv.reshape(3, -1).T
    a, b = field[E[:, 0]], field[E[:, 1]]
    cut = (a < 0) != (b < 0)
    at = np.full(len(E), -1)
    at[cut] = len(v) + np.arange(cut.sum())
    t = np.clip(a[cut] / (a[cut] - b[cut]), 0.02, 0.98)[:, None]
    v = np.vstack([v, v[E[cut, 0]] * (1 - t) + v[E[cut, 1]] * t])
    keep = field[f] < 0
    out, par = [f[keep.all(1)]], [parent[keep.all(1)]]
    for k in range(3):  # turned so that corner k is the odd one out
        c, (i, j, l) = np.roll(f, -k, 1), (k, (k + 1) % 3, (k + 2) % 3)
        ij, li = at[inv[:, i]], at[inv[:, l]]
        one = keep[:, i] & ~keep[:, j] & ~keep[:, l]
        two = ~keep[:, i] & keep[:, j] & keep[:, l]
        out += [np.stack([c[one, 0], ij[one], li[one]], 1), np.stack([ij[two], c[two, 1], c[two, 2]], 1), np.stack([ij[two], c[two, 2], li[two]], 1)]
        par += [parent[one], parent[two], parent[two]]
    f, par = np.vstack(out), np.concatenate(par)
    lab = M.components(len(v), f)[f[:, 0]]
    big = np.bincount(lab)[lab] > 150  # no crumbs beside the cut
    f, par = f[big], par[big]
    used, inv = np.unique(f, return_inverse=True)
    M.V[name], M.T[name], M.PARENT[name] = v[used], inv.reshape(-1, 3), par


def rims(f):
    """Closed loops of open edges, each in the direction its faces run."""
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]).tolist()
    have = {(a, b) for a, b in e}
    after = {}
    for a, b in e:
        if (b, a) not in have:
            after.setdefault(a, []).append(b)
    out = []
    while after:
        loop = [next(iter(after))]
        while loop[-1] in after:
            b = after[loop[-1]].pop()
            if not after[loop[-1]]:
                del after[loop[-1]]
            if b == loop[0]:
                out.append(loop)
                break
            loop.append(b)
    return out


def stitch(M, G, name, veins, rows=5):
    """Where a vein opens, the wall now ends in an outer and an inner rim: a strip of faces joins the two, so the wall stays
    a closed solid and cut faces come out right."""
    v, f = M.V[name], M.T[name]
    found = [r for r in rims(f) if len(r) > 30]
    for vein, (p, tube, q, _) in veins.items():
        near = sorted(found, key=lambda r: np.linalg.norm(v[r].mean(0) - p[q]) - 0.02 * len(r))[:2]
        A, B = sorted(near, key=len, reverse=True)
        B = B[::-1]
        ax = M.unit(p[q + 2] - p[q - 2])
        e = M.unit(np.cross(ax, (0.3, 0.5, 0.8)))

        def turn(r):  # angle of each rim point about the vein
            x = v[r] - p[np.argmin(((v[r][:, None] - p) ** 2).sum(2), axis=1)]
            return np.arctan2(x @ np.cross(ax, e), x @ e)

        k = int(np.argmin(np.abs(np.angle(np.exp(1j * (turn(B) - turn(A)[0]))))))
        B = B[k:] + B[:k]
        way = np.sign(np.angle(np.exp(1j * np.diff(np.r_[turn(A), turn(A)[0]]))).sum())
        on = lambda r: np.maximum.accumulate(np.r_[0, way * np.angle(np.exp(1j * np.diff(np.r_[turn(r), turn(r)[0]])))].cumsum())
        wa, wb = on(A), on(B) + way * np.angle(np.exp(1j * (turn(B)[0] - turn(A)[0])))
        i = j = 0
        across = []
        while i < len(A) or j < len(B):
            across.append((A[i % len(A)], B[j % len(B)]))
            # round the vein with both rims side by side, so no face crosses its opening
            if j >= len(B) or (i < len(A) and wa[i + 1] <= wb[j + 1]):
                i += 1
            else:
                j += 1
        across = np.array(across)
        t = np.arange(1, rows)[:, None] / rows
        inner = (v[across[:, 0]][:, None] * (1 - t) + v[across[:, 1]][:, None] * t).reshape(-1, 3)
        low = G.at(tube, inner) < -0.4  # it runs inside the wall of the vein, not through its opening
        inner[low] = G.project(tube, inner[low], level=-0.4)
        grid = np.c_[across[:, :1], len(v) + np.arange(len(inner)).reshape(-1, rows - 1), across[:, 1:]]
        v = np.vstack([v, inner])
        next_ = np.roll(grid, -1, 0)
        a, b, a1, b1 = grid[:, :-1].ravel(), grid[:, 1:].ravel(), next_[:, :-1].ravel(), next_[:, 1:].ravel()
        strip = np.vstack([np.stack([a1, a, b], 1), np.stack([a1, b, b1], 1)])
        strip = strip[(strip[:, 0] != strip[:, 1]) & (strip[:, 1] != strip[:, 2]) & (strip[:, 0] != strip[:, 2])]
        f = np.vstack([f, strip])
        M.log(f"{name}, {vein}: rims of {len(A)} and {len(B)} points joined")
    M.PARENT[name] = np.r_[M.PARENT[name], np.full(len(f) - len(M.T[name]), -1)]
    M.V[name], M.T[name] = v, f
    M.log(f"{name}: open rims left {sorted(len(r) for r in rims(f))[-4:]}")


def run(M):
    V, T, PARENT, log, mesh = M.V, M.T, M.PARENT, M.log, M.mesh
    G = F.Grid((-76, -62, -78), (72, 64, 78), 0.7)
    X = G.nodes()
    casts = [n for n in V if n.startswith("cast:")]
    heart = G.solid(*mesh(*M.WALLS, *M.CAVITIES, *casts))
    ventricles = G.solid(*mesh(*M.VENTRICLES, "cavity-lv", "cavity-rv"))
    atria = G.solid(*mesh(*M.ATRIA, "cavity-ra", "cavity-la"))
    blood = np.minimum(G.solid(*mesh("cavity-ra")), G.solid(*mesh("cavity-la")))

    # the atrial walls are coarse in places: no edge longer than 1.5 mm there
    for n in M.ATRIA:
        PARENT[n] = np.arange(len(T[n]))
        for _ in range(2):
            V[n], T[n], PARENT[n], _ = M.refine(V[n], T[n], PARENT[n], lambda E: (np.linalg.norm(V[n][E[:, 0]] - V[n][E[:, 1]], axis=1) > 1.6) & (G.at(heart, V[n][E].mean(1)) > -2.5), [])

    # the outer faces, before anything is reshaped
    facing = lambda n: (M.normals(V[n], T[n]) * M.unit_rows(G.gradient(heart, V[n]))).sum(1)
    outer = {n: (G.at(heart, V[n]) > (-2.5 if n in M.ATRIA else -0.9)) & (facing(n) > 0.3) for n in M.WALLS}
    rim = {}
    for n in M.WALLS:
        o, f = outer[n], T[n]
        for side in (False, True):  # islands of one kind inside the other are noise of the test
            s = f[(o[f] == side).all(1)]
            lab = M.components(len(o), s) if len(s) else np.arange(len(o))
            small = np.bincount(lab)[lab] < 150
            o = np.where((o == side) & small, not side, o)
        outer[n] = o
        mixed = f[(o[f].any(1)) & ~(o[f].all(1))]
        r = np.unique(mixed)
        rim[n] = r[o[r]]
    before = {n: V[n].copy() for n in M.WALLS}

    # ---- targets
    base = np.minimum(G.blur(atria, 2.6) - 0.2, G.blur(blood, 2.0) - 0.6)  # rounder, but keeping a wall over the chambers
    left = np.minimum(G.blur(G.solid(*mesh("left-atrium", "cavity-la")), 2.0) - 0.1, G.blur(G.solid(*mesh("cavity-la")), 2.0) - 0.6)
    total, part = base, {}
    for n, (r, flare, t) in VEINS.items():
        a, b, ax = {"superior": ("lo", "hi", 2), "inferior": ("hi", "lo", 2)}[n.split("-")[0]] if "cava" in n else (("hi", "lo", 0) if n.startswith("right") else ("lo", "hi", 0))
        p = M.line(n, a, b, ax)
        if "cava" in n:
            up = 1 if n.startswith("sup") else -1
            mid = p[len(p) // 2]
            i = M.along(p, mid - (0, 0, 6 * up))
            p = np.vstack([[(mid[0] - 1.5, mid[1], mid[2] - 26 * up)], p[i : -11 if up > 0 else -17]])
            p = F.smooth(F.resample(np.vstack([p, p[-1] + (0, 0, 1.5 * up)]), 1.0), 6)
            out_at = int(np.argmax((p[:, 2] - (33 if up > 0 else -35)) * up > 0))
        else:
            d = G.at(left, p)
            out_at = int(len(p) - np.argmax(d[::-1] < 1.0)) if (d < 1).any() else 0  # where it leaves the atrium
            out_at = min(out_at, len(p) - 4)
            stem = p[max(0, out_at - 8) : out_at + 7]
            way = M.unit(stem[-1] - stem[0])
            if n.startswith("right"):  # behind the right atrium, not through it
                way = M.unit(way + (0, 0.75, 0))
            p = F.smooth(F.resample(np.vstack([p[max(0, out_at - 6) : out_at + 5], p[min(out_at + 4, len(p) - 1)] + way * 11]), 1.0), 4)
            if n.startswith("left"):  # its inner end turns into the chamber instead of lying along the wall
                first = int(np.argmax(G.at(left, p) > 1.0)) + 3
                sink = np.clip(1 - np.arange(len(p)) / first, 0, 1) ** 1.5 * 6.5
                p = F.smooth(F.resample(p - sink[:, None] * M.unit_rows(G.gradient(G.blur(left, 3.0), p[:1])), 1.0), 4)
            out_at = int(np.argmax(G.at(left, p) > 1.0))
        k = np.arange(len(p)) - out_at
        tube = G.tube(p, M.flared(len(p), r + flare * np.exp(-np.clip(k, 0, None) / 4.5), 0.07))
        total = F.smin(total, tube, 4.0 if "cava" in n else 3.0)
        part[n] = (p, tube, min(out_at + 2, len(p) - 3), t)
        log(f"vein {n}: leaves the atrium at {p[out_at].round(0).tolist()}, {len(p) - out_at} mm long")
    tubes = {n: x[1] for n, x in part.items()}

    beyond = {a: np.full(G.n, -99.0) for a in M.ATRIA}  # positive where a vein, not its atrium, is the surface
    for n, (p, tube, q, t) in part.items():
        a = "right-atrium" if "cava" in n else "left-atrium"
        beyond[a] = np.maximum(beyond[a], np.minimum((X - p[q]) @ M.unit(p[q + 2] - p[q - 2]), 9 - tube))

    # ---- outer faces
    vent = G.blur(ventricles, 1.5) - 0.05
    right = base
    for n in M.CAVAL:
        right = F.smin(right, tubes[n], 4.0)
    moved, want = {}, {}
    lining = cKDTree(np.vstack([V[n][rim[n]] for n in M.WALLS]))
    for n in M.WALLS:
        v, o = V[n], outer[n]
        mine, other = (right if n == "right-atrium" else total, ventricles) if n in M.ATRIA else (vent, atria)
        p = v[o]
        move = G.project(mine, p) - p
        if n in M.ATRIA:  # under the veins, where they are the surface
            move -= M.normals(v, T[n])[o] * ((1.2 if n == "right-atrium" else 0.0) * F.step(G.at(beyond[n], p), 0.0, 2.0))[:, None]
        L = np.linalg.norm(move, axis=1)
        move *= np.minimum(1, (7.0 if n in M.ATRIA else 2.5) / np.maximum(L, 1e-9))[:, None]
        # nothing moves at the groove between atria and ventricles or at the rim where wall meets lining
        want[n] = move * (F.step(G.at(other, p), 1.0, 5.0) * F.step(lining.query(p)[0], 0.0, 1.5))[:, None]
    P0, D0 = np.vstack([V[n][outer[n]] for n in M.WALLS]), np.vstack([want[n] for n in M.WALLS])
    near = cKDTree(P0)
    for n in M.WALLS:
        # one even field for all walls, so neighbours that touch still touch
        v, o = V[n], outer[n]
        d, i = near.query(v[o], k=16, workers=-1)
        g = np.exp(-((d / 1.6) ** 2))
        new = v.copy()
        new[o] += (D0[i] * (g / g.sum(1, keepdims=True))[..., None]).sum(1)
        others = cKDTree(np.vstack([V[m] for m in M.WALLS if m != n]))
        free = o * F.step(others.query(v, workers=-1)[0], 2.0, 4.0)
        A = M.adjacency(len(v), T[n])
        deg = np.asarray(A.sum(1)).ravel()
        for _ in range(8):  # even out the triangles along the surface
            lap = A @ new / np.maximum(deg, 1)[:, None] - new
            NN = M.normals(new, T[n])
            new += 0.4 * (lap - 0.85 * NN * (lap * NN).sum(1)[:, None]) * free[:, None]
        for _ in range(12 if n in M.ATRIA else 4):  # and take the last unevenness out of it
            new += 0.35 * (A @ new / np.maximum(deg, 1)[:, None] - new) * free[:, None]
        moved[n] = new - v
        L = np.linalg.norm(moved[n][o], axis=1) if o.any() else np.zeros(1)
        log(f"outer face of {n}: {o.sum()} of {len(v)} points; moved mean {L.mean():.2f}, 95% {np.percentile(L, 95):.2f}, most {L.max():.2f} mm; lining moved {np.abs(moved[n][~o]).max() if (~o).any() else 0:.2f}")
    for n in M.WALLS:
        V[n] = V[n] + moved[n]

    # ---- what lies on the surface follows it
    P = np.vstack([before[n][outer[n]] for n in M.WALLS])
    D = np.vstack([moved[n][outer[n]] for n in M.WALLS])
    tree = cKDTree(P)
    on_surface = [n for n in V if not n.startswith(("cast:", "cavity")) and n not in M.WALLS + M.AORTIC + M.PULMONARY + tuple(VEINS) and n not in INSIDE_ATRIA]
    for n in on_surface:
        v = V[n]
        d, i = tree.query(v, k=12, workers=-1)
        w = np.exp(-((d / 2.5) ** 2)) + 1e-9
        carry = (D[i] * (w / w.sum(1, keepdims=True))[..., None]).sum(1)
        depth = G.at(heart, v)
        V[n] = v + carry * ((1 - F.step(d[:, 0], 3, 12)) * F.step(depth, -2.0, -0.4))[:, None]

    # ---- the atria as they now are; veins and auricles stand on them
    now = np.minimum(G.solid(*mesh(*M.ATRIA, "cavity-ra", "cavity-la")), G.solid(*mesh("cavity-ra", "cavity-la")))
    left = np.minimum(G.solid(*mesh("left-atrium", "cavity-la")), G.solid(*mesh("cavity-la")))
    chamber = G.blur(G.solid(*mesh("cavity-la")), 0.7)
    beside = G.blur(G.solid(*mesh("right-atrium", "cavity-ra")), 0.7)
    for n in M.ATRIA:  # the atrial stumps inside the veins go, so each vein opens freely into its atrium
        v, f = V[n], T[n]
        if n == "right-atrium":
            edge = np.full(len(v), -9.0)
            for m in M.CAVAL:
                p, tube, q, _ = part[m]
                edge = np.maximum(edge, np.minimum(1.5 + 3 * F.step((v - p[q]) @ M.unit(p[q + 2] - p[q - 2]), -1.0, 1.0) - G.at(tube, v), (v - p[q]) @ M.unit(p[q + 2] - p[q - 2]) + 1.0))
            clip(M, n, edge)
            stitch(M, G, n, {m: part[m] for m in M.CAVAL})
        elif n == "left-atrium":  # the outer face ends on the foot of the vein, the lining inside the wall of the vein
            edge = np.full(len(v), -9.0)
            level = -0.4 + 1.7 * F.step(G.at(chamber, v), 0.5, 1.5)
            for m in M.PV:
                p, tube, q, _ = part[m]
                along = (v - p[q]) @ M.unit(p[q + 2] - p[q - 2])
                d = G.at(tube, v)
                edge = np.maximum(edge, np.maximum(np.minimum(level - d, along + 24), np.minimum.reduce([along - 1, 9 - d, 2 * (G.at(total, v) - 0.7)]) if m.startswith("right") else -9.0))
            clip(M, n, edge)
            stitch(M, G, n, {m: part[m] for m in M.PV})
        log(f"{n}: {len(f)} -> {len(T[n])} triangles where the veins open")
    face, up = F.points(V["left-atrium"], T["left-atrium"][PARENT["left-atrium"] >= 0], 0.5)
    out_ = ((up * M.unit_rows(G.gradient(total, face))).sum(1) > 0.3) & (np.abs(G.at(total, face)) < 4)
    face, up = face[out_], up[out_]
    skin = cKDTree(face)
    for n, (p, tube, q, t) in part.items():
        rest = np.minimum.reduce([x for m, x in tubes.items() if m != n])
        s = (X - p[q]) @ M.unit(p[q + 2] - p[q - 2])
        if "cava" in n:
            free = F.step(s, -1.0, 5.0)
            own = G.blur(F.smin(now, tube, 4.0) * (1 - free) + tube * free, 0.5)
            flush = F.step(s, -2.0, 2.5)  # its foot starts level with the atrium, without a lip
            own = own * flush + np.maximum(own, now) * (1 - flush)
        else:  # neighbouring pulmonary veins share one surface where they meet
            own = total
        local = np.where(np.linalg.norm(X - p[q], axis=-1) < 45, -99.0, 99.0)
        if "cava" in n:  # ends by sinking into the atrial wall
            under = F.step(-s, 0.2, 1.6)
            own = np.maximum(own, (now + 0.9) * under - 9 * (1 - under))
            dip, rim = 0.35 * np.clip(-3 - s, 0, None) ** 2, -6 - s
        else:  # the foot runs on a little way under the cut edge of the atrium, then dips
            free = F.step(s, 4.0, 8.0)
            own = G.blur(own * (1 - free) + tube * free, 0.5)
            under = F.step(tube, 0.4, 1.2)
            ring = np.argwhere((tube > 0.3) & (tube < 6.5) & (np.abs(own) < 5))
            x = G.lo + ring * G.h
            _, j = skin.query(x, k=12, workers=-1)
            real = np.full(G.n, -9.0)  # height over the atrium as it really is
            real[tuple(ring.T)] = ((x[:, None] - face[j]) * up[j]).sum(2).mean(1)
            own = np.maximum(own, (real + 0.7) * under - 9 * (1 - under))
            dip = 0.5 * np.clip(tube - 2.6, 0, None) ** 2 + 0.6 * F.step(tube, 0.3, 1.5) * np.clip(1.2 - beside, 0, 4)
            rim = np.maximum(-24 - s, np.maximum(tube - 5, np.minimum(tube - 1.5, 1.5 - beside)))
        d = np.maximum(own + dip, -(own + t))
        if "cava" not in n:  # and its lining runs through the wall of the atrium to the chamber
            d = np.minimum(d, np.maximum.reduce([tube, -(tube + t), -0.2 - chamber, np.minimum(left, np.maximum(total, beside - 3.0)) + 0.6]))  # also where it skims the right atrium
        lean = (0, -0.3, 0) if "cava" in n else (0, 0.25, 0)  # the cut tips toward the side it is seen from
        d = F.smax(d, M.capped(p, lean)(X), 1.1)
        d = np.maximum.reduce([d, rim, tube - 6, tube - rest - 0.4, local])
        V[n], T[n] = M.surface(G, d)
        PARENT[n] = np.full(len(T[n]), -1)
        log(f"vessel {n}: {len(T[n])} triangles")

    # ---- auricles
    lobed = auricles.build(M, G, now, blood, vent)

    # ---- fat and vessels on the surface
    cover = epicardium.build(M, G, {"atria": np.minimum(total, now), "vent": vent, "blood": blood, "pulmonary veins": np.minimum.reduce([tubes[n] for n in M.PV]), **lobed})

    # ---- ridges and tracts of the atria stay under the outer face
    for n in INSIDE_ATRIA:
        v = V[n]
        out_ = G.at(total, v) > -0.9
        if out_.any():
            v[out_] = G.project(total, v[out_], level=-0.9, rounds=20)
        log(f"{n}: {out_.sum()} of {len(v)} points drawn under the atrial surface")

    # ---- small repairs
    # this inner ridge of the right atrium came through its back, in the cleft that `total` fills
    face, up = F.points(V["right-atrium"], T["right-atrium"], 0.5)
    out_ = (up * M.unit_rows(G.gradient(now, face))).sum(1) > 0.3
    out_ &= G.at(now, face) > -1.2
    face, up = face[out_], up[out_]
    skin = cKDTree(face)
    v = V["intervenous-tubercle"]
    for _ in range(5):
        _, j = skin.query(v, k=12, workers=-1)
        high = np.clip(((v[:, None] - face[j]) * up[j]).sum(2).mean(1) + 1.2, 0, None)
        v -= M.unit_rows(up[j].mean(1)) * high[:, None]
        log(f"intervenous-tubercle: {(high > 0).sum()} of {len(v)} points drawn under the back wall, at most {high.max():.1f} mm")
    small_parts.papillary_foot(M)
    small_parts.ligament(M)

    # ---- the sacs keep clear of the new surface
    whole = np.minimum.reduce([total, vent, *lobed.values(), cover])
    for n, gap in zip(M.SACS, (3.6, 2.2)):
        v = V[n]
        vessels = np.minimum.reduce([*tubes.values()])
        tight = (G.at(whole, v) < gap) & (G.at(vessels, v) > 3)
        if tight.any():
            v[tight] = G.project(whole, v[tight], level=gap, rounds=25)
            A = M.adjacency(len(v), T[n])
            deg = np.asarray(A.sum(1)).ravel()
            for _ in range(8):
                near = (A @ tight.astype(float)) > 0
                q = A @ v / np.maximum(deg, 1)[:, None]
                v[near] += 0.5 * (q[near] - v[near])
        log(f"{n}: {tight.sum()} of {len(v)} points moved out to clear the heart")
