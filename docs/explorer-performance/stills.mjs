// The heart at rest from fixed cameras, to compare builds: node stills.mjs <url> <out folder>
import { createRequire } from "node:module"; import { mkdirSync } from "node:fs";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)("playwright-core");
const [url, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.BRAVE ?? `${process.env.LOCALAPPDATA}/BraveSoftware/Brave-Browser/Application/brave.exe`, headless: false, args: ["--window-position=0,0", "--window-size=1480,1020", "--disable-backgrounding-occluded-windows"] });
const open = async (width, height) => { const p = await b.newPage({ viewport: { width, height }, reducedMotion: "reduce" }); await p.goto(`${url}?review=1`); await p.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready", null, { timeout: 120000 }); await p.waitForTimeout(1500); return p; };
const set = async (p, size) => {
  const shot = async (n) => { await p.mouse.move(p.viewportSize().width - 60, p.viewportSize().height - 30); await p.waitForTimeout(1400); await p.locator(".ux-stage").screenshot({ path: `${out}/${size}-${n}.png` }); };
  await shot("front");
  for (const n of ["left", "back"]) { await p.evaluate(() => window.__hxReview.turn(90)); await shot(n); }
  await p.evaluate(() => window.__hxReview.resetView());
  await p.click('#ux-tree [data-structure-id="right-ventricle"]'); await shot("selected");
  await p.getByTestId("ux-isolate").click(); await shot("inspect");
  await p.keyboard.press("Escape"); await p.waitForTimeout(600);
  for (const m of ["inside", "cut", "outside"]) { await p.click(`[data-mode="${m}"]`); await shot(m); }
};
for (const [w, h] of [[1440, 900], [1280, 720]]) { const p = await open(w, h); await set(p, `${w}x${h}`); await p.close(); }
const p = await open(1440, 900); await p.setViewportSize({ width: 1200, height: 640 }); await p.waitForTimeout(300); await p.setViewportSize({ width: 1440, height: 900 }); await set(p, "resized"); await b.close();
