// Voxel stages of the realism-heart build (see build.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readGlb } from "./lib/glb.mjs";
import { Grid, bandDistance, blur, edt, floodExterior, parityInside, signedFromMask, smin } from "./lib/field.mjs";
import { worley } from "./lib/noise.mjs";
import { V, resample, skeleton, smoothPath } from "./lib/paths.mjs";

const LUMEN_MESHES = [
  "VH_M_pulmonary_vein_R_sup",
  "VH_M_pulmonary_vein_R_inf",
  "VH_M_pulmonary_vein_L_sup",
  "VH_M_pulmonary_vein_L_inf",
];

/** Marks a tube's lumen (and 4 mm beyond each open end) in `mask`, from its centreline and median radius. */
function markLumen(grid, positions, mask) {
  const path = resample(smoothPath(resample(skeleton(positions, 1.5, 3), 2), 8), 1);
  const dists = [];
  for (let i = 0; i < positions.length; i += 9) {
    const p = [positions[i], positions[i + 1], positions[i + 2]];
    let best = Infinity;
    for (const q of path) best = Math.min(best, V.dist(p, q));
    dists.push(best);
  }
  dists.sort((a, b) => a - b);
  const r = dists[Math.floor(dists.length / 2)] * 0.8;
  const n = path.length;
  const ext = (a, b) => V.add(path[a], V.mul(V.norm(V.sub(path[a], path[b])), 4));
  const pts = [ext(0, Math.min(2, n - 1)), ...path, ext(n - 1, Math.max(0, n - 3))];
  const { h, origin, nx, ny, nz } = grid;
  for (const c of pts) {
    const i0 = Math.max(0, Math.floor((c[0] - r - origin[0]) / h)), i1 = Math.min(nx - 1, Math.ceil((c[0] + r - origin[0]) / h));
    const j0 = Math.max(0, Math.floor((c[1] - r - origin[1]) / h)), j1 = Math.min(ny - 1, Math.ceil((c[1] + r - origin[1]) / h));
    const k0 = Math.max(0, Math.floor((c[2] - r - origin[2]) / h)), k1 = Math.min(nz - 1, Math.ceil((c[2] + r - origin[2]) / h));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (origin[0] + i * h - c[0]) ** 2 + (origin[1] + j * h - c[1]) ** 2 + (origin[2] + k * h - c[2]) ** 2;
      if (d2 <= r * r) mask[i + nx * (j + ny * k)] = 1;
    }
  }
}

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "../..");
export const SOURCE_GLB = resolve(ROOT, "public/models/explorer/heart-male.016ff701e8.glb");
export const CACHE = resolve(HERE, ".cache");
export const H = 0.5; // voxel size, mm
const BAND = 3; // exact-distance band, mm
const MIN_WALL_HALF = 0.7; // mm either side of a chamber source surface
const fresh = process.argv.includes("--fresh");

/**
 * The HRA meshes the myocardial/great-vessel surface is built from. `solid`: a closed wall (inside by ray parity).
 * `shell`: a single or thin double surface thickened to a wall `half` mm either side of the source surface.
 */
