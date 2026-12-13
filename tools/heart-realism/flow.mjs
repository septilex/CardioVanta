// Blood-flow routes for the realism heart's flow particles (M6): centrelines through the cavities, valves and great
// vessels, and along the coronary arteries and cardiac veins, in the direction of flow.
//   node --max-old-space-size=6000 tools/heart-realism/flow.mjs
// Writes public/models/explorer/heart-male-realism-v2-flow.<sha10>.json (the v1 routes are kept untouched) and points src/lib/explorer/engine/realism/flow.ts
// at it. Uses the cached voxel stages of build.mjs (run that first); the GLB is not touched.
//
// Route construction (all constructed, for a simplified illustration):
//   - inside the heart: least-cost paths through the cavity voxels between landmarks measured on the model (caval and
//     pulmonary-vein openings, valve centres, ventricular bodies), with a cost that keeps them away from the walls;
//   - great vessels: centrelines of the HRA vessel meshes (cross-section centroids along each tube);
//   - coronary vessels: the build's coronary paths, chained so every artery route starts at its aortic ostium and
//     every vein route ends at the coronary sinus ostium.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { coronaryTree, radiusOf } from "./coronary.mjs";
import { LV_APEX_MM, centroidMm } from "./assemble.mjs";
import { GEO_MM, INTERNAL, cavityLabels, interiorFrame, interiorWall } from "./internal.mjs";
import { edt } from "./lib/field.mjs";
import { adjacency } from "./lib/mesh.mjs";
import { V, pathLength, resample, smoothPath } from "./lib/paths.mjs";
import { COMPONENTS, ROOT, heartGrid, loadSource, log, vesselKey, wallField } from "./stages.mjs";

const MODEL_DIR = resolve(ROOT, "public/models/explorer");
const ENGINE_FILE = resolve(ROOT, "src/lib/explorer/engine/realism/flow.ts");

/** Segment kinds, per route point: which part of the circulation it is in (drives the cycle-synced speed). */
const KIND = { inflow: 0, ventricle: 1, outflow: 2, coronaryArtery: 3, coronaryVein: 4 };

// ─── Least-cost paths through the cavities ───

class Heap {
  constructor() {
    this.k = [];
    this.v = [];
  }
  push(key, val) {
    const { k, v } = this;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop() {
    const { k, v } = this;
    const top = v[0];
    const lk = k.pop();
    const lv = v.pop();
    if (k.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= k.length) break;
        if (c + 1 < k.length && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
  get size() {
    return this.k.length;
  }
}

function voxelOf(grid, p) {
  const i = Math.round((p[0] - grid.origin[0]) / grid.h);
  const j = Math.round((p[1] - grid.origin[1]) / grid.h);
  const k = Math.round((p[2] - grid.origin[2]) / grid.h);
  return [i, j, k];
}

/** The free cavity voxel near `p` (within `r` mm) with the most clearance, preferring nearer ones. */
function snap(grid, free, clear, p, r = 5) {
  const [ci, cj, ck] = voxelOf(grid, p);
  const n = Math.ceil(r / grid.h);
  let best = -1, score = -Infinity;
  for (let k = -n; k <= n; k++)
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const d = Math.hypot(i, j, k) * grid.h;
        if (d > r) continue;
        const idx = grid.idx(ci + i, cj + j, ck + k);
        if (!free[idx]) continue;
        const s = Math.min(clear[idx], 6) - 0.6 * d;
        if (s > score) [best, score] = [idx, s];
      }
  if (best < 0) throw new Error(`no free cavity voxel within ${r} mm of ${p.map((v) => v.toFixed(1))}`);
  return best;
}

function voxelPos(grid, idx) {
  const { nx, ny } = grid;
  const x = idx % nx;
  const y = ((idx - x) / nx) % ny;
  const z = (idx - x - y * nx) / (nx * ny);
  return grid.pos(x, y, z);
}

/** Least-cost 26-neighbour path between two points through `free` voxels; cost rises steeply near the walls. */
function cavityPath(grid, free, clear, a, b) {
  const { nx, ny, nz, h } = grid;
  const s = snap(grid, free, clear, a);
  const t = snap(grid, free, clear, b);
  const offs = [];
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) if (i || j || k) offs.push([i, j, k, Math.hypot(i, j, k) * h]);
  const scratch = (cavityPath.scratch ??= { dist: new Float32Array(grid.size).fill(Infinity), from: new Int32Array(grid.size).fill(-1), done: new Uint8Array(grid.size), touched: [] });
  const { dist, from, done, touched } = scratch;
  for (const i of touched) (dist[i] = Infinity), (from[i] = -1), (done[i] = 0);
  touched.length = 0;
  dist[s] = 0;
  touched.push(s);
  const heap = new Heap();
  heap.push(0, s);
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === t) break;
    const du = dist[u];
    const x = u % nx;
    const y = ((u - x) / nx) % ny;
    const z = (u - x - y * nx) / (nx * ny);
    for (const [i, j, k, step] of offs) {
      const X = x + i, Y = y + j, Z = z + k;
      if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
      const w = grid.idx(X, Y, Z);
      if (!free[w] || done[w]) continue;
      const c = clear[w];
      const d = du + step * (1 + 60 / (c * c + 0.5));
      if (d < dist[w]) {
        if (dist[w] === Infinity) touched.push(w);
        dist[w] = d;
        from[w] = u;
        heap.push(d, w);
      }
    }
  }
  if (from[t] < 0 && s !== t) throw new Error("cavity path: target not reached");
  const out = [];
  for (let u = t; u >= 0; u = u === s ? -1 : from[u]) out.push(voxelPos(grid, u));
  out.reverse();
  return smoothPath(resample(out, 1), 12, 0.5);
}

