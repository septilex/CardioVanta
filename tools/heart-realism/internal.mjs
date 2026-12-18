// Internal anatomy (M3), all constructed: cavities labelled from the derived walls, valve orifices found where two
// cavities meet, then papillary muscles, moderator band, crista terminalis, pectinate muscles, trabeculae, septa,
// fossa ovalis, valves, chordae and coronary ostia built from textbook proportions in that frame.
import { COMPONENTS, log, cached, H, smoothstep } from "./stages.mjs";
import { edt, floodExterior, smin } from "./lib/field.mjs";
import { V, tube, resample, smoothPath } from "./lib/paths.mjs";
import { worley, fbm } from "./lib/noise.mjs";
import { vertexNormals } from "./lib/mesh.mjs";
import { CONSTRUCTED } from "./structures.mjs";

/** Published descriptions the constructed interior follows (recorded per structure in its provenance). */
export const REFS = {
  grays: "Standring S (ed.). Gray's Anatomy: The Anatomical Basis of Clinical Practice, 42nd ed. Elsevier, 2020 (heart chapter)",
  hoMitral: "Ho SY. Anatomy of the mitral valve. Heart 2002;88(Suppl 4):iv5-iv10",
  lam: "Lam JHC, Ranganathan N, Wigle ED, Silver MD. Morphology of the human mitral valve. I. Chordae tendineae: a new classification. Circulation 1970;41:449-458",
  silver: "Silver MD, Lam JHC, Ranganathan N, Wigle ED. Morphology of the human tricuspid valve. Circulation 1971;43:333-348",
  hoRV: "Ho SY, Nihoyannopoulos P. Anatomy, echocardiography, and normal right ventricular dimensions. Heart 2006;92(Suppl 1):i2-i13",
  hoRoot: "Ho SY. Structure and anatomy of the aortic root. Eur J Echocardiogr 2009;10(1):i3-i10",
};

/** A ball this big (mm) cannot pass through the vessels' lumens, so it cannot reach the cavities from outside. */
const BALL_MM = 10;
/** Free space further than this (mm, through free space) from the exterior is a cavity or a lumen, not a groove. */
export const GEO_MM = 14;

const idOf = (id) => COMPONENTS.findIndex((c) => c.id === id);

/**
 * Labels every cavity voxel (inside the filled heart, outside the wall) with the wall component nearest to it, by a
 * multi-source breadth-first wave from the walls. Returns a Uint8Array (255 = not cavity).
 */
export function cavityLabels(grid, wall) {
  const key = { COMPONENTS, BALL_MM, GEO_MM, H, n: grid.n, v: 3 };
  const depth = cached("cavity-depth", key, grid.size, Float32Array, () => {
    const { nx, ny, size } = grid;
    const solid = new Uint8Array(size);
    for (let i = 0; i < size; i++) solid[i] = wall.field[i] < 0 ? 1 : 0;
    const dWall = edt(grid, solid);
    // Ball centres that fit, flooded from the grid's border; the exterior is everything those balls cover.
    const blocked = new Uint8Array(size);
    for (let i = 0; i < size; i++) blocked[i] = dWall[i] > BALL_MM ? 0 : 1;
    const reach = floodExterior(grid, blocked);
    const dReach = edt(grid, reach);
    // Then the distance (mm, 6-neighbour steps) from that exterior through free space: grooves and crevices are a few
    // mm deep; the cavities are reached only the long way round, through a vessel's lumen (or not at all).
    const out = new Float32Array(size).fill(1e4);
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < size; i++) if (dReach[i] <= BALL_MM && !solid[i]) {
      out[i] = 0;
      queue[tail++] = i;
    }
    while (head < tail) {
      const i = queue[head++];
      const d = out[i] + grid.h;
      for (const j of [i + 1, i - 1, i + nx, i - nx, i + nx * ny, i - nx * ny]) {
        if (j < 0 || j >= size || solid[j] || out[j] <= d) continue;
        out[j] = d;
        queue[tail++] = j;
      }
    }
    return out;
  });
  const labels = cached("cavity-label", key, grid.size, Uint8Array, () => {
    const { nx, ny, nz, size } = grid;
    const lab = new Uint8Array(size).fill(255);
    const cavity = new Uint8Array(size);
    for (let i = 0; i < size; i++) cavity[i] = depth[i] > GEO_MM && wall.field[i] >= 0 ? 1 : 0;
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    const sx = 1;
    const sy = nx;
    const sz = nx * ny;
    for (let i = 0; i < size; i++) {
      if (wall.field[i] >= 0 || wall.label[i] === 255) continue;
      const x = i % nx;
      const y = ((i - x) / nx) % ny;
      const z = (i - x - y * nx) / sz;
      if (x < 1 || y < 1 || z < 1 || x > nx - 2 || y > ny - 2 || z > nz - 2) continue;
      if (cavity[i + sx] || cavity[i - sx] || cavity[i + sy] || cavity[i - sy] || cavity[i + sz] || cavity[i - sz]) {
        lab[i] = wall.label[i];
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const i = queue[head++];
      const l = lab[i];
      for (const d of [sx, -sx, sy, -sy, sz, -sz]) {
        const j = i + d;
        if (j < 0 || j >= size || !cavity[j] || lab[j] !== 255) continue;
        lab[j] = l;
        queue[tail++] = j;
      }
    }
    for (let i = 0; i < size; i++) if (!cavity[i]) lab[i] = 255;
    log(`cavities labelled (${tail} voxels)`);
    return lab;
  });
  return { labels, depth };
}

/** Symmetric 3x3 eigen-decomposition (Jacobi). Returns { values, vectors } sorted by value, descending. */
export function eigen3(m) {
  const a = [m[0].slice(), m[1].slice(), m[2].slice()];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] ** 2;
    if (off < 1e-18) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-20) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  return { values: order.map((i) => a[i][i]), vectors: order.map((i) => [v[0][i], v[1][i], v[2][i]]) };
}

/** Plane fit of a point set: centroid, normal (least variance), in-plane axes and the radii of an equivalent ellipse. */
export function fitDisc(points) {
  const n = points.length;
  const c = [0, 0, 0];
  for (const p of points) for (let k = 0; k < 3; k++) c[k] += p[k] / n;
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of points) for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) m[r][s] += ((p[r] - c[r]) * (p[s] - c[s])) / n;
  const { values, vectors } = eigen3(m);
  return { centre: c, major: vectors[0], minor: vectors[1], normal: vectors[2], radii: [2 * Math.sqrt(values[0]), 2 * Math.sqrt(values[1])], n };
}

