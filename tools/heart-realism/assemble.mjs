// Assembles the realism heart: extracts surfaces from the voxel stages, bakes vertex colour and ambient occlusion,
// splits the surfaces into structures, and writes the versioned GLB and its manifest.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { COMPONENTS, ROOT, fatField, smoothstep, heartGrid, loadSource, log, occlusionField, vesselKey, wallField } from "./stages.mjs";
import { compressGlb, glbVertexCount } from "./compress.mjs";
import { coronaryTree } from "./coronary.mjs";
import { GEO_MM, INTERNAL, INTERNAL_BASE, cavityLabels, interiorFrame, interiorWall, internalStructure, valveMeshes } from "./internal.mjs";
import { tube } from "./lib/paths.mjs";
import { edt, surfaceNets } from "./lib/field.mjs";
import { writeGlb } from "./lib/glb.mjs";
import { adjacency, cleanLabels, dropSmallComponents, isoSplit, simplify, smoothAttribute, splitByGroup, taubin, vertexNormals } from "./lib/mesh.mjs";
import { fbm, worley } from "./lib/noise.mjs";
import { CONSTRUCTED, HRA_MANIFEST, TISSUE, derivedStructure, linear } from "./structures.mjs";

export const OUT_DIR = resolve(ROOT, "tools/heart-realism/.out");
const MODEL_DIR = resolve(ROOT, "public/models/explorer");
// v2 (refinement R1–R4). The v1 asset and manifest are kept untouched as the rollback.
const MANIFEST = resolve(ROOT, "src/content/anatomy/heart-male-realism.v2.json");
export const ASSET_ID = "heart-male-realism-v2";

/** Surface of a field, smoothed and simplified, with per-vertex label from a voxel label grid. */
export async function extract(grid, field, { iso = 0, smooth = 8, minTriangles = 400, label = null, ratio = 0.3, errorMm = 0.04 } = {}) {
  const sn = surfaceNets(grid, field, iso);
  let index = dropSmallComponents(sn.positions.length / 3, sn.index, minTriangles);
  taubin(sn.positions, adjacency(sn.positions.length / 3, index), smooth);
  const simple = await simplify(sn.positions, index, ratio, errorMm);
  const positions = simple.positions;
  index = simple.index;
  let vlabel = null;
  if (label) {
    vlabel = new Uint8Array(positions.length / 3);
    const { nx, ny } = grid;
    for (let v = 0; v < simple.remap.length; v++) {
      const r = simple.remap[v];
      if (r < 0) continue;
      const base = sn.cells[v];
      const counts = new Map();
      for (const o of [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]) {
        const l = label[base + o];
        if (l !== 255) counts.set(l, (counts.get(l) ?? 0) + 1);
      }
      let best = 255, bc = 0;
      for (const [l, c] of counts) if (c > bc) [best, bc] = [l, c];
      vlabel[r] = best;
    }
  }
  return { positions, index, vlabel, normals: vertexNormals(positions, index) };
}

/** Per-triangle group: the most common of its vertices' labels (first vertex on a three-way tie). */
export function triangleGroups(index, vlabel) {
  const out = new Uint8Array(index.length / 3);
  for (let t = 0; t < out.length; t++) {
    const a = vlabel[index[3 * t]], b = vlabel[index[3 * t + 1]], c = vlabel[index[3 * t + 2]];
    out[t] = b === c ? b : a;
  }
  return out;
}

const AO_STEPS = [
  [0.8, 0.3],
  [2, 0.3],
  [4, 0.22],
  [7, 0.18],
];

/** Ambient occlusion from a signed distance field (classic SDF AO), 0 = fully occluded. */
export function bakeOcclusion(grid, sdf, p, n) {
  let occ = 0;
  for (const [d, w] of AO_STEPS) {
    const s = grid.sample(sdf, p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d, d);
    occ += (w * (d - Math.min(Math.max(s, 0), d))) / d;
  }
  return Math.pow(Math.min(1, Math.max(0, 1 - occ * 1.25)), 1.2);
}

