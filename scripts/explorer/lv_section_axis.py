"""Derive the left ventricle's long axis and reference sections from the served model (Phase B5).

Read-only: opens the GLB in 'rb' mode and prints JSON to stdout; writes nothing.

    python -I scripts/explorer/lv_section_axis.py public/models/explorer/heart-male.016ff701e8.glb

What it checks and measures, all on the served LV mesh exactly as stored (no welding, no repair):
- the mesh is one closed, consistently wound surface (every edge shared by exactly two triangles, in opposite
  directions) without self-intersections: the precondition for a stencil-capped cross-section;
- the long axis, defined as in the clinical convention: from the apex to the centre of the basal opening. The apex is
  the vertex furthest along the axis; the opening's centre is the centroid of its rim, the vertices where the
  cavity-facing (inner) surface meets the outer surface. Both are refined together until they stop changing. The axis is
  cross-checked against the mesh's principal axis and against the direction in which rays escape the cavity;
- exact plane sections perpendicular to that axis: number of closed loops, solid regions and holes, and areas.

The numbers in src/lib/explorer/lvSection.ts come from this script's output; __tests__/heartLvSection.test.ts checks them
against the GLB.
"""
import json
import struct
import sys

import numpy as np

LV = "VH_M_heart_left_ventricle"
COMP = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {"SCALAR": 1, "VEC3": 3}


def load_mesh(path, name):
    with open(path, "rb") as f:
        data = f.read()
    magic, _, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF"
    off, js, binchunk = 12, None, None
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8 : off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk)
        elif ctype == 0x004E4942:
            binchunk = chunk
        off += 8 + clen

    def accessor(i):
        a = js["accessors"][i]
        bv = js["bufferViews"][a["bufferView"]]
        n = NCOMP[a["type"]]
        dt = COMP[a["componentType"]]
        assert bv.get("byteStride") in (None, np.dtype(dt).itemsize * n)
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        arr = np.frombuffer(binchunk, dtype=dt, count=a["count"] * n, offset=start)
        return arr.reshape(a["count"], n) if n > 1 else arr.copy()

    node = next(n for n in js["nodes"] if n.get("name") == name and "mesh" in n)
    assert not any(k in node for k in ("matrix", "translation", "rotation", "scale")), "unexpected node transform"
    (prim,) = js["meshes"][node["mesh"]]["primitives"]
    pos = accessor(prim["attributes"]["POSITION"]).astype(np.float64)
    faces = accessor(prim["indices"]).astype(np.int64).reshape(-1, 3)
    return pos, faces


def closed_manifold(faces, nverts):
    he = np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    und = np.sort(he, axis=1)
    _, ucount = np.unique(und[:, 0] * (nverts + 1) + und[:, 1], return_counts=True)
    _, dcount = np.unique(he[:, 0] * (nverts + 1) + he[:, 1], return_counts=True)
    used = np.unique(faces)
    edges = len(ucount)
    return dict(
        vertices=int(nverts),
        triangles=int(len(faces)),
        boundaryEdges=int((ucount == 1).sum()),
        nonManifoldEdges=int((ucount > 2).sum()),
        inconsistentlyWoundEdges=int((dcount > 1).sum()),
        unusedVertices=int(nverts - len(used)),
        eulerCharacteristic=int(len(used) - edges + len(faces)),
    )


class Rays:
    def __init__(self, pos, faces):
        self.a, b, c = pos[faces[:, 0]], pos[faces[:, 1]], pos[faces[:, 2]]
        self.e1, self.e2 = b - self.a, c - self.a
        n = np.cross(self.e1, self.e2)
        self.n = n / np.linalg.norm(n, axis=1)[:, None]
        self.centre = (self.a + b + c) / 3

    def hits(self, o, d):
        p = np.cross(d, self.e2)
        det = np.einsum("ij,ij->i", self.e1, p)
        ok = np.abs(det) > 1e-18
        inv = np.where(ok, 1.0 / np.where(ok, det, 1), 0)
        s = o - self.a
        u = np.einsum("ij,ij->i", s, p) * inv
        q = np.cross(s, self.e1)
        v = (q @ d) * inv
        t = np.einsum("ij,ij->i", self.e2, q) * inv
        return t[ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-7)]