/** Where cavity `a` meets cavity (or lumen) `b`: the voxels of a that touch b, fitted as a disc. */
export function orifice(grid, { labels: cav, depth }, a, b, minDepth = 5) {
  const ia = idOf(a);
  const ib = idOf(b);
  const { nx, ny, size } = grid;
  const pts = [];
  for (let i = 0; i < size; i++) {
    if (cav[i] !== ia || depth[i] < minDepth) continue;
    if (cav[i + 1] === ib || cav[i - 1] === ib || cav[i + nx] === ib || cav[i - nx] === ib || cav[i + nx * ny] === ib || cav[i - nx * ny] === ib) {
      const x = i % nx;
      const y = ((i - x) / nx) % ny;
      const z = (i - x - y * nx) / (nx * ny);
      pts.push(grid.pos(x, y, z));
    }
  }
  return pts.length ? fitDisc(pts) : null;
}

// ───────────────────────────────────────────── geometry helpers (mm)

/** Signed distance to a cone with rounded ends from a (radius r1) to b (radius r2) (after Inigo Quilez). */
function sdRoundCone(p, a, b, r1, r2) {
  const ba = V.sub(b, a);
  const l2 = V.dot(ba, ba);
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pa = V.sub(p, a);
  const y = V.dot(pa, ba);
  const z = y - l2;
  const xv = V.sub(V.mul(pa, l2), V.mul(ba, y));
  const x2 = V.dot(xv, xv);
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

/** A tapered tube along a polyline, as round cones: [{a, b, r1, r2}]. */
function polyCones(path, radii) {
  const out = [];
  for (let i = 1; i < path.length; i++) out.push({ a: path[i - 1], b: path[i], r1: radii[i - 1], r2: radii[i] });
  return out;
}

/** Smoothly unions round cones into the wall field; voxels the cones claim take `labelId`. */
function stamp(grid, field, label, cones, labelId, k = 1.5) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const c of cones) {
    const r = Math.max(c.r1, c.r2) + k + 1;
    for (let d = 0; d < 3; d++) {
      lo[d] = Math.min(lo[d], c.a[d] - r, c.b[d] - r);
      hi[d] = Math.max(hi[d], c.a[d] + r, c.b[d] + r);
    }
  }
  const i0 = lo.map((v, d) => Math.max(0, Math.floor((v - grid.origin[d]) / grid.h)));
  const i1 = hi.map((v, d) => Math.min(grid.n[d] - 1, Math.ceil((v - grid.origin[d]) / grid.h)));
  for (let z = i0[2]; z <= i1[2]; z++)
    for (let y = i0[1]; y <= i1[1]; y++)
      for (let x = i0[0]; x <= i1[0]; x++) {
        const i = grid.idx(x, y, z);
        const p = grid.pos(x, y, z);
        let d = Infinity;
        for (const c of cones) d = Math.min(d, sdRoundCone(p, c.a, c.b, c.r1, c.r2));
        if (d > field[i] + k) continue;
        if (d < field[i] && d < 0.25) label[i] = labelId;
        field[i] = smin(field[i], d, k);
      }
}

/** Removes material inside `sdf` (negative inside) within a box around `centre`. */
function carve(grid, field, centre, reach, sdf) {
  const i0 = centre.map((v, d) => Math.max(0, Math.floor((v - reach - grid.origin[d]) / grid.h)));
  const i1 = centre.map((v, d) => Math.min(grid.n[d] - 1, Math.ceil((v + reach - grid.origin[d]) / grid.h)));
  for (let z = i0[2]; z <= i1[2]; z++)
    for (let y = i0[1]; y <= i1[1]; y++)
      for (let x = i0[0]; x <= i1[0]; x++) {
        const i = grid.idx(x, y, z);
        const d = sdf(grid.pos(x, y, z));
        if (-d > field[i]) field[i] = -d;
      }
}

/** First point from p along dir where the wall begins (field < 0), or null. */
function toWall(grid, field, p, dir, maxMm = 60, step = 0.25) {
  for (let s = 0; s <= maxMm; s += step) {
    const q = V.add(p, V.mul(dir, s));
    if (grid.sample(field, q[0], q[1], q[2], 1) < 0) return q;
  }
  return null;
}

/** Component of v perpendicular to unit u, normalised. */
const perp = (v, u) => V.norm(V.sub(v, V.mul(u, V.dot(v, u))));

/** Two unit vectors spanning the plane with normal n, e1 as close to `hint` as possible. */
function basis(n, hint = [0, 0, 1]) {
  const e1 = Math.abs(V.dot(hint, n)) > 0.95 ? perp([1, 0, 0], n) : perp(hint, n);
  return [e1, V.cross(n, e1)];
}

/** Angle of direction d in the plane (e1, e2). */
const angleIn = (d, e1, e2) => Math.atan2(V.dot(d, e2), V.dot(d, e1));

/**
 * The lumen's outline in a plane: from `centre`, rays in the plane to the wall at `count` angles, clamped to a band
 * around the median (so a gap in the wall does not run away) and smoothed round the circle. Returns radii (mm).
 */
function outline(grid, field, centre, e1, e2, count = 96, maxR = 40) {
  const r = [];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    const d = V.add(V.mul(e1, Math.cos(a)), V.mul(e2, Math.sin(a)));
    const w = toWall(grid, field, centre, d, maxR, 0.25);
    r.push(w ? V.dist(w, centre) : maxR);
  }
  const med = [...r].sort((a, b) => a - b)[count >> 1];
  let s = r.map((v) => Math.min(med * 1.3, Math.max(med * 0.6, v)));
  for (let it = 0; it < 6; it++) s = s.map((_, k) => (s[(k + count - 1) % count] + 2 * s[k] + s[(k + 1) % count]) / 4);
  return s;
}

/** Radius of an outline at angle a (linear between samples). */
function radiusAt(radii, a) {
  const n = radii.length;
  const f = (((a / (Math.PI * 2)) % 1) + 1) % 1 * n;
  const k = Math.floor(f);
  const t = f - k;
  return radii[k % n] * (1 - t) + radii[(k + 1) % n] * t;
}

/** Re-centres an orifice on its own outline (the cavities' meeting voxels are not centred in the lumen). */
function centreOnOutline(grid, field, c, n) {
  let centre = c;
  for (let it = 0; it < 3; it++) {
    const [e1, e2] = basis(n);
    const radii = outline(grid, field, centre, e1, e2, 48);
    const sum = [0, 0, 0];
    radii.forEach((r, k) => {
      const a = (k / radii.length) * Math.PI * 2;
      const q = V.add(centre, V.add(V.mul(e1, r * Math.cos(a)), V.mul(e2, r * Math.sin(a))));
      for (let d = 0; d < 3; d++) sum[d] += q[d] / radii.length;
    });
    centre = sum;
  }
  return centre;
}

/**
 * A sheet mesh S(t, r) for t, r in [0, 1]: positions, normals, index (two-sided in the viewer). With `open` (the same
 * leaflet in its open position) it also returns `delta`, the morph target from closed to open.
 */