const mixRgb = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
/** Thin fat over muscle: what a fat edge looks like where it thins out onto the myocardium. */
const FAT_EDGE = mixRgb(linear(TISSUE.fat.tint), linear(TISSUE.ventricle.tint), 0.55);

/**
 * Vertex colours (linear RGBA bytes): tissue tint with gentle, low-frequency variation (feature size 1–4 cm, no grain)
 * and baked occlusion; occlusion also in alpha.
 * - `adj` + `blend`: tints are blended across neighbouring tissues over a few millimetres, so the junction between two
 *   structures (pulmonary trunk and right ventricle, for example) shows no colour seam.
 * - `fatField` (on a wall surface): muscle next to a fat edge takes on a little of the thin-fat colour.
 * - `wallField` (on the fat surface): where the fat is thin over the muscle it shows the muscle through it. Together
 *   these make the fat's edge fade into the myocardium instead of ending in a hard line.
 */
export function bakeColours(grid, sdf, positions, normals, tissueOf, { adj = null, blend = 0, fatField = null, wallField = null } = {}) {
  const n = positions.length / 3;
  const tint = new Float32Array(n * 3);
  const vary = new Float32Array(n);
  const ao = new Float32Array(n);
  const p = [0, 0, 0], nn = [0, 0, 0];
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) {
      p[k] = positions[3 * v + k];
      nn[k] = normals[3 * v + k];
    }
    const tissue = tissueOf(v);
    const look = TISSUE[tissue];
    let base = linear(look.tint);
    if (fatField && tissue !== "endocardium" && tissue !== "fat") {
      const d = grid.sample(fatField, p[0], p[1], p[2], 10);
      base = mixRgb(base, FAT_EDGE, 0.45 * (1 - smoothstep(0, 2.6, d)));
    }
    if (wallField && tissue === "fat") {
      const t = grid.sample(wallField, p[0], p[1], p[2], 10);
      base = mixRgb(base, FAT_EDGE, 0.85 * (1 - smoothstep(0.2, 2.0, t)));
    }
    tint.set(base, 3 * v);
    let f = 0.7 * fbm(p[0], p[1], p[2], 38, 2, 3) + 0.3 * fbm(p[0], p[1], p[2], 14, 1, 5);
    if (tissue === "fat") {
      const [f1] = worley(p[0], p[1], p[2], 4.6, 7);
      f += 0.6 * (0.5 - f1); // lobule centres slightly lighter
    }
    vary[v] = 1 + look.variation * f;
    ao[v] = bakeOcclusion(grid, sdf, p, nn);
  }
  const t = adj && blend ? smoothAttribute(adj, tint, 3, blend) : tint;
  const a = adj ? smoothAttribute(adj, ao, 1, 3) : ao;
  const out = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) {
    const shade = vary[v] * (0.25 + 0.75 * a[v]);
    for (let k = 0; k < 3; k++) out[4 * v + k] = Math.round(255 * Math.min(1, t[3 * v + k] * shade));
    out[4 * v + 3] = Math.round(255 * Math.min(1, Math.max(0, a[v])));
  }
  return out;
}

function toMetres(positions) {
  const out = new Float32Array(positions.length);
  for (let i = 0; i < out.length; i++) out[i] = positions[i] / 1000;
  return out;
}

function bounds(positions) {
  const c = [0, 0, 0];
  const n = positions.length / 3;
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) c[k] += positions[i + k] / n;
  let r = 0;
  for (let i = 0; i < positions.length; i += 3) r = Math.max(r, Math.hypot(positions[i] - c[0], positions[i + 1] - c[1], positions[i + 2] - c[2]));
  return { centroid: c, radius: r };
}

