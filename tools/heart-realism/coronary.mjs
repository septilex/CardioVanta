// Coronary arteries and cardiac veins of the realism heart (right-dominant pattern).
// Paths come from the HRA vessel meshes where the HRA has them (their centrelines, projected onto the re-meshed
// surface) and are constructed along the heart's grooves and surfaces where it does not. Radii are typical adult
// calibres (textbook values), tapering along each vessel.
import { V, pathLength, project, resample, segDist, skeleton, smoothPath, walk } from "./lib/paths.mjs";

/** HRA source path, oriented to start at the end nearest `from`. */
function hraPath(source, mesh, from) {
  let p = skeleton(source.get(mesh).positions);
  if (V.dist(p[p.length - 1], from) < V.dist(p[0], from)) p = p.reverse();
  return p;
}

function closestIndex(path, q) {
  let bi = 0, bd = Infinity;
  path.forEach((p, i) => {
    const d = V.dist(p, q);
    if (d < bd) [bi, bd] = [i, d];
  });
  return bi;
}

const smooth01 = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Fits a path to the surface: smoothed, resampled, projected to sit `sink` of its radius outward of the wall surface.
 * `diveStart` / `diveEnd` (mm): over that length the vessel sinks into the wall (an artery's distal end entering the
 * myocardium, a vein emerging from it, or a vessel opening into a chamber), so no vessel ends in a cap on the surface.
 */
function seat(grid, field, path, radiusAt, sink, { diveStart = 0, diveEnd = 0, depth = -1.2 } = {}) {
  let p = smoothPath(resample(path, 4), 16, 0.5);
  p = resample(p, 0.8);
  const total = pathLength(p);
  let s = 0;
  const out = p.map((q, i) => {
    if (i > 0) s += V.dist(p[i - 1], q);
    let k = sink;
    if (diveStart > 0) k += (depth - sink) * (1 - smooth01(s / diveStart));
    if (diveEnd > 0) k += (depth - sink) * (1 - smooth01((total - s) / diveEnd));
    return project(grid, field, q, radiusAt(s / total) * k);
  });
  return smoothPath(out, 4, 0.5);
}

/** Distal ends of arteries dive into the myocardium over this length (mm); veins emerge from it the same way. */
const DIVE = 7;

/** Radii below are adult calibres; the HRA heart is slightly small, so they are scaled to stay legible on it. */
const RADIUS_SCALE = 1.15;
const taper = (r0, r1, power = 1) => (t) => RADIUS_SCALE * (r0 + (r1 - r0) * Math.pow(t, power));

/** A small twig off a branch: leaves `path` at fraction `f`, heading partly sideways, for `length` mm. */
function twig(grid, field, path, f, side, length, apex, seed) {
  const i = Math.round((path.length - 1) * f);
  const p = path[i];
  const along = V.norm(V.sub(path[Math.min(path.length - 1, i + 2)], p));
  const target = V.add(V.add(p, V.mul(along, length * 0.8)), V.mul(V.norm(V.sub(apex, p)), length * 0.3));
  return walk(grid, field, p, V.add(target, V.mul(side, length * 0.6)), length, { offset: 0.4, inertia: 0.8, wiggle: 0.25, seed });
}

/**
 * Builds every coronary vessel: [{ id, name, category, kind, provenance, path (mm), radius(t) }].
 * `field` is the myocardial wall field the vessels sit on.
 */
