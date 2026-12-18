// Runs the 8 scripted interactions on a production build and writes one JSON of results.
//   node measure.mjs <url> <out.json> [--dpr 1.25] [--gpu high|low] [--size 1440x900] [--only a,b] [--traces dir] [--runs n]
// Needs playwright-core (PLAYWRIGHT_FROM: a folder that has it) and installed Brave (its own temporary profile). Headed, so the real GPU and vsync are used.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)("playwright-core");
const [url, out, ...rest] = process.argv.slice(2);
const opt = (name, fallback) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : fallback);
const [W, H] = opt("size", "1440x900").split("x").map(Number);
const dpr = Number(opt("dpr", "1"));
const gpu = opt("gpu", "");
const only = opt("only", "").split(",").filter(Boolean);
const traces = opt("traces", "");
if (traces) mkdirSync(traces, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.BRAVE ?? `${process.env.LOCALAPPDATA}/BraveSoftware/Brave-Browser/Application/brave.exe`,
  headless: false,
  ignoreDefaultArgs: ["--enable-unsafe-swiftshader"],
  args: ["--window-position=0,0", `--window-size=${W + 40},${H + 120}`, "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion", "--enable-precise-memory-info", "--js-flags=--expose-gc", ...(gpu ? [`--force_${gpu === "low" ? "low_power" : "high_performance"}_gpu`] : [])],
});

/** Runs in the page before anything else: counts WebGL work, React commits, long tasks, frames and input delays. */
function probe() {
  const m = (window.__m = { draws: 0, tris: 0, links: 0, reads: 0, commits: 0, frames: [], long: [], events: [], drawAt: [], perFrame: [] });
  const gl = WebGL2RenderingContext.prototype;
  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const original = gl[name];
    gl[name] = function (...a) {
      m.draws++;
      m.tris += (name.startsWith("drawElements") ? a[1] : a[2]) / 3;
      return original.apply(this, a);
    };
  }
  for (const [name, key] of [["linkProgram", "links"], ["readPixels", "reads"]]) {
    const original = gl[name];
    gl[name] = function (...a) {
      m[key]++;
      return original.apply(this, a);
    };
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { renderers: new Map(), supportsFiber: true, inject: () => 1, onScheduleFiberRoot() {}, onCommitFiberRoot() { m.commits++; }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {} };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => m.long.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === "click" || e.name === "pointerup" ? m.events.push([e.name, e.startTime, e.duration, e.processingEnd - e.processingStart]) : 0)).observe({ type: "event", durationThreshold: 16 });
  let last = 0, d = 0, t = 0;
  const tick = (now) => {
    if (last) m.frames.push([now, now - last, m.draws - d, m.tris - t]);
    last = now; d = m.draws; t = m.tris;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, reducedMotion: "no-preference" });
