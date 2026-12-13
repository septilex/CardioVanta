// Procedural surface-detail textures for the realism heart (M4): tileable normal maps generated from periodic noise,
// written as PNG. Nothing here is scanned or photographed. Run: node tools/heart-realism/textures.mjs
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";
import { ROOT } from "./stages.mjs";

const OUT = resolve(ROOT, "public/models/explorer/realism-textures");
const SIZE = 512;

// ── periodic noise on a SIZE x SIZE tile

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);

/** Value noise with `px` x `py` lattice cells across the tile (so it wraps). u, v in [0, 1). */
function pnoise(u, v, px, py, seed) {
  const x = u * px;
  const y = v * py;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = fade(x - i);
  const fy = fade(y - j);
  const w = (a, n) => ((a % n) + n) % n;
  const h = (a, b) => hash2(w(a, px), w(b, py), seed);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * fx;
  const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * fx;
  return (a + (b - a) * fy) * 2 - 1;
}

function pfbm(u, v, px, py, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * pnoise(u, v, px << o, py << o, seed + o * 17);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Periodic cellular noise: [f1, f2] in cell units, `cells` x `cells` feature points across the tile. */
function pworley(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const i = Math.floor(x);
  const j = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      const ci = i + a;
      const cj = j + b;
      const wi = ((ci % cells) + cells) % cells;
      const wj = ((cj % cells) + cells) % cells;
      const d = Math.hypot(ci + hash2(wi, wj, seed) - x, cj + hash2(wi, wj, seed + 1) - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) f2 = d;
    }
  return [f1, f2];
}

// ── height fields (u, v in [0, 1)); each returns roughly [-1, 1]

const HEIGHTS = {
  // Myocardium under the epicardium: fine fibre striation along one direction, with a soft irregular undulation.
  muscle: (u, v) => {
    const warp = 0.04 * pfbm(u, v, 3, 3, 2, 5);
    const fibres = pfbm(u + warp, v, 6, 20, 3, 11);
    const broad = pfbm(u, v, 5, 5, 3, 23);
    const grain = pfbm(u, v, 32, 32, 2, 29);
    return 0.4 * fibres + 0.4 * broad + 0.2 * grain;
  },
  // Fat: rounded lobules with shallow seams, plus a little grain.
  fat: (u, v) => {
    const [f1, f2] = pworley(u, v, 9, 31);
    const lobe = 1 - Math.min(1, f1 * f1 * 1.6);
    const seam = Math.min(1, (f2 - f1) * 4);
    return 0.75 * lobe * seam + 0.25 * pfbm(u, v, 24, 24, 2, 37) - 0.35;
  },
  // Vessel adventitia: faint longitudinal fibres.
  vessel: (u, v) => 0.6 * pfbm(u, v, 6, 40, 3, 41) + 0.4 * pfbm(u, v, 8, 8, 2, 43),
  // Valve leaflets and chordae: fine collagen lines.
  valve: (u, v) => 0.7 * pfbm(u, v, 3, 64, 3, 47) + 0.3 * pfbm(u, v, 10, 10, 2, 53),
  // Endocardium: smooth and wet, only a gentle undulation.
  endo: (u, v) => pfbm(u, v, 4, 4, 4, 59),
};

function normalMap(height, strength) {
  const h = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = height(x / SIZE, y / SIZE);
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  const at = (x, y) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const o = (y * SIZE + x) * 3;
      rgb[o] = Math.round((0.5 - (0.5 * dx) / len) * 255);
      rgb[o + 1] = Math.round((0.5 - (0.5 * dy) / len) * 255);
      rgb[o + 2] = Math.round((0.5 + 0.5 / len) * 255);
    }
  return rgb;
}

// ── minimal PNG encoder (8-bit RGB, no filtering)

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(rgb, w, h) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.subarray(y * w * 3, (y + 1) * w * 3)).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const STRENGTH = { muscle: 22, fat: 14, vessel: 16, valve: 18, endo: 10 };

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith(".png")) rmSync(resolve(OUT, f));
const written = {};
for (const [name, height] of Object.entries(HEIGHTS)) {
  const data = png(normalMap(height, STRENGTH[name]), SIZE, SIZE);
  const file = `${name}-normal.${createHash("sha256").update(data).digest("hex").slice(0, 8)}.png`;
  writeFileSync(resolve(OUT, file), data);
  written[name] = file;
  console.log(file, (data.length / 1024).toFixed(0), "KB");
}
// Keep the viewer's list of files (src/lib/explorer/engine/realism/tissue.ts) in step with what was written.
const TISSUE_TS = resolve(ROOT, "src/lib/explorer/engine/realism/tissue.ts");
let ts = readFileSync(TISSUE_TS, "utf8");
for (const [name, file] of Object.entries(written)) ts = ts.replace(new RegExp(`(\\n\\s*${name}: )"${name}-normal\\.[0-9a-f]+\\.png"`), `$1"${file}"`);
writeFileSync(TISSUE_TS, ts);
writeFileSync(resolve(OUT, "textures.json"), JSON.stringify({ generator: "tools/heart-realism/textures.mjs", kind: "procedural normal maps", size: SIZE, files: written }, null, 2) + "\n");
