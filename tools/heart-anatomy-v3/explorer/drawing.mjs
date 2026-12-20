// node tools/heart-anatomy-v3/explorer/drawing.mjs [baseUrl]      (BRAVE, PLAYWRIGHT: paths, if they are elsewhere)
// Measures two facts the viewer uses to leave work out, into src/content/anatomy/heart-anatomy-v3.drawing.json:
// - openPieces: structures whose surface is closed only together with its neighbours (a wall cut into pieces), so a cut
//   has to count them even where its plane misses them;
// - neverOutside: structures that show in no pixel of the whole, uncut heart, from 240 directions at two distances.
// Run it again after the model is rebuilt. The model is only read.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
const pw = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const { chromium } = pw.default ?? pw;
const base = process.argv[2] ?? "http://127.0.0.1:3420";
const content = new URL("../../../src/content/anatomy/", import.meta.url);
const M = JSON.parse(readFileSync(new URL("heart-anatomy-v3.json", content), "utf8"));

const file = readFileSync(resolve("public", "." + M.asset.url));
await MeshoptDecoder.ready;
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
const meshes = new Map();
gltf.scene.traverse((o) => o.isMesh && meshes.set(o.name, o));
/** Edges not run through equally often in both directions: 0 for a closed, consistently wound surface. */
function unbalanced(mesh) {
  const weld = new Map();
  const p = mesh.geometry.getAttribute("position");
  const ids = Array.from({ length: p.count }, (_, i) => {
    const k = `${p.getX(i).toFixed(6)},${p.getY(i).toFixed(6)},${p.getZ(i).toFixed(6)}`;
    if (!weld.has(k)) weld.set(k, weld.size);
    return weld.get(k);
  });
  const edges = new Map();
  const index = mesh.geometry.getIndex();
  for (let t = 0; t < index.count; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = ids[index.getX(t + e)], b = ids[index.getX(t + ((e + 1) % 3))];
      if (a !== b) edges.set(a < b ? `${a}_${b}` : `${b}_${a}`, (edges.get(a < b ? `${a}_${b}` : `${b}_${a}`) ?? 0) + (a < b ? 1 : -1));
    }
  return [...edges.values()].filter((n) => n !== 0).length;
}
const open = M.structures.map((s) => [s.id, s.meshes.reduce((n, m) => n + unbalanced(meshes.get(m)), 0)]).filter(([, n]) => n > 0);
console.log("open pieces:", open.map(([id, n]) => `${id} (${n})`).join(", "));

const b = await chromium.launch({ executablePath: process.env.BRAVE ?? `${process.env.LOCALAPPDATA}/BraveSoftware/Brave-Browser/Application/brave.exe`, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
await page.goto(`${base}/explorer?review`);
await page.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready" && !!window.__hxReview, null, { timeout: 180000 });
await page.waitForTimeout(1500);
const ids = M.structures.map((s) => s.id);
const seen = await page.evaluate(async (ids) => {
  const v = window.__hxReview;
  v.skipOutside?.clear(); // draw everything while measuring
  v.setLayer("conduction", true);
  const { center, radius } = v.bounds;
  const home = v.camera.position.distanceTo(center);
  const seen = new Set();
  for (const distance of [home, radius * 0.92])
    for (let i = 0; i < 240; i++) {
      const y = 1 - (2 * (i + 0.5)) / 240, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      v.setCamera(center.toArray(), [center.x + distance * r * Math.cos(a), center.y + distance * y, center.z + distance * r * Math.sin(a)]);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (const l of v.locate(ids)) seen.add(l.id);
    }
  return [...seen];
}, ids);
// The pericardium is its own layer around the heart: hidden in this measurement, but outside when it is shown.
const unseen = M.structures.filter((s) => s.category !== "pericardium" && !seen.includes(s.id)).map((s) => s.id);
// A part nobody sees can still keep light or shadow off one that is seen. Those that change any pixel are drawn after all.
const felt = await page.evaluate(async (unseen) => {
  const v = window.__hxReview, gl = v.renderer.getContext(), skip = v.skipOutside, felt = new Set();
  v.setLayer("conduction", false);
  const { center, radius } = v.bounds;
  const home = v.camera.position.distanceTo(center);
  const draw = (ids) => {
    skip.clear();
    for (const id of ids) skip.add(id);
    v.shadowDrawn = "";
    v.stepParts(16);
    v.draw();
    const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  const same = (a, c) => a.every((value, i) => Math.abs(value - c[i]) <= 2);
  for (const distance of [home, radius * 1.3])
    for (let i = 0; i < 720; i++) {
      const y = 1 - (2 * (i + 0.5)) / 720, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      v.camera.position.set(center.x + distance * r * Math.cos(a), center.y + distance * y, center.z + distance * r * Math.sin(a));
      v.camera.lookAt(center);
      v.camera.updateMatrixWorld();
      const all = draw([]);
      if (same(draw(unseen.filter((id) => !felt.has(id))), all)) continue;
      for (const id of unseen) if (!felt.has(id) && !same(draw([id]), all)) felt.add(id);
    }
  return [...felt];
}, unseen);
await b.close();
console.log("unseen, but change the light on what is seen:", felt.join(", "));
const never = unseen.filter((id) => !felt.includes(id));
console.log(never.length, "never seen from outside:", never.join(", "));
writeFileSync(new URL("heart-anatomy-v3.drawing.json", content), JSON.stringify({ method: "tools/heart-anatomy-v3/explorer/drawing.mjs", model: M.asset.sha256, openPieces: open.map(([id]) => id), neverOutside: never }, null, 1) + "\n");