export const COMPONENTS = [
  { id: "right-atrium", mesh: "VH_M_right_cardiac_atrium", kind: "solid" },
  { id: "left-atrium", mesh: "VH_M_left_cardiac_atrium", kind: "solid" },
  { id: "right-ventricle", mesh: "VH_M_heart_right_ventricle", kind: "solid" },
  { id: "left-ventricle", mesh: "VH_M_heart_left_ventricle", kind: "solid" },
  { id: "aortic-root", mesh: "VH_M_aortic_valve", kind: "shell", half: 0.9 },
  { id: "ascending-aorta", mesh: "VH_M_ascending_aorta", kind: "shell", half: 1.1 },
  { id: "aortic-arch", mesh: "VH_M_aortic_arch", kind: "shell", half: 1.1 },
  { id: "brachiocephalic-trunk", mesh: "VH_M_brachiocephalic_artery_a", kind: "shell", half: 0.9 },
  { id: "left-common-carotid-artery", mesh: "VH_M_left_common_carotid_artery_a", kind: "shell", half: 0.8 },
  { id: "left-subclavian-artery", mesh: "VH_M_left_subclavian_artery_a", kind: "shell", half: 0.8 },
  { id: "pulmonary-trunk", mesh: "VH_M_pulmonary_trunk", kind: "shell", half: 0.75 },
  { id: "right-pulmonary-artery", mesh: "VH_M_pulmonary_artery_R", kind: "shell", half: 0.65 },
  { id: "left-pulmonary-artery", mesh: "VH_M_pulmonary_artery_L", kind: "shell", half: 0.65 },
  { id: "right-superior-pulmonary-vein", mesh: "VH_M_pulmonary_vein_R_sup", kind: "shell", half: 0.55 },
  { id: "right-inferior-pulmonary-vein", mesh: "VH_M_pulmonary_vein_R_inf", kind: "shell", half: 0.55 },
  { id: "left-superior-pulmonary-vein", mesh: "VH_M_pulmonary_vein_L_sup", kind: "shell", half: 0.55 },
  { id: "left-inferior-pulmonary-vein", mesh: "VH_M_pulmonary_vein_L_inf", kind: "shell", half: 0.55 },
  { id: "superior-vena-cava", mesh: "VH_M_superior_vena_cava", kind: "shell", half: 0.9 },
  { id: "inferior-vena-cava", mesh: "VH_M_inferior_vena_cava_a", kind: "shell", half: 0.6 },
];

export function log(...args) {
  console.log(`[${(process.uptime()).toFixed(1)}s]`, ...args);
}

export function loadSource() {
  const { meshes } = readGlb(SOURCE_GLB);
  const byName = new Map();
  for (const m of meshes) {
    for (let i = 0; i < m.positions.length; i++) m.positions[i] *= 1000; // metres -> mm
    byName.set(m.name, m);
  }
  return byName;
}

export function heartGrid(source) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const c of COMPONENTS) {
    const p = source.get(c.mesh).positions;
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (p[i + k] < min[k]) min[k] = p[i + k];
        if (p[i + k] > max[k]) max[k] = p[i + k];
      }
    }
  }
  return new Grid(min, max, H, 14);
}

export function cached(name, key, size, T, build) {
  const tag = createHash("sha1").update(JSON.stringify(key)).digest("hex").slice(0, 10);
  const file = resolve(CACHE, `${name}-${tag}.bin`);
  if (!fresh && existsSync(file)) {
    const buf = readFileSync(file);
    if (buf.byteLength === size * T.BYTES_PER_ELEMENT) {
      log(`cache: ${name}`);
      return new T(buf.buffer, buf.byteOffset, size);
    }
  }
  const out = build();
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, Buffer.from(out.buffer, out.byteOffset, out.byteLength));
  return out;
}

/** Per-component clamped signed distance (mm): negative inside the wall. */
function componentField(grid, mesh, c) {
  const d = bandDistance(grid, mesh.positions, mesh.index, BAND + 1, BAND + 1);
  if (c.kind === "shell") {
    // beyond the band the distance is unknown: keep it at BAND, so it never wins the nearest-component label
    for (let i = 0; i < d.length; i++) d[i] = d[i] >= BAND + 1 ? BAND : Math.min(BAND, d[i] - c.half);
    return d;
  }
  const inside = parityInside(grid, mesh.positions, mesh.index);
  // A minimum wall along the source surface, so thin parts (the auricles) never tear where parity is ambiguous.
  for (let i = 0; i < d.length; i++) d[i] = Math.max(-BAND, Math.min(BAND, inside[i] ? -d[i] : d[i], d[i] - MIN_WALL_HALF));
  return d;
}

/**
 * The myocardium and great-vessel walls as one field: a smooth union of every component (radius `k` mm), lightly
 * blurred. Also returns, per voxel, which component is nearest (for splitting the surface back into structures).
 */