export async function buildAll() {
  const source = loadSource();
  const grid = heartGrid(source);
  log(`grid ${grid.n.join("x")} (${(grid.size / 1e6).toFixed(1)} M voxels) at ${grid.h} mm`);
  const wall = wallField(grid, source);
  const { vessels } = coronaryTree(grid, wall.field, source, { apex: LV_APEX_MM, aorticRoot: centroidMm("aortic-root") });
  log(`coronary tree: ${vessels.length} vessels`);
  const fat = fatField(grid, source, wall, vessels);
  const cav = cavityLabels(grid, wall);
  keepFatOutOfCavities(grid, wall, cav, fat);
  const frame = interiorFrame(grid, wall.field, cav, vessels, LV_APEX_MM);
  log("interior frame");
  const inner = interiorWall(grid, wall, cav, frame, vessels, { v: 3, GEO_MM, COMPONENTS, INTERNAL, vessels: vesselKey(vessels) });
  const occ = occlusionField(grid, inner, fat, { vessels: vesselKey(vessels), interior: 3, fat: 19 });
  log("fields ready");

  const pieces = [];

  fillVoids(grid, inner.field);
  const rawWall = await extract(grid, inner.field, { label: inner.label, smooth: 10 });
  // Structure boundaries: label noise removed, then the surface is cut along smooth curves (isoSplit), so each
  // structure's edge (and the selection outline drawn around it) is a smooth line, not a staircase of triangles.
  const rawAdj = adjacency(rawWall.positions.length / 3, rawWall.index);
  const cleaned = cleanLabels(rawAdj, rawWall.vlabel);
  const wallSurf = isoSplit(rawWall.positions, rawWall.normals, rawWall.index, cleaned, rawAdj);
  wallSurf.vlabel = wallSurf.labels;
  log(`wall surface: ${wallSurf.positions.length / 3} vertices, ${wallSurf.index.length / 3} triangles`);
  const wallStructures = [...COMPONENTS.map((c) => derivedStructure(c.id)), ...INTERNAL.map((_, k) => internalStructure(INTERNAL_BASE + k))];
  // Surfaces facing a cavity are endocardium (lighter, glossier), unless they belong to a muscle of their own.
  const OWN_TISSUE = new Set(["papillary", "endocardium"]);
  const facesCavity = (v) => {
    const q = [0, 1, 2].map((k) => wallSurf.positions[3 * v + k] + wallSurf.normals[3 * v + k] * 1.2);
    const ix = q.map((x, k) => Math.round((x - grid.origin[k]) / grid.h));
    if (ix.some((x, k) => x < 0 || x >= grid.n[k])) return false;
    return cav.labels[grid.idx(...ix)] !== 255 && cav.depth[grid.idx(...ix)] > 1.5;
  };
  const wallAdj = adjacency(wallSurf.positions.length / 3, wallSurf.index);
  const wallColours = bakeColours(
    grid,
    occ,
    wallSurf.positions,
    wallSurf.normals,
    (v) => {
      const tissue = wallStructures[wallSurf.vlabel[v]]?.tissue ?? "ventricle";
      return !OWN_TISSUE.has(tissue) && facesCavity(v) ? "endocardium" : tissue;
    },
    { adj: wallAdj, blend: 14, fatField: fat.field }
  );
  const groups = wallSurf.groups;
  const split = splitByGroup(
    { POSITION: { data: wallSurf.positions, size: 3 }, NORMAL: { data: wallSurf.normals, size: 3 }, COLOR_0: { data: wallColours, size: 4 } },
    wallSurf.index,
    groups
  );
  for (const [g, part] of [...split].sort((a, b) => a[0] - b[0])) {
    if (g === 255) continue;
    pieces.push({ structure: wallStructures[g], ...part });
  }

  const fatSurf = await extract(grid, fat.field, { smooth: 6, minTriangles: 60, ratio: 0.1, errorMm: 0.06 });
  log(`fat surface: ${fatSurf.positions.length / 3} vertices, ${fatSurf.index.length / 3} triangles`);
  pieces.push({
    structure: {
      id: "epicardial-fat",
      name: "Epicardial fat",
      category: "fat",
      source: "constructed",
      liftMm: 0,
      sourceLabels: [],
      tissue: "fat",
      provenance: CONSTRUCTED(
        "Fills the heart's grooves (a morphological closing of the derived surface), lobulated procedurally; extent based on textbook descriptions, not on donor data"
      ),
    },
    attributes: {
      POSITION: fatSurf.positions,
      NORMAL: fatSurf.normals,
      COLOR_0: bakeColours(grid, occ, fatSurf.positions, fatSurf.normals, () => "fat", {
        adj: adjacency(fatSurf.positions.length / 3, fatSurf.index),
        blend: 2,
        wallField: inner.field,
      }),
    },
    index: fatSurf.index,
  });

  for (const v of vessels) pieces.push(vesselPiece(grid, occ, v));

  for (const { structure, parts } of valveMeshes(frame)) {
    const merged = mergeMeshes(parts);
    pieces.push({
      structure,
      attributes: { POSITION: merged.positions, NORMAL: merged.normals, COLOR_0: valveColours(bakeColours(grid, occ, merged.positions, merged.normals, () => structure.tissue), merged.edge) },
      index: merged.index,
      // closed -> open (valve leaflets swing open; chordae follow their leaflet ends): driven by the beat in the viewer
      ...(merged.delta ? { targets: [merged.delta] } : {}),
    });
  }

  await write(pieces);
}