def tri_intersects(p, q):
    def seg_tri(a, b, t):
        e1, e2, d = t[1] - t[0], t[2] - t[0], b - a
        h = np.cross(d, e2)
        det = e1 @ h
        if abs(det) < 1e-20:
            return False
        f, s = 1.0 / det, a - t[0]
        u = f * (s @ h)
        if u < 0 or u > 1:
            return False
        qq = np.cross(s, e1)
        v = f * (d @ qq)
        return v >= 0 and u + v <= 1 and 1e-9 < f * (e2 @ qq) < 1 - 1e-9

    return any(seg_tri(p[i], p[(i + 1) % 3], q) or seg_tri(q[i], q[(i + 1) % 3], p) for i in range(3))


def self_intersections(pos, faces, cell=0.004):
    tri = pos[faces]
    lo, hi = tri.min(1), tri.max(1)
    grid = {}
    for k in range(len(faces)):
        a, z = np.floor(lo[k] / cell).astype(int), np.floor(hi[k] / cell).astype(int)
        for x in range(a[0], z[0] + 1):
            for y in range(a[1], z[1] + 1):
                for w in range(a[2], z[2] + 1):
                    grid.setdefault((x, y, w), []).append(k)
    shared = [set(f) for f in faces.tolist()]
    seen, count = set(), 0
    for cell_faces in grid.values():
        for i in range(len(cell_faces)):
            for j in range(i + 1, len(cell_faces)):
                key = (min(cell_faces[i], cell_faces[j]), max(cell_faces[i], cell_faces[j]))
                if key in seen:
                    continue
                seen.add(key)
                a, c = key
                if shared[a] & shared[c] or np.any(hi[a] < lo[c]) or np.any(hi[c] < lo[a]):
                    continue
                count += tri_intersects(tri[a], tri[c])
    return count, len(seen)


def fib_dirs(n):
    i = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * i / n)
    th = np.pi * (1 + 5**0.5) * i
    return np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)


def basis(n):
    a = np.array([1.0, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1.0, 0])
    u = np.cross(n, a)
    u /= np.linalg.norm(u)
    return u, np.cross(n, u)


def section(pos, faces, n, d):
    """Closed loops where the plane n.x = d cuts the mesh, joined through the mesh edges they cross.

    Loops are oriented so that, in the right-handed basis (u, v, n), solid regions have positive area and holes negative.
    """
    s = pos @ n - d
    s = np.where(np.abs(s) < 1e-12, 1e-12, s)
    nxt, pts = {}, {}
    for f in faces:
        sv = s[f]
        if (sv > 0).all() or (sv < 0).all():
            continue
        cross = []
        for i in range(3):
            a, b = f[i], f[(i + 1) % 3]
            if (s[a] > 0) != (s[b] > 0):
                key = (min(a, b), max(a, b))
                if key not in pts:
                    t = s[a] / (s[a] - s[b])
                    pts[key] = pos[a] + t * (pos[b] - pos[a])
                cross.append((key, s[a] > 0))
        (k0, up0), (k1, _) = cross
        a_, b_ = (k0, k1) if up0 else (k1, k0)
        nxt[a_] = b_
    loops, used = [], set()
    for start in list(nxt):
        if start in used:
            continue
        loop, k = [], start
        while k not in used:
            used.add(k)
            loop.append(pts[k])
            k = nxt[k]  # KeyError here would mean an open loop, impossible on a closed manifold
        loops.append(np.array(loop))
    return loops


def signed_area(loop, u, v):
    x, y = loop @ u, loop @ v
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def describe(pos, faces, apex, axis, mm):
    """Section at `mm` from the apex; the kept side (n.x >= d) is the apical part."""
    point = apex - axis * mm / 1000
    loops = section(pos, faces, axis, float(axis @ point))
    u, v = basis(axis)
    areas = [signed_area(lp, u, v) * 1e6 for lp in loops]
    return dict(
        mm=mm,
        loops=len(loops),
        solids=sum(a > 0 for a in areas),
        holes=sum(a < 0 for a in areas),
        wallMm2=round(sum(areas), 2),
        holeMm2=round(-sum(a for a in areas if a < 0), 2),
    )