function sheet(surf, nt = 28, nr = 12, open = null) {
  const positions = [];
  const delta = [];
  for (let j = 0; j <= nr; j++)
    for (let i = 0; i <= nt; i++) {
      const p = surf(i / nt, j / nr);
      positions.push(...p);
      if (open) delta.push(...V.sub(open(i / nt, j / nr), p));
    }
  const index = [];
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nt; i++) {
      const a = j * (nt + 1) + i;
      const b = a + 1;
      const c = a + nt + 1;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  const pos = new Float32Array(positions);
  const idx = new Uint32Array(index);
  return { positions: pos, index: idx, normals: vertexNormals(pos, idx), ...(open ? { delta: new Float32Array(delta) } : {}) };
}

/** Leaflet thickness (mm) at (t, r): about 1 mm at the hinge, thinner in the clear zone, thicker at the free edge. */
const leafletThickness = (t, r) => (0.55 + 0.35 * (1 - r) ** 2 + 0.55 * smoothstep(0.72, 1, r)) * (0.55 + 0.45 * Math.sin(Math.PI * t));

/**
 * A leaflet with thickness: the sheet S(t, r) offset half its thickness to either side along its normal, with the rim
 * closed, so it is one closed, outward-wound surface (it can be capped in a section). `edge` holds r per vertex (0 at
 * the hinge, 1 at the free edge). With `open`, `delta` morphs it to the open position (each side offset along the open
 * surface's own normal).
 */
function slab(surf, nt = 28, nr = 12, open = null) {
  const mid = sheet(surf, nt, nr, open);
  const n = (nt + 1) * (nr + 1);
  const openMid = open ? mid.positions.map((v, k) => v + mid.delta[k]) : null;
  const openNormals = openMid ? vertexNormals(openMid, mid.index) : null;
  const positions = new Float32Array(6 * n);
  const delta = open ? new Float32Array(6 * n) : null;
  const edge = new Float32Array(2 * n);
  for (let j = 0; j <= nr; j++)
    for (let i = 0; i <= nt; i++) {
      const v = j * (nt + 1) + i;
      const half = leafletThickness(i / nt, j / nr) / 2;
      for (const [layer, sign] of [[0, 1], [1, -1]]) {
        const o = 3 * (v + layer * n);
        for (let c = 0; c < 3; c++) {
          positions[o + c] = mid.positions[3 * v + c] + sign * half * mid.normals[3 * v + c];
          if (delta) delta[o + c] = openMid[3 * v + c] + sign * half * openNormals[3 * v + c] - positions[o + c];
        }
        edge[v + layer * n] = j / nr;
      }
    }
  const index = [];
  for (let k = 0; k < mid.index.length; k += 3) {
    const [a, b, c] = [mid.index[k], mid.index[k + 1], mid.index[k + 2]];
    index.push(a, b, c, a + n, c + n, b + n);
  }
  // The rim, walked once round (r = 0 row, t = 1 column, r = 1 row back, t = 0 column back): a strip from one side to
  // the other, wound so it faces outward (away from the leaflet's interior).
  const loop = [];
  for (let i = 0; i < nt; i++) loop.push(i);
  for (let j = 0; j < nr; j++) loop.push(j * (nt + 1) + nt);
  for (let i = nt; i > 0; i--) loop.push(nr * (nt + 1) + i);
  for (let j = nr; j > 0; j--) loop.push(j * (nt + 1));
  // a rim vertex's neighbour one step into the sheet (outward is away from it)
  const inner = (v) => {
    const i = v % (nt + 1);
    const j = (v - i) / (nt + 1);
    const ii = i === 0 ? 1 : i === nt ? nt - 1 : i;
    const jj = j === 0 ? 1 : j === nr ? nr - 1 : j;
    return jj * (nt + 1) + ii;
  };
  const midAt = (v) => [mid.positions[3 * v], mid.positions[3 * v + 1], mid.positions[3 * v + 2]];
  for (let k = 0; k < loop.length; k++) {
    const a = loop[k];
    const b = loop[(k + 1) % loop.length];
    const p = (v) => [positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]];
    const face = V.cross(V.sub(p(a + n), p(a)), V.sub(p(b), p(a)));
    const out = V.sub(V.add(midAt(a), midAt(b)), V.add(midAt(inner(a)), midAt(inner(b))));
    if (V.dot(face, out) >= 0) index.push(a, a + n, b, b, a + n, b + n);
    else index.push(a, b, a + n, b, b + n, a + n);
  }
  const idx = new Uint32Array(index);
  return { positions, index: idx, normals: vertexNormals(positions, idx), edge, ...(delta ? { delta } : {}) };
}

/** Point along a polyline (array of points) at fraction t of its length. */
function along(points, t) {
  const L = [0];
  for (let i = 1; i < points.length; i++) L.push(L[i - 1] + V.dist(points[i - 1], points[i]));
  const target = Math.min(1, Math.max(0, t)) * L[L.length - 1];
  for (let i = 1; i < points.length; i++) {
    if (L[i] >= target) {
      const u = (target - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1]);
      return V.lerp(points[i - 1], points[i], u);
    }
  }
  return points[points.length - 1];
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ───────────────────────────────────────────── structures

/** Wall labels added by the internal anatomy (index COMPONENTS.length + k). All constructed. */
export const INTERNAL = [
  { refs: [REFS.grays, REFS.hoRV], id: "interventricular-septum", name: "Interventricular septum", tissue: "ventricle", basis: "The part of the derived ventricular walls lying between the two ventricular cavities (measured on the model)" },
  { refs: [REFS.grays], id: "interatrial-septum", name: "Interatrial septum", tissue: "atrium", basis: "The part of the derived atrial walls lying between the two atrial cavities (measured on the model)" },
  { refs: [REFS.grays], id: "fossa-ovalis", name: "Fossa ovalis", tissue: "endocardium", basis: "Oval depression with a raised rim (limbus) on the right-atrial face of the septum; size and position from textbook descriptions" },
  { refs: [REFS.hoMitral, REFS.lam], id: "papillary-muscles-left", name: "Papillary muscles (left ventricle)", tissue: "papillary", basis: "Anterolateral and posteromedial muscles placed at textbook positions in the ventricle's short-axis frame, pointing to the mitral commissures" },
  { refs: [REFS.silver, REFS.hoRV], id: "papillary-muscles-right", name: "Papillary muscles (right ventricle)", tissue: "papillary", basis: "Anterior, posterior and septal muscles placed from textbook descriptions, pointing to the tricuspid commissures" },
  { refs: [REFS.hoRV, REFS.grays], id: "septomarginal-trabecula", name: "Moderator band (septomarginal trabecula)", tissue: "papillary", basis: "Muscular band from the septum to the base of the anterior papillary muscle, from textbook descriptions" },
  { refs: [REFS.grays], id: "crista-terminalis", name: "Crista terminalis", tissue: "papillary", basis: "Muscular ridge on the right atrium's inner wall between the caval openings, from textbook descriptions" },
  { refs: [REFS.grays], id: "pectinate-muscles", name: "Pectinate muscles", tissue: "papillary", basis: "Parallel procedural ridges on the inner wall of the right atrium (in front of the crista terminalis) and the left auricle" },
  { refs: [REFS.grays, REFS.hoRV], id: "trabeculae-carneae", name: "Trabeculae carneae", tissue: "papillary", basis: "Procedural network of muscular ridges on the inner walls of both ventricles, densest toward the apex" },
];
export const INTERNAL_BASE = COMPONENTS.length;
const L = Object.fromEntries(INTERNAL.map((s, k) => [s.id, INTERNAL_BASE + k]));

