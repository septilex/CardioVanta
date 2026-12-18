// Compresses the realism heart GLB for delivery (M7): EXT_meshopt_compression on every vertex and index stream, with
// normals quantised to 8 bits (KHR_mesh_quantization) and vertices reordered for locality (meshopt reorderMesh).
// Positions stay 32-bit floats (the section tool welds and slices them). The geometry is otherwise unchanged.
//   node tools/heart-realism/compress.mjs            re-compresses the served asset and updates its manifest
// build.mjs calls compressGlb() on every build.
//
// The encoder is meshoptimizer's JavaScript build, already installed (it ships with @types/three, a dev dependency); the
// decoder the browser uses ships with three.js (three/addons/libs/meshopt_decoder.module.js). No new dependency.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { MeshoptEncoder } from "meshoptimizer";
import { ROOT, log } from "./stages.mjs";

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function parseGlb(buffer) {
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8"));
  const binStart = 20 + jsonLength + 8;
  const bin = buffer.subarray(binStart, binStart + buffer.readUInt32LE(20 + jsonLength));
  return { json, bin };
}

function packGlb(json, bin) {
  let jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
  bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(jsonBuf.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bin.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, jsonBuf, bh, bin]);
}

/** Reads an accessor of an uncompressed GLB as a typed array copy (tightly packed). */
function read(json, bin, index) {
  const acc = json.accessors[index];
  const view = json.bufferViews[acc.bufferView];
  const size = SIZES[acc.type];
  const bytes = BYTES[acc.componentType];
  const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[acc.componentType];
  const stride = view.byteStride ?? size * bytes;
  const out = new T(acc.count * size);
  const src = bin.subarray((view.byteOffset ?? 0) + (acc.byteOffset ?? 0));
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const get = { 1: (o) => (T === Int8Array ? dv.getInt8(o) : dv.getUint8(o)), 2: (o) => (T === Int16Array ? dv.getInt16(o, true) : dv.getUint16(o, true)), 4: (o) => (T === Float32Array ? dv.getFloat32(o, true) : dv.getUint32(o, true)) }[bytes];
  for (let i = 0; i < acc.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = get(i * stride + k * bytes);
  return out;
}

/** Vertices in a GLB (every primitive's POSITION count). */
export function glbVertexCount(buffer) {
  const { json } = parseGlb(buffer);
  return json.meshes.reduce((sum, m) => sum + m.primitives.reduce((n, p) => n + json.accessors[p.attributes.POSITION].count, 0), 0);
}

/** Returns the compressed GLB (Buffer) for an uncompressed one made by lib/glb.mjs. */
export async function compressGlb(buffer) {
  await MeshoptEncoder.ready;
  const { json, bin } = parseGlb(buffer);
  if (json.extensionsUsed?.includes("EXT_meshopt_compression")) throw new Error("already compressed");
  const accessors = [];
  const bufferViews = [];
  const chunks = [];
  let packed = 0; // compressed bytes (GLB BIN, buffer 0)
  let fallback = 0; // uncompressed layout (buffer 1, never fetched)
  const stream = (data, stride, count, mode, target) => {
    const raw = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const encoded = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, mode);
    const pad = (4 - (packed % 4)) % 4;
    if (pad) {
      chunks.push(Buffer.alloc(pad));
      packed += pad;
    }
    fallback += (4 - (fallback % 4)) % 4;
    bufferViews.push({
      buffer: 1,
      byteOffset: fallback,
      byteLength: raw.byteLength,
      ...(mode === "ATTRIBUTES" ? { byteStride: stride } : {}),
      target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: packed, byteLength: encoded.byteLength, byteStride: stride, count, mode } },
    });
    chunks.push(Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength));
    packed += encoded.byteLength;
    fallback += raw.byteLength;
    return bufferViews.length - 1;
  };
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) {
      const pos = read(json, bin, prim.attributes.POSITION);
      const nor = read(json, bin, prim.attributes.NORMAL);
      const col = read(json, bin, prim.attributes.COLOR_0);
      const index = read(json, bin, prim.indices);
      const n = pos.length / 3;
      // reorder for locality (better compression and vertex-cache use)
      const indices = Uint32Array.from(index);
      const [remap, unique] = MeshoptEncoder.reorderMesh(indices, true, true);
      const P = new Float32Array(unique * 3);
      const N = new Int8Array(unique * 4);
      const C = new Uint8Array(unique * 4);
      for (let v = 0; v < n; v++) {
        const r = remap[v];
        if (r === 0xffffffff) continue;
        P.set(pos.subarray(3 * v, 3 * v + 3), 3 * r);
        const l = Math.hypot(nor[3 * v], nor[3 * v + 1], nor[3 * v + 2]) || 1;
        for (let k = 0; k < 3; k++) N[4 * r + k] = Math.round((nor[3 * v + k] / l) * 127);
        C.set(col.subarray(4 * v, 4 * v + 4), 4 * r);
      }
      const targets = (prim.targets ?? []).map((t) => {
        const d = read(json, bin, t.POSITION);
        const D = new Float32Array(unique * 3);
        for (let v = 0; v < n; v++) if (remap[v] !== 0xffffffff) D.set(d.subarray(3 * v, 3 * v + 3), 3 * remap[v]);
        const acc = json.accessors[t.POSITION];
        accessors.push({ bufferView: stream(D, 12, unique, "ATTRIBUTES", 34962), componentType: 5126, count: unique, type: "VEC3", min: acc.min, max: acc.max });
        return { POSITION: accessors.length - 1 };
      });
      const posAcc = json.accessors[prim.attributes.POSITION];
      accessors.push({ bufferView: stream(P, 12, unique, "ATTRIBUTES", 34962), componentType: 5126, count: unique, type: "VEC3", min: posAcc.min, max: posAcc.max });
      const iPos = accessors.length - 1;
      accessors.push({ bufferView: stream(N, 4, unique, "ATTRIBUTES", 34962), componentType: 5120, normalized: true, count: unique, type: "VEC3" });
      const iNor = accessors.length - 1;
      accessors.push({ bufferView: stream(C, 4, unique, "ATTRIBUTES", 34962), componentType: 5121, normalized: true, count: unique, type: "VEC4" });
      const iCol = accessors.length - 1;
      const small = unique <= 65535;
      const I = small ? Uint16Array.from(indices) : indices;
      accessors.push({ bufferView: stream(I, small ? 2 : 4, I.length, "TRIANGLES", 34963), componentType: small ? 5123 : 5125, count: I.length, type: "SCALAR" });
      prim.attributes = { POSITION: iPos, NORMAL: iNor, COLOR_0: iCol };
      if (targets.length) prim.targets = targets;
      prim.indices = accessors.length - 1;
    }
  }
  json.accessors = accessors;
  json.bufferViews = bufferViews;
  json.buffers = [{ byteLength: packed }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  json.extensionsUsed = ["EXT_meshopt_compression", "KHR_mesh_quantization"];
  json.extensionsRequired = ["EXT_meshopt_compression", "KHR_mesh_quantization"];
  return packGlb(json, Buffer.concat(chunks));
}

// Standalone: re-compress the served realism asset in place (new hashed name) and update its manifest.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/heart-realism/compress.mjs")) {
  const MODEL_DIR = resolve(ROOT, "public/models/explorer");
  const MANIFEST = resolve(ROOT, "src/content/anatomy/heart-male-realism.v2.json");
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const current = resolve(ROOT, "public", manifest.asset.url.replace(/^\//, ""));
  const before = readFileSync(current);
  const bytes = await compressGlb(before);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const file = `heart-male-realism-v2.${sha256.slice(0, 10)}.glb`;
  writeFileSync(resolve(MODEL_DIR, file), bytes);
  for (const old of readdirSync(MODEL_DIR)) if (old.startsWith("heart-male-realism-v2.") && old !== file) rmSync(resolve(MODEL_DIR, old));
  manifest.asset.url = `/models/explorer/${file}`;
  manifest.asset.sha256 = sha256;
  manifest.asset.bytes = bytes.length;
  manifest.asset.vertices = glbVertexCount(bytes);
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  log(`compressed ${(before.length / 1e6).toFixed(1)} MB -> ${(bytes.length / 1e6).toFixed(1)} MB: ${file}`);
}
