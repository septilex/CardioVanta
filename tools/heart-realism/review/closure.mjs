// Checks that every surface the section caps is closed (each edge shared by exactly two triangles, after welding
// vertices at the same position): the wall pieces together, the fat, each vessel, each valve and the chordae.
// Usage: node tools/heart-realism/review/closure.mjs [manifest]
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const manifest = JSON.parse(readFileSync(process.argv[2] ?? "src/content/anatomy/heart-male-realism.v2.json", "utf8"));
const buffer = readFileSync(resolve("public", "." + manifest.asset.url));
await MeshoptDecoder.ready;
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), "");
const meshes = new Map();
gltf.scene.traverse((o) => o.isMesh && meshes.set(o.name, o));
const wall = new Set(["chamber", "great-vessel", "internal"]);
const groups = new Map();
for (const s of manifest.structures) {
  const key = wall.has(s.category) && s.tissue !== "chorda" ? "wall (all pieces)" : s.id;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(...s.meshes.map((m) => meshes.get(m)));
}
let bad = 0;
for (const [name, list] of groups) {
  const weld = new Map();
  const edges = new Map();
  let tris = 0;
  for (const mesh of list) {
    const p = mesh.geometry.getAttribute("position");
    const ids = [];
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(6)},${p.getY(i).toFixed(6)},${p.getZ(i).toFixed(6)}`;
      if (!weld.has(k)) weld.set(k, weld.size);
      ids.push(weld.get(k));
    }
    const index = mesh.geometry.getIndex();
    for (let t = 0; t < index.count; t += 3) {
      const v = [ids[index.getX(t)], ids[index.getX(t + 1)], ids[index.getX(t + 2)]];
      if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
      tris++;
      for (let e = 0; e < 3; e++) {
        const a = v[e], b = v[(e + 1) % 3];
        const k = a < b ? `${a}_${b}` : `${b}_${a}`;
        edges.set(k, (edges.get(k) ?? 0) + 1);
      }
    }
  }
  let open = 0, over = 0;
  for (const c of edges.values()) {
    if (c === 1) open++;
    else if (c > 2) over++;
  }
  if (open || over) bad++;
  console.log(`${open || over ? "OPEN  " : "closed"} ${name}: ${tris} triangles, ${open} open edges, ${over} edges shared by >2`);
}
console.log(bad ? `${bad} surface set(s) not closed` : "all surface sets closed");
