// Voxel stages of the realism-heart build (see build.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readGlb } from "./lib/glb.mjs";
import { Grid, bandDistance, blur, edt, floodExterior, parityInside, signedFromMask, smin } from "./lib/field.mjs";
import { worley } from "./lib/noise.mjs";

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
  { id: "superior-vena-cava", mesh: "VH_M_superior_vena_cava", kind: "shell", half: 0.5 },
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
    for (let i = 0; i < d.length; i++) d[i] = Math.min(BAND, d[i] - c.half);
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
  const wallKey = { COMPONENTS, BAND, H, MIN_WALL_HALF, n: grid.n, v: 2 };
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


export const FAT = { sealMm: 2.0, grooveMm: 5.5, bulgeMm: 0.55, lobuleMm: 3.2, lobuleDepthMm: 0.8, nearChamberMm: 6, awayFromMm: 4 };
const CHAMBER_LIKE = new Set(["right-atrium", "left-atrium", "right-ventricle", "left-ventricle", "aortic-root"]);
const NO_FAT = new Set(["aortic-arch", "brachiocephalic-trunk", "left-common-carotid-artery", "left-subclavian-artery", "right-pulmonary-artery", "left-pulmonary-artery"]);

/**
 * Epicardial fat (constructed): fills the heart's grooves and crevices (a morphological closing of the filled heart),
 * bulging slightly and lobulated, limited to the epicardial surface of the chambers and roots.
 * Returns { field: signed distance of the fat (mm), exterior: distance (mm) from each voxel to the open exterior }.
 */
export function fatField(grid, source, wall) {
  const key = { COMPONENTS, FAT, H, n: grid.n, v: 6 };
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
    log("fat: allowed region");
    const mask = new Uint8Array(size);
    const { nx, ny } = grid;
    for (let i = 0; i < size; i++) {
      // signed distance of the closed (groove-filled) heart: negative inside
      const closed = FAT.grooveMm - dBeyond[i];
      if (closed > 2.5 || wall.field[i] < -0.6 || dExt[i] > FAT.sealMm + 3) continue;
      if (solid[i] && wall.field[i] >= 0) continue; // inside a vessel lumen
      // Next to a vessel (not a chamber) and away from the chambers: the open end of a vessel, not a groove.
      const l = wall.label[i];
      if (l !== 255 && !CHAMBER_LIKE.has(COMPONENTS[l].id) && dNear[i] > 2.5) continue;
      if (dNear[i] > FAT.nearChamberMm || dAway[i] < FAT.awayFromMm) continue;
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
    const field = signedFromMask(grid, mask);
    blur(grid, field, 0.6);
    log("fat: field");
    return (built = { field, exterior: dExt });
  };
  const field = cached("fat-field", key, grid.size, Float32Array, () => build().field);
  const exterior = cached("exterior-dist", key, grid.size, Float32Array, () => build().exterior);
  return { field, exterior };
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