// ─── Great-vessel tube centrelines ───

/**
 * Centreline of a tube mesh by geodesic rings: the surface's two farthest-apart points (double sweep) give geodesic
 * distances dA, dB; level sets of dA - dB cut the tube in rings roughly square to its axis, and each ring's centroid
 * is a centreline point (its mean distance from the centroid, the lumen radius).
 */
function tubeCentreline({ positions, index }) {
  // weld by position (the GLB splits vertices at normal seams)
  const ids = new Map();
  const pts = [];
  const remap = new Int32Array(positions.length / 3);
  for (let v = 0; v < remap.length; v++) {
    const key = `${Math.round(positions[3 * v] * 100)},${Math.round(positions[3 * v + 1] * 100)},${Math.round(positions[3 * v + 2] * 100)}`;
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = pts.length)) && pts.push([positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]]);
    remap[v] = id;
  }
  const welded = Uint32Array.from(index, (v) => remap[v]);
  const { offsets, list } = adjacency(pts.length, welded);
  const geodesic = (src) => {
    const d = new Float64Array(pts.length).fill(Infinity);
    d[src] = 0;
    const heap = new Heap();
    heap.push(0, src);
    while (heap.size) {
      const u = heap.pop();
      for (let o = offsets[u]; o < offsets[u + 1]; o++) {
        const w = list[o];
        const nd = d[u] + V.dist(pts[u], pts[w]);
        if (nd < d[w]) (d[w] = nd), heap.push(nd, w);
      }
    }
    return d;
  };
  // the largest connected piece
  const comp = new Int32Array(pts.length).fill(-1);
  let bestComp = 0, bestSize = 0;
  for (let s0 = 0, c = 0; s0 < pts.length; s0++) {
    if (comp[s0] >= 0) continue;
    const stack = [s0];
    comp[s0] = c;
    let size = 0;
    while (stack.length) {
      const u = stack.pop();
      size++;
      for (let o = offsets[u]; o < offsets[u + 1]; o++) if (comp[list[o]] < 0) (comp[list[o]] = c), stack.push(list[o]);
    }
    if (size > bestSize) [bestComp, bestSize] = [c, size];
    c++;
  }
  const seed = comp.indexOf(bestComp);
  const far = (d) => {
    let bi = seed;
    for (let v = 0; v < pts.length; v++) if (comp[v] === bestComp && d[v] > d[bi]) bi = v;
    return bi;
  };
  const a = far(geodesic(seed));
  const dA = geodesic(a);
  const b = far(dA);
  const dB = geodesic(b);
  const L = dA[b];
  const bins = new Map();
  for (let v = 0; v < pts.length; v++) {
    if (comp[v] !== bestComp) continue;
    const f = (dA[v] - dB[v] + L) / 2;
    const k = Math.round(f / 2);
    const s = bins.get(k) ?? bins.set(k, []).get(k);
    s.push(pts[v]);
  }
  const keys = [...bins.keys()].sort((x, y) => x - y);
  let path = [], radii = [];
  for (const k of keys) {
    const ring = bins.get(k);
    if (ring.length < 6) continue;
    const c = ring.reduce((acc, q) => V.add(acc, q), [0, 0, 0]).map((x) => x / ring.length);
    path.push(c);
    radii.push(ring.reduce((acc, q) => acc + V.dist(q, c), 0) / ring.length);
  }
  // drop the end caps' rings (a few mm) and smooth
  const trim = Math.min(2, Math.floor(path.length / 6));
  path = path.slice(trim, path.length - trim);
  radii = radii.slice(trim, radii.length - trim);
  path = smoothPath(path, 6, 0.5);
  for (let it = 0; it < 4; it++) radii = radii.map((r, i) => (radii[Math.max(0, i - 1)] + r + radii[Math.min(radii.length - 1, i + 1)]) / 3);
  return { path, radii };
}