export function internalStructure(label) {
  const s = INTERNAL[label - INTERNAL_BASE];
  return { id: s.id, name: s.name, category: "internal", source: "constructed", liftMm: 0, sourceLabels: [], tissue: s.tissue, provenance: CONSTRUCTED(s.basis, s.refs) };
}

const VALVES = {
  "mitral-valve": { refs: [REFS.hoMitral, REFS.lam], name: "Mitral valve", basis: "Anterior and posterior leaflets (about 1 mm thick, thicker at the free edge), built on the measured left atrioventricular opening; they open into the ventricle in diastole; proportions from the references" },
  "tricuspid-valve": { refs: [REFS.silver, REFS.hoRV], name: "Tricuspid valve", basis: "Anterior, posterior and septal leaflets (about 1 mm thick), built on the measured right atrioventricular opening; they open into the ventricle in diastole; proportions from the references" },
  "aortic-valve": { refs: [REFS.hoRoot, REFS.grays], name: "Aortic valve", basis: "Right, left and non-coronary cusps hanging in the sinuses of the derived aortic root; the coronary ostia sit in the right and left sinuses; the cusps open against the sinus walls in systole" },
  "pulmonary-valve": { refs: [REFS.grays], name: "Pulmonary valve", basis: "Three cusps hanging in the sinuses at the measured opening of the pulmonary trunk; they open against the wall in systole; proportions from the reference" },
};

// ───────────────────────────────────────────── the frame of the heart's interior

function centroids(grid, cav) {
  const sums = new Map();
  const { nx, ny, size } = grid;
  for (let i = 0; i < size; i++) {
    const l = cav.labels[i];
    if (l === 255 || cav.depth[i] < 3) continue;
    const x = i % nx;
    const y = ((i - x) / nx) % ny;
    const z = (i - x - y * nx) / (nx * ny);
    const p = grid.pos(x, y, z);
    const s = sums.get(l) ?? sums.set(l, [0, 0, 0, 0]).get(l);
    s[0] += p[0];
    s[1] += p[1];
    s[2] += p[2];
    s[3]++;
  }
  const out = {};
  for (const [l, s] of sums) out[COMPONENTS[l].id] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
  return out;
}

/** The cavity voxel of `id` maximising score(p) (depth >= minDepth). */
function extremeVoxel(grid, cav, id, score, minDepth = 2) {
  const want = idOf(id);
  const { nx, ny, size } = grid;
  let best = null;
  let bestScore = -Infinity;
  for (let i = 0; i < size; i++) {
    if (cav.labels[i] !== want || cav.depth[i] < minDepth) continue;
    const x = i % nx;
    const y = ((i - x) / nx) % ny;
    const z = (i - x - y * nx) / (nx * ny);
    const p = grid.pos(x, y, z);
    const s = score(p);
    if (s > bestScore) {
      bestScore = s;
      best = p;
    }
  }
  return best;
}

/** An orifice with its normal pointing toward `toward` (a cavity centroid). */
function orientedOrifice(grid, field, cav, a, b, toward) {
  const o = orifice(grid, cav, a, b);
  let n = o.normal;
  if (V.dot(V.sub(toward, o.centre), n) < 0) n = V.mul(n, -1);
  return { centre: centreOnOutline(grid, field, o.centre, n), normal: n, raw: o };
}

/** A papillary muscle from the wall toward `target`, with two heads. */
function papillary(grid, field, { apex, top, frac, dir, target, r1, r2, lenFrac, spread = 3.4, seed = 1 }) {
  const u = V.norm(V.sub(top, apex));
  const q = V.add(apex, V.mul(V.sub(top, apex), frac));
  const w = toWall(grid, field, q, dir, 45);
  if (!w) return null;
  const toTarget = V.norm(V.sub(target, w));
  const base = V.add(w, V.mul(dir, 1.5));
  const tip = V.add(w, V.mul(toTarget, lenFrac * V.dist(target, w)));
  const side = V.norm(V.cross(toTarget, u));
  const r = rng(seed);
  const heads = [-1, 1].map((sgn) => V.add(V.add(tip, V.mul(toTarget, 3 + r() * 1.5)), V.mul(side, sgn * spread)));
  const cones = [{ a: base, b: tip, r1, r2 }, ...heads.map((h) => ({ a: tip, b: h, r1: r2 * 0.85, r2: r2 * 0.55 }))];
  return { cones, heads, wall: w, tip };
}

/** Outline radii at several heights along n (for the semilunar valves, whose sinuses widen above the base). */
function outlines(grid, field, c, n, e1, e2, heights) {
  return heights.map((h) => ({ h, radii: outline(grid, field, V.add(c, V.mul(n, h)), e1, e2, 96, 30) }));
}
function radiusAtHeight(levels, a, h) {
  let k = 0;
  while (k < levels.length - 2 && levels[k + 1].h < h) k++;
  const lo = levels[k];
  const hi = levels[k + 1];
  const t = Math.min(1, Math.max(0, (h - lo.h) / (hi.h - lo.h)));
  return radiusAt(lo.radii, a) * (1 - t) + radiusAt(hi.radii, a) * t;
}

const dirAt = (e1, e2, a) => V.add(V.mul(e1, Math.cos(a)), V.mul(e2, Math.sin(a)));
const DEG = Math.PI / 180;

/**
 * Valve leaflets in the closed position. An atrioventricular valve: leaflets from the annulus (outline of the measured
 * opening) to free edges that meet along the line of coaptation, a few mm into the ventricle, billowing slightly toward
 * the atrium. A semilunar valve: three cusps hanging from a U-shaped attachment that rises to the commissures, their
 * free edges meeting in the centre (a three-pointed closure line).
 */