/**
 * Fills small sealed pockets of free space inside the wall (gaps closed off between trabeculae, or bubbles left by the
 * smooth union): they would be inner surfaces no one can reach, and specks in a section's cut face. Free-space
 * components smaller than VOID_MAX_MM3 (6-connected) become wall. The cavities, lumens and exterior are far larger.
 */
const VOID_MAX_MM3 = 60;
function fillVoids(grid, field) {
  const { nx, ny, nz, size } = grid;
  const seen = new Uint8Array(size);
  const queue = new Int32Array(size);
  const maxVoxels = VOID_MAX_MM3 / grid.h ** 3;
  let filled = 0, pockets = 0;
  for (let s = 0; s < size; s++) {
    if (seen[s] || field[s] < 0) continue;
    let head = 0, tail = 0;
    queue[tail++] = s;
    seen[s] = 1;
    while (head < tail) {
      const i = queue[head++];
      const x = i % nx;
      const y = ((i - x) / nx) % ny;
      const z = (i - x - y * nx) / (nx * ny);
      for (const [ok, j] of [[x > 0, i - 1], [x < nx - 1, i + 1], [y > 0, i - nx], [y < ny - 1, i + nx], [z > 0, i - nx * ny], [z < nz - 1, i + nx * ny]]) {
        if (ok && !seen[j] && field[j] >= 0) {
          seen[j] = 1;
          queue[tail++] = j;
        }
      }
    }
    if (tail <= maxVoxels) {
      for (let k = 0; k < tail; k++) field[queue[k]] = -0.25;
      filled += tail;
      pockets++;
    }
  }
  log(`sealed pockets filled: ${pockets} (${(filled * grid.h ** 3).toFixed(0)} mm3)`);
}

/**
 * Leaflet colour across the leaflet (edge: 0 at the hinge, 1 at the free edge): a little pinker at the hinge, where
 * muscle and blood show through, and paler and lighter toward the thin, slightly translucent free edge.
 */
function valveColours(colours, edge) {
  if (!edge) return colours;
  const hinge = [0.62, 0.36, 0.31];
  const rim = [0.78, 0.7, 0.6];
  for (let v = 0; v < edge.length; v++) {
    const h = 0.45 * (1 - smoothstep(0, 0.28, edge[v]));
    const e = 0.4 * smoothstep(0.7, 1, edge[v]);
    for (let c = 0; c < 3; c++) {
      const x = colours[4 * v + c] / 255;
      colours[4 * v + c] = Math.round(255 * (x * (1 - h - e) + hinge[c] * x * 1.1 * h + rim[c] * e));
    }
  }
  return colours;
}