/** Orients a tube so it starts at the end nearer `start`. */
function orient(tube, start) {
  const { path, radii } = tube;
  if (V.dist(path[0], start) <= V.dist(path[path.length - 1], start)) return tube;
  return { path: [...path].reverse(), radii: [...radii].reverse() };
}

/** The part of a tube from its point nearest `p` onward. */
function from(tube, p) {
  let bi = 0, bd = Infinity;
  tube.path.forEach((q, i) => {
    const d = V.dist(q, p);
    if (d < bd) [bi, bd] = [i, d];
  });
  return { path: tube.path.slice(bi), radii: tube.radii.slice(bi) };
}

/** The part of a tube up to its point nearest `p`. */
function until(tube, p) {
  let bi = 0, bd = Infinity;
  tube.path.forEach((q, i) => {
    const d = V.dist(q, p);
    if (d < bd) [bi, bd] = [i, d];
  });
  return { path: tube.path.slice(0, bi + 1), radii: tube.radii.slice(0, bi + 1) };
}

// ─── Routes ───

/** A route under construction: points (mm), radius (mm) and kind per point. */
class Route {
  constructor(id, colour, group, weight) {
    Object.assign(this, { id, colour, group, weight, points: [], radii: [], kinds: [] });
  }
  add(path, radii, kind) {
    const r = typeof radii === "function" ? path.map((p, i) => radii(p, i)) : radii;
    for (let i = 0; i < path.length; i++) {
      if (this.points.length && i === 0 && V.dist(this.points[this.points.length - 1], path[0]) < 0.3) continue;
      this.points.push(path[i]);
      this.radii.push(r[i]);
      this.kinds.push(kind);
    }
    return this;
  }
  /** Resampled at `step` mm with radius and kind carried over; the joins smoothed a little. */
  finish(step = 1.5) {
    const pts = this.points;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + V.dist(pts[i - 1], pts[i]));
    const total = cum[cum.length - 1];
    const count = Math.max(2, Math.round(total / step) + 1);
    const P = [], R = [], K = [];
    let j = 0;
    for (let n = 0; n < count; n++) {
      const s = (total * n) / (count - 1);
      while (j < pts.length - 2 && cum[j + 1] < s) j++;
      const seg = cum[j + 1] - cum[j] || 1;
      const f = Math.min(1, Math.max(0, (s - cum[j]) / seg));
      P.push(V.lerp(pts[j], pts[j + 1], f));
      R.push(this.radii[j] + (this.radii[j + 1] - this.radii[j]) * f);
      K.push(f < 0.5 ? this.kinds[j] : this.kinds[j + 1]);
    }
    return { id: this.id, colour: this.colour, group: this.group, weight: this.weight, points: smoothPath(P, 3, 0.5), radii: R, kinds: K, lengthMm: total };
  }
}