export function coronaryTree(grid, field, source, { apex, aorticRoot }) {
  const vessels = [];
  const add = (v) => (vessels.push(v), v);
  const sinkArtery = 0.5; // centreline sits half a radius outside the wall: partly sunk into the groove
  const sinkVein = 0.55;

  // ── Left coronary artery (main stem), from the left aortic sinus
  const lmRaw = hraPath(source, "VH_M_left_coronary_artery", aorticRoot);
  const lm = add({
    id: "left-coronary-artery",
    name: "Left coronary artery (main stem)",
    category: "coronary-artery",
    radius: taper(2.2, 2.0),
    provenance: "hra-path",
    raw: lmRaw,
  });
  lm.path = seat(grid, field, lm.raw, lm.radius, sinkArtery, { diveStart: 3, depth: -0.4 });
  const lmEnd = lm.path[lm.path.length - 1];

  // ── LAD, in the anterior interventricular groove to (and around) the apex
  const lad = add({
    id: "left-anterior-descending-artery",
    name: "Left anterior descending artery",
    category: "coronary-artery",
    radius: taper(1.8, 0.7, 0.8),
    provenance: "hra-path",
    raw: [lmEnd, ...hraPath(source, "VH_M_left_anterior_descending_artery", lmEnd)],
  });
  lad.path = seat(grid, field, lad.raw, lad.radius, sinkArtery, { diveEnd: DIVE });

  // ── Circumflex: the HRA path labelled "diagonal branch" that runs from the bifurcation into the left AV groove.
  const cx = add({
    id: "left-circumflex-artery",
    name: "Left circumflex artery",
    category: "coronary-artery",
    radius: taper(1.7, 0.8, 0.9),
    provenance: "hra-path-relabelled",
    raw: [lmEnd, ...hraPath(source, "VH_M_diagonal_branch_of_left_anterior_descending_artery", lmEnd)],
  });
  cx.path = seat(grid, field, cx.raw, cx.radius, sinkArtery, { diveEnd: DIVE });

  // ── Diagonal branches: the HRA diagonal, plus one constructed lower down the LAD
  const diagRaw = hraPath(source, "VH_M_diagonal_branch_of_anterior_descending_branch_of_left_coronary_artery", lmEnd);
  const d1Start = lad.path[closestIndex(lad.path, diagRaw[0])];
  const diag1 = seat(grid, field, [d1Start, ...diagRaw], taper(1.1, 0.5), sinkArtery, { diveEnd: DIVE });
  // a second diagonal lower down the LAD, toward the lateral wall and the apex (constructed)
  const d2Start = lad.path[Math.round(lad.path.length * 0.4)];
  const lateral = [1, -0.15, -0.45]; // toward the obtuse (left) margin
  const diag2 = walk(grid, field, d2Start, V.add(apex, [6, 10, -14]), 46, { offset: 0.5, bend: V.mul(lateral, 1.4), bendFade: 0.7, inertia: 0.8, wiggle: 0.3, seed: 2 });
  const diagPaths = [diag1, seat(grid, field, diag2, taper(0.9, 0.4), sinkArtery, { diveEnd: DIVE })];
  diagPaths.push(seat(grid, field, twig(grid, field, diagPaths[1], 0.45, lateral, 16, apex, 5), taper(0.5, 0.35), sinkArtery, { diveEnd: 5 }));
  add({
    id: "diagonal-branches",
    name: "Diagonal branches of the left anterior descending artery",
    category: "coronary-artery",
    radius: taper(1.0, 0.4),
    radiusFns: [taper(1.1, 0.5), taper(0.9, 0.4), taper(0.5, 0.35)],
    provenance: "hra-path+constructed",
    paths: diagPaths,
  });

  // ── Obtuse marginal branches from the circumflex, down the lateral wall toward the apex (constructed)
  const omPaths = [];
  [0.42, 0.7].forEach((f, k) => {
    const start = cx.path[Math.round(cx.path.length * f)];
    const target = V.add(apex, [6 + 6 * k, 4, -16 - 12 * k]);
    const om = seat(grid, field, walk(grid, field, start, target, 62 - 14 * k, { offset: 0.5, inertia: 0.8, wiggle: 0.35, seed: 7 + k }), taper(1.1, 0.45), sinkArtery, { diveEnd: DIVE });
    omPaths.push(om);
    omPaths.push(seat(grid, field, twig(grid, field, om, 0.5, [0.2, 0, k ? -1 : 1], 18, apex, 11 + k), taper(0.55, 0.35), sinkArtery, { diveEnd: 5 }));
  });
  const om = omPaths.filter((_, i) => i % 2 === 0);
  add({ id: "obtuse-marginal-branches", name: "Obtuse marginal branches", category: "coronary-artery", radius: taper(1.1, 0.45), provenance: "constructed", paths: omPaths, radiusFns: omPaths.map((_, i) => (i % 2 ? taper(0.55, 0.35) : taper(1.1, 0.45))) });

  // ── Septal perforator origins: short branches from the LAD diving into the septum (constructed)
  const septals = [0.18, 0.3, 0.42].map((f) => {
    const i = Math.round(lad.path.length * f);
    const p = lad.path[i];
    const n = grid.gradient(field, p[0], p[1], p[2]);
    const along = V.norm(V.sub(lad.path[Math.min(lad.path.length - 1, i + 3)], p));
    const pts = [];
    for (let s = 0; s <= 9; s += 1) pts.push(V.add(V.add(p, V.mul(n, -s * 0.9)), V.mul(along, s * 0.35)));
    return pts;
  });
  add({ id: "septal-perforator-origins", name: "Septal perforator branches (origins)", category: "coronary-artery", radius: taper(0.6, 0.35), provenance: "constructed", paths: septals });

  // ── Right coronary artery, from the right aortic sinus along the right AV groove to the crux
  const rca = add({
    id: "right-coronary-artery",
    name: "Right coronary artery",
    category: "coronary-artery",
    radius: taper(1.9, 1.0, 0.9),
    provenance: "hra-path",
    raw: hraPath(source, "VH_M_right_coronary_artery", aorticRoot),
  });
  rca.path = seat(grid, field, rca.raw, rca.radius, sinkArtery, { diveStart: 3, depth: -0.4, diveEnd: DIVE });

  const branchOf = (parent, mesh, id, name, radius, provenance = "hra-path", dive = {}) => {
    const raw = skeleton(source.get(mesh).positions);
    // start at the end nearest the parent; prepend the nearest parent point so the branch emerges from it
    const d0 = Math.min(...parent.path.map((q) => V.dist(q, raw[0])));
    const d1 = Math.min(...parent.path.map((q) => V.dist(q, raw[raw.length - 1])));
    const r = d1 < d0 ? raw.reverse() : raw;
    const attach = parent.path[closestIndex(parent.path, r[0])];
    const v = add({ id, name, category: parent.category, radius, provenance, raw: [attach, ...r] });
    v.path = seat(grid, field, v.raw, radius, parent.category === "cardiac-vein" ? sinkVein : sinkArtery, dive);
    return v;
  };
  branchOf(rca, "VH_M_right_marginal_artery", "right-marginal-artery", "Right (acute) marginal artery", taper(1.0, 0.5), "hra-path", { diveEnd: DIVE });
  branchOf(rca, "VH_M_right_posterior_descending_artery", "posterior-descending-artery", "Posterior descending artery", taper(1.1, 0.5, 0.8), "hra-path", { diveEnd: DIVE });

  // ── Veins (paths oriented in the direction of flow, toward the coronary sinus and the right atrium)
  const csRaw = skeleton(source.get("VH_M_coronary_sinus").positions, 2.0, 3);
  // the coronary sinus opens into the right atrium at its end nearer the RA (lower x)
  const cs = add({
    id: "coronary-sinus",
    name: "Coronary sinus",
    category: "cardiac-vein",
    radius: (t) => RADIUS_SCALE * (2.3 + 1.5 * Math.pow(t, 1.6)),
    provenance: "hra-path",
    raw: csRaw[0][0] < csRaw[csRaw.length - 1][0] ? csRaw.reverse() : csRaw,
  });
  cs.path = seat(grid, field, cs.raw, cs.radius, sinkVein, { diveEnd: 4, depth: -0.8 });
  const csOstium = cs.path[cs.path.length - 1];

  const tributary = (mesh, id, name, radius, provenance = "hra-path") => {
    let raw = skeleton(source.get(mesh).positions);
    const d0 = Math.min(...cs.path.map((q) => V.dist(q, raw[0])));
    const d1 = Math.min(...cs.path.map((q) => V.dist(q, raw[raw.length - 1])));
    if (d0 < d1) raw = raw.reverse(); // end at the sinus
    const attach = cs.path[closestIndex(cs.path, raw[raw.length - 1])];
    const v = add({ id, name, category: "cardiac-vein", radius, provenance, raw: [...raw, attach] });
    v.path = seat(grid, field, v.raw, radius, sinkVein, { diveStart: DIVE });
    return v;
  };
  const gcv = tributary("VH_M_great_cardiac_vein", "great-cardiac-vein", "Great cardiac vein", taper(1.0, 2.4));
  tributary("VH_M_middle_cardiac_vein", "middle-cardiac-vein", "Middle cardiac vein", taper(0.8, 1.9));
  tributary("VH_M_small_cardiac_vein", "small-cardiac-vein", "Small cardiac vein", taper(0.6, 1.1));
  tributary("VH_M_posterior_vein_of_left_ventricle", "posterior-vein-of-left-ventricle", "Posterior vein of the left ventricle", taper(0.8, 1.6));
  tributary("VH_M_oblique_vein_of_left_atrium", "oblique-vein-of-left-atrium", "Oblique vein of the left atrium", taper(0.5, 0.7));

  // Left marginal vein (constructed): up the lateral wall beside the first obtuse marginal, into the great cardiac vein
  const lmvStart = V.add(om[0][om[0].length - 1], [4, 3, 4]);
  const lmvTarget = gcv.path[Math.round(gcv.path.length * 0.75)];
  const lmv = walk(grid, field, lmvStart, lmvTarget, 70, { offset: 0.6, inertia: 0.75 });
  add({ id: "left-marginal-vein", name: "Left marginal vein", category: "cardiac-vein", radius: taper(0.6, 1.2), provenance: "constructed", paths: [seat(grid, field, [...lmv, lmvTarget], taper(0.6, 1.2), sinkVein, { diveStart: DIVE })] });

  // Anterior cardiac veins: the HRA one plus two constructed, over the right ventricle, across the right coronary
  // artery and into the right atrium, which they drain into directly. The HRA path stops on the ventricle, so it is
  // continued (constructed) to the atrium; every path emerges from the myocardium and ends in the atrial wall.
  const acvRaw = skeleton(source.get("VH_M_anterior_cardiac_vein").positions);
  const toAtrium = (path, target) => {
    const end = path[path.length - 1];
    const on = walk(grid, field, end, target, 60, { offset: 0.6, inertia: 0.75 });
    return [...path, ...on.slice(1)];
  };
  const raTargets = [[-44, 10, 26], [-38, 6, 30], [-50, 2, 22]].map((q) => project(grid, field, q, 0));
  const acv0 = seat(grid, field, toAtrium(acvRaw[0][1] > acvRaw[acvRaw.length - 1][1] ? acvRaw.reverse() : acvRaw, raTargets[0]), taper(0.5, 0.8), sinkVein, { diveStart: DIVE, diveEnd: 4 });
  const acvExtra = [[-10, -25, 40], [-30, -20, 34]].map((start, k) => {
    const s = project(grid, field, start, 0.4);
    const up = walk(grid, field, s, V.add(s, [-14, 34, -6]), 30, { offset: 0.5 });
    return seat(grid, field, toAtrium(up, raTargets[k + 1]), taper(0.5, 0.8), sinkVein, { diveStart: DIVE, diveEnd: 4 });
  });
  add({ id: "anterior-cardiac-vein", name: "Anterior cardiac veins", category: "cardiac-vein", radius: taper(0.5, 0.8), provenance: "hra-path+constructed", paths: [acv0, ...acvExtra] });

  for (const v of vessels) {
    v.paths ??= [v.path];
    delete v.raw;
  }
  liftOver(grid, field, vessels.find((v) => v.id === "anterior-cardiac-vein"), vessels.find((v) => v.id === "right-coronary-artery"));
  attachments(vessels);
  return { vessels, csOstium };
}