export function wallField(grid, source) {
  const wallKey = { COMPONENTS, BAND, H, MIN_WALL_HALF, n: grid.n, v: 3 };
  let built = null;
  const build = () => {
    if (built) return built;
    const field = new Float32Array(grid.size).fill(BAND);
    const label = new Uint8Array(grid.size).fill(255);
    const raw = new Float32Array(grid.size).fill(BAND);
    COMPONENTS.forEach((c, ci) => {
      const d = componentField(grid, source.get(c.mesh), c);
      const k = c.kind === "solid" ? 3.0 : 2.2;
      for (let i = 0; i < d.length; i++) {
        const v = d[i];
        if (v >= BAND) continue;
        field[i] = smin(field[i], v, k);
        if (v < raw[i]) {
          raw[i] = v;
          label[i] = ci;
        }
      }
      log(`wall: ${c.id}`);
    });
    blur(grid, field, 0.55);
    return (built = { field, label });
  };
  const label = cached("wall-label", wallKey, grid.size, Uint8Array, () => build().label);
  const field = cached("wall-field", wallKey, grid.size, Float32Array, () => build().field);
  return { field, label };
}


export const FAT = { overlapMm: 1.6, sealMm: 2.0, grooveMm: 5.8, bulgeMm: 0.8, lobuleMm: 4.6, lobuleDepthMm: 0.55, clearOfPvMm: 4, nearChamberMm: 6, awayFromMm: 4 };
const CHAMBER_LIKE = new Set(["right-atrium", "left-atrium", "right-ventricle", "left-ventricle", "aortic-root"]);
const NO_FAT = new Set(["aortic-arch", "brachiocephalic-trunk", "left-common-carotid-artery", "left-subclavian-artery", "right-pulmonary-artery", "left-pulmonary-artery"]);

/**
 * Epicardial fat (constructed): fills the heart's grooves and crevices (a morphological closing of the filled heart),
 * bulging slightly and lobulated, limited to the epicardial surface of the chambers and roots.
 * Returns { field: signed distance of the fat (mm), exterior: distance (mm) from each voxel to the open exterior }.
 */
