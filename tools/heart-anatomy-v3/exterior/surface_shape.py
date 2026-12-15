"""Steps 2 (veins) to 4 of exterior_shape.py: vein joins, outer faces of the chambers, auricles, and what lies on them."""
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

import field as F

LOBES = {
    # The auricles of our source are smooth stumps. `body` is the middle line of the appendage with its radii; each lobe is
    # a short finger from `a` to `b` laid on the surface. Constructed: position from the neighbouring vessels, size of the
    # lobes (6 to 10 mm) as seen in the Human Organ Atlas hearts; not traced from any of them.
    "right-atrium": {
        "body": ([(-46, -11, 18), (-39, -23, 24), (-29, -30, 30), (-20, -32, 33), (-14, -31, 34)], [7.5, 9.5, 8.8, 7.6, 5.8]),
        "out": (-0.15, -1.0, 0.1),
        "lobes": [
            ((-43, 24), (-44, 15), 5.5), ((-38, 27), (-36, 13), 4.2), ((-33, 30), (-31, 19), 5.4), ((-30, 22), (-27, 17), 3.4), ((-26, 33), (-23, 22), 4.4),
            ((-20, 30), (-18, 24), 4.8), ((-15, 33), (-13, 29), 4.2), ((-36, 35), (-30, 37), 4.0), ((-25, 40), (-20, 39), 3.6), ((-17, 38), (-14, 37), 3.4)],
        "axes": (0, 2),
    },
    "left-atrium": {
        "body": ([(32, 2, 27), (32.5, -9, 28), (30, -19, 25), (26.5, -27, 19), (23, -31, 14)], [8.6, 9.0, 8.4, 7.0, 5.0]),
        "out": (0.8, -0.6, 0.1),
        "lobes": [
            ((3, 33), (5, 22), 4.6), ((-3, 35), (-2, 19), 5.4), ((-9, 26), (-9, 14.5), 4.0), ((-13, 35), (-15, 16), 5.2), ((-20, 26), (-20, 11), 4.3),
            ((-22, 33), (-26, 25), 4.4), ((-27, 20), (-27, 9), 4.6), ((-32, 21), (-34, 13), 4.0), ((-10, 41), (-3, 41), 4.0), ((-18, 39), (-14, 40), 3.6), ((4, 21), (6, 12), 4.2), ((-5, 21), (-6, 11), 4.4)],
        "axes": (1, 2),
    },
}
VEINS = {  # radius at the free end, extra radius at the mouth, wall
    "superior-vena-cava": (11.2, 1.4, 1.3), "inferior-vena-cava": (11.4, 1.6, 1.3),
    "right-superior-pulmonary-vein": (5.8, 1.6, 1.0), "right-inferior-pulmonary-vein": (5.8, 1.6, 1.0),
    "left-superior-pulmonary-vein": (6.0, 3.2, 1.0), "left-inferior-pulmonary-vein": (6.0, 3.2, 1.0),
}
INSIDE_ATRIA = ("crista-terminalis", "ra-pectinate-muscles", "la-pectinate-muscles", "sa-node", "internodal-pathways")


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
            out_at = int(np.argmax(G.at(left, p) > 1.0))
        k = np.arange(len(p)) - out_at
        tube = G.tube(p, r + flare * np.exp(-np.clip(k, 0, None) / 4.5))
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
            move -= M.normals(v, T[n])[o] * (1.2 * F.step(G.at(beyond[n], p), 0.0, 2.0))[:, None]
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
    for n in M.ATRIA:  # the atrial stumps inside the veins go, so each vein opens freely into its atrium
        c = V[n][T[n]].mean(1)
        gone = (G.at(beyond[n], c) > 1.5) & (G.at(np.minimum.reduce(list(tubes.values())), c) < 0.8)
        gone |= G.at(beyond[n], c) > (4.4 if n == "left-atrium" else 99)  # and, further out, wider remains of them
        f = T[n][~gone]
        used = np.zeros(len(V[n]), bool)
        used[f] = True
        index = np.cumsum(used) - 1
        log(f"{n}: {gone.sum()} triangles of vein stumps removed")
        V[n], T[n], PARENT[n] = V[n][used], index[f], PARENT[n][~gone]
    for n, (p, tube, q, t) in part.items():
        rest = np.minimum.reduce([x for m, x in tubes.items() if m != n])
        wall = now if "cava" in n else left
        own = F.smin(wall, tube, 4.0)
        if "cava" not in n:  # neighbouring pulmonary veins share one surface where they meet
            own = F.smin(own, rest, 2.0)
        rise = G.blur(wall - own, 1.2)
        local = np.where(np.linalg.norm(X - p[q], axis=-1) < 45, -99.0, 99.0)
        s = (X - p[q]) @ M.unit(p[q + 2] - p[q - 2])
        if "cava" in n:  # ends by sinking into the atrial wall
            dip, rim = 0.9 * np.clip(0.8 - rise, 0, None) + 0.35 * np.clip(-3 - s, 0, None) ** 2, np.maximum(0.05 - rise, -6 - s)
        else:  # narrows to a thin sleeve on the atrium, then dips under it along one even ring
            w = F.step(-s, 1.0, 5.0)
            own = np.minimum(own, wall - 0.3) * (1 - w) + (wall - 0.3) * w
            free = F.step(s, 4.0, 8.0)
            own = G.blur(own * (1 - free) + tube * free, 0.7)
            dip = 0.35 * np.clip(-5 - s, 0, None) ** 2 + 0.35 * np.clip(tube - 2.5, 0, None) ** 2
            rim = np.maximum(-7.5 - s, tube - 5)
        d = np.maximum(own + dip, -(own + t))
        d = np.maximum.reduce([d, rim, (X - p[-1]) @ M.unit(p[-1] - p[-5]), tube - 6, tube - rest - 0.4, local])
        V[n], T[n] = M.surface(G, d)
        PARENT[n] = np.full(len(T[n]), -1)
        log(f"vessel {n}: {len(T[n])} triangles")

    # ---- auricles
    lobed = {}
    for n, A in LOBES.items():
        path, radii = A["body"]
        path, radii = F.resample(path, 1.0, radii)
        body = F.smin(now, G.tube(F.smooth(path, 4), radii), 3.0)
        out, (i, j) = M.unit(A["out"]), A["axes"]
        fingers = np.full(G.n, 99.0)
        for (a0, a1), (b0, b1), r in A["lobes"]:
            s = np.linspace(0, 1, 14)
            mid = path[np.argmin((path[:, i] - (a0 + b0) / 2) ** 2)]
            q = np.tile(mid, (14, 1))
            q[:, i], q[:, j] = a0 + (b0 - a0) * s, a1 + (b1 - a1) * s
            # from far outside toward the appendage until it meets the surface, then just beneath it
            ray = q[:, None] + out * np.arange(30, -16, -0.4)[None, :, None]
            hit = G.at(body, ray.reshape(-1, 3)).reshape(14, -1) < 0.45 * r
            q = np.where(hit.any(1)[:, None], ray[np.arange(14), hit.argmax(1)], np.nan)
            ok = ~np.isnan(q[:, 0])
            q = F.smooth(F.resample(q[ok] - out * 0.98 * r, 1.0), 3)
            bend = 0.9 + 0.1 * np.sin(np.linspace(0.4, np.pi - 0.2, len(q)))
            fingers = F.smin(fingers, G.tube(q, r * bend), 1.3)
        # an uneven surface: the lobes are bent by a smooth random field, then joined to the appendage
        rng = np.random.default_rng(61 + len(lobed))
        bent = []
        for c in range(3):
            q = ndi.gaussian_filter(rng.standard_normal(G.n).astype(np.float32), 4.0 / G.h)
            bent.append(np.arange(G.n[c]).reshape([-1 if k == c else 1 for k in range(3)]) + q / q.std() * 1.1 / G.h)
        fingers = ndi.map_coordinates(fingers, np.array(np.broadcast_arrays(*bent)), order=1, mode="nearest")
        lobed[n] = ndi.gaussian_filter(F.smin(body, fingers, 1.8), 0.4 / G.h)

    # ---- the auricles as lobed shells on the atrial wall
    for n, d in lobed.items():
        rise = now - d
        shell = np.maximum(d + 0.6 * np.clip(0.6 - rise, 0, None), -(d + 2.4))
        # it stands on the atrial wall: nothing reaches the chamber lining
        shell = np.maximum.reduce([shell, 0.12 - rise, -(now + 0.7), 0.6 - blood])
        v, f = M.surface(G, shell, 400)
        log(f"auricle of {n}: {len(f)} triangles, rises up to {float(rise[d < 0].max()):.1f} mm above the former surface")
        V[n + "+auricle"], T[n + "+auricle"], PARENT[n + "+auricle"] = v, f, np.full(len(f), -1)  # joined to it in Blender

    # ---- ridges and tracts of the atria stay under the outer face
    for n in INSIDE_ATRIA:
        v = V[n]
        out_ = G.at(total, v) > -0.9
        if out_.any():
            v[out_] = G.project(total, v[out_], level=-0.9, rounds=20)
        log(f"{n}: {out_.sum()} of {len(v)} points drawn under the atrial surface")

    # ---- the ligamentum arteriosum still runs from the arch to the left pulmonary artery
    v = V["ligamentum-arteriosum"]
    tree = cKDTree(V["left-pulmonary-artery"])
    foot = v[np.argsort(v[:, 2])[:40]].mean(0)
    target = tree.data[tree.query(foot)[1]]
    v += (target + 0.8 * M.unit(target - foot) - foot) * F.step(v[:, 2], v[:, 2].max(), v[:, 2].min())[:, None]

    # ---- the sacs keep clear of the new surface
    whole = np.minimum.reduce([total, vent, *lobed.values()])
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