def main():
    pos, faces = load_mesh(sys.argv[1], LV)
    topo = closed_manifold(faces, len(pos))
    a, b, c = pos[faces[:, 0]], pos[faces[:, 1]], pos[faces[:, 2]]
    topo["volumeMl"] = round(float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6 * 1e6), 2)
    topo["selfIntersectingPairs"], topo["candidatePairs"] = self_intersections(pos, faces)

    rays = Rays(pos, faces)
    # Inner (cavity-facing) faces: a ray along the outward normal hits the LV again.
    inner = np.array([len(rays.hits(rays.centre[j] + rays.n[j] * 1e-6, rays.n[j])) > 0 for j in range(len(faces))])
    vin = np.zeros(len(pos), bool)
    vout = np.zeros(len(pos), bool)
    vin[np.unique(faces[inner])] = True
    vout[np.unique(faces[~inner])] = True
    junction = vin & vout

    centre = pos.mean(0)
    w, vec = np.linalg.eigh(np.cov((pos - centre).T))
    pca = vec[:, np.argmax(w)]
    # Start from the principal axis, pointed away from the opening (rays escape the cavity through the opening).
    proj = (pos - centre) @ pca
    line = centre + np.linspace(proj.min(), proj.max(), 41)[:, None] * pca
    escape_counts = []
    for p in line:
        escaped = [d for d in fib_dirs(400) if len(rays.hits(p, d)) == 0]
        enclosed = 1 - len(escaped) / 400
        escape_counts.append((enclosed, p))
    cavity_point = max(escape_counts, key=lambda e: e[0] if e[0] < 1 else -1)[1]
    escaping = np.array([d for d in fib_dirs(4000) if len(rays.hits(cavity_point, d)) == 0])
    opening_dir = escaping.mean(0)
    opening_dir /= np.linalg.norm(opening_dir)
    axis = -np.sign(opening_dir @ pca) * pca  # base -> apex

    apex_index, rim = None, None
    for _ in range(10):
        h = pos @ axis
        new_apex = int(np.argmax(h))
        span = h.max() - h.min()
        rim = junction & (h < h.min() + 0.4 * span)  # the basal 40%
        rim_centre = pos[rim].mean(0)
        new_axis = pos[new_apex] - rim_centre
        new_axis /= np.linalg.norm(new_axis)
        if new_apex == apex_index and np.allclose(new_axis, axis, atol=1e-12):
            break
        apex_index, axis = new_apex, new_axis
    apex = pos[apex_index]
    rim_centre = pos[rim].mean(0)
    depth = (apex - pos) @ axis  # distance from the apex tip toward the base
    long_axis_mm = float(np.linalg.norm(apex - rim_centre) * 1000)

    # Where the cavity starts (first hole from the apex) and where the cut meets the opening (hole lost again).
    scan = [describe(pos, faces, apex, axis, round(mm, 2)) for mm in np.arange(0.5, depth.max() * 1000, 0.5)]
    cavity_start = next(r["mm"] for r in scan if r["holes"] > 0)
    after = [r for r in scan if r["mm"] > cavity_start]
    opening = next(r["mm"] for r in after if r["holes"] == 0)

    out = dict(
        mesh=LV,
        topology=topo,
        apexVertex=apex_index,
        apexM=apex.tolist(),
        baseCentreM=rim_centre.tolist(),
        rimVertices=int(rim.sum()),
        axisBaseToApex=axis.tolist(),
        longAxisMm=round(long_axis_mm, 2),
        extentMm=round(float(depth.max() * 1000), 2),
        minDepthMm=round(float(depth.min() * 1000), 6),
        angleToPrincipalAxisDeg=round(float(np.degrees(np.arccos(abs(axis @ pca)))), 2),
        angleToOpeningDirectionDeg=round(float(np.degrees(np.arccos(-axis @ opening_dir))), 2),
        cavityStartsMm=cavity_start,
        cutMeetsOpeningMm=opening,
        reference=[describe(pos, faces, apex, axis, mm) for mm in (8.0, 22.0, 45.0, 75.0, 93.0)],
        scan=[{k: r[k] for k in ("mm", "solids", "holes", "wallMm2")} for r in scan[::5]],
    )
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