/** The radius function of a vessel's `pi`-th path. */
export const radiusOf = (v, pi) => v.radiusFns?.[pi] ?? v.radius;

/** Minimum distance from p to any vessel centreline (for the fat that follows the vessels). */
export function nearestVessel(vessels, p) {
  let best = Infinity, hit = null;
  for (const v of vessels) {
    for (const path of v.paths) {
      for (let i = 1; i < path.length; i++) {
        const d = segDist(p, path[i - 1], path[i]);
        if (d < best) [best, hit] = [d, { vessel: v, t: i / (path.length - 1) }];
      }
    }
  }
  return { distance: best, ...hit };
}

/** Where a vein crosses an artery, the vein passes over it (superficially), never through it. */
function liftOver(grid, field, vein, artery) {
  const ar = artery.paths[0];
  vein.paths = vein.paths.map((path, pi) => {
    const rv = radiusOf(vein, pi);
    const lifted = path.map((p, i) => {
      let best = Infinity, bt = 0;
      for (let j = 1; j < ar.length; j++) {
        const d = segDist(p, ar[j - 1], ar[j]);
        if (d < best) [best, bt] = [d, j / (ar.length - 1)];
      }
      const need = artery.radius(bt) + rv(i / (path.length - 1)) + 0.3;
      if (best >= need) return p;
      // raise the centreline along the surface normal so it clears the artery (smoothed below)
      const n = grid.gradient(field, p[0], p[1], p[2]);
      return V.add(p, V.mul(n, need - best));
    });
    return smoothPath(lifted, 6, 0.5);
  });
}