export function fatField(grid, source, wall, vessels = []) {
  const key = { COMPONENTS, FAT, VESSEL_FAT, H, n: grid.n, v: 19, vessels: vesselKey(vessels) };
  let built = null;
  const build = () => {
    if (built) return built;
    const { size } = grid;
    const solid = new Uint8Array(size);
    for (let i = 0; i < size; i++) solid[i] = wall.field[i] < 0 ? 1 : 0;
    // Vessel lumens count as filled, so the chambers' cavities are sealed from the outside.
    for (const c of COMPONENTS) {
      if (c.kind !== "shell") continue;
      const m = source.get(c.mesh);
      const inside = parityInside(grid, m.positions, m.index);
      for (let i = 0; i < size; i++) solid[i] |= inside[i];
    }
    // Lumens of the veins that open at the atria, from their centrelines (parity is unreliable at open ends).
    for (const mesh of LUMEN_MESHES) markLumen(grid, source.get(mesh).positions, solid);
    log("fat: solid + lumens");
    const dSolid = edt(grid, solid);
    const sealed = new Uint8Array(size);
    for (let i = 0; i < size; i++) sealed[i] = dSolid[i] <= FAT.sealMm ? 1 : 0;
    const exterior = floodExterior(grid, sealed);
    const dExt = edt(grid, exterior); // distance to the open exterior
    const filled = new Uint8Array(size);
    for (let i = 0; i < size; i++) filled[i] = dExt[i] > FAT.sealMm ? 1 : 0;
    log("fat: filled heart");
    const dFilled = edt(grid, filled);
    const grown = new Uint8Array(size);
    for (let i = 0; i < size; i++) grown[i] = dFilled[i] <= FAT.grooveMm ? 0 : 1; // 1 = beyond the dilation
    const dBeyond = edt(grid, grown);
    // Allowed: near the chambers (and aortic root), away from the arch, its branches and the pulmonary arteries.
    const near = new Uint8Array(size);
    const away = new Uint8Array(size);
    COMPONENTS.forEach((c, ci) => {
      if (!CHAMBER_LIKE.has(c.id) && !NO_FAT.has(c.id)) return;
      const target = CHAMBER_LIKE.has(c.id) ? near : away;
      for (let i = 0; i < size; i++) if (wall.label[i] === ci && wall.field[i] < 0) target[i] = 1;
    });
    const dNear = edt(grid, near);
    const dAway = edt(grid, away);
    // Pulmonary veins carry almost no epicardial fat of their own, and their open ends trap fat in the lumen: keep clear.
    const pv = new Uint8Array(size);
    COMPONENTS.forEach((c, ci) => {
      if (!c.id.endsWith("pulmonary-vein")) return;
      for (let i = 0; i < size; i++) if (wall.label[i] === ci && wall.field[i] < 0) pv[i] = 1;
    });
    const dPv = edt(grid, pv);
    log("fat: allowed region");
    const mask = new Uint8Array(size);
    const { nx, ny } = grid;
    for (let i = 0; i < size; i++) {
      // signed distance of the closed (groove-filled) heart: negative inside
      const closed = FAT.grooveMm - dBeyond[i];
      if (closed > 2.5 || wall.field[i] < -FAT.overlapMm || dExt[i] > FAT.sealMm + 3) continue;
      if (solid[i] && wall.field[i] >= 0) continue; // inside a vessel lumen
      // Next to a vessel (not a chamber) and away from the chambers: the open end of a vessel, not a groove.
      const l = wall.label[i];
      if (l !== 255 && !CHAMBER_LIKE.has(COMPONENTS[l].id) && dNear[i] > 2.5) continue;
      if (dNear[i] > FAT.nearChamberMm || dAway[i] < FAT.awayFromMm || dPv[i] < FAT.clearOfPvMm) continue;
      const x = i % nx, y = ((i - x) / nx) % ny, z = (i - x - y * nx) / (nx * ny);
      const [px, py, pz] = grid.pos(x, y, z);
      // How deep the groove is here: from the filled heart below to the groove-filled surface above.
      const depth = dFilled[i] - closed;
      const t = smoothstep(0.8, 3.5, depth);
      if (t <= 0) continue;
      const [f1, f2] = worley(px, py, pz, FAT.lobuleMm, 7);
      const lobe = Math.min(1, (f2 - f1) * 2.2);
      if (closed - t * (FAT.bulgeMm + FAT.lobuleDepthMm * lobe) < 0) mask[i] = 1;
    }
    vesselFat(grid, wall, solid, mask, vessels);
    carveChannels(grid, wall, mask, vessels);
    log("fat: along the coronary vessels");
    const removed = keepOutsideFat(grid, wall, mask);
    log(`fat: ${removed} voxels inside cavities or lumens removed`);
    // Fat may overlap into the wall only where it continues fat lying outside the wall (so the two surfaces meet without
    // a gap). Elsewhere the groove test also marks a thin layer just under the epicardium all over the heart: never
    // seen from outside, but it showed as a dashed ring and specks on the section's cut face.
    const outside = new Uint8Array(grid.size);
    for (let i = 0; i < grid.size; i++) outside[i] = mask[i] && wall.field[i] >= 0 ? 1 : 0;
    const dOutside = edt(grid, outside);
    let hidden = 0;
    for (let i = 0; i < grid.size; i++) {
      if (!mask[i] || wall.field[i] >= 0 || dOutside[i] <= FAT.overlapMm + 0.6) continue;
      mask[i] = 0;
      hidden++;
    }
    log(`fat: ${hidden} voxels of hidden sub-epicardial fat removed`);
    const field = signedFromMask(grid, mask);
    blur(grid, field, 0.85);
    log("fat: field");
    return (built = { field, exterior: dExt });
  };
  const field = cached("fat-field", key, grid.size, Float32Array, () => build().field);
  const exterior = cached("exterior-dist", key, grid.size, Float32Array, () => build().exterior);
  return { field, exterior };
}

/** A short fingerprint of the vessel centrelines, for cache keys. */
export function vesselKey(vessels) {
  const hash = createHash("sha1");
  for (const v of vessels) for (const p of v.paths) for (const q of p) hash.update(q.map((x) => x.toFixed(2)).join(","));
  return hash.digest("hex").slice(0, 12);
}

/** Vessels that run in the atrioventricular and interventricular grooves: the fat around them fills the groove. */
const GROOVE_VESSELS = new Set(["left-coronary-artery", "left-anterior-descending-artery", "left-circumflex-artery", "right-coronary-artery", "posterior-descending-artery", "coronary-sinus", "great-cardiac-vein", "middle-cardiac-vein"]);

