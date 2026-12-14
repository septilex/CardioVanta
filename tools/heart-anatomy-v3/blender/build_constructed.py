"""
Stage 3: constructed structures. Reads 02_vessels.blend, writes 03_constructed.blend.

Everything here is modelled, not sourced: shapes are placed from landmarks measured on the BodyParts3D geometry (valve
leaflet bases, vessel orifices, cavity extents) following the cited descriptions in registry_constructed.py. Sizes are
typical adult values and are stated next to each structure. Every structure is built in its own try block, so one
failure leaves that structure out (and missing in CHECKLIST.md) instead of stopping the stage.
"""
import math
import os
import sys
import traceback

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import construct as C  # noqa: E402
import vessels  # noqa: E402
from common import log, open_blend, save  # noqa: E402

MM = 0.001
open_blend("02_vessels.blend")
O = bpy.data.objects
rng = np.random.default_rng(20261213)
built, failed = {}, {}


def put(sid, ob):
    ob.name = sid
    ob.data.name = sid
    built[sid] = ob
    C.report(ob)


def attempt(sid, fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001 - recorded and reported as missing
        failed[sid] = f"{type(e).__name__}: {e}"
        log(f"FAILED {sid}: {e}")
        traceback.print_exc()


V = C.verts
cav = {k: O["cavity-" + k] for k in ("ra", "la", "rv", "lv")}
ctree = {k: vessels.tree_of(o) for k, o in cav.items()}
cc = {k: Vector(V(o).mean(0)) for k, o in cav.items()}
ANT, POST, UP = Vector((0, -1, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def nearer(a, b):
    """keep(): faces nearer cavity a than cavity b."""
    def k(bm, f):
        c = f.calc_center_median()
        return ctree[a].find_nearest(c)[3] < ctree[b].find_nearest(c)[3]
    return k


# ---------- surfaces ----------
S_rawall = C.surface(O["right-atrium"], C.endocardial)
S_ias_ra = C.surface(O["interatrial-septum"], nearer("ra", "la"))
S_ias_la = C.surface(O["interatrial-septum"], nearer("la", "ra"))
S_ra = C.mixed_surface([(O["right-atrium"], C.endocardial), (O["interatrial-septum"], nearer("ra", "la"))])
S_ra_epi = C.surface(O["right-atrium"], lambda b, f: not C.endocardial(b, f))
S_la = C.mixed_surface([(O["left-atrium"], C.endocardial), (O["interatrial-septum"], nearer("la", "ra"))])
S_rvwall = C.surface(O["right-ventricle"], C.endocardial)
S_ivs_rv = C.surface(O["interventricular-septum"], nearer("rv", "lv"))
S_ivs_lv = C.surface(O["interventricular-septum"], nearer("lv", "rv"))
S_rv = C.mixed_surface([(O["right-ventricle"], C.endocardial), (O["interventricular-septum"], nearer("rv", "lv"))])
S_lv = C.mixed_surface([(O["left-ventricle"], C.endocardial), (O["interventricular-septum"], nearer("lv", "rv"))])
# The stage-1 endocardial flag is incomplete (it misses lining the BodyParts3D blood pools do not reach). The fat
# surfaces complete it: a face also lines a chamber if its outward normal runs across a gap to another wall face seen
# from its front AND the middle of that gap is enclosed by wall in all 14 directions (a cavity). The enclosure test
# keeps the epicardium of the grooves, where the normal ray meets the neighbouring chamber's outer surface, as
# epicardium. Without the completion unflagged lining counts as epicardium and fat lands in a chamber.
WALL_NAMES = ("left-ventricle", "right-ventricle", "interventricular-septum", "right-atrium", "left-atrium", "interatrial-septum")
_walls = bmesh.new()
for _n in WALL_NAMES:
    _walls.from_mesh(O[_n].data)
WALL_T = BVHTree.FromBMesh(_walls)
_walls.free()
_DIRS = [Vector(d).normalized() for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
                                          (1, 1, 1), (1, 1, -1), (1, -1, 1), (1, -1, -1), (-1, 1, 1), (-1, 1, -1), (-1, -1, 1), (-1, -1, -1))]


def _enclosed(p):
    return all(WALL_T.ray_cast(p, d, 0.15)[0] is not None for d in _DIRS)


def _faces_cavity(c, n):
    """The normal ray, or one of four rays tilted 35 degrees from it (a normal ray can leave a ventricle through a
    valve orifice, where there is no wall), crosses a gap to a wall face seen from its front, and the gap is enclosed."""
    u = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
    w = n.cross(u)
    for d in (n, (n + u * 0.7).normalized(), (n - u * 0.7).normalized(), (n + w * 0.7).normalized(), (n - w * 0.7).normalized()):
        h = WALL_T.ray_cast(c + n * 0.0003, d, 0.12)
        if h[0] is not None and h[1].dot(d) < 0 and _enclosed((c + h[0]) / 2):
            return True
    return False


LINING = {}
for _n in WALL_NAMES:
    _b = bmesh.new()
    _b.from_mesh(O[_n].data)
    _lay = _b.faces.layers.int.get("endocardial")
    _flags = []
    for _f in _b.faces:
        if _lay is not None and _f[_lay] == 1:
            _flags.append(True)
            continue
        _flags.append(_faces_cavity(_f.calc_center_median(), _f.normal))
    _b.free()
    LINING[_n] = _flags
    log(f"lining {_n}: {sum(_flags)}/{len(_flags)} faces")
WALL_LINING = [x for _n in WALL_NAMES for x in LINING[_n]]  # in WALL_T's face order


def lines_chamber_of(name):
    return lambda b, f: LINING[name][f.index]


def in_chamber(p):
    """Inside a blood space: in all six axis directions the first wall face met is chamber lining, seen from its front."""
    for d in _DIRS[:6]:
        h = WALL_T.ray_cast(p, d, 0.15)
        if h[0] is None or h[1].dot(d) >= 0 or not WALL_LINING[h[2]]:
            return False
    return True


S_epi = C.mixed_surface([(O[n], (lambda k: lambda b, f: not LINING[k][f.index])(n)) for n in ("right-atrium", "left-atrium", "right-ventricle", "left-ventricle", "interventricular-septum")])
S_endo = C.mixed_surface([(O[n], lines_chamber_of(n)) for n in ("right-atrium", "left-atrium", "right-ventricle", "left-ventricle")] + [(O[n], None) for n in ("interventricular-septum", "interatrial-septum")])
log("surfaces ready")

def disk(S, centre, radius, r, bury, step=0.5 * MM):
    """A continuous patch: a dense grid of points in the surface's tangent plane at the centre, within the radius,
    each projected onto the surface and moved 'bury' behind it."""
    c, n, _ = S.near(centre)
    u = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
    w = n.cross(u).normalized()
    out = []
    k = int(radius / step)
    for i in range(-k, k + 1):
        for j in range(-k, k + 1):
            if (i * i + j * j) * step * step > radius * radius:
                continue
            loc, nrm, _ = S.near(c + u * (i * step) + w * (j * step))
            out.append((loc - nrm * bury, r))
    return out


# ---------- valve frames and annuli ----------
def leaflets(*names):
    return np.vstack([V(O[n]) for n in names])


M = leaflets("mitral-anterior-leaflet", "mitral-posterior-leaflet")
T = leaflets("tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet")
A = leaflets("aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c")
P = leaflets("pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c")
mc, tc, ac, pc = (Vector(X.mean(0)) for X in (M, T, A, P))
LVW = V(O["left-ventricle"])
apex_lv = Vector(LVW[np.argmax(((LVW - np.array(mc)) ** 2).sum(1))])
RVW = V(O["right-ventricle"])
apex_rv = Vector(RVW[np.argmax(((RVW - np.array(tc)) ** 2).sum(1))])
ax_m = (mc - apex_lv).normalized()
ax_t = (tc - apex_rv).normalized()
ax_a = (Vector(V(O["ascending-aorta"]).mean(0)) - ac).normalized()
ax_p = (Vector(V(O["pulmonary-trunk"]).mean(0)) - pc).normalized()


def annulus(X, centre, axis, top=True, frac=0.14):
    h = (X - np.array(centre)) @ np.array(axis)
    q = np.quantile(h, 1 - frac) if top else np.quantile(h, frac)
    sel = X[h >= q] if top else X[h <= q]
    return C.ring(sel, sel.mean(0), axis)


ring_m = annulus(M, mc, ax_m)
ring_t = annulus(T, tc, ax_t)
ring_a = annulus(A, ac, ax_a, top=False)
ring_p = annulus(P, pc, ax_p, top=False)
log("annulus perimeters mm", {k: round(sum((L[i] - L[i - 1]).length for i in range(len(L))) * 1000, 1) for k, L in (("mitral", ring_m), ("tricuspid", ring_t), ("aortic", ring_a), ("pulmonary", ring_p))})


def nearest(L, p):
    return min(L, key=lambda q: (q - p).length)


def dist_to(L, p):
    return min((q - p).length for q in L)


# typical adult sizes (mm) used below are stated inline
for sid, L, r in (("mitral-annulus", ring_m, 1.2), ("tricuspid-annulus", ring_t, 1.1), ("aortic-annulus", ring_a, 1.1), ("pulmonary-annulus", ring_p, 1.0)):
    attempt(sid, lambda sid=sid, L=L, r=r: put(sid, C.blob(sid, C.tube(C.closed(L), r * MM), voxel=0.00025, max_tris=4000)))

# aortic-mitral continuity: the run of mitral annulus points within 9 mm of the aortic annulus
near_am = [dist_to(ring_a, q) < 9 * MM for q in ring_m]
n = len(ring_m)
best, cur = [], []
for i in range(2 * n):
    if near_am[i % n]:
        cur.append(i % n)
        if len(cur) > len(best) and len(cur) <= n:
            best = cur[:]
    else:
        cur = []
run = best or sorted(range(n), key=lambda i: dist_to(ring_a, ring_m[i]))[:6]
e1, e2 = ring_m[run[0]], ring_m[run[-1]]
r_end, l_end = (e1, e2) if dist_to(ring_t, e1) < dist_to(ring_t, e2) else (e2, e1)
cfb = (r_end + nearest(ring_a, r_end) + nearest(ring_t, r_end)) / 3  # central fibrous body / right trigone
ltr = (l_end + nearest(ring_a, l_end)) / 2
log("aortic-mitral continuity points", len(run), "right trigone", [round(x * 1000, 1) for x in cfb], "left trigone", [round(x * 1000, 1) for x in ltr])
attempt("right-fibrous-trigone", lambda: put("right-fibrous-trigone", C.blob("right-fibrous-trigone", [(cfb, 4.0 * MM), ((cfb + r_end) / 2, 3.0 * MM)], voxel=0.0003, max_tris=3000)))
attempt("left-fibrous-trigone", lambda: put("left-fibrous-trigone", C.blob("left-fibrous-trigone", [(ltr, 3.0 * MM), ((ltr + l_end) / 2, 2.4 * MM)], voxel=0.0003, max_tris=3000)))


def fibrosa():
    s = []
    for i in run:
        q = ring_m[i]
        a = nearest(ring_a, q)
        for t in np.linspace(0, 1, 8):
            s.append((q.lerp(a, t), 0.9 * MM))
    put("intervalvular-fibrosa", C.blob("intervalvular-fibrosa", s, voxel=0.00025, max_tris=4000))


attempt("intervalvular-fibrosa", fibrosa)


def conus_tendon():
    pa = min(ring_p, key=lambda q: dist_to(ring_a, q))
    aa = nearest(ring_a, pa)
    put("conus-tendon", C.blob("conus-tendon", C.tube([pa, aa], 1.0 * MM), voxel=0.00025, max_tris=2000))


attempt("conus-tendon", conus_tendon)

ms_top = min(ring_a, key=lambda q: dist_to(ring_t, q))
ms_c = ms_top - ax_a * 5 * MM


def membranous():
    S = C.surface(O["interventricular-septum"], nearer("lv", "rv"))
    put("membranous-septum", C.blob("membranous-septum", disk(S, ms_c, 5 * MM, 0.8 * MM, 0.2 * MM), voxel=0.00025, max_tris=3000))


attempt("membranous-septum", membranous)

# ---------- layer 2: ligamentum arteriosum ----------
def ligamentum():
    """From the top of the pulmonary bifurcation (left pulmonary artery origin) to the nearest point of the arch's
    concavity; built only when the source leaves a gap between the two vessels."""
    PT = V(O["pulmonary-trunk"])
    bif = PT[np.argmax(PT[:, 2])]
    AR = V(O["aortic-arch"])
    b = Vector(AR[np.argmin(np.linalg.norm(AR - bif, axis=1))])
    a = Vector(bif)
    span = (b - a).length * 1000
    log("ligamentum arteriosum span mm", round(span, 1))
    if span < 3:
        raise RuntimeError(f"no gap between the pulmonary bifurcation and the arch in the source ({span:.1f} mm)")
    d = (b - a).normalized()
    put("ligamentum-arteriosum", C.blob("ligamentum-arteriosum", C.spindle([a - d * 1.5 * MM, b + d * 1.5 * MM], 1.8 * MM, 1.4 * MM), voxel=0.00025, max_tris=2500))


attempt("ligamentum-arteriosum", ligamentum)

# ---------- layer 1: epicardial fat in the grooves ----------
def fat():
    """Fat in the grooves only: along the coronary sulcus (vessel points within 10 mm of an atrial wall) and the
    interventricular sulci (within 9 mm of the septum, sparing the last 15 mm before the apex)."""
    atria = vessels.tree_of(O["right-atrium"]), vessels.tree_of(O["left-atrium"])
    septum = vessels.tree_of(O["interventricular-septum"])
    in_av = lambda v: min(t.find_nearest(v)[3] for t in atria) < 10 * MM
    in_iv = lambda v: septum.find_nearest(v)[3] < 9 * MM and (v - apex_lv).length > 15 * MM and (v - apex_rv).length > 15 * MM
    s, moved, dropped, shrunk = [], [0], [0], [0]
    # the coronary sinus ends in its ostium in the right atrium: no fat around its last 10 mm (it would show in the RA)
    cs_end = vessels.end_near(O["coronary-sinus"], ctree["ra"])[0]
    for names, r, ok in ((("right-coronary-artery", "circumflex-artery", "coronary-sinus", "great-cardiac-vein", "small-cardiac-vein", "left-main-coronary-artery"), 3.2, in_av), (("left-anterior-descending-artery", "anterior-interventricular-vein", "posterior-descending-artery", "middle-cardiac-vein"), 2.4, in_iv)):
        for nm in names:
            for v in V(O[nm]):
                v = Vector(v)
                if not ok(v) or (nm == "coronary-sinus" and (v - cs_end).length < 10 * MM):
                    continue
                loc, nrm, d = S_epi.near(v)
                if loc is None or d > 7 * MM:
                    continue
                c = loc - (v - loc).normalized() * 1.0 * MM  # placement as before: 1 mm from the surface, away from the vessel
                # pushed along the epicardial face normal, which always points out of the heart (a vessel point can lie
                # inside the wall, e.g. the small cardiac vein in the RV wall, so surface-to-vessel can point inward)
                out = nrm.normalized()
                # where the wall is thinner than the sphere (atria, RV), move the sphere outward until it clears the
                # chamber lining by 1 mm (the blob's voxels and smoothing grow it by up to ~0.5 mm): fat lies on the heart
                # and must never show inside a chamber
                pushed = False
                for _ in range(3):  # the nearest lining need not lie straight behind: re-measure after each push
                    clear = S_endo.near(c)[2] - (r + 1.0) * MM
                    if clear >= 0:
                        break
                    c = c - out * clear
                    pushed = True
                moved[0] += pushed
                if in_chamber(c):  # the groove is not where the wall model says: no fat here
                    dropped[0] += 1
                    continue
                # where pushing could not clear it (near the crux the outward normal runs along the septum), the
                # sphere is shrunk so that it still stays 1 mm off the lining
                rr = min(r * MM, S_endo.near(c)[2] - 1.0 * MM)
                if rr < 0.6 * MM:
                    dropped[0] += 1
                    continue
                shrunk[0] += rr < r * MM
                s.append((c, rr))
    log("fat samples", len(s), "moved outward to clear a thin wall", moved[0], "dropped (centre in a chamber or no room)", dropped[0], "shrunk", shrunk[0])
    ob = C.blob("epicardial-fat", s, voxel=0.0005, smooth=12, max_tris=40000)
    # pushing and shrinking leaves a few lone spheres off the grooves: isolated pieces under ~6 mm are specks, not fat
    log("fat specks removed", C.keep_shells(ob, keep=10**6, min_verts=200))
    put("epicardial-fat", ob)


attempt("epicardial-fat", fat)

# ---------- layer 5: right atrium interior ----------
svc_o, svc_ax = vessels.end_near(O["superior-vena-cava"], ctree["ra"])
ivc_o, ivc_ax = vessels.end_near(O["inferior-vena-cava"], ctree["ra"])
cs_o, cs_ax = vessels.end_near(O["coronary-sinus"], ctree["ra"])
ias_c = Vector(S_ias_ra.c.mean(0))
lat = (cc["ra"] - ias_c).normalized()  # away from the septum (right lateral)
log("orifices mm: SVC", [round(x * 1000, 1) for x in svc_o], "IVC", [round(x * 1000, 1) for x in ivc_o], "CS", [round(x * 1000, 1) for x in cs_o])

crista, crista_n = C.on_surface([svc_o + lat * 8 * MM + ANT * 4 * MM, (svc_o + ivc_o) / 2 + lat * 25 * MM + ANT * 6 * MM, ivc_o + lat * 8 * MM + ANT * 4 * MM], S_rawall, bury=1.0 * MM)
attempt("crista-terminalis", lambda: put("crista-terminalis", C.blob("crista-terminalis", C.spindle(crista, 2.6 * MM, 1.6 * MM), voxel=0.0003, max_tris=5000)))

RAW = np.array(S_rawall.c)
ra_tip = Vector(RAW[np.argmax(RAW @ np.array(Vector((0.5, -1, 0.5)).normalized()))])


def pectinates():
    s = []
    picks = np.linspace(0.08, 0.92, 11)
    for f in picks:
        c0 = crista[int(f * (len(crista) - 1))]
        tgt = nearest(ring_t, c0)
        path, _ = C.on_surface([c0, c0.lerp(tgt, 0.4), c0.lerp(tgt, 0.75)], S_rawall, bury=0.4 * MM)
        s += C.spindle(path, 1.1 * MM, 0.7 * MM)
        if f < 0.45:  # upper crista: bundles into the appendage
            path, _ = C.on_surface([c0, c0.lerp(ra_tip, 0.5), c0.lerp(ra_tip, 0.92)], S_rawall, bury=0.4 * MM)
            s += C.spindle(path, 1.0 * MM, 0.7 * MM)
    put("ra-pectinate-muscles", C.blob("ra-pectinate-muscles", s, voxel=0.0003, max_tris=25000))


attempt("ra-pectinate-muscles", pectinates)

# fossa ovalis: on the septum, between the septal centre and the IVC orifice
fo = S_ias_ra.near(ias_c.lerp(ivc_o, 0.3))[0]
fo_n = S_ias_ra.near(fo)[1]


attempt("fossa-ovalis", lambda: put("fossa-ovalis", C.blob("fossa-ovalis", disk(S_ias_ra, fo, 6.5 * MM, 0.7 * MM, 0.35 * MM), voxel=0.00025, max_tris=3000)))


def limbus():
    u = (ivc_o - fo)
    u = (u - fo_n * u.dot(fo_n)).normalized()
    w = fo_n.cross(u).normalized()
    pts = []
    for ang in np.linspace(math.radians(60), math.radians(300), 40):  # open toward the IVC
        pts.append(fo + (u * math.cos(ang) + w * math.sin(ang)) * 8.5 * MM)
    path, _ = C.on_surface(pts, S_ra, bury=0.7 * MM)
    put("limbus-fossae-ovalis", C.blob("limbus-fossae-ovalis", C.spindle(path, 2.0 * MM, 1.2 * MM), voxel=0.0003, max_tris=5000))


attempt("limbus-fossae-ovalis", limbus)
attempt("foramen-ovale-valve", lambda: put("foramen-ovale-valve", C.blob("foramen-ovale-valve", disk(S_ias_la, S_ias_la.near(fo)[0], 7 * MM, 0.7 * MM, 0.35 * MM), voxel=0.00025, max_tris=3000)))


def crescent(sid, o, ax, vessel, height, toward, r=0.55 * MM):
    """A crescent fold on one half of a vessel orifice rim (the half facing 'toward'), rising into the chamber."""
    X = V(O[vessel])
    d = np.linalg.norm(X - np.array(o), axis=1)
    rad = float(np.median(d[d < np.quantile(d, 0.15)]))
    u = toward - ax * toward.dot(ax)
    u.normalize()
    w = ax.cross(u).normalized()
    s = []
    arc = np.linspace(-math.pi / 2, math.pi / 2, 30)
    for k, ang in enumerate(arc):
        q = o + (u * math.cos(ang) + w * math.sin(ang)) * rad
        h = height * math.sin(math.pi * k / (len(arc) - 1))
        inward = (o - q).normalized()
        dirn = (inward * 0.45 + ax * 0.9).normalized()
        for t in np.linspace(0, 1, max(2, int(h / (r / 1.5)) + 1)):
            s.append((q + dirn * h * t, r))
    put(sid, C.blob(sid, s, voxel=0.00025, max_tris=4000))
    return o + (u * math.cos(arc[-1]) + w * math.sin(arc[-1])) * rad, o + (u * math.cos(arc[0]) + w * math.sin(arc[0])) * rad


ev_ends = [None, None]


def eustachian():
    a, b = crescent("eustachian-valve", ivc_o, ivc_ax, "inferior-vena-cava", 7 * MM, ANT)
    ev_ends[:] = [a, b]


attempt("eustachian-valve", eustachian)
attempt("thebesian-valve", lambda: crescent("thebesian-valve", cs_o, cs_ax, "coronary-sinus", 3.5 * MM, (ivc_o - cs_o).normalized(), r=0.45 * MM))


def todaro():
    start = min([e for e in ev_ends if e is not None] or [ivc_o], key=lambda p: (p - ias_c).length)
    path, _ = C.on_surface([start, start.lerp(cfb, 0.5), cfb], S_ra, bury=0.3 * MM)
    path = path[:-1] + [cfb]
    put("tendon-of-todaro", C.blob("tendon-of-todaro", C.tube(path, 0.55 * MM), voxel=0.0002, max_tris=3000))


attempt("tendon-of-todaro", todaro)


def tubercle():
    mid = (svc_o + ivc_o) / 2 + POST * 15 * MM
    c0 = S_rawall.near(mid)[0]
    side = (svc_o - ivc_o).cross(S_rawall.near(c0)[1]).normalized()
    path, _ = C.on_surface([c0 - side * 6 * MM, c0, c0 + side * 6 * MM], S_rawall, bury=1.2 * MM)
    put("intervenous-tubercle", C.blob("intervenous-tubercle", C.spindle(path, 2.4 * MM, 1.2 * MM), voxel=0.0003, max_tris=2500))


attempt("intervenous-tubercle", tubercle)

# ---------- layer 6: right ventricle interior ----------
APM = V(O["rv-anterior-papillary-muscle"])
dw = np.array([S_rvwall.near(p)[2] for p in APM])
apm_base = Vector(APM[np.argsort(dw)[:15]].mean(0))
mb_s = S_ivs_rv.near(tc.lerp(apex_rv, 0.55))[0]
mb_sn = S_ivs_rv.near(mb_s)[1]
sb_top = S_ivs_rv.near(pc - ax_p * 12 * MM)[0]


def moderator():
    a = mb_s - mb_sn * 1.5 * MM
    b = apm_base
    s = []
    path = C.resample([a, (a + b) / 2 - UP * 1.5 * MM, b], 0.5 * MM)
    path = C.smooth_path(path, 3, 3)
    for i, p in enumerate(path):
        t = i / (len(path) - 1)
        s.append((p, (1.8 + 0.9 * abs(math.cos(math.pi * t)) ** 3) * MM))
    log("moderator band length mm", round((b - a).length * 1000, 1))
    put("moderator-band", C.blob("moderator-band", s, voxel=0.0003, max_tris=5000))


attempt("moderator-band", moderator)


def septal_band():
    path, _ = C.on_surface([sb_top, sb_top.lerp(mb_s, 0.5), mb_s], S_ivs_rv, bury=1.0 * MM)
    s = C.spindle(path, 3.2 * MM, 2.2 * MM)
    limb_a, _ = C.on_surface([sb_top, sb_top.lerp(pc, 0.6)], S_rv, bury=0.8 * MM)
    limb_p, _ = C.on_surface([sb_top, Vector(V(O["rv-septal-papillary-muscle"]).mean(0))], S_ivs_rv, bury=0.8 * MM)
    s += C.spindle(limb_a, 2.0 * MM, 1.2 * MM) + C.spindle(limb_p, 2.0 * MM, 1.2 * MM)
    put("septal-band", C.blob("septal-band", s, voxel=0.0003, max_tris=8000))


attempt("septal-band", septal_band)


def crest():
    gap = (nearest(ring_t, pc) + nearest(ring_p, tc)) / 2
    out = (cc["rv"] - Vector(S_ivs_rv.c.mean(0))).normalized()
    b = S_rvwall.near(gap + out * 20 * MM)[0]
    path, _ = C.on_surface([sb_top, gap, b], S_rv, bury=1.5 * MM)
    put("supraventricular-crest", C.blob("supraventricular-crest", C.spindle(path, 3.5 * MM, 2.5 * MM), voxel=0.0003, max_tris=6000))


attempt("supraventricular-crest", crest)


def trabeculae(sid, S, apex, base, axis_len_frac, spacing, link, r_mid, r_end, bury, exclude=None, max_tris=30000):
    L = (apex - base).length
    h = (S.c - np.array(base)) @ np.array((apex - base).normalized()) / L
    mask = h > axis_len_frac
    if exclude is not None:
        mask &= exclude(S.c)
    pts, nrm = S.sample(spacing, rng, mask)
    edges = C.network(pts, nrm, link, k=2)
    s = []
    for i, j in edges:
        path, _ = C.on_surface([Vector(pts[i]), Vector(pts[j])], S, step=r_end / 2, bury=bury, rounds=2)
        s += C.spindle(path, r_mid, r_end)
    log(sid, "points", len(pts), "ridges", len(edges))
    put(sid, C.blob(sid, s, voxel=0.0003, max_tris=max_tris))


attempt("rv-trabeculae", lambda: trabeculae("rv-trabeculae", S_rv, apex_rv, tc, 0.38, 6.5 * MM, 11, 1.3 * MM, 0.9 * MM, 0.5 * MM, exclude=lambda X: np.linalg.norm(X - np.array(pc), axis=1) > 28 * MM))

# ---------- layer 8: left ventricle interior ----------
IVS_LV = S_ivs_lv


def lv_exclude(X):
    """Smooth upper septum: septal faces count only in the apical 45 % of the long axis."""
    L = (apex_lv - mc).length
    h = (X - np.array(mc)) @ np.array((apex_lv - mc).normalized()) / L
    on_septum = np.array([IVS_LV.near(x)[2] < 0.4 * MM for x in X])
    return ~on_septum | (h > 0.55)


attempt("lv-trabeculae", lambda: trabeculae("lv-trabeculae", S_lv, apex_lv, mc, 0.42, 4.8 * MM, 8.5, 0.85 * MM, 0.6 * MM, 0.35 * MM, exclude=lv_exclude, max_tris=35000))

# ---------- layer 7: left atrial appendage pectinate muscles ----------
LAW = C.surface(O["left-atrium"], C.endocardial)
la_tip = Vector(LAW.c[np.argmax(LAW.c @ np.array(Vector((1, -0.8, 0.3)).normalized()))])


def la_pectinates():
    mask = np.linalg.norm(LAW.c - np.array(la_tip), axis=1) < 16 * MM
    pts, nrm = LAW.sample(3.5 * MM, rng, mask)
    edges = C.network(pts, nrm, 7, k=2)
    s = []
    for i, j in edges:
        path, _ = C.on_surface([Vector(pts[i]), Vector(pts[j])], LAW, step=0.3 * MM, bury=0.3 * MM, rounds=2)
        s += C.spindle(path, 0.75 * MM, 0.5 * MM)
    log("LAA tip mm", [round(x * 1000, 1) for x in la_tip], "pectinate ridges", len(edges))
    put("la-pectinate-muscles", C.blob("la-pectinate-muscles", s, voxel=0.00025, max_tris=12000))


attempt("la-pectinate-muscles", la_pectinates)

# ---------- layer 9: nodules of the semilunar cusps, coronary ostia ----------
def nodules(sid, cusps, centre, axis):
    s = []
    for c in cusps:
        X = V(O[c])
        h = (X - np.array(centre)) @ np.array(axis)
        top = X[h > np.quantile(h, 0.65)]
        rel = top - np.array(centre)
        radial = rel - np.outer(rel @ np.array(axis), np.array(axis))
        s.append((Vector(top[np.argmin(np.linalg.norm(radial, axis=1))]), 1.1 * MM))
    put(sid, C.blob(sid, s, voxel=0.0002, max_tris=2400))


attempt("aortic-nodules", lambda: nodules("aortic-nodules", ["aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c"], ac, ax_a))
attempt("pulmonary-nodules", lambda: nodules("pulmonary-nodules", ["pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c"], pc, ax_p))


def ostium(coronary, r):
    X = V(O[coronary])
    q = Vector(X[np.argmin(np.linalg.norm(X - np.array(ac), axis=1))])
    near = X[np.linalg.norm(X - np.array(q), axis=1) < 12 * MM]
    d = (q - Vector(near.mean(0))).normalized()
    cutter = C.blob(coronary + "-ostium-cutter", C.tube([q - d * 4 * MM, q + d * 4 * MM], r), voxel=0.0002)
    for target in ("ascending-aorta", coronary):
        vessels.apply_boolean(O[target], cutter, "DIFFERENCE")
    bpy.data.objects.remove(cutter, do_unlink=True)
    log("ostium opened for", coronary, "at", [round(x * 1000, 1) for x in q])


attempt("coronary-ostia", lambda: (ostium("left-main-coronary-artery", 1.7 * MM), ostium("right-coronary-artery", 1.4 * MM)))

# ---------- layer 11: conduction system (schematic placement) ----------
cons = {}


def conduction():
    sa_path, _ = C.on_surface([crista[0], crista[min(len(crista) - 1, int(len(crista) * 0.18))]], S_ra_epi, bury=0.6 * MM)
    sa = sa_path[len(sa_path) // 2]
    cons["sa"] = sa
    put("sa-node", C.blob("sa-node", C.spindle(sa_path, 1.6 * MM, 0.8 * MM), voxel=0.00025, max_tris=2500))
    av = S_ra.near(cfb.lerp(cs_o, 0.3))[0]
    av_path, _ = C.on_surface([av, av.lerp(cfb, 0.5)], S_ra, bury=0.5 * MM)
    cons["av"] = av
    put("av-node", C.blob("av-node", C.spindle(av_path, 1.3 * MM, 0.8 * MM), voxel=0.00025, max_tris=2000))
    sa_in = S_ra.near(sa)[0]
    tracts = [
        [sa_in, S_ra.near(svc_o + ANT * 12 * MM)[0], S_ra.near(fo + UP * 10 * MM + ANT * 6 * MM)[0], av],  # anterior
        [sa_in, S_ra.near(svc_o + POST * 8 * MM - lat * 6 * MM)[0], S_ra.near(fo + UP * 9 * MM)[0], av],  # middle
        [sa_in, crista[len(crista) // 2], S_ra.near(ivc_o + ANT * 6 * MM - lat * 4 * MM)[0], av],  # posterior
    ]
    s = []
    for t in tracts:
        path, _ = C.on_surface(t, S_ra, bury=0.15 * MM)
        s += C.tube(path, 0.55 * MM)
    put("internodal-pathways", C.blob("internodal-pathways", s, voxel=0.0002, max_tris=8000))
    his_end = ms_c - ax_a * 4 * MM
    put("bundle-of-his", C.blob("bundle-of-his", C.tube(C.smooth_path(C.resample([av, cfb, his_end], 0.5 * MM), 2, 2), 0.9 * MM), voxel=0.00025, max_tris=2000))
    cons["his"] = his_end
    # left bundle branch: a fan down the LV septal surface toward both papillary muscle bases and the apex
    pm_al = Vector(V(O["lv-papillary-muscle-a"]).mean(0))
    pm_pm = Vector(V(O["lv-papillary-muscle-b"]).mean(0))
    s = []
    for tgt in (pm_al, pm_pm, apex_lv):
        mid = S_ivs_lv.near(his_end.lerp(tgt, 0.45))[0]
        path, _ = C.on_surface([his_end, mid, S_lv.near(tgt)[0]], S_lv, bury=0.1 * MM)
        s += C.tube(path, 0.6 * MM, 0.45 * MM)
        cons.setdefault("lbb_ends", []).append(path[-1])
    put("left-bundle-branch", C.blob("left-bundle-branch", s, voxel=0.0002, max_tris=6000))
    # right bundle branch: down the RV septal surface to the moderator band, then within it to the anterior papillary muscle
    path, _ = C.on_surface([his_end, his_end.lerp(mb_s, 0.5), mb_s], S_ivs_rv, bury=0.1 * MM)
    path = path + C.resample([mb_s, apm_base], 0.5 * MM)[1:]
    put("right-bundle-branch", C.blob("right-bundle-branch", C.tube(path, 0.55 * MM, 0.45 * MM), voxel=0.0002, max_tris=4000))
    # Purkinje fibres: a sparse subendocardial network over the apical halves of both ventricles
    s = []
    for S, apex, base in ((S_lv, apex_lv, mc), (S_rv, apex_rv, tc)):
        L = (apex - base).length
        h = (S.c - np.array(base)) @ np.array((apex - base).normalized()) / L
        pts, nrm = S.sample(9 * MM, rng, h > 0.5)
        for i, j in C.network(pts, nrm, 14, k=2):
            path, _ = C.on_surface([Vector(pts[i]), Vector(pts[j])], S, step=0.2 * MM, bury=0.05 * MM, rounds=2)
            s += C.tube(path, 0.32 * MM)
    put("purkinje-fibres", C.blob("purkinje-fibres", s, voxel=0.00018, max_tris=15000))


attempt("conduction", conduction)

# ---------- layer 12: pericardium (fibrous and serous parietal layers, opened anteriorly) ----------
def pericardium():
    pts = []
    for nm in ("right-atrium", "left-atrium", "right-ventricle", "left-ventricle", "interventricular-septum", "epicardial-fat"):
        if nm in O:
            pts.append(V(O[nm]))
    lim = [("ascending-aorta", lambda X: X[:, 2] < ac.z + 32 * MM), ("pulmonary-trunk", lambda X: X[:, 2] < pc.z + 22 * MM), ("superior-vena-cava", lambda X: X[:, 2] < svc_o.z + 18 * MM), ("inferior-vena-cava", lambda X: X[:, 2] > ivc_o.z - 8 * MM)]
    for nm, f in lim:
        X = V(O[nm])
        pts.append(X[f(X)])
    for nm in ("right-superior-pulmonary-vein", "right-inferior-pulmonary-vein", "left-superior-pulmonary-vein", "left-inferior-pulmonary-vein"):
        X = V(O[nm])
        pts.append(X[np.array([ctree["la"].find_nearest(Vector(x))[3] < 14 * MM for x in X])])
    X = np.vstack(pts)
    X = X[rng.permutation(len(X))[:7000]]
    # the chambers are filled as well: a union of spheres around the walls alone leaves hollow voids inside the larger
    # chambers, and each void surface would show as a sheet inside the heart
    W = np.vstack([V(O[n]) for n in WALL_NAMES])
    lo, hi = W.min(0), W.max(0)
    g = np.stack(np.meshgrid(*[np.arange(lo[i], hi[i], 3 * MM) for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    def mostly_in_chamber(p):  # four of six rays meet lining (two may leave through orifices: SVC and IVC), none meets epicardium
        n = 0
        for d in _DIRS[:6]:
            h = WALL_T.ray_cast(p, d, 0.15)
            if h[0] is None:
                continue
            if h[1].dot(d) >= 0 or not WALL_LINING[h[2]]:
                return False
            n += 1
        return n >= 4

    fill = np.array([x for x in g if mostly_in_chamber(Vector(x))])
    log("pericardium: chamber fill points", len(fill))
    X = np.vstack([X, fill])
    ycut = cc["rv"].y + 2 * MM  # opened anteriorly: the front of the sac is removed
    import bmesh
    for sid, r, thick in (("fibrous-pericardium", 8.0, 1.0), ("parietal-serous-pericardium", 6.6, 0.4)):
        # a hollow shell from two concentric envelopes: the outer surface and the inner one (normals flipped)
        outer = C.blob(sid, [(Vector(x), r * MM) for x in X], voxel=0.0008, smooth=10, max_tris=12000)
        inner = C.blob(sid + "-inner", [(Vector(x), (r - thick) * MM) for x in X], voxel=0.0008, smooth=10, max_tris=12000)
        log(sid, "detached pieces removed: outer", C.keep_shells(outer), "inner", C.keep_shells(inner))
        b = bmesh.new()
        b.from_mesh(inner.data)
        bmesh.ops.reverse_faces(b, faces=b.faces)
        me = bpy.data.meshes.new("tmp")
        b.to_mesh(me)
        b.free()
        b = bmesh.new()
        b.from_mesh(outer.data)
        b.from_mesh(me)
        bpy.data.meshes.remove(me)
        bpy.data.objects.remove(inner, do_unlink=True)
        bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, ycut, 0), plane_no=(0, -1, 0), clear_outer=True)
        b.to_mesh(outer.data)
        b.free()
        for p in outer.data.polygons:
            p.use_smooth = True
        V0 = C.verts(outer)
        log(sid, "extent mm", (V0.min(0) * 1000).round(0).tolist(), (V0.max(0) * 1000).round(0).tolist())
        put(sid, outer)


attempt("pericardium", pericardium)

# ---------- done ----------
for ob in built.values():
    ob["constructed"] = 1
log("built", len(built), sorted(built))
log("failed", failed)
save("03_constructed.blend")