function chamberRoutes(grid, source, cav, inner, frame) {
  // Free cavity space: inside a cavity and outside every wall and interior structure.
  const { size } = grid;
  const solid = new Uint8Array(size);
  for (let i = 0; i < size; i++) solid[i] = inner.field[i] < 0 ? 1 : 0;
  const clear = edt(grid, solid);
  const free = new Uint8Array(size);
  for (let i = 0; i < size; i++) free[i] = cav.labels[i] !== 255 && clear[i] > 0.6 ? 1 : 0;
  log("flow: cavity clearance");
  const lumenR = (p) => Math.min(16, Math.max(5, grid.sample(clear, p[0], p[1], p[2], 5)));
  const leg = (a, b) => cavityPath(grid, free, clear, a, b);
  /** The first well-clear cavity point marching from p toward target. */
  const enter = (p, target) => {
    const dir = V.norm(V.sub(target, p));
    for (let d = 0; d < V.dist(p, target); d += 0.5) {
      const q = V.add(p, V.mul(dir, d));
      const idx = grid.idx(...voxelOf(grid, q));
      if (free[idx] && clear[idx] > 2) return q;
    }
    return target;
  };

  const tube = (mesh) => tubeCentreline(source.get(mesh));
  const { cen, mitral, tricuspid, aortic, pulmonary, svc, ivc, lvA, rvA } = frame;
  const stj = frame.valves.av.stj ?? V.add(aortic.centre, V.mul(aortic.normal, 16));

  // Right heart: venae cavae -> right atrium -> tricuspid -> right ventricle -> pulmonary valve -> pulmonary arteries.
  const svcT = until(orient(tube("VH_M_superior_vena_cava"), V.add(svc, [0, 80, 0])), svc);
  const ivcT = until(orient(tube("VH_M_inferior_vena_cava_a"), V.add(ivc, [0, -80, 0])), ivc);
  const ra = cen["right-atrium"];
  const rvBody = V.lerp(tricuspid.centre, rvA, 0.55);
  const rvot = V.sub(pulmonary.centre, V.mul(pulmonary.normal, 10));
  const toTricuspidFromSvc = leg(svc, tricuspid.centre);
  const toTricuspidFromIvc = leg(ivc, tricuspid.centre);
  const rv = [...leg(tricuspid.centre, rvBody), ...leg(rvBody, rvot).slice(1), ...leg(rvot, pulmonary.centre).slice(1)];
  const pt = orient(tube("VH_M_pulmonary_trunk"), pulmonary.centre);
  const ptT = from(pt, V.add(pulmonary.centre, V.mul(pulmonary.normal, 2)));
  const ptEnd = ptT.path[ptT.path.length - 1];
  const lpa = orient(tube("VH_M_pulmonary_artery_L"), ptEnd);
  const rpa = orient(tube("VH_M_pulmonary_artery_R"), ptEnd);
  log(`flow: right heart (RA at ${ra.map((v) => v.toFixed(0))})`);

  const routes = [];
  for (const [inId, inT, inLeg] of [["svc", svcT, toTricuspidFromSvc], ["ivc", ivcT, toTricuspidFromIvc]]) {
    for (const [outId, outT] of [["lpa", lpa], ["rpa", rpa]]) {
      const r = new Route(`right-${inId}-${outId}`, "blue", "chambers", (inId === "svc" ? 0.4 : 0.6) * 0.5);
      r.add(inT.path, inT.radii, KIND.inflow).add(inLeg, lumenR, KIND.inflow).add(rv, lumenR, KIND.ventricle);
      r.add(ptT.path, ptT.radii, KIND.outflow).add(outT.path, outT.radii, KIND.outflow);
      routes.push(r.finish());
    }
  }

  // Left heart: pulmonary veins -> left atrium -> mitral -> left ventricle -> aortic valve -> aorta and its branches.
  const la = cen["left-atrium"];
  const lvBody = V.lerp(mitral.centre, lvA, 0.6);
  const lvot = V.sub(aortic.centre, V.mul(aortic.normal, 10));
  const lv = [...leg(mitral.centre, lvBody), ...leg(lvBody, lvot).slice(1), ...leg(lvot, aortic.centre).slice(1)];
  const asc = orient(tube("VH_M_ascending_aorta"), aortic.centre);
  const root = leg(aortic.centre, asc.path[0]);
  const arch = orient(tube("VH_M_aortic_arch"), asc.path[asc.path.length - 1]);
  const branchMeshes = [
    ["brachiocephalic", "VH_M_brachiocephalic_artery_a", 0.15],
    ["left-carotid", "VH_M_left_common_carotid_artery_a", 0.1],
    ["left-subclavian", "VH_M_left_subclavian_artery_a", 0.1],
  ];
  const outflows = [{ id: "descending", path: arch.path, radii: arch.radii, weight: 0.65 }];
  for (const [id, mesh, weight] of branchMeshes) {
    const b = tube(mesh);
    // the branch leaves the arch at its end nearer the arch
    const near = (q) => Math.min(...arch.path.map((a) => V.dist(a, q)));
    const ob = near(b.path[0]) <= near(b.path[b.path.length - 1]) ? b : orient(b, b.path[b.path.length - 1]);
    const leave = until(arch, ob.path[0]);
    outflows.push({ id, path: [...leave.path, ...ob.path], radii: [...leave.radii, ...ob.radii], weight });
  }
  const pvs = [
    ["rspv", "VH_M_pulmonary_vein_R_sup"],
    ["ripv", "VH_M_pulmonary_vein_R_inf"],
    ["lspv", "VH_M_pulmonary_vein_L_sup"],
    ["lipv", "VH_M_pulmonary_vein_L_inf"],
  ];
  for (const [pvId, mesh] of pvs) {
    const t = tube(mesh);
    const end0 = t.path[0], end1 = t.path[t.path.length - 1];
    const pv = V.dist(end0, la) < V.dist(end1, la) ? orient(t, end1) : t; // flows toward the atrium
    const end = pv.path[pv.path.length - 1];
    const inside = enter(end, la);
    const into = [...resample([end, inside], 1), ...leg(inside, mitral.centre).slice(1)];
    for (const out of outflows) {
      const r = new Route(`left-${pvId}-${out.id}`, "red", "chambers", 0.25 * out.weight);
      r.add(pv.path, pv.radii, KIND.inflow).add(into, lumenR, KIND.inflow).add(lv, lumenR, KIND.ventricle);
      r.add(root, lumenR, KIND.outflow).add(asc.path, asc.radii, KIND.outflow).add(out.path, out.radii, KIND.outflow);
      routes.push(r.finish());
    }
  }
  log(`flow: left heart (LA at ${la.map((v) => v.toFixed(0))})`);
  return routes;
}