/** Fat spread beside each vessel (mm), proximal and distal; septal branches run inside the muscle and get none. */
export const VESSEL_FAT = {
  "left-coronary-artery": [3.5, 3.5],
  "left-anterior-descending-artery": [3.2, 0.6],
  "left-circumflex-artery": [3.2, 1.6],
  "right-coronary-artery": [3.4, 1.8],
  "posterior-descending-artery": [2.6, 0.6],
  "coronary-sinus": [2.4, 2.8],
  "great-cardiac-vein": [1.0, 3.0],
  "middle-cardiac-vein": [0.6, 2.4],
  "small-cardiac-vein": [1.2, 2.0],
  "right-marginal-artery": [1.6, 0.4],
  "diagonal-branches": [1.4, 0.3],
  "obtuse-marginal-branches": [1.4, 0.3],
  "posterior-vein-of-left-ventricle": [0.6, 1.6],
  "left-marginal-vein": [0.4, 1.2],
  "oblique-vein-of-left-atrium": [0.8, 0.8],
  "anterior-cardiac-vein": [0.4, 0.8],
};

/**
 * Adds fat along the vessels: a lobulated capsule under each centreline, so the fat rises to a little above the
 * vessel's middle and the vessel stays visible as a ridge (partly buried, as in an adult heart).
 */
function vesselFat(grid, wall, solid, mask, vessels) {
  const { h, origin, nx, ny, nz } = grid;
  for (const v of vessels) {
    const spread = VESSEL_FAT[v.id];
    if (!spread) continue;
    v.paths.forEach((path, pi) => {
      const radius = v.radiusFns?.[pi] ?? v.radius;
      const n = path.length;
      for (let i = 0; i < n; i += 1) {
        const t = i / Math.max(1, n - 1);
        const r = radius(t);
        const sp = (GROOVE_VESSELS.has(v.id) ? 1.5 : 0.7) * (spread[0] + (spread[1] - spread[0]) * t);
        if (sp <= 0.05) continue;
        const p = path[i];
        const g = grid.gradient(wall.field, p[0], p[1], p[2]);
        // fat surface height above the centreline: proximal vessels are mostly buried, distal ones emerge
        const top = r * (0.75 - 0.45 * t);
        const R = r + sp;
        const c = [p[0] - g[0] * (R - top), p[1] - g[1] * (R - top), p[2] - g[2] * (R - top)];
        const i0 = Math.max(0, Math.floor((c[0] - R - origin[0]) / h)), i1 = Math.min(nx - 1, Math.ceil((c[0] + R - origin[0]) / h));
        const j0 = Math.max(0, Math.floor((c[1] - R - origin[1]) / h)), j1 = Math.min(ny - 1, Math.ceil((c[1] + R - origin[1]) / h));
        const k0 = Math.max(0, Math.floor((c[2] - R - origin[2]) / h)), k1 = Math.min(nz - 1, Math.ceil((c[2] + R - origin[2]) / h));
        for (let k = k0; k <= k1; k++) {
          for (let j = j0; j <= j1; j++) {
            for (let ii = i0; ii <= i1; ii++) {
              const x = origin[0] + ii * h, y = origin[1] + j * h, z = origin[2] + k * h;
              const d2 = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2;
              if (d2 > R * R) continue;
              const id = ii + nx * (j + ny * k);
              if (mask[id] || wall.field[id] < -FAT.overlapMm || (solid[id] && wall.field[id] >= 0)) continue;
              const [f1, f2] = worley(x, y, z, FAT.lobuleMm, 7);
              const lobe = Math.min(1, (f2 - f1) * 2.2);
              if (Math.sqrt(d2) < R - FAT.lobuleDepthMm * (1 - lobe)) mask[id] = 1;
            }
          }
        }
      }
    });
  }
}

/** 26 unit directions (cube neighbours), for the visibility test. */
const DIRS26 = [];
for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) DIRS26.push(V.norm([a, b, c]));

/**
 * Removes fat that is enclosed by the heart (inside a cavity or a vessel lumen): epicardial fat lies on the outside, so
 * from a real fat voxel a good share of directions reach open space without meeting the wall. Returns how many were
 * removed.
 */