/**
 * Fat is built against the outer surface, overlapping into the wall; where a wall is thinner than that overlap the fat
 * would show inside a cavity. It is kept at least 0.9 mm clear of every cavity.
 */
function keepFatOutOfCavities(grid, wall, cav, fat) {
  const mask = new Uint8Array(grid.size);
  for (let i = 0; i < grid.size; i++) mask[i] = cav.labels[i] !== 255 ? 1 : 0;
  const d = edt(grid, mask);
  let changed = 0;
  for (let i = 0; i < grid.size; i++) {
    if (d[i] > 2 || fat.field[i] >= 0.9 - d[i]) continue;
    fat.field[i] = 0.9 - d[i];
    changed++;
  }
  log(`fat kept out of cavities (${changed} voxels)`);
}

/** The left ventricle's apex in the HRA frame (mm): vertex 4070 of the served LV mesh (src/lib/explorer/lvSection.ts). */
export const LV_APEX_MM = [54.236, -40.431, 45.557];
export const centroidMm = (id) => HRA_MANIFEST.structures.find((s) => s.id === id).centroid.map((v) => v * 1000);

const VESSEL_PROVENANCE = {
  "hra-path": {
    kind: "derived",
    basis: "Course taken from the centreline of the HRA v1.2 vessel mesh, seated on the re-meshed surface; calibre and taper are typical textbook values",
  },
  "hra-path-relabelled": {
    kind: "derived",
    basis:
      "Course taken from the HRA v1.2 mesh labelled “diagonal branch of the left anterior descending artery”, which runs from the left main bifurcation into the left atrioventricular groove (the circumflex course); shown here as the circumflex",
  },
  "hra-path+constructed": {
    kind: "derived",
    basis: "One branch follows the HRA v1.2 vessel centreline; the others are constructed along the surface from textbook descriptions",
  },
  constructed: { kind: "constructed", basis: "Constructed along the heart's surface from textbook descriptions of its usual course (not donor data)" },
};

const HRA_VESSEL_MESH = {
  "left-coronary-artery": ["VH_M_left_coronary_artery"],
  "left-anterior-descending-artery": ["VH_M_left_anterior_descending_artery"],
  "left-circumflex-artery": ["VH_M_diagonal_branch_of_left_anterior_descending_artery"],
  "diagonal-branches": ["VH_M_diagonal_branch_of_anterior_descending_branch_of_left_coronary_artery"],
  "right-coronary-artery": ["VH_M_right_coronary_artery"],
  "right-marginal-artery": ["VH_M_right_marginal_artery"],
  "posterior-descending-artery": ["VH_M_right_posterior_descending_artery"],
  "coronary-sinus": ["VH_M_coronary_sinus"],
  "great-cardiac-vein": ["VH_M_great_cardiac_vein"],
  "middle-cardiac-vein": ["VH_M_middle_cardiac_vein"],
  "small-cardiac-vein": ["VH_M_small_cardiac_vein"],
  "posterior-vein-of-left-ventricle": ["VH_M_posterior_vein_of_left_ventricle"],
  "oblique-vein-of-left-atrium": ["VH_M_oblique_vein_of_left_atrium"],
  "anterior-cardiac-vein": ["VH_M_anterior_cardiac_vein"],
};

/**
 * A vessel's radius along one of its paths: its tapering calibre, a little smaller after each branch that leaves it
 * (coronary.mjs: attachments), and flared where it joins its parent, so the branch leaves with a smooth fillet.
 */
