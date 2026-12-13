// Captures the fixed review presets (presets.mjs) from a running explorer at 1440×900.
//   node tools/heart-realism/review/capture.mjs <outDir> [baseUrl] [model]
// playwright-core is not a project dependency: set PLAYWRIGHT_CORE to its package directory (or have it resolvable).
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PRESETS } from "./presets.mjs";

const [outDir, baseUrl = "http://127.0.0.1:3410", model = ""] = process.argv.slice(2);
const pw = process.env.PLAYWRIGHT_CORE
  ? await import(pathToFileURL(createRequire(import.meta.url).resolve(process.env.PLAYWRIGHT_CORE)).href)
  : await import("playwright-core");
const { chromium } = pw.default ?? pw;
mkdirSync(outDir, { recursive: true });
const only = process.env.PRESETS?.split(",");
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const log = [];
for (const preset of PRESETS) {
  if (only && !only.some((o) => preset.id.startsWith(o))) continue;
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${baseUrl}/explorer?review${model ? `&model=${model}` : ""}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector('.hx-stage[data-state="ready"]', { timeout: 180000 });
  await page.waitForFunction(() => !!window.__hxReview);
  await page.evaluate(() => window.__hxReview.setBeat?.({ rest: true }));
  const notes = [];
  if (preset.inspect) {
    await page.click(`[data-structure-id="${preset.inspect}"]`);
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await page.waitForTimeout(900);
  }
  if (preset.cut) {
    const four = preset.cut.plane === "four-chamber";
    // R4: the cut buttons live in the toolbar's "More" drawer
    if (!(await page.locator(`[data-testid="hx-cut-${preset.cut.plane}"]`).count()) && (await page.locator('[data-testid="hx-more"]').count())) {
      await page.click('[data-testid="hx-more"]');
    }
    const planeButton = page.locator(`[data-testid="hx-cut-${preset.cut.plane}"]`);
    if (await planeButton.count()) {
      await planeButton.first().click();
      if ((await page.locator('[data-testid="hx-more"][aria-expanded="true"]').count())) await page.click('[data-testid="hx-more"]');
    } else if (four) {
      notes.push("no four-chamber cut in this build: whole heart shown from the four-chamber camera");
    } else {
      await page.getByRole("button", { name: "Section", exact: true }).click();
    }
    if (preset.cut.mm !== undefined) {
      await page.waitForSelector('input[type="range"]');
      await page.locator('input[type="range"]').fill(String(preset.cut.mm));
    }
    await page.waitForTimeout(1200);
  }
  for (const group of preset.flow ?? []) await page.click(`[data-testid="hx-flow-${group}"]`);
  if (preset.flow) {
    await page.evaluate(() => window.__hxReview.setBeat?.({ playing: true }));
    await page.waitForTimeout(2600);
    await page.evaluate(() => window.__hxReview.setBeat?.({ playing: false }));
  }
  const m = (v) => v.map((x) => x / 1000);
  await page.evaluate(([t, p]) => window.__hxReview.setCamera(t, p), [m(preset.camera.target), m(preset.camera.position)]);
  await page.waitForFunction(() => document.querySelector(".hx-stage")?.dataset.camera === "rest", null, { timeout: 20000 }).catch(() => notes.push("camera not at rest"));
  await page.waitForTimeout(700);
  const file = resolve(outDir, `${preset.id}.png`);
  await page.locator(".hx-viewport").screenshot({ path: file });
  const stage = await page.evaluate(() => ({ ...document.querySelector(".hx-stage").dataset }));
  log.push({ id: preset.id, label: preset.label, notes, errors: errors.slice(0, 5), beat: stage.beat, flow: stage.flow, sectionMm: stage.sectionMm ?? null });
  console.log(preset.id, notes.join("; "), errors.length ? `errors: ${errors.length}` : "");
  await page.close();
}
writeFileSync(resolve(outDir, "capture.json"), JSON.stringify({ baseUrl, model: model || "default", log }, null, 2) + "\n");
await browser.close();