function avLeaflets(grid, field, { centre: c, normal: n }, { e1hint, arcs, coapt, depth, billow = 1.6, curved = false }) {
  const [e1, e2] = basis(n, e1hint);
  const radii = outline(grid, field, c, e1, e2);
  const rMean = radii.reduce((s, v) => s + v, 0) / radii.length;
  const ann = (a) => V.add(c, V.mul(dirAt(e1, e2, a), radiusAt(radii, a) * 0.97));
  const K = (a) => V.add(V.lerp(c, ann(a), 0.9), V.mul(n, depth * 0.35));
  const C = V.add(V.add(c, V.mul(e1, coapt * rMean)), V.mul(n, depth));
  const bezier = (P0, P2) => {
    const ctrl = V.sub(V.mul(C, 2), V.mul(V.add(P0, P2), 0.5));
    return Array.from({ length: 17 }, (_, i) => {
      const t = i / 16;
      return V.add(V.add(V.mul(P0, (1 - t) ** 2), V.mul(ctrl, 2 * t * (1 - t))), V.mul(P2, t * t));
    });
  };
  const leaflets = arcs.map(([a0, a1]) => {
    const edge = curved ? bezier(K(a0), K(a1)) : [K(a0), C, K(a1)];
    const surf = (t, r) => {
      const a = a0 + (a1 - a0) * t;
      const p = V.lerp(ann(a), along(edge, t), Math.pow(r, 0.9));
      return V.sub(p, V.mul(n, billow * Math.sin(Math.PI * t) * Math.sin(Math.PI * r)));
    };
    // Open (filling): each leaflet swings about its annulus into the ventricle and hangs nearly along the inflow axis,
    // tilted a little toward the centre, so the orifice opens wide; adjacent leaflets still meet at the commissures.
    const open = (t, r) => {
      const a = a0 + (a1 - a0) * t;
      const A = ann(a);
      const len = V.dist(A, along(edge, t));
      const radial = V.norm(V.sub(A, c));
      const dir = V.norm(V.add(V.mul(n, Math.cos(16 * DEG)), V.mul(radial, -Math.sin(16 * DEG))));
      const p = V.add(A, V.mul(dir, len * Math.pow(r, 0.9)));
      return V.add(p, V.mul(radial, 1.2 * Math.sin(Math.PI * t) * Math.sin(Math.PI * r)));
    };
    return { surf, open, a0, a1 };
  });
  return { e1, e2, radii, rMean, ann, leaflets, centre: c, normal: n };
}

function semilunarCusps(grid, field, { centre: c, normal: n }, { e1hint, commissures, height, closeAt = 0.62, belly = 2.4 }) {
  const [e1, e2] = basis(n, e1hint);
  const levels = outlines(grid, field, c, n, e1, e2, [0, height / 3, (2 * height) / 3, height]);
  const at = (a, h) => V.add(V.add(c, V.mul(n, h)), V.mul(dirAt(e1, e2, a), radiusAtHeight(levels, a, h) * 0.96));
  const C = V.add(c, V.mul(n, height * closeAt));
  const comm = [...commissures].sort((a, b) => a - b);
  const leaflets = comm.map((a0, j) => {
    const a1 = j + 1 < comm.length ? comm[j + 1] : comm[0] + Math.PI * 2;
    const hOf = (t) => height * (1 - Math.pow(Math.sin(Math.PI * t), 0.6));
    const Ka = V.lerp(at(a0, height), c, 0.06);
    const Kb = V.lerp(at(a1, height), c, 0.06);
    const surf = (t, r) => {
      const a = a0 + (a1 - a0) * t;
      const p = V.lerp(at(a, hOf(t)), along([Ka, C, Kb], t), r);
      return V.sub(p, V.mul(n, belly * Math.sin(Math.PI * t) * Math.pow(Math.sin(Math.PI * r), 0.8)));
    };
    // Open (ejection): the cusp is pushed back against its sinus, its free edge running high along the wall.
    const top = V.add(c, V.mul(n, height * 0.98));
    const open = (t, r) => {
      const a = a0 + (a1 - a0) * t;
      const edge = V.lerp(at(a, height * 0.98), top, 0.1 + 0.08 * Math.sin(Math.PI * t));
      return V.lerp(at(a, hOf(t)), edge, r);
    };
    return { surf, open, a0, a1 };
  });
  return { e1, e2, leaflets, centre: c, normal: n, levels };
}

/**
 * Chordae tendineae: from each papillary head a short trunk that divides into thin branches, fanning out to insertions
 * on the leaflets' free edges and rough zones (Lam et al. 1970). Calibres taper from about 1 mm at the trunk to 0.4 mm
 * at the leaflet. Each branch carries a morph to the open valve: its leaflet end follows the leaflet, the trunk stays.
 */
function chordae(leaflets, heads, seed, down) {
  const r = rng(seed);
  const byHead = heads.map(() => []);
  for (const leaf of leaflets) {
    const count = Math.max(4, Math.round(((leaf.a1 - leaf.a0) / DEG) / 11));
    for (let k = 1; k < count; k++) {
      for (const rr of k % 2 ? [1, 0.78] : [1]) {
        const t = k / count + (r() - 0.5) * 0.03;
        const p = V.add(leaf.surf(t, rr), V.mul(down, 0.6));
        const pOpen = V.add(leaf.open(t, rr), V.mul(down, 0.6));
        let best = -1;
        let bd = Infinity;
        heads.forEach((h, hi) => {
          const d = V.dist(p, h);
          if (d < bd) {
            bd = d;
            best = hi;
          }
        });
        if (best >= 0 && bd <= 45) byHead[best].push({ p, pOpen });
      }
    }
  }
  const parts = [];
  const still = (mesh) => ((mesh.delta = new Float32Array(mesh.positions.length)), mesh);
  heads.forEach((head, hi) => {
    const ends = byHead[hi];
    // up to four branches per trunk, neighbours along the leaflet edge together
    for (let c = 0; c < ends.length; c += 4) {
      const chunk = ends.slice(c, c + 4);
      const centre = V.mul(chunk.reduce((s, e) => V.add(s, e.p), [0, 0, 0]), 1 / chunk.length);
      const start = V.add(head, [(r() - 0.5) * 1.6, (r() - 0.5) * 1.6, (r() - 0.5) * 1.6]);
      const fork = V.lerp(start, centre, 0.3 + r() * 0.1);
      const trunk = resample([start, V.lerp(start, fork, 0.5), fork], 1);
      parts.push(still(tube(trunk, trunk.map((_, i) => 0.55 - 0.13 * (i / Math.max(1, trunk.length - 1))), { segments: 7 })));
      for (const { p, pOpen } of chunk) {
        const sag = V.mul(V.norm(V.sub(centre, fork)), -0.6 * r());
        const path = resample([fork, V.add(V.lerp(fork, p, 0.5), sag), p], 1);
        const radii = path.map((_, i) => 0.38 - 0.18 * (i / Math.max(1, path.length - 1)));
        const mesh = tube(path, radii, { segments: 6 });
        const move = V.sub(pOpen, p);
        const axis = V.sub(p, fork);
        const len2 = V.dot(axis, axis) || 1;
        mesh.delta = new Float32Array(mesh.positions.length);
        for (let v = 0; v < mesh.positions.length; v += 3) {
          const q = [mesh.positions[v], mesh.positions[v + 1], mesh.positions[v + 2]];
          const u = Math.min(1, Math.max(0, V.dot(V.sub(q, fork), axis) / len2));
          for (let k = 0; k < 3; k++) mesh.delta[v + k] = move[k] * u * u;
        }
        parts.push(mesh);
      }
    }
  });
  return parts;
}

