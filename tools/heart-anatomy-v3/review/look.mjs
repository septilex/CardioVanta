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
const wanted = only ? only.split(",") : null;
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
    // A real drag across the heart: the time between frames the browser actually shows.
    const box = await page.locator(".ux-stage canvas").boundingBox();
    const [x, y] = [box.x + box.width * 0.3, box.y + box.height * 0.5];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.evaluate(() => {
      const t = (window.__frames = []);
      let last = performance.now();
      const tick = (now) => { t.push(now - last); last = now; if (window.__frames) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    const end = Date.now() + 4000;
    for (let i = 0; Date.now() < end; i++) await page.mouse.move(x + 150 * (1 - Math.cos(i / 25)), y + 10 * Math.sin(i / 9));
    const ms = await page.evaluate(() => { const t = window.__frames.slice(5).sort((a, b) => a - b); window.__frames = null; return { frames: t.length, median: +t[t.length >> 1].toFixed(1), p90: +t[Math.floor(t.length * 0.9)].toFixed(1) }; });
    await page.mouse.up();
    console.log("GPU:", await page.evaluate(() => { const gl = document.querySelector(".ux-stage canvas").getContext("webgl2"); const e = gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown"; }));
    console.log(`${device} dragging, ms per frame:`, ms);
  }
  await page.close();
}
await browser.close();
