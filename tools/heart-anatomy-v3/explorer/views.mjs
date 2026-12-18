// node tools/heart-anatomy-v3/explorer/views.mjs [baseUrl]
// Measures how many pixels of each inner structure the Inside and Cut views show, from the running Explorer (?review
// exposes the viewer), into src/content/anatomy/heart-anatomy-v3.views.json. "Show inside" opens the view it picks there.
import { readFileSync, writeFileSync } from "node:fs";
const pw = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const { chromium } = pw.default ?? pw;
const base = process.argv[2] ?? "http://127.0.0.1:3420";
const content = new URL("../../../src/content/anatomy/", import.meta.url);
const M = JSON.parse(readFileSync(new URL("heart-anatomy-v3.json", content), "utf8"));
const INNER = new Set(["septum", "valve", "internal", "fibrous", "conduction"]);
const OUTER = new Set(["ligamentum-arteriosum"]); // fibrous, but outside the heart
const VIEWS = ["inside-right-atrium", "inside-right-ventricle", "inside-left-atrium", "inside-left-ventricle", "four-chamber", "short-axis", "valve-plane"];
const b = await chromium.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
await p.goto(`${base}/explorer?review`, { waitUntil: "domcontentloaded", timeout: 180000 });
await p.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready" && !!window.__hxReview, null, { timeout: 180000 });
const inner = M.structures.filter((s) => INNER.has(s.category) && !OUTER.has(s.id));
const views = Object.fromEntries(inner.map((s) => [s.id, {}]));
for (const layer of [false, true]) {
  // The conduction system is a hidden layer: measured in a second pass, so it does not cover the others.
  await p.evaluate((on) => window.__hxReview.setLayer("conduction", on), layer);
  for (const view of VIEWS) {
    await p.evaluate((v) => { window.__hxReview.select(null); window.__hxReview.setCut(v); }, view);
    await p.waitForTimeout(2000);
    const ids = inner.filter((s) => (s.category === "conduction") === layer).map((s) => s.id);
    for (const l of await p.evaluate((i) => window.__hxReview.locate(i), ids)) views[l.id][view] = l.pixels;
  }
}
writeFileSync(new URL("heart-anatomy-v3.views.json", content), JSON.stringify({ method: "Visible pixels of each inner structure in each opened view, 1440 x 900 window (tools/heart-anatomy-v3/explorer/views.mjs).", model: M.asset.sha256, views }, null, 1) + "\n");
console.log(inner.length, "structures; in no view:", inner.filter((s) => !Object.values(views[s.id]).some((n) => n >= 40)).map((s) => s.id).join(", "));
await b.close();