/** Coronary routes: each artery path chained back to its ostium, each vein path chained on to the sinus ostium. */
function coronaryRoutes(vessels) {
  const paths = [];
  for (const v of vessels) {
    const artery = v.category === "coronary-artery";
    v.paths.forEach((p, pi) => {
      const fn = radiusOf(v, pi);
      paths.push({ id: `${v.id}-${pi}`, artery, path: p, radii: p.map((_, i) => fn(i / (p.length - 1))) });
    });
  }
  const nearestOn = (others, q, self) => {
    let best = null, bd = 2.5;
    for (const o of others) {
      if (o === self) continue;
      o.path.forEach((x, i) => {
        const d = V.dist(x, q);
        if (d < bd) [best, bd] = [{ o, i }, d];
      });
    }
    return best;
  };
  const arteries = paths.filter((p) => p.artery);
  const veins = paths.filter((p) => !p.artery);
  const routes = [];
  for (const p of arteries) {
    let pts = p.path, rad = p.radii, cur = p;
    for (let guard = 0; guard < 6; guard++) {
      const hit = nearestOn(arteries, cur.path[0], cur);
      if (!hit || hit.i === 0 && hit.o.path.length < 2) break;
      pts = [...hit.o.path.slice(0, hit.i + 1), ...pts];
      rad = [...hit.o.radii.slice(0, hit.i + 1), ...rad];
      cur = hit.o;
      if (hit.i === 0) break;
    }
    const r = new Route(`coronary-${p.id}`, "red", "coronary", 1);
    r.add(pts, rad.map((x) => x * 0.7), KIND.coronaryArtery);
    routes.push(r.finish(1));
  }
  for (const p of veins) {
    let pts = p.path, rad = p.radii, cur = p;
    for (let guard = 0; guard < 6; guard++) {
      const hit = nearestOn(veins, cur.path[cur.path.length - 1], cur);
      if (!hit || hit.i >= hit.o.path.length - 1) break;
      pts = [...pts, ...hit.o.path.slice(hit.i)];
      rad = [...rad, ...hit.o.radii.slice(hit.i)];
      cur = hit.o;
    }
    const r = new Route(`coronary-${p.id}`, "blue", "coronary", 1);
    r.add(pts, rad.map((x) => x * 0.7), KIND.coronaryVein);
    routes.push(r.finish(1));
  }
  // particles spread by path length and calibre
  for (const r of routes) r.weight = (r.lengthMm * r.radii.reduce((a, b) => a + b, 0)) / r.radii.length;
  return routes;
}