/**
 * Everything about the interior that is not voxel work: landmarks, valves, papillary muscles (as cones), chordae.
 */
export function interiorFrame(grid, field, cav, vessels, lvApex) {
  const cen = centroids(grid, cav);
  const mitral = orientedOrifice(grid, field, cav, "left-atrium", "left-ventricle", cen["left-ventricle"]);
  const tricuspid = orientedOrifice(grid, field, cav, "right-atrium", "right-ventricle", cen["right-ventricle"]);
  const stj = orifice(grid, cav, "aortic-root", "ascending-aorta").centre;
  const aoBase = orifice(grid, cav, "left-ventricle", "aortic-root");
  const aoN = V.norm(V.sub(stj, aoBase.centre));
  const aortic = { centre: centreOnOutline(grid, field, aoBase.centre, aoN), normal: aoN };
  const pulBase = orifice(grid, cav, "right-ventricle", "pulmonary-trunk");
  const pulN = V.norm(V.sub(cen["pulmonary-trunk"], pulBase.centre));
  const pulmonary = { centre: centreOnOutline(grid, field, pulBase.centre, pulN), normal: pulN };
  const svc = orifice(grid, cav, "right-atrium", "superior-vena-cava").centre;
  const ivc = orifice(grid, cav, "right-atrium", "inferior-vena-cava").centre;
  const ias = orientedOrifice(grid, field, cav, "right-atrium", "left-atrium", cen["left-atrium"]);

  // Mitral: the anterior leaflet faces the aortic valve (aorto-mitral continuity) and spans about a third of the ring.
  const mv = avLeaflets(grid, field, mitral, {
    e1hint: V.sub(aortic.centre, mitral.centre),
    arcs: [
      [-62 * DEG, 62 * DEG],
      [62 * DEG, 298 * DEG],
    ],
    coapt: -0.28,
    depth: 6,
    curved: true,
  });
  // Tricuspid: septal leaflet toward the septum; anterior leaflet the largest, on the anterior side.
  const toSeptum = V.sub(cen["left-ventricle"], tricuspid.centre);
  const [te1, te2] = basis(tricuspid.normal, toSeptum);
  const anteriorSign = V.dot(dirAt(te1, te2, 127 * DEG), [0, 0, 1]) > V.dot(dirAt(te1, te2, -127 * DEG), [0, 0, 1]) ? 1 : -1;
  const tArcs = anteriorSign > 0
    ? [[-57 * DEG, 57 * DEG], [57 * DEG, 197 * DEG], [197 * DEG, 303 * DEG]]
    : [[-57 * DEG, 57 * DEG], [163 * DEG, 303 * DEG], [57 * DEG, 163 * DEG]];
  const tv = avLeaflets(grid, field, tricuspid, { e1hint: toSeptum, arcs: tArcs, coapt: 0.12, depth: 5.5 });
  const [tvSeptal, tvAnterior, tvPosterior] = tv.leaflets;

  // Aortic: the cusps named for the coronary arteries that leave their sinuses.
  const start = (id) => vessels.find((v) => v.id === id).paths[0][0];
  const [ae1, ae2] = basis(aortic.normal, V.sub(start("left-coronary-artery"), aortic.centre));
  const aL = angleIn(V.sub(start("left-coronary-artery"), aortic.centre), ae1, ae2);
  const aR = angleIn(V.sub(start("right-coronary-artery"), aortic.centre), ae1, ae2);
  let mid = Math.atan2(Math.sin(aL) + Math.sin(aR), Math.cos(aL) + Math.cos(aR));
  const av = semilunarCusps(grid, field, aortic, { e1hint: ae1, commissures: [mid, mid + 120 * DEG, mid + 240 * DEG], height: 14 });
  // Pulmonary: one commissure faces the aorta.
  const [pe1, pe2] = basis(pulmonary.normal, V.sub(aortic.centre, pulmonary.centre));
  mid = angleIn(V.sub(aortic.centre, pulmonary.centre), pe1, pe2);
  const pv = semilunarCusps(grid, field, pulmonary, { e1hint: pe1, commissures: [mid, mid + 120 * DEG, mid + 240 * DEG], height: 12 });

  // Left ventricle frame: cavity apex to mitral centre; septum toward the right ventricle; anterior from +Z.
  const lvTop = mitral.centre;
  const lvA = extremeVoxel(grid, cav, "left-ventricle", (p) => -V.dist(p, lvApex));
  const u = V.norm(V.sub(lvTop, lvA));
  const s = perp(V.sub(cen["right-ventricle"], cen["left-ventricle"]), u);
  const a = perp(V.sub([0, 0, 1], V.mul(s, V.dot([0, 0, 1], s))), u);
  const clock = (h) => V.norm(V.add(V.mul(a, Math.cos(h * 30 * DEG)), V.mul(s, -Math.sin(h * 30 * DEG))));
  const comms = [mv.leaflets[0].a0, mv.leaflets[0].a1].map((ang) => V.add(mv.ann(ang), V.mul(mv.normal, 9)));
  const al0 = toWall(grid, field, V.lerp(lvA, lvTop, 0.42), clock(2.5), 45);
  const alTarget = al0 && V.dist(al0, comms[0]) < V.dist(al0, comms[1]) ? comms[0] : comms[1];
  const pmTarget = alTarget === comms[0] ? comms[1] : comms[0];
  const lvPap = [
    papillary(grid, field, { apex: lvA, top: lvTop, frac: 0.42, dir: clock(2.5), target: alTarget, r1: 6, r2: 3.6, lenFrac: 0.5, seed: 3 }),
    papillary(grid, field, { apex: lvA, top: lvTop, frac: 0.4, dir: clock(7.3), target: pmTarget, r1: 6.5, r2: 3.8, lenFrac: 0.5, seed: 5 }),
  ].filter(Boolean);

  // Right ventricle frame: its cavity apex (farthest from the tricuspid) to the tricuspid centre.
  const rvA = extremeVoxel(grid, cav, "right-ventricle", (p) => V.dist(p, tricuspid.centre));
  const ru = V.norm(V.sub(tricuspid.centre, rvA));
  const rs = perp(V.sub(cen["left-ventricle"], cen["right-ventricle"]), ru);
  const ra = perp(V.sub([0, 0, 1], V.mul(rs, V.dot([0, 0, 1], rs))), ru);
  const commAt = (x) => V.add(tv.ann(x.a1), V.mul(tv.normal, 9)); // commissure between leaflet x and the next
  const rvPap = [
    papillary(grid, field, { apex: rvA, top: tricuspid.centre, frac: 0.5, dir: V.norm(V.add(V.mul(ra, 0.75), V.mul(rs, -0.66))), target: commAt(tvAnterior), r1: 5, r2: 3, lenFrac: 0.45, seed: 7 }),
    papillary(grid, field, { apex: rvA, top: tricuspid.centre, frac: 0.45, dir: V.norm(V.add(V.mul(ra, -0.9), V.mul(rs, -0.3))), target: commAt(tvPosterior), r1: 3.8, r2: 2.4, lenFrac: 0.4, seed: 9 }),
    papillary(grid, field, { apex: rvA, top: tricuspid.centre, frac: 0.78, dir: rs, target: V.add(tv.ann(tvSeptal.a0), V.mul(tv.normal, 8)), r1: 2.6, r2: 1.6, lenFrac: 0.28, spread: 1.4, seed: 11 }),
  ].filter(Boolean);

  // Moderator band: from the septum to the base of the anterior papillary muscle.
  const sept = toWall(grid, field, V.lerp(rvA, tricuspid.centre, 0.36), rs, 45);
  let moderator = null;
  if (sept && rvPap[0]) {
    const end = V.lerp(rvPap[0].wall, rvPap[0].tip, 0.15);
    const midPt = V.sub(V.lerp(sept, end, 0.5), V.mul(ru, 2.5));
    const path = smoothPath(resample([V.sub(sept, V.mul(rs, -1.2)), midPt, end], 1), 4, 0.5);
    moderator = polyCones(path, path.map((_, i) => 2.1 + 0.9 * Math.abs(i / (path.length - 1) - 0.5) * 2));
  }

  // Crista terminalis: along the lateral wall between the caval openings.
  const k = V.norm(V.sub(ivc, svc));
  const lat = perp([-1, 0, 0.45], k);
  const crista = [];
  for (let t = 0.06; t <= 0.94; t += 0.04) {
    const w = toWall(grid, field, V.lerp(svc, ivc, t), lat, 50);
    if (w) crista.push(w);
  }
  const cristaPath = crista.length > 4 ? smoothPath(resample(crista, 1.5), 8, 0.5) : null;

  // Auricles (for the pectinate muscles).
  const laTip = extremeVoxel(grid, cav, "left-atrium", (p) => V.dot(V.sub(p, cen["left-atrium"]), V.norm([0.75, 0.25, 0.6])), 1.5);

  const valves = { mv, tv, av, pv };
  const chords = [
    ...chordae(mv.leaflets, lvPap.flatMap((p) => p.heads), 21, mv.normal),
    ...chordae(tv.leaflets, rvPap.flatMap((p) => p.heads), 23, tv.normal),
  ];
  return {
    cen, mitral, tricuspid, aortic, pulmonary, svc, ivc, ias, lvA, lvTop, u, s, a, rvA, ru, rs, ra,
    lvPap, rvPap, moderator, cristaPath, cristaDir: lat, laTip, valves, chords,
  };
}