function keepOutsideFat(grid, wall, mask) {
  const { nx, ny } = grid;
  let removed = 0;
  for (let id = 0; id < mask.length; id++) {
    if (!mask[id] || wall.field[id] < 0) continue; // the part tucked into the wall is hidden anyway
    const x = id % nx, y = ((id - x) / nx) % ny, z = (id - x - y * nx) / (nx * ny);
    const p = grid.pos(x, y, z);
    let open = 0;
    let byVessel = 0;
    for (const d of DIRS26) {
      let blocked = false;
      for (let s = 2; s <= 40; s += 1.5) {
        const qx = p[0] + d[0] * s, qy = p[1] + d[1] * s, qz = p[2] + d[2] * s;
        if (grid.sample(wall.field, qx, qy, qz, 1) < -0.2) {
          blocked = true;
          if (s < 16) {
            const ix = Math.round((qx - grid.origin[0]) / grid.h);
            const iy = Math.round((qy - grid.origin[1]) / grid.h);
            const iz = Math.round((qz - grid.origin[2]) / grid.h);
            const l = wall.label[grid.idx(ix, iy, iz)];
            if (l !== 255 && !CHAMBER_LIKE.has(COMPONENTS[l].id)) byVessel++;
          }
          break;
        }
      }
      if (!blocked) open++;
    }
    // Enclosed by the heart, or ringed by one vessel's wall (inside its lumen): not epicardial fat.
    if (open < 5 || byVessel >= 9) {
      mask[id] = 0;
      removed++;
    }
  }
  return removed;
}

/**
 * Keeps each vessel's crest clear of fat: removes fat in a trough over the vessel (opening upward from just above its
 * middle), so a vessel lying in a fat-filled groove shows as a ridge instead of disappearing under the fat.
 */
function carveChannels(grid, wall, mask, vessels) {
  const { h, origin, nx, ny, nz } = grid;
  for (const v of vessels) {
    if (v.id === "septal-perforator-origins") continue;
    v.paths.forEach((path, pi) => {
      const radius = v.radiusFns?.[pi] ?? v.radius;
      const n = path.length;
      for (let i = 0; i < n; i++) {
        const r = radius(i / Math.max(1, n - 1));
        const p = path[i];
        const g = grid.gradient(wall.field, p[0], p[1], p[2]);
        const reach = r + 7;
        const i0 = Math.max(0, Math.floor((p[0] - reach - origin[0]) / h)), i1 = Math.min(nx - 1, Math.ceil((p[0] + reach - origin[0]) / h));
        const j0 = Math.max(0, Math.floor((p[1] - reach - origin[1]) / h)), j1 = Math.min(ny - 1, Math.ceil((p[1] + reach - origin[1]) / h));
        const k0 = Math.max(0, Math.floor((p[2] - reach - origin[2]) / h)), k1 = Math.min(nz - 1, Math.ceil((p[2] + reach - origin[2]) / h));
        for (let k = k0; k <= k1; k++) {
          for (let j = j0; j <= j1; j++) {
            for (let ii = i0; ii <= i1; ii++) {
              const id = ii + nx * (j + ny * k);
              if (!mask[id] || wall.field[id] < 0) continue;
              const dx = origin[0] + ii * h - p[0], dy = origin[1] + j * h - p[1], dz = origin[2] + k * h - p[2];
              const along = dx * g[0] + dy * g[1] + dz * g[2];
              const lx = dx - g[0] * along, ly = dy - g[1] * along, lz = dz - g[2] * along;
              const lateral = Math.sqrt(lx * lx + ly * ly + lz * lz);
              const above = along - r * (0.7 - 0.3 * (i / Math.max(1, n - 1)));
              if (above > 0 && lateral < Math.min(r * 0.9, 2.4) + 0.55 * above) mask[id] = 0;
            }
          }
        }
      }
    });
  }
}

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Coarse unclamped signed distance (mm) of everything solid (walls and fat), for baking ambient occlusion. */
export function occlusionField(grid, wall, fat, extraKey = {}) {
  const key = { COMPONENTS, FAT, H, n: grid.n, extraKey, v: 1 };
  return cached("occlusion-sdf", key, grid.size, Float32Array, () => {
    const mask = new Uint8Array(grid.size);
    for (let i = 0; i < grid.size; i++) mask[i] = wall.field[i] < 0 || fat.field[i] < 0 ? 1 : 0;
    const s = signedFromMask(grid, mask);
    log("occlusion field");
    return s;
  });
}
