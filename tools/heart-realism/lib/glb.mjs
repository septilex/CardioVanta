// Minimal GLB reader and writer for the heart-realism pipeline (no dependencies).
import { readFileSync, writeFileSync } from "node:fs";

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPED = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

export function readGlb(path) {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));
  const accessor = (i) => {
    const a = json.accessors[i];
    const view = json.bufferViews[a.bufferView];
    const T = TYPED[a.componentType];
    const n = a.count * COMPONENTS[a.type];
    const offset = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const copy = new Uint8Array(n * T.BYTES_PER_ELEMENT);
    copy.set(bin.subarray(offset, offset + copy.byteLength));
    return new T(copy.buffer);
  };
  const meshes = [];
  json.nodes.forEach((node) => {
    if (node.mesh === undefined) return;
    const mesh = json.meshes[node.mesh];
    for (const prim of mesh.primitives) {
      const positions = Float32Array.from(accessor(prim.attributes.POSITION));
      const index = prim.indices !== undefined ? Uint32Array.from(accessor(prim.indices)) : null;
      meshes.push({ name: node.name ?? mesh.name, extras: node.extras ?? {}, positions, index, translation: node.translation });
    }
  });
  return { json, meshes };
}

/**
 * Writes a GLB. `nodes`: [{ name, extras, attributes: { POSITION: Float32Array, NORMAL, COLOR_0: Uint8Array (normalized,
 * VEC4), _WEIGHTS: ... }, index: Uint32Array }]. Each node becomes one mesh with one primitive and no material.
 */
export function writeGlb(path, nodes, { extras = {} } = {}) {
  const chunks = [];
  let byteLength = 0;
  const bufferViews = [];
  const accessors = [];
  const push = (typed, target) => {
    const pad = (4 - (byteLength % 4)) % 4;
    if (pad) {
      chunks.push(Buffer.alloc(pad));
      byteLength += pad;
    }
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes);
    byteLength += bytes.length;
    return bufferViews.length - 1;
  };
  const componentType = (typed) =>
    typed instanceof Float32Array ? 5126 : typed instanceof Uint32Array ? 5125 : typed instanceof Uint16Array ? 5123 : typed instanceof Int16Array ? 5122 : typed instanceof Uint8Array ? 5121 : 5120;
  const gltfNodes = [];
  const meshes = [];
  for (const node of nodes) {
    const attributes = {};
    for (const [name, spec] of Object.entries(node.attributes)) {
      const { data, size, normalized } = spec;
      const view = push(data, 34962);
      const count = data.length / size;
      const acc = { bufferView: view, componentType: componentType(data), count, type: Object.keys(COMPONENTS).find((k) => COMPONENTS[k] === size) };
      if (normalized) acc.normalized = true;
      if (name === "POSITION") {
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < data.length; i += 3) {
          for (let k = 0; k < 3; k++) {
            if (data[i + k] < min[k]) min[k] = data[i + k];
            if (data[i + k] > max[k]) max[k] = data[i + k];
          }
        }
        acc.min = min;
        acc.max = max;
      }
      accessors.push(acc);
      attributes[name] = accessors.length - 1;
    }
    const targets = (node.targets ?? []).map((target) => {
      const out = {};
      for (const [name, { data, size }] of Object.entries(target)) {
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < data.length; i += 3)
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], data[i + k]);
            max[k] = Math.max(max[k], data[i + k]);
          }
        accessors.push({ bufferView: push(data, 34962), componentType: componentType(data), count: data.length / size, type: "VEC3", min, max });
        out[name] = accessors.length - 1;
      }
      return out;
    });
    const indexView = push(node.index, 34963);
    accessors.push({ bufferView: indexView, componentType: componentType(node.index), count: node.index.length, type: "SCALAR" });
    meshes.push({
      name: node.name,
      primitives: [{ attributes, indices: accessors.length - 1, mode: node.mode ?? 4, ...(targets.length ? { targets } : {}) }],
      ...(targets.length ? { weights: targets.map(() => 0), extras: { targetNames: ["open"] } } : {}),
    });
    gltfNodes.push({ name: node.name, mesh: meshes.length - 1, extras: node.extras ?? {} });
  }
  const json = {
    asset: { version: "2.0", generator: "CardioVanta tools/heart-realism" },
    extras,
    scene: 0,
    scenes: [{ nodes: gltfNodes.map((_, i) => i) }],
    nodes: gltfNodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength }],
  };
  let jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
  let bin = Buffer.concat(chunks);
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
  const out = Buffer.concat([header, jh, jsonBuf, bh, bin]);
  writeFileSync(path, out);
  return out;
}