function vesselRadii(v, pi, path) {
  const radius = v.radiusFns?.[pi] ?? v.radius;
  const n = path.length;
  const along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(...[0, 1, 2].map((k) => path[i][k] - path[i - 1][k])));
  const total = along[n - 1] || 1;
  const ends = v.ends?.[pi] ?? {};
  const drops = v.drops?.[pi] ?? [];
  return path.map((_, i) => {
    const t = i / Math.max(1, n - 1);
    let r = radius(t);
    for (const d of drops) r *= 1 + (d.f - 1) * smoothstep(d.t * total, d.t * total + 3, along[i]);
    const flare = (parentR, s) => 1 + 0.55 * Math.exp(-((s / (1.3 * parentR)) ** 2));
    if (ends.start) r *= flare(ends.start, along[i]);
    if (ends.end) r *= flare(ends.end, total - along[i]);
    return r;
  });
}

function vesselPiece(grid, occ, v) {
  const parts = v.paths.map((path, pi) => {
    const radii = vesselRadii(v, pi, path);
    return tube(path, radii, { segments: radii[0] > 1.4 ? 16 : 12 });
  });
  const merged = mergeMeshes(parts);
  const tissue = v.category === "coronary-artery" ? "coronaryArtery" : "cardiacVein";
  const hra = HRA_MANIFEST.structures.find((s) => s.id === v.id);
  const provenance = { ...VESSEL_PROVENANCE[v.provenance], ...(HRA_VESSEL_MESH[v.id] ? { sourceMeshes: HRA_VESSEL_MESH[v.id] } : {}) };
  return {
    structure: {
      id: v.id,
      name: v.name,
      category: v.category,
      source: provenance.kind === "constructed" ? "constructed" : "vasculature",
      liftMm: 0,
      sourceLabels: hra?.sourceLabels ?? [],
      tissue,
      provenance,
    },
    attributes: { POSITION: merged.positions, NORMAL: merged.normals, COLOR_0: bakeColours(grid, occ, merged.positions, merged.normals, () => tissue) },
    index: merged.index,
  };
}

export function mergeMeshes(parts) {
  const vCount = parts.reduce((s, p) => s + p.positions.length / 3, 0);
  const iCount = parts.reduce((s, p) => s + p.index.length, 0);
  const positions = new Float32Array(vCount * 3), normals = new Float32Array(vCount * 3), index = new Uint32Array(iCount);
  const delta = parts.some((p) => p.delta) ? new Float32Array(vCount * 3) : null;
  const edge = parts.some((p) => p.edge) ? new Float32Array(vCount) : null;
  let vo = 0, io = 0;
  for (const p of parts) {
    positions.set(p.positions, vo * 3);
    normals.set(p.normals, vo * 3);
    if (delta && p.delta) delta.set(p.delta, vo * 3);
    if (edge && p.edge) edge.set(p.edge, vo);
    for (let i = 0; i < p.index.length; i++) index[io + i] = p.index[i] + vo;
    vo += p.positions.length / 3;
    io += p.index.length;
  }
  return { positions, normals, index, ...(delta ? { delta } : {}), ...(edge ? { edge } : {}) };
}

