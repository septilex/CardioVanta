// Review capture for heart anatomy v3 (needs playwright-core resolvable from the working directory and Chrome).
// node v3.mjs <actions.json>   actions: [{url}, {cam:[target,position]}, {click:selector}, {wait:ms}, {shot:path, full?:bool}, {eval:js}]
const pw = await import("playwright-core"); const { chromium } = pw.default ?? pw;
import { readFileSync } from "node:fs";
const actions = JSON.parse(readFileSync(process.argv[2], "utf8"));
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message));
p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 300)); });
for (const a of actions) {
  if (a.url) {
    await p.goto(a.url, { waitUntil: "domcontentloaded", timeout: 180000 });
    await p.waitForFunction(() => document.querySelector(".hx-viewport")?.getAttribute("data-viewer-state") === "ready" && !!window.__hxReview, null, { timeout: 180000 }).catch(async (e) => { console.log("NOT READY", await p.evaluate(() => document.querySelector(".hx-viewport")?.outerHTML.slice(0, 400))); throw e; });
    await p.waitForTimeout(1500);
  }
  if (a.cam) { await p.evaluate((c) => window.__hxReview.setCamera(c[0], c[1]), a.cam); await p.waitForTimeout(400); }
  if (a.click) { await p.click(a.click); await p.waitForTimeout(a.after ?? 1800); }
  if (a.wait) await p.waitForTimeout(a.wait);
  if (a.eval) console.log("EVAL", JSON.stringify(await p.evaluate(a.eval)));
  if (a.shot) { await (a.full ? p.screenshot({ path: a.shot }) : p.locator(".hx-viewport").screenshot({ path: a.shot })); console.log("shot", a.shot); }
}
await b.close();
