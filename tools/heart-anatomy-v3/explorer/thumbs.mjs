// node tools/heart-anatomy-v3/explorer/thumbs.mjs <outDir> [baseUrl]
// Renders one Inspect-view picture per structure, and one per cut, from the running Explorer (?review exposes the
// viewer). Then run shrink_thumbs.py to crop, resize and quantise them into public/explorer/thumbs.
import { readFileSync } from "node:fs";
const pw = await import("playwright-core");
const { chromium } = pw.default ?? pw;
const [out, base = "http://127.0.0.1:3420"] = process.argv.slice(2);
const M = JSON.parse(readFileSync(new URL("../../../src/content/anatomy/heart-anatomy-v3.json", import.meta.url), "utf8"));
const chrome = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const b = await chromium.launch({ executablePath: chrome, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(`${base}/explorer?review`, { waitUntil: "domcontentloaded", timeout: 180000 });
await p.waitForFunction(() => document.querySelector(".ux-viewport")?.getAttribute("data-viewer-state") === "ready" && !!window.__hxReview, null, { timeout: 180000 });
await p.addStyleTag({ content: ".ux-tag,.ux-leaders,.ux-stage-chip,.ux-notice,.ux-full,.ux-back{display:none!important}.ux-stage-card{background:#fbeee7!important}" });
const square = async (file, scale) => {
  const box = await p.locator(".ux-viewport").boundingBox();
  const side = Math.min(box.width, box.height) * scale;
  await p.screenshot({ path: file, clip: { x: box.x + (box.width - side) / 2, y: box.y + (box.height - side) / 2, width: side, height: side } });
};
const rest = () => p.waitForFunction(() => document.querySelector(".ux-viewport")?.getAttribute("data-moving") === "false", null, { timeout: 8000 }).catch(() => {});
const hiddenLayer = { conduction: "conduction", pericardium: "pericardium" };
for (const s of process.env.ONLY_CUTS ? [] : M.structures) {
  await p.evaluate(([id, layer]) => {
    const v = window.__hxReview;
    v.inspect(null);
    for (const l of ["conduction", "pericardium"]) v.setLayer(l, l === layer);
    v.setLayer("fat", true);
    v.setLayer("coronary", true);
    v.inspect(id);
  }, [s.id, hiddenLayer[s.category] ?? ""]);
  await p.waitForTimeout(400);
  await rest();
  await p.waitForTimeout(500);
  await square(`${out}/${s.id}.png`, 0.92);
}
await p.evaluate(() => {
  const v = window.__hxReview;
  v.inspect(null);
  v.select(null);
  for (const l of ["conduction", "pericardium"]) v.setLayer(l, false); // the last structures rendered turned one on
});
for (const c of ["four-chamber", "short-axis", "valve-plane"]) {
  await p.evaluate((cut) => window.__hxReview.setCut(cut), c);
  await p.waitForTimeout(3500);
  await square(`${out}/cut-${c}.png`, 0.9);
}
// The four cards under the workspace: the opened left ventricle, two cuts and the whole heart, from the same model.
const card = async (name) => {
  const box = await p.locator(".ux-viewport").boundingBox();
  const h = box.height * 0.86;
  const w = h * 1.16;
  await p.screenshot({ path: `${out}/card-${name}.png`, clip: { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h } });
};
for (const [name, cut] of [["inside", "inside-left-ventricle"], ["flow", "valve-plane"], ["layers", "short-axis"], ["cycle", null]]) {
  await p.evaluate((c) => { window.__hxReview.setCut(c); if (!c) window.__hxReview.resetView(); }, cut);
  await p.waitForTimeout(3500);
  await card(name);
}
console.log("done", M.structures.length + 3);
await b.close();
