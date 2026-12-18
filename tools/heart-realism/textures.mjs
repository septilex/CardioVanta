// Procedural surface-detail textures for the Explorer hearts: tileable normal and tint maps generated from periodic noise,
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

/** Periodic rounded lobules, `cells` x `cells` across the tile: about 1 at a lobule's centre, falling softly to 0 in the seams. */
function plobules(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const i = Math.floor(x);
  const j = Math.floor(y);
  let sum = 0;
  for (let a = -2; a <= 2; a++)
    for (let b = -2; b <= 2; b++) {
      const ci = i + a;
      const cj = j + b;
      const wi = ((ci % cells) + cells) % cells;
      const wj = ((cj % cells) + cells) % cells;
      const dx = ci + 0.15 + 0.7 * hash2(wi, wj, seed) - x;
      const dy = cj + 0.15 + 0.7 * hash2(wi, wj, seed + 1) - y;
      sum += Math.exp(-9 * (dx * dx + dy * dy));
    }
  return Math.max(0, 1 + Math.log(sum) / 5);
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
    const warp = 0.02 * pfbm(u, v, 6, 6, 2, 33);
    return 0.9 * plobules(u + warp, v - warp, 9, 31) + 0.1 * pfbm(u, v, 24, 24, 2, 37) - 0.5;
  },
  // Vessel adventitia: faint longitudinal fibres.
  vessel: (u, v) => 0.6 * pfbm(u, v, 6, 40, 3, 41) + 0.4 * pfbm(u, v, 8, 8, 2, 43),
  // Valve leaflets and chordae: fine collagen lines.
  valve: (u, v) => 0.7 * pfbm(u, v, 3, 64, 3, 47) + 0.3 * pfbm(u, v, 10, 10, 2, 53),
  // Endocardium: smooth and wet, only a gentle undulation.
  endo: (u, v) => pfbm(u, v, 4, 4, 4, 59),
};

// ── tint fields: colour relative to the tissue's own, per channel (0 = unchanged, 0.1 = 10% lighter)

const TINTS = {
  // Muscle and lining: soft, broad variation of depth, a little stronger in green and blue so darker parts look redder.
  muscle: (u, v) => {
    const n = 0.7 * pfbm(u, v, 4, 4, 3, 61) + 0.3 * pfbm(u, v, 14, 14, 2, 67);
    return [0.16 * n, 0.24 * n, 0.22 * n];
  },
  // Fat: paler lobule centres and warmer seams on the same cells as the fat normal map, with a slow drift between them.
  fat: (u, v) => {
    const warp = 0.02 * pfbm(u, v, 6, 6, 2, 33);
    const lobe = plobules(u + warp, v - warp, 9, 31) - 0.5;
    const drift = pfbm(u, v, 3, 3, 3, 71);
    return [0.1 * lobe + 0.06 * drift, 0.2 * lobe + 0.12 * drift, 0.3 * lobe + 0.16 * drift];
  },
  // Great vessel wall: faint mottling, no streaks.
  vessel: (u, v) => {
    const n = 0.6 * pfbm(u, v, 5, 5, 3, 73) + 0.4 * pfbm(u, v, 18, 18, 2, 79);
    return [0.16 * n, 0.26 * n, 0.24 * n];
  },
};

/** Mid grey = unchanged; every channel is centred on its own mean, so a tint never shifts the tissue's average colour. */
function tintMap(tint) {
  const v = new Float32Array(SIZE * SIZE * 3);
  const mean = [0, 0, 0];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      tint(x / SIZE, y / SIZE).forEach((c, k) => {
        v[(y * SIZE + x) * 3 + k] = c;
        mean[k] += c / (SIZE * SIZE);
      });
  return Uint8Array.from(v, (c, i) => Math.max(0, Math.min(255, Math.round(127.5 * (1 + c - mean[i % 3])))));
}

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
function write(key, label, rgb) {
  const data = png(rgb, SIZE, SIZE);
  const file = `${label}.${createHash("sha256").update(data).digest("hex").slice(0, 8)}.png`;
  writeFileSync(resolve(OUT, file), data);
  written[key] = file;
  console.log(file, (data.length / 1024).toFixed(0), "KB");
}
for (const [name, height] of Object.entries(HEIGHTS)) write(name, `${name}-normal`, normalMap(height, STRENGTH[name]));
for (const [name, tint] of Object.entries(TINTS)) write(`${name}Tint`, `${name}-tint`, tintMap(tint));
// Keep the viewer's list of files (src/lib/explorer/engine/realism/tissue.ts) in step with what was written.
const TISSUE_TS = resolve(ROOT, "src/lib/explorer/engine/realism/tissue.ts");
let ts = readFileSync(TISSUE_TS, "utf8");
for (const [name, file] of Object.entries(written)) ts = ts.replace(new RegExp(`(\\n\\s*${name}: )"[a-z]+-(?:normal|tint)\\.[0-9a-f]+\\.png"`), `$1"${file}"`);
writeFileSync(TISSUE_TS, ts);
writeFileSync(resolve(OUT, "textures.json"), JSON.stringify({ generator: "tools/heart-realism/textures.mjs", kind: "procedural normal and tint maps", size: SIZE, files: written }, null, 2) + "\n");
