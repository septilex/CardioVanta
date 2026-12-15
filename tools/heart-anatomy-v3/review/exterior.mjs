// The heart alone from six fixed directions (Phase D1) and three close-ups of the grooves (Phase D2), through the real
// page, for before/after comparisons of its exterior.
// node tools/heart-anatomy-v3/review/exterior.mjs <outDir> [baseUrl]
// Same needs as look.mjs. The camera is the page's own front view, turned by fixed steps with the engine's turn().
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const [out, base = "http://127.0.0.1:3420"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const VIEWS = { anterior: 0, "left-oblique": 45, left: 90, posterior: 180, right: 270, "right-oblique": 315 };
// Close-ups: what is looked at and from where, in millimetres (+X body-left, +Y posterior, +Z superior).
const CLOSE = {
  "close-anterior-groove": [[30, -32, -4], [62, -190, 18]],
  "close-crux": [[2, 14, -30], [-4, 128, -150]],
  "close-right-groove": [[-30, -32, -2], [-100, -180, 20]],
};
const metres = ([x, y, z]) => [x / 1000, z / 1000, -y / 1000];

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
page.on("console", (m) => /error|warn/.test(m.type()) && console.log(m.type().toUpperCase(), m.text().slice(0, 400)));
await page.goto(`${base}/explorer?review=1`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.waitForFunction(() => ["ready", "error"].includes(document.querySelector(".ux-viewport")?.dataset.viewerState), null, { timeout: 180000 });
console.log("viewer", await page.evaluate(() => document.querySelector(".ux-viewport").dataset.viewerState));
await page.addStyleTag({ content: "nextjs-portal { display: none } .ux-stage-wrap > :not(.ux-viewport), .ux-viewport > :not(.ux-stage) { visibility: hidden !important }" });
await page.waitForTimeout(800);
await page.evaluate(() => window.__hxReview.select(null));
let at = 0;
for (const [name, degrees] of Object.entries(VIEWS)) {
  if (degrees !== at) await page.evaluate((d) => window.__hxReview.turn(d), degrees - at);
  at = degrees;
  await page.waitForTimeout(1200);
  await page.locator(".ux-viewport").screenshot({ path: `${out}/${name}.png` });
}
for (const [name, [target, from]] of Object.entries(CLOSE)) {
  await page.evaluate(([t, p]) => window.__hxReview.setCamera(t, p), [metres(target), metres(from)]);
  await page.waitForTimeout(1200);
  await page.locator(".ux-viewport").screenshot({ path: `${out}/${name}.png` });
}
await browser.close();