/** Valve and chordae meshes (mm): [{ id, structure, mesh }]. */
export function valveMeshes(frame) {
  const out = [];
  for (const [id, v] of [["mitral-valve", frame.valves.mv], ["tricuspid-valve", frame.valves.tv], ["aortic-valve", frame.valves.av], ["pulmonary-valve", frame.valves.pv]]) {
    out.push({
      structure: { id, name: VALVES[id].name, category: "valve", source: "constructed", liftMm: 0, sourceLabels: [], tissue: "valve", provenance: CONSTRUCTED(VALVES[id].basis, VALVES[id].refs) },
      parts: v.leaflets.map((l) => slab(l.surf, 28, 12, l.open)),
    });
  }
  out.push({
    structure: {
      id: "chordae-tendineae",
      name: "Chordae tendineae",
      category: "internal",
      source: "constructed",
      liftMm: 0,
      sourceLabels: [],
      tissue: "chorda",
      provenance: CONSTRUCTED(
        "Thin, tapering cords that fan out from each papillary head (a short trunk dividing into branches) to the leaflets' free edges and rough zones; counts and calibres simplified from the references",
        [REFS.lam, REFS.silver]
      ),
    },
    parts: frame.chords,
  });
  return out;
}

// ───────────────────────────────────────────── voxel work on the wall

/** Labels the septa: wall voxels lying between two cavities, within a septum's thickness of both. */
function labelSepta(grid, wall, cav, label) {
  const { size } = grid;
  const pairs = [
    ["left-ventricle", "right-ventricle", L["interventricular-septum"], 17, 14],
    ["left-atrium", "right-atrium", L["interatrial-septum"], 9, 7],
  ];
  for (const [a, b, lab, sumMax, eachMax] of pairs) {
    const ia = idOf(a);
    const ib = idOf(b);
    const mask = new Uint8Array(size);
    for (let i = 0; i < size; i++) mask[i] = cav.labels[i] === ia ? 1 : 0;
    const da = edt(grid, mask);
    for (let i = 0; i < size; i++) mask[i] = cav.labels[i] === ib ? 1 : 0;
    const db = edt(grid, mask);
    for (let i = 0; i < size; i++) {
      if (wall.field[i] >= 0 || (label[i] !== ia && label[i] !== ib)) continue;
      if (da[i] < eachMax && db[i] < eachMax && da[i] + db[i] < sumMax) label[i] = lab;
    }
  }
}

/**
 * Adds relief on the cavity side of the walls: material where the field (distance from the wall, mm) is below
 * height * weight(p), with `ridge(p)` in [0, 1] shaping it. New voxels take `labelId`.
 */
function relief(grid, field, label, cav, chamberId, labelId, height, weight) {
  const want = idOf(chamberId);
  const { nx, ny, size } = grid;
  for (let i = 0; i < size; i++) {
    if (cav.labels[i] !== want) continue;
    const f = field[i];
    if (f < 0 || f > height + 0.5) continue;
    const x = i % nx;
    const y = ((i - x) / nx) % ny;
    const z = (i - x - y * nx) / (nx * ny);
    const h = height * weight(grid.pos(x, y, z));
    if (h <= 0.05) continue;
    const g = f - h;
    if (g < 0 && f >= 0) label[i] = labelId;
    field[i] = Math.min(f, g);
  }
}