/**
 * Records how the vessels join: a path end that lies on another vessel is attached to it (its radius there is kept
 * for the flared origin), and an artery loses calibre a little after each branch leaves it (Murray's law:
 * r_parent_after^3 = r_parent^3 - r_branch^3).
 */
function attachments(vessels) {
  const all = [];
  vessels.forEach((v) => v.paths.forEach((path, pi) => all.push({ v, pi, path })));
  const nearest = (q, self) => {
    let best = { d: Infinity };
    for (const o of all) {
      if (o === self) continue;
      const pts = o.path;
      for (let j = 1; j < pts.length; j++) {
        const d = segDist(q, pts[j - 1], pts[j]);
        if (d < best.d) best = { d, o, t: j / (pts.length - 1), j };
      }
    }
    return best;
  };
  for (const v of vessels) {
    v.ends = v.paths.map(() => ({ start: null, end: null }));
    v.drops = v.paths.map(() => []);
  }
  for (const e of all) {
    const ends = e.v.ends[e.pi];
    for (const which of ["start", "end"]) {
      const q = which === "start" ? e.path[0] : e.path[e.path.length - 1];
      const hit = nearest(q, e);
      if (hit.d > 1.0) continue;
      const parentR = radiusOf(hit.o.v, hit.o.pi)(hit.t);
      ends[which] = parentR;
      // calibre step on an artery the branch leaves partway along (not where two vessels meet end to end)
      if (e.v.category === "coronary-artery" && hit.o.v.category === "coronary-artery" && hit.t > 0.04 && hit.t < 0.96) {
        const childR = radiusOf(e.v, e.pi)(which === "start" ? 0 : 1);
        const f = Math.cbrt(1 - Math.min(0.5, (childR / parentR) ** 3));
        hit.o.v.drops[hit.o.pi].push({ t: hit.t, f });
      }
    }
  }
}
