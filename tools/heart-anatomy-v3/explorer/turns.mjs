// node tools/heart-anatomy-v3/explorer/turns.mjs [baseUrl]
// How far to turn the upright heart so each outer structure can be seen, measured from the running Explorer (?review
// exposes the viewer), into src/content/anatomy/heart-anatomy-v3.turns.json. The chat page turns by it (HeartScene.tsx).
import { readFileSync, writeFileSync } from "node:fs";
const pw = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const { chromium } = pw.default ?? pw;
const base = process.argv[2] ?? "http://127.0.0.1:3000";
const content = new URL("../../../src/content/anatomy/", import.meta.url);
const M = JSON.parse(readFileSync(new URL("heart-anatomy-v3.json", content), "utf8"));
const INNER = Object.keys(JSON.parse(readFileSync(new URL("heart-anatomy-v3.views.json", content), "utf8")).views);
const HIDDEN = new Set(["pericardium", "conduction"]);
const TURNS = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180]; // the smallest turn that will do comes first
const b = await chromium.launch({ headless: false, executablePath: process.env.BRAVE ?? `${process.env.LOCALAPPDATA}/BraveSoftware/Brave-Browser/Application/brave.exe`, args: ["--window-position=0,0", "--window-size=1480,1000", "--disable-backgrounding-occluded-windows"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
await p.goto(`${base}/explorer?review`, { waitUntil: "domcontentloaded" });
await p.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready" && !!window.__hxReview, null, { timeout: 90000 });
const ids = M.structures.filter((s) => !INNER.includes(s.id) && !HIDDEN.has(s.category)).map((s) => s.id);
const seen = Object.fromEntries(ids.map((id) => [id, {}]));
for (const turn of TURNS) {
  await p.evaluate((t) => { window.__hxReview.resetView(); window.__hxReview.turn(t); }, turn);
  await p.waitForTimeout(900);
  for (const l of await p.evaluate((i) => window.__hxReview.locate(i), ids)) seen[l.id][turn] = l.pixels;
}
const turns = Object.fromEntries(ids.map((id) => {
  const best = Math.max(0, ...Object.values(seen[id]));
  return [id, TURNS.find((t) => (seen[id][t] ?? 0) >= best * 0.7 && best > 0) ?? 0];
}));
writeFileSync(new URL("heart-anatomy-v3.turns.json", content), JSON.stringify({ method: "Degrees to turn the upright heart from its front view: the smallest of twelve turns that shows at least 70% of the most any of them shows, 1440 x 900 window (tools/heart-anatomy-v3/explorer/turns.mjs).", model: M.asset.sha256, turns }, null, 1) + "\n");
console.log(turns);
await b.close();