export function interiorWall(grid, wall, cav, frame, vessels, key) {
  let built = null;
  const build = () => {
    if (built) return built;
    const field = Float32Array.from(wall.field);
    const label = Uint8Array.from(wall.label);
    labelSepta(grid, wall, cav, label);
    log("interior: septa");

    // Trabeculae carneae: an elongated cell-border network near the apex of each ventricle.
    const trab = (apex, top, s, height, cell) => {
      const u = V.norm(V.sub(top, apex));
      const Lh = V.dist(top, apex);
      const w2 = V.cross(u, s);
      return [
        height,
        (p) => {
          const d = V.sub(p, apex);
          const f = V.dot(d, u) / Lh;
          const w = (1 - smoothstep(0.25, 0.62, f)) * smoothstep(-0.15, 0.25, fbm(p[0], p[1], p[2], 11, 2, 17));
          if (w <= 0) return 0;
          const [f1, f2] = worley(V.dot(d, u) * 0.3, V.dot(d, s), V.dot(d, w2), cell, 13);
          return w * (1 - smoothstep(0.02, 0.12, f2 - f1));
        },
      ];
    };
    relief(grid, field, label, cav, "left-ventricle", L["trabeculae-carneae"], ...trab(frame.lvA, frame.lvTop, frame.s, 0.9, 4.0));
    relief(grid, field, label, cav, "right-ventricle", L["trabeculae-carneae"], ...trab(frame.rvA, frame.tricuspid.centre, frame.rs, 1.9, 4.6));
    log("interior: trabeculae");

    // Pectinate muscles: parallel bands across the right atrium's anterior wall (perpendicular to the crista) and in
    // the left auricle.
    const k = V.norm(V.sub(frame.ivc, frame.svc));
    const ant = perp([0, 0, 1], k);
    const midRA = V.lerp(frame.svc, frame.ivc, 0.5);
    relief(grid, field, label, cav, "right-atrium", L["pectinate-muscles"], 1.5, (p) => {
      const w = smoothstep(-1, 7, V.dot(V.sub(p, midRA), ant)) * smoothstep(12, 20, V.dist(p, frame.tricuspid.centre));
      if (w <= 0) return 0;
      const phase = (V.dot(p, k) + 3 * fbm(p[0], p[1], p[2], 9, 2, 31)) / 4.6;
      return w * smoothstep(0.55, 0.95, Math.cos(phase * Math.PI * 2));
    });
    if (frame.laTip) {
      const kl = V.norm(V.sub(frame.laTip, frame.cen["left-atrium"]));
      relief(grid, field, label, cav, "left-atrium", L["pectinate-muscles"], 1.0, (p) => {
        const w = 1 - smoothstep(14, 22, V.dist(p, frame.laTip));
        if (w <= 0) return 0;
        const phase = (V.dot(p, kl) + 2 * fbm(p[0], p[1], p[2], 7, 2, 37)) / 3.4;
        return w * smoothstep(0.5, 0.95, Math.cos(phase * Math.PI * 2));
      });
    }
    log("interior: pectinate muscles");

    // Muscles and bands.
    for (const p of frame.lvPap) stamp(grid, field, label, p.cones, L["papillary-muscles-left"], 2.5);
    for (const p of frame.rvPap) stamp(grid, field, label, p.cones, L["papillary-muscles-right"], 2);
    if (frame.moderator) stamp(grid, field, label, frame.moderator, L["septomarginal-trabecula"], 1.5);
    if (frame.cristaPath) {
      const n = frame.cristaPath.length;
      const path = frame.cristaPath.map((q) => V.sub(q, V.mul(frame.cristaDir, 0.4)));
      stamp(grid, field, label, polyCones(path, path.map((_, i) => 1.2 + 1.2 * Math.sin((Math.PI * i) / (n - 1)))), L["crista-terminalis"], 1.2);
    }
    log("interior: papillary muscles, moderator band, crista terminalis");

    // Fossa ovalis: a shallow oval dent on the right-atrial face of the septum, with a raised rim (limbus).
    const nI = frame.ias.normal; // toward the left atrium
    const F = V.add(frame.ias.centre, V.mul(perp([0, -1, 0], nI), 5));
    const sRA = toWall(grid, field, V.sub(F, V.mul(nI, 15)), nI, 30, 0.2);
    if (sRA) {
      let thick = 0;
      while (thick < 12 && grid.sample(field, ...V.add(sRA, V.mul(nI, thick + 0.2)), 1) < 0) thick += 0.2;
      const fe1 = perp([0, 1, 0], nI);
      const fe2 = V.cross(nI, fe1);
      const ax = [7.5, 6.5, Math.max(0.4, Math.min(1.6, thick - 0.9))];
      carve(grid, field, sRA, 12, (p) => {
        const d = V.sub(p, sRA);
        const q = [V.dot(d, fe1) / ax[0], V.dot(d, fe2) / ax[1], V.dot(d, nI) / ax[2]];
        return (Math.hypot(...q) - 1) * Math.min(...ax);
      });
      const ring = [];
      for (let j = 0; j <= 32; j++) {
        const ang = (j / 32) * Math.PI * 2;
        ring.push(V.add(V.sub(sRA, V.mul(nI, 0.3)), V.add(V.mul(fe1, (ax[0] + 1.2) * Math.cos(ang)), V.mul(fe2, (ax[1] + 1.2) * Math.sin(ang)))));
      }
      stamp(grid, field, label, polyCones(ring, ring.map((_, j) => (j / 32 < 0.5 ? 1.3 : 0.8) + 0.3 * Math.cos((j / 32) * Math.PI * 2))), L["fossa-ovalis"], 0.8);
      const { nx, ny } = grid;
      const lo = sRA.map((v, d) => Math.max(0, Math.floor((v - 12 - grid.origin[d]) / grid.h)));
      const hi = sRA.map((v, d) => Math.min(grid.n[d] - 1, Math.ceil((v + 12 - grid.origin[d]) / grid.h)));
      for (let z = lo[2]; z <= hi[2]; z++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let x = lo[0]; x <= hi[0]; x++) {
            const i = x + nx * (y + ny * z);
            if (field[i] >= 0) continue;
            const d = V.sub(grid.pos(x, y, z), sRA);
            const q = Math.hypot(V.dot(d, fe1) / (ax[0] + 0.5), V.dot(d, fe2) / (ax[1] + 0.5));
            const along = V.dot(d, nI);
            if (q < 1 && along > -1.5 && along < thick + 1) label[i] = L["fossa-ovalis"];
          }
      log(`interior: fossa ovalis (septum ${thick.toFixed(1)} mm there)`);
    }

    // Coronary ostia: openings through the aortic root's wall where the left and right coronary arteries begin.
    const sinus = V.add(frame.aortic.centre, V.mul(frame.aortic.normal, 6));
    for (const id of ["left-coronary-artery", "right-coronary-artery"]) {
      const v = vessels.find((x) => x.id === id);
      const p0 = v.paths[0][0];
      const r0 = (v.radiusFns?.[0] ?? v.radius)(0);
      const into = V.norm(V.sub(sinus, p0));
      const a0 = V.sub(p0, V.mul(into, 1));
      const b0 = V.add(p0, V.mul(into, 8));
      carve(grid, field, p0, 12, (p) => sdRoundCone(p, a0, b0, r0 * 0.85, r0 * 0.85));
    }
    log("interior: coronary ostia");
    return (built = { field, label });
  };
  const field = cached("interior-field", key, grid.size, Float32Array, () => build().field);
  const label = cached("interior-label", key, grid.size, Uint8Array, () => build().label);
  return { field, label };
}