await context.addInitScript(probe);
const results = {};
let page;
let requests = [];
const ready = () => page.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready" && document.querySelector(".ux-stage")?.dataset.camera === "rest", null, { timeout: 180000 });
const open = async (wait = true) => {
  await page?.close();
  page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(url, { waitUntil: "commit" });
  if (wait) {
    await ready();
    await page.waitForTimeout(2500);
  }
};
const stage = () => page.locator(".ux-stage").boundingBox();
const info = () => page.evaluate(() => {
  window.gc?.();
  const i = window.__hxPerf?.renderer.info;
  return { heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), geometries: i?.memory.geometries, textures: i?.memory.textures, programs: i?.programs.length };
});
async function run(name, act, { fresh = false } = {}) {
  if (only.length && !only.includes(name)) return;
  if (!page && !fresh) await open();
  requests = [];
  const before = fresh ? null : await info();
  if (!fresh) await page.evaluate(() => { const m = window.__m; Object.assign(m, { draws: 0, tris: 0, links: 0, reads: 0, commits: 0 }); m.frames.length = m.long.length = m.events.length = 0; });
  if (traces) await browser.startTracing(fresh ? undefined : page, { path: `${traces}/${name}.json`, categories: ["devtools.timeline", "disabled-by-default-v8.cpu_profiler", "v8.execute", "blink.user_timing", "latencyInfo", "gpu", "cc"] });
  await act();
  const m = await page.evaluate(() => structuredClone(window.__m));
  if (traces) await browser.stopTracing();
  const f = m.frames;
  const total = f.reduce((s, x) => s + x[1], 0);
  const drawn = f.filter((x) => x[2] > 0);
  // Frames inside motion: those that drew, and any frame a drawn one directly follows.
  const active = f.filter((x, i) => x[2] > 0 || f[i + 1]?.[2] > 0);
  const activeMs = active.reduce((s, x) => s + x[1], 0);
  const sorted = active.map((x) => x[1]).sort((a, b) => a - b);
  const median = [...drawn].sort((a, b) => a[2] - b[2])[Math.floor(drawn.length / 2)];
  const clicks = m.events.filter((e) => e[0] === "click");
  results[name] = {
    fpsWhole: +((1000 * f.length) / total).toFixed(1),
    fpsMoving: active.length ? +((1000 * active.length) / activeMs).toFixed(1) : null,
    p95: +(sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(1),
    worst: +Math.max(0, ...f.map((x) => x[1])).toFixed(1),
    over33: f.filter((x) => x[1] > 34).length,
    longTasks: m.long.length, longestTask: +Math.max(0, ...m.long.map((x) => x[1])).toFixed(0), longTotal: +m.long.reduce((s, x) => s + x[1], 0).toFixed(0),
    responses: clicks.map((e) => e[2]),
    commits: m.commits, framesDrawn: drawn.length, callsMedian: median?.[2] ?? 0, trisMedian: Math.round(median?.[3] ?? 0), links: m.links, reads: m.reads,
    requests: requests.map((r) => r.replace(/^https?:\/\/[^/]+/, "").slice(0, 80)),
    before, after: await info(),
  };
  const r = results[name];
  console.log(name.padEnd(10), `fps ${r.fpsWhole}/${r.fpsMoving} p95 ${r.p95} worst ${r.worst} >33: ${r.over33} | long ${r.longTasks} max ${r.longestTask} sum ${r.longTotal} | click ${r.responses.join(",")} | commits ${r.commits} drawn ${r.framesDrawn} calls ${r.callsMedian} tris ${r.trisMedian} links ${r.links} reads ${r.reads} req ${r.requests.length}`, JSON.stringify(r.after));
}
const centre = async () => { const b = await stage(); return [b.x + b.width / 2, b.y + b.height / 2, b]; };
const sweep = async (ms, at) => { const start = Date.now(); let n; while ((n = Date.now() - start) < ms) { await page.mouse.move(...at(n / ms)); await page.waitForTimeout(4); } };
const click = (selector) => page.locator(selector).first().click();

await run("load", async () => {
  await open(false);
  const start = Date.now();
  await page.waitForFunction(() => document.querySelector(".ux-viewport")?.dataset.viewerState === "ready", null, { timeout: 180000 });
  await ready();
  await page.evaluate(() => { const s = window.__m.frames.find((x) => x[3] > 100000); window.__heartAt = s?.[0]; });
  results.__heartMs = await page.evaluate(() => Math.round(window.__heartAt ?? 0));
  console.log("heart visible after", results.__heartMs, "ms, rest", Date.now() - start);
  await page.waitForTimeout(1500);
}, { fresh: true });
if (!page) await open();
const machine = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const e = gl.getExtension("WEBGL_debug_renderer_info");
  const c = document.querySelector(".ux-stage canvas");
  return { gpu: gl.getParameter(e.UNMASKED_RENDERER_WEBGL), dpr: devicePixelRatio, screen: [screen.width, screen.height], canvas: [c.width, c.height], css: [c.clientWidth, c.clientHeight], cores: navigator.hardwareConcurrency };
});
console.log(JSON.stringify(machine));
await page.waitForTimeout(1500);
await run("idle", () => page.waitForTimeout(5000));
await run("orbit", async () => {
  const [x, y] = await centre();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sweep(3000, (t) => [x + Math.sin(t * 9) * 190, y + Math.sin(t * 5) * 80]);
  await page.mouse.up();
  await page.waitForTimeout(700);
});
await run("hover", async () => {
  const [x, y] = await centre();
  await sweep(3000, (t) => [x + Math.sin(t * 12) * 170, y - 200 + 400 * t]);
});
await run("sidebar", async () => {
  for (const id of ["right-atrium", "left-atrium", "right-ventricle", "left-ventricle", "right-atrium"]) {
    await click(`#ux-tree [data-structure-id="${id}"]`);
    await page.waitForTimeout(1500);
  }
});
// First use is what matters here: shaders not compiled yet, nothing cached by an earlier step.
if (!only.length || only.includes("inspect")) await open();
await run("inspect", async () => {
  await click('#ux-tree [data-structure-id="left-ventricle"]');
  await page.waitForTimeout(1500);
  await page.getByTestId("ux-isolate").click();
  await page.waitForTimeout(2000);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Whole heart" }).first().click();
  await page.waitForTimeout(1800);
});
if (!only.length || only.includes("modes")) await open();
await run("modes", async () => {
  for (const id of ["inside", "cut", "outside"]) {
    await click(`[data-mode="${id}"]`);
    await page.waitForTimeout(2500);
  }
});
await run("modes2", async () => {
  for (const id of ["inside", "cut", "outside"]) {
    await click(`[data-mode="${id}"]`);
    await page.waitForTimeout(2500);
  }
});
await run("repeat", async () => {
  for (let i = 0; i < 20; i++) {
    await click(`#ux-tree [data-structure-id="${["right-atrium", "left-atrium", "right-ventricle", "left-ventricle"][i % 4]}"]`);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1500);
});
await browser.close();
writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), url, W, H, dpr, machine, results }, null, 1));