async function write(pieces) {
  const nodes = [];
  const structures = [];
  let triangles = 0, vertices = 0;
  for (const { structure, attributes, index, targets } of pieces) {
    const pos = toMetres(attributes.POSITION);
    const { centroid, radius } = bounds(pos);
    const { tissue, provenance, ...rest } = structure;
    nodes.push({
      name: structure.id,
      extras: { structureId: structure.id, tissue, provenance: provenance.kind },
      attributes: {
        POSITION: { data: pos, size: 3 },
        NORMAL: { data: attributes.NORMAL, size: 3 },
        COLOR_0: { data: attributes.COLOR_0, size: 4, normalized: true },
      },
      index,
      ...(targets ? { targets: targets.map((d) => ({ POSITION: { data: toMetres(d), size: 3 } })) } : {}),
    });
    structures.push({ ...rest, meshes: [structure.id], centroid, radius, tissue, provenance, colour: TISSUE[tissue].tint });
    triangles += index.length / 3;
    vertices += pos.length / 3;
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const tmp = resolve(OUT_DIR, `${ASSET_ID}.glb`);
  // Delivered compressed (compress.mjs): meshopt streams, 8-bit normals, vertices reordered.
  const bytes = await compressGlb(writeGlb(tmp, nodes, { extras: { asset: ASSET_ID } }));
  vertices = glbVertexCount(bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const file = `${ASSET_ID}.${sha256.slice(0, 10)}.glb`;
  for (const old of readdirSync(MODEL_DIR)) if (old.startsWith(`${ASSET_ID}.`) && old !== file) rmSync(resolve(MODEL_DIR, old));
  writeFileSync(resolve(MODEL_DIR, file), bytes);
  const manifest = {
    schemaVersion: 1,
    id: ASSET_ID,
    variant: "realism",
    title: "Composite educational heart (adult male reference)",
    asset: { url: `/models/explorer/${file}`, sha256, bytes: bytes.length, units: "m", axes: HRA_MANIFEST.asset.axes, triangles, vertices },
    sources: HRA_MANIFEST.sources,
    libraryCitation: HRA_MANIFEST.libraryCitation,
    build: "tools/heart-realism/build.mjs",
    modifications: [
      "Chambers and great vessels re-meshed from the HRA v1.2 surfaces: smoothed union, walls given thickness, open vessel ends rounded.",
      "Epicardial fat constructed in the grooves (procedural lobulation), kept clear of the pulmonary veins and the vessel crests.",
      "Coronary arteries and cardiac veins: HRA centrelines re-seated on the surface with textbook calibres; missing branches (second diagonal, obtuse marginals, septal origins, several veins) constructed. The HRA 'diagonal branch' follows the left AV groove and is shown as the circumflex.",
      "Interior constructed from published anatomy (references on each structure) in a frame measured on the model (cavities, valve openings, ventricular axes): papillary muscles, moderator band, crista terminalis, pectinate muscles, trabeculae carneae, septa, fossa ovalis, coronary ostia, all four valves and chordae tendineae.",
      "Valve leaflets and cusps are closed slabs about 1 mm thick; each valve (and the chordae) carries an 'open' morph target driven by the viewer's simplified beat. Chordae fan from each papillary head as a short trunk dividing into tapering branches.",
      "Sealed pockets of free space inside the wall smaller than 60 mm3 are filled, so section cut faces have no specks. Every surface set the section caps is closed (tools/heart-realism/review/closure.mjs).",
      "Vertex colours and ambient occlusion baked procedurally (no scanned or histological textures).",
    ],
    review: { status: "not-reviewed", note: "Not reviewed by an anatomy expert for CardioVanta." },
    structures,
    excluded: [],
    limitations: [
      {
        name: "Composite model",
        text: "Built from the Human Reference Atlas male heart (CC BY 4.0) with structures constructed from textbook anatomy. It is not a single-donor reconstruction.",
      },
      { name: "Procedural surfaces", text: "Colours and surface detail are procedural illustrations, not scanned or histological tissue." },
      {
        name: "Simplified animation",
        text: "The heartbeat, valve motion and blood flow are a simplified educational animation on one clock (72 bpm), not a haemodynamic simulation. Flow paths are constructed centrelines.",
      },
      {
        name: "Wall thickness",
        text: "Ventricular wall thickness comes from the HRA donor surfaces (left ventricle about 15-16 mm, right about 7-8 mm at mid-ventricle, measured by tools/heart-realism/review/walls.mjs); it is thicker than typical textbook values and was not altered.",
      },
    ],
    displayCorrections: [],
    preservedMeshes: [],
    previousAssets: [],
  };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  log(`wrote ${file} (${(bytes.length / 1e6).toFixed(1)} MB, ${nodes.length} structures, ${triangles} triangles)`);
}