export async function buildFlow() {
  const source = loadSource();
  const grid = heartGrid(source);
  const wall = wallField(grid, source);
  const { vessels } = coronaryTree(grid, wall.field, source, { apex: LV_APEX_MM, aorticRoot: centroidMm("aortic-root") });
  const cav = cavityLabels(grid, wall);
  const frame = interiorFrame(grid, wall.field, cav, vessels, LV_APEX_MM);
  const inner = interiorWall(grid, wall, cav, frame, vessels, { v: 3, GEO_MM, COMPONENTS, INTERNAL, vessels: vesselKey(vessels) });
  const routes = [...chamberRoutes(grid, source, cav, inner, frame), ...coronaryRoutes(vessels)];
  const round = (v, k = 1e5) => Math.round(v * k) / k;
  const data = {
    schemaVersion: 1,
    units: "m",
    note: "Constructed flow centrelines for a simplified illustration of blood flow; not measured flow data.",
    kinds: KIND,
    routes: routes.map((r) => ({
      id: r.id,
      colour: r.colour,
      group: r.group,
      weight: round(r.weight, 1e4),
      points: r.points.flatMap((p) => p.map((v) => round(v / 1000))),
      radii: r.radii.map((v) => round(v / 1000)),
      kinds: r.kinds,
    })),
  };
  const json = JSON.stringify(data);
  const sha = createHash("sha256").update(json).digest("hex").slice(0, 10);
  const file = `heart-male-realism-v2-flow.${sha}.json`;
  for (const old of readdirSync(MODEL_DIR)) if (/^heart-male-realism-v2-flow\.[0-9a-f]+\.json$/.test(old) && old !== file) rmSync(resolve(MODEL_DIR, old));
  writeFileSync(resolve(MODEL_DIR, file), json);
  const ts = readFileSync(ENGINE_FILE, "utf8");
  writeFileSync(ENGINE_FILE, ts.replace(/heart-male-realism-v2-flow\.[0-9a-f]+\.json/, file));
  const byGroup = (g) => routes.filter((r) => r.group === g);
  log(`flow: ${routes.length} routes (${byGroup("chambers").length} chambers, ${byGroup("coronary").length} coronary), ${(json.length / 1024).toFixed(0)} KB -> ${file}`);
  for (const r of byGroup("chambers")) log(`  ${r.id}: ${r.lengthMm.toFixed(0)} mm, ${r.points.length} points`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("flow.mjs")) await buildFlow();
