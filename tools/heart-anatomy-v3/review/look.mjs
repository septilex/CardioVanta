// Same-camera captures of the Explorer, for judging look changes (Phase B).
// node tools/heart-anatomy-v3/review/look.mjs <outDir> [baseUrl] [view,view...]
// Needs playwright-core (PLAYWRIGHT_CORE: its directory) and Chrome. Every view opens through the page's own buttons,
// so the camera, framing and size are the same from run to run. Prints page errors and the frame time.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const [out, base = "http://127.0.0.1:3420", only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const inside = (room) => ['[data-mode="internal"]', `[data-room="${room}"]`];
const cut = (plane) => [".ux-tools button[aria-expanded]:has-text('Cut')", `[data-cut="${plane}"]`];
const VIEWS = {
  front: [],
  "internal-left-ventricle": inside("left-ventricle"),
  "internal-right-ventricle": inside("right-ventricle"),
  "internal-left-atrium": inside("left-atrium"),
  "internal-right-atrium": inside("right-atrium"),
  "cut-four-chamber": cut("four-chamber"),
  "cut-short-axis": cut("short-axis"),
  "cut-valve-plane": cut("valve-plane"),
};
const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const wanted = only?.split(",");
const want = (name) => !wanted || wanted.includes(name);

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const rest = (page) => page.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.moving === "false", null, { timeout: 60000 }).then(() => page.waitForTimeout(500));

for (const [device, options] of Object.entries(DEVICES)) {
  const page = await browser.newPage({ ...options, reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  page.on("console", (m) => /error|warn/.test(m.type()) && console.log(m.type().toUpperCase(), m.text().slice(0, 600)));
  const views = device === "desktop" ? Object.entries(VIEWS) : [["front", []], ["internal-left-ventricle", VIEWS["internal-left-ventricle"]]];
  for (const [view, clicks] of views) {
    const name = device === "desktop" ? view : `${device}-${view}`;
    if (!want(name)) continue;
    await page.goto(`${base}/explorer?review=1`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await page.waitForFunction(() => ["ready", "error"].includes(document.querySelector(".ux-viewport")?.dataset.viewerState), null, { timeout: 180000 });
    await rest(page);
    for (const selector of clicks) await page.click(selector);
    if (view.startsWith("cut-")) await page.click(".ux-tools button[aria-expanded=true]"); // closes the cut menu
    if (clicks.length) await page.waitForTimeout(400);
    await rest(page);
    // The dev-server badge is not part of the page.
    await page.addStyleTag({ content: "nextjs-portal { display: none }" });
    if (device === "mobile") await page.evaluate(() => document.querySelector(".ux-stage-card").scrollIntoView({ block: "center", behavior: "instant" }));
    await page.screenshot({ path: `${out}/${name}-page.png` });
    // The heart alone: no labels, panels or selection, from the same camera.
    await page.evaluate(() => window.__hxReview.select(null));
    await page.waitForTimeout(600);
    await page.addStyleTag({ content: ".ux-stage-wrap > :not(.ux-viewport), .ux-viewport > :not(.ux-stage) { visibility: hidden !important }" });
    await page.locator(".ux-viewport").screenshot({ path: `${out}/${name}.png` });
    console.log(name, await page.evaluate(() => document.querySelector(".ux-viewport").dataset.viewerState));
  }
  if (want("perf") || !wanted) {
    await page.goto(`${base}/explorer?review=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready", null, { timeout: 180000 });
    await rest(page);
    const ms = await page.evaluate(async () => {
      const gl = document.querySelector(".ux-stage canvas").getContext("webgl2");
      const px = new Uint8Array(4);
      const times = [];
      for (let i = 0; i < 60; i++) {
        const t = performance.now();
        window.__hxReview.turn(6);
        await new Promise((r) => requestAnimationFrame(() => r()));
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return { median: times[30], p90: times[54] };
    });
    console.log("GPU:", await page.evaluate(() => { const gl = document.querySelector(".ux-stage canvas").getContext("webgl2"); const e = gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown"; }));
    console.log(`${device} turning, ms per frame (incl. GPU wait):`, ms);
  }
  await page.close();
}
await browser.close();
