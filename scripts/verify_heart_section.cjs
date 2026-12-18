// Browser verification of the left ventricle's cross-section (B5: Section mode inside LV Inspect).
//
// Usage: node scripts/verify_heart_section.cjs [base-url] [--screenshots <dir>] [--require-clean-browser]
//
// Runs against a production build (next build && next start) with the API reachable, in a fresh, extension-free Chrome
// profile, like scripts/verify_heart_explorer.cjs (32 structures) and scripts/verify_heart_inspect.cjs (B4); run all
// three. It checks, from what the page really renders:
//
// - the cut face drawn on the GPU (stencil cap) against the cut measured exactly from the mesh on the CPU (the engine's
//   data-section hook, itself checked against the GLB by __tests__/heartLvSection.test.ts): at the apical, mid and basal
//   positions and every 5 mm from 5 to 95 mm, looking straight at the cut, the cut-face pixels must have the measured
//   area (within 4 %), the same number of separate pieces and the same number of holes (an open cavity is a hole; a
//   missing, inverted or extra cap changes the area or the counts), in one uniform colour (nothing drawn over it);
// - no flicker or z-fighting: the same view rendered twice is the same, looking straight on and obliquely;
// - the selection outline around the cut, the label on the ventricle, picking (the cut face is the ventricle; ghosts
//   and empty space change nothing);
// - the slider (keyboard and pointer), Reset section, rotate and zoom while sectioning, Reset view;
// - every way back: Escape (one level at a time), the breadcrumb, Remove section, Back to whole heart, another
//   structure; interrupted and rapid toggling; reduced motion (instant); a phone-sized touch layout;
// - the model unchanged afterwards (the plain Inspect view is the same before and after sectioning), no GPU objects
//   leaking, no console errors; frame times and draw calls while moving the plane, against plain Inspect.
//
// Hooks read from the page (written by the engine for tools): .hx-stage data-section (JSON: mm, solids, holes, loops,
// openEnds, wallAreaMm2, holeAreaMm2, normal, pointMm, probe), data-section-mm, data-camera-position, data-orbit-target,
// data-camera-distance (mm, at rest), data-camera, data-rest-seq, data-selected-id, data-inspected-id, data-ghosted,
// data-focus-centre, data-hit-mesh; the label's data-anchor-*; .hx-viewport and .hx data-mode.
'use strict';
const path = require('path');
const fs = require('fs');

const core = process.env.PLAYWRIGHT_CORE || path.join(__dirname, '..', '.visual-tools', 'node_modules', 'playwright-core');
const { chromium } = require(core);

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const BASE = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:3300';
const shotDir = option('--screenshots', null);
const REQUIRE_CLEAN = args.includes('--require-clean-browser');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ISOLATION_ARGS = [
  '--disable-extensions',
  '--disable-component-extensions-with-background-pages',
  '--no-first-run',
  '--no-default-browser-check',
];
const REST_TIMEOUT = 20000;
const LV = 'left-ventricle';
const LV_MESH = 'VH_M_heart_left_ventricle';
const PROVENANCE = 'Donor geometry · HRA/VHM';
const FOV = 30;
const DEFAULT_MM = 45;
const OVERLAYS = '.hx-label, .hx-leader, .hx-hint, .hx-controls, .hx-provenance, .hx-crumbs, .hx-section { visibility: hidden !important; }';
/** The named positions (mm from the apex) whose screenshots go into the report. */
const NAMED = [
  [8, 'apical-solid'],
  [22, 'apical'],
  [45, 'mid'],
  [75, 'basal'],
  [93, 'basal-opening'],
];

const failures = [];
const notes = [];
const warnings = [];
const rows = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  return ok;
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// GPU object counts and draw calls per frame, observed only (nothing in the page changes behaviour).
const instrument = () => {
  window.__glLive = {};
  window.__draws = { calls: 0, triangles: 0 };
  const proto = WebGL2RenderingContext.prototype;
  for (const kind of ['Texture', 'Framebuffer', 'Renderbuffer', 'Program', 'Buffer']) {
    const create = proto[`create${kind}`];
    const remove = proto[`delete${kind}`];
    window.__glLive[kind] = 0;
    proto[`create${kind}`] = function (...a) {
      window.__glLive[kind] += 1;
      return create.apply(this, a);
    };
    proto[`delete${kind}`] = function (object, ...a) {
      if (object) window.__glLive[kind] -= 1;
      return remove.call(this, object, ...a);
    };
  }
  for (const name of ['drawElements', 'drawArrays']) {
    const original = proto[name];
    proto[name] = function (mode, a, b, ...rest) {
      window.__draws.calls += 1;
      const count = name === 'drawElements' ? a : b;
      window.__draws.triangles += mode === 4 ? count / 3 : 0;
      return original.call(this, mode, a, b, ...rest);
    };
  }
};

// ─── Page state ───

const stage = (page) => page.locator('.hx-stage');
const restSeq = async (page) => Number((await stage(page).getAttribute('data-rest-seq')) || 0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);

async function state(page) {
  return page.evaluate(() => {
    const s = document.querySelector('.hx-stage').dataset;
    const label = document.querySelector('.hx-label');
    const slider = document.querySelector('.hx-section input');
    const list = (v) => (v ? v.split(',').map(Number) : null);
    return {
      camera: s.camera,
      restSeq: Number(s.restSeq || 0),
      selected: s.selectedId || null,
      inspected: s.inspectedId || null,
      ghosted: Number(s.ghosted || 0),
      orbit: list(s.orbitTarget),
      cameraPosition: list(s.cameraPosition),
      distance: Number(s.cameraDistance || 0),
      focus: list(s.focusCentre),
      hitMesh: s.hitMesh ?? null,
      section: s.section ? JSON.parse(s.section) : null,
      mode: document.querySelector('.hx-viewport').dataset.mode,
      pageMode: document.querySelector('.hx').dataset.mode,
      slider: slider
        ? { value: Number(slider.value), text: slider.getAttribute('aria-valuetext'), min: Number(slider.min), max: Number(slider.max) }
        : null,
      readout: document.querySelector('[data-testid="hx-section-readout"]')?.textContent ?? null,
      label: label.hidden
        ? null
        : { x: Number(label.dataset.anchorX), y: Number(label.dataset.anchorY), state: label.dataset.anchorState, settled: label.dataset.anchorSettled === 'true' },
      badge: document.querySelector('.hx-provenance')?.textContent ?? null,
      crumbs: document.querySelector('.hx-crumbs')?.textContent ?? null,
    };
  });
}

async function untilRest(page, before, what) {
  try {
    await page.waitForFunction(
      (seq) => {
        const s = document.querySelector('.hx-stage');
        const label = document.querySelector('.hx-label');
        return Number(s.dataset.restSeq || 0) > seq && s.dataset.camera === 'rest' && (label.hidden || label.dataset.anchorSettled === 'true');
      },
      before,
      { timeout: REST_TIMEOUT }
    );
  } catch {
    if (shotDir) await page.screenshot({ path: path.join(shotDir, 'failure-not-at-rest.png') }).catch(() => {});
    throw new Error(`the view did not come to rest after ${what}: ${JSON.stringify(await state(page).catch(() => null))}`);
  }
}

async function act(page, what, action) {
  const before = await restSeq(page);
  await action();
  await untilRest(page, before, what);
  return state(page);
}

async function open(page) {
  await page.goto(`${BASE}/explorer`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hx-viewport[data-viewer-state="ready"]', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('.hx-stage').dataset.restSeq, null, { timeout: REST_TIMEOUT });
}

async function shot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
}

const listButton = (page, id) => page.locator(`.hx-list button[data-structure-id="${id}"]`);
const action = (page, name) => page.locator('.hx-details .hx-action', { hasText: new RegExp(`^${name}$`) });
const slider = (page) => page.locator('.hx-section input[type="range"]');

/** Sets the slider as a pointer user would (input event with the new value) and waits for the view to rest. */
async function setSection(page, mm) {
  return act(page, `section at ${mm} mm`, () => slider(page).fill(String(mm)));
}

async function canvasBox(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.locator('.hx-canvas').boundingBox();
}

/**
 * The canvas area without DOM overlays, decoded to RGBA in the page. The pointer is parked on the page background
 * just above the 3D view first: a pointer resting on the ventricle (after a drag) shows the hover outline, which is
 * not part of what is checked here. (Not the page corner: the app's navigation rail expands under the pointer.)
 */
async function canvasPixels(page) {
  const view = await page.locator('.hx-canvas').boundingBox();
  await page.mouse.move(view.x + view.width / 2, view.y - 12);
  await page.evaluate(() => document.activeElement?.blur());
  await pause(250); // any hover fade finishes
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const clip = await page.locator('.hx-canvas').boundingBox();
  const png = (await page.screenshot({ clip, style: OVERLAYS })).toString('base64');
  return page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return { data: Array.from(data), width, height };
  }, png);
}

const pixel = (img, x, y) => {
  const i = (Math.round(y) * img.width + Math.round(x)) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};

/** Pixels within `tol` (every channel) of `colour`. */
function colourMask(img, colour, tol) {
  const mask = new Uint8Array(img.width * img.height);
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    mask[p] =
      Math.abs(img.data[i] - colour[0]) <= tol && Math.abs(img.data[i + 1] - colour[1]) <= tol && Math.abs(img.data[i + 2] - colour[2]) <= tol
        ? 1
        : 0;
  }
  return mask;
}

/** 4-connected components of pixels equal to `value`: size, centre, the smaller side of the bounding box, and whether
 * each touches the image border. */
function components(mask, width, height, value) {
  const seen = new Uint8Array(mask.length);
  const out = [];
  const stack = [];
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || mask[start] !== value) continue;
    let size = 0;
    let border = false;
    let sx = 0;
    let sy = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop();
      const x = p % width;
      const y = (p - x) / width;
      size += 1;
      sx += x;
      sy += y;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) border = true;
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1]) {
        if (q >= 0 && !seen[q] && mask[q] === value) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    out.push({ size, border, cx: sx / size, cy: sy / size, thickness: Math.min(maxX - minX, maxY - minY) + 1 });
  }
  return out;
}

/**
 * The cut face as rendered, looking straight at it: its colour (sampled at the engine's probe point, which lies in the
 * wall's material on the plane), how many pixels have that colour, how many separate pieces and enclosed holes they
 * form, and how uniform the colour is.
 */
const MIN_REGION_PX = 30; // pieces and holes smaller than this are anti-aliasing specks, not resolvable regions

/** The selection outline: a 1 px ivory line the outline pass draws over the edge of the selected structure. */
const OUTLINE_COLOUR = [225, 215, 200];
const isOutline = (c) => Math.abs(c[0] - OUTLINE_COLOUR[0]) <= 14 && Math.abs(c[1] - OUTLINE_COLOUR[1]) <= 14 && Math.abs(c[2] - OUTLINE_COLOUR[2]) <= 14;

function analyseCap(img, probe) {
  const colour = pixel(img, probe[0], probe[1]);
  const mask = colourMask(img, colour, 10);
  let area = 0;
  for (const m of mask) area += m;
  // The 1 px outline is drawn over the cut's edge; along a straight edge its anti-aliasing leaves a sliver of cut-face
  // colour 1-2 px wide just outside the line. Such slivers are not pieces of cut face: a piece must be at least 3 px
  // across in both directions.
  const pieces = components(mask, img.width, img.height, 1).filter((c) => c.size >= MIN_REGION_PX && c.thickness >= 3);
  const holes = components(mask, img.width, img.height, 0).filter((c) => !c.border && c.size >= MIN_REGION_PX);
  // Uniformity: spread of the colour over the cut face away from its edge (2 px in from any other colour), where
  // nothing but the cut face itself is drawn.
  let n = 0;
  let maxDev = 0;
  const w = img.width;
  for (let y = 2; y < img.height - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const p = y * w + x;
      let inside = true;
      for (let dy = -2; dy <= 2 && inside; dy++) for (let dx = -2; dx <= 2 && inside; dx++) inside = mask[p + dy * w + dx] === 1;
      if (!inside) continue;
      const c = pixel(img, x, y);
      maxDev = Math.max(maxDev, Math.abs(c[0] - colour[0]), Math.abs(c[1] - colour[1]), Math.abs(c[2] - colour[2]));
      n += 1;
    }
  }
  return { colour, mask, area, pieces: pieces.length, holes: holes.length, interior: n, maxDev };
}

/** Pixels per millimetre on the cut plane, from the camera's distance to it (perspective, plane facing the camera). */
function pxPerMm(s, heightPx) {
  const depth = Math.abs(dot(sub(s.cameraPosition, s.section.pointMm), s.section.normal));
  return heightPx / (2 * depth * Math.tan(((FOV / 2) * Math.PI) / 180));
}

/** Degrees between the view direction (target toward camera) and the long axis pointing to the base. */
function offAxisDeg(s) {
  const v = sub(s.cameraPosition, s.orbit);
  const base = s.section.normal.map((c) => -c);
  return (Math.acos(Math.min(1, dot(v, base) / norm(v))) * 180) / Math.PI;
}

async function frameTimes(page, run) {
  await page.evaluate(() => {
    window.__frames = [];
    window.__frameDraws = [];
    let last = performance.now();
    let lastDraws = window.__draws.calls;
    let lastTris = window.__draws.triangles;
    const tick = (t) => {
      window.__frames.push(t - last);
      window.__frameDraws.push([window.__draws.calls - lastDraws, window.__draws.triangles - lastTris]);
      last = t;
      lastDraws = window.__draws.calls;
      lastTris = window.__draws.triangles;
      if (window.__frames.length < 3000 && !window.__stopFrames) requestAnimationFrame(tick);
    };
    window.__stopFrames = false;
    requestAnimationFrame(tick);
  });
  await run();
  return page.evaluate(() => {
    window.__stopFrames = true;
    const f = window.__frames.slice(1).sort((a, b) => a - b);
    const drawn = window.__frameDraws.filter(([c]) => c > 0);
    const q = (p) => (f.length ? f[Math.min(f.length - 1, Math.floor(f.length * p))] : 0);
    const med = (arr) => (arr.length ? arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)] : 0);
    return {
      frames: f.length,
      drawnFrames: drawn.length,
      medianMs: q(0.5),
      p95Ms: q(0.95),
      maxMs: f.length ? f[f.length - 1] : 0,
      drawCalls: med(drawn.map(([c]) => c)),
      triangles: med(drawn.map(([, t]) => t)),
    };
  });
}

const perfLine = (what, p) =>
  `perf, ${what}: ${p.frames} frames (${p.drawnFrames} drawn), median ${p.medianMs.toFixed(1)} ms, p95 ${p.p95Ms.toFixed(1)} ms, ` +
  `max ${p.maxMs.toFixed(1)} ms; ${p.drawCalls} draw calls, ${Math.round(p.triangles)} triangles per drawn frame`;

async function dragOnCanvas(page, dx, dy = 0, steps = 12) {
  const box = await canvasBox(page);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(x + (dx * i) / steps, y + (dy * i) / steps + (i % 2), { steps: 1 });
  await page.mouse.up();
}

const gpu = (page) => page.evaluate(() => ({ ...window.__glLive }));

/** Count of pixels that differ by more than `tol` in any channel between two captures of the same size. */
function diffCount(a, b, tol = 24) {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      Math.abs(a.data[i] - b.data[i]) > tol ||
      Math.abs(a.data[i + 1] - b.data[i + 1]) > tol ||
      Math.abs(a.data[i + 2] - b.data[i + 2]) > tol
    ) {
      n += 1;
    }
  }
  return n;
}

// ─── Checks ───

/** From plain Inspect of the left ventricle. */
async function enterSection(page) {
  check((await action(page, 'Section').count()) === 1, 'inspect: the panel should offer Section');
  let s;
  const perf = await frameTimes(page, async () => {
    s = await act(page, 'Section (panel button)', () => action(page, 'Section').click());
  });
  check(perf.maxMs < 120, `first Section transition: a ${perf.maxMs.toFixed(0)} ms frame (shader compilation stall?)`);
  notes.push(perfLine('first Section transition (plane sweeps in, camera turns to the cut)', perf));
  return s;
}

function checkSectionState(s, mm, what) {
  check(s.mode === 'sectioning' && s.pageMode === 'sectioning', `${what}: mode ${s.mode}/${s.pageMode}`);
  check(s.inspected === LV && s.selected === LV && s.ghosted === 31, `${what}: ${JSON.stringify({ inspected: s.inspected, selected: s.selected, ghosted: s.ghosted })}`);
  check(s.section && Math.abs(s.section.mm - mm) < 0.01, `${what}: data-section mm ${s.section?.mm}, expected ${mm}`);
  check(s.section && s.section.openEnds === 0 && s.section.loops === s.section.solids + s.section.holes, `${what}: section loops ${JSON.stringify(s.section)}`);
  check(s.slider && s.slider.value === mm, `${what}: slider value ${s.slider?.value}`);
  check(s.badge === PROVENANCE, `${what}: provenance badge "${s.badge}"`);
}

async function checkEntered(page, s) {
  checkSectionState(s, DEFAULT_MM, 'enter');
  check(s.orbit && s.focus && dist(s.orbit, s.focus) < 0.05, `enter: orbit target ${s.orbit} should stay on the LV centre ${s.focus}`);
  const off = offAxisDeg(s);
  check(off < 0.5, `enter: the camera should look straight along the long axis at the cut (off by ${off.toFixed(2)} deg)`);
  check(s.slider.text === 'Mid-ventricular third, 45 mm from the apex', `enter: slider text "${s.slider.text}"`);
  check(/Mid-ventricular third, 45 mm from the apex/.test(s.readout) && /all the way round the cavity/.test(s.readout), `enter: readout "${s.readout}"`);
  check(/Heart/.test(s.crumbs) && /Left ventricle/.test(s.crumbs) && /Section/.test(s.crumbs), `enter: breadcrumb "${s.crumbs}"`);
  const panel = await page.locator('.hx-details').textContent();
  check(/one flat colour/.test(panel) && /does not show separate tissue layers/.test(panel), 'enter: the panel should explain the cut face');
  check(/Cut face computed from the donor surface/.test(await page.locator('.hx-section').textContent()), 'enter: the section control should state the source');
  check(s.label?.state === 'visible' && s.label.settled, `enter: LV label ${JSON.stringify(s.label)}`);
  notes.push(`section view: camera ${off.toFixed(2)} deg off the long axis, orbit on the LV centre, ${s.distance.toFixed(1)} mm away`);
}

/** The core anatomical check: rendered cut face against the exact cut, at one plane position. */
async function checkCapAt(page, mm, name) {
  const s = mm === null ? await state(page) : await setSection(page, mm);
  const at = mm ?? s.section.mm;
  checkSectionState(s, at, `section ${at} mm`);
  const img = await canvasPixels(page);
  const scale = pxPerMm(s, img.height);
  const expected = s.section.wallAreaMm2 * scale * scale;
  const cap = analyseCap(img, s.section.probe);
  const ratio = cap.area / expected;
  const neutral = Math.abs(cap.colour[0] - cap.colour[1]) < 25 && Math.abs(cap.colour[1] - cap.colour[2]) < 25 && cap.colour[0] > 120;
  check(neutral, `section ${at} mm: the probe pixel (${s.section.probe}) is not the neutral cut face: rgb(${cap.colour})`);
  check(Math.abs(ratio - 1) < 0.04, `section ${at} mm: cut face ${cap.area} px vs ${expected.toFixed(0)} px expected from ${s.section.wallAreaMm2} mm2 (ratio ${ratio.toFixed(3)})`);
  check(cap.pieces === s.section.solids, `section ${at} mm: ${cap.pieces} rendered pieces vs ${s.section.solids} in the mesh`);
  // A hole smaller than the pixel threshold on screen cannot be resolved at this zoom (e.g. where the cavity begins):
  // it may or may not show; every larger hole must.
  const holePx = s.section.holeAreaMm2 * scale * scale;
  const unresolved = s.section.holes > 0 && holePx < 2 * MIN_REGION_PX;
  const holesOk = unresolved ? cap.holes <= s.section.holes : cap.holes === s.section.holes;
  check(holesOk, `section ${at} mm: ${cap.holes} rendered holes vs ${s.section.holes} in the mesh (${holePx.toFixed(0)} px of hole expected)`);
  if (unresolved) notes.push(`section ${at} mm: the cavity's ${s.section.holeAreaMm2.toFixed(2)} mm2 opening is ${holePx.toFixed(0)} px on screen, below what the image check can resolve (rendered ${cap.holes} holes)`);
  check(cap.maxDev <= 2, `section ${at} mm: cut face colour varies by ${cap.maxDev} (something drawn over it, or flicker)`);
  rows.push({ mm: at, name, solids: s.section.solids, holes: s.section.holes, wallMm2: s.section.wallAreaMm2, holeMm2: s.section.holeAreaMm2, px: cap.area, expectedPx: Math.round(expected), ratio, pieces: cap.pieces, renderedHoles: cap.holes, colour: cap.colour, maxDev: cap.maxDev });
  if (name) await shot(page, `b5-${name}-${at}mm`);
  return { s, img, cap };
}

async function checkPositions(page) {
  for (const [mm, name] of NAMED) await checkCapAt(page, mm, name);
  for (let mm = 5; mm <= 95; mm += 5) if (!NAMED.some(([m]) => m === mm)) await checkCapAt(page, mm, null);
  // Back to the middle for what follows.
  await setSection(page, DEFAULT_MM);
}

async function checkStability(page) {
  // Straight on: the same view twice (zoom in and out again forces two renders of the same camera).
  const a = await canvasPixels(page);
  await act(page, 'zoom in', () => page.getByRole('button', { name: 'Zoom in' }).click());
  await act(page, 'zoom out', () => page.getByRole('button', { name: 'Zoom out' }).click());
  const b = await canvasPixels(page);
  const straight = diffCount(a, b);
  check(straight <= 20, `stability: ${straight} pixels changed between two renders of the same straight-on view`);
  // Obliquely, where the cut face meets the wall (z-fighting would show there).
  await act(page, 'orbit to an oblique view', () => dragOnCanvas(page, 170, 50));
  await shot(page, 'b5-oblique-mid-45mm');
  const c = await canvasPixels(page);
  await act(page, 'zoom in', () => page.getByRole('button', { name: 'Zoom in' }).click());
  await act(page, 'zoom out', () => page.getByRole('button', { name: 'Zoom out' }).click());
  const d = await canvasPixels(page);
  const oblique = diffCount(c, d);
  check(oblique <= 20, `stability: ${oblique} pixels changed between two renders of the same oblique view`);
  notes.push(`stability: same view rendered twice differs in ${straight} px straight on and ${oblique} px obliquely (threshold 24 levels)`);
  // Moving through every millimetre near the middle: the cut face always matches the mesh.
  for (let mm = 40; mm <= 50; mm++) {
    const s = await setSection(page, mm);
    check(s.section.openEnds === 0 && s.section.solids === 1 && s.section.holes === 1, `sweep ${mm} mm: ${JSON.stringify(s.section)}`);
  }
  await setSection(page, DEFAULT_MM);
  const s = await act(page, 'Reset view (straight at the cut)', () => page.getByRole('button', { name: 'Reset view' }).click());
  check(offAxisDeg(s) < 0.5, `Reset view while sectioning should look straight at the cut (off by ${offAxisDeg(s).toFixed(2)} deg)`);
}

async function checkOutlineLabelAndPicking(page) {
  const s = await state(page);
  const img = await canvasPixels(page);
  const cap = analyseCap(img, s.section.probe);
  // Outline: walking out from the middle of the cut along 72 rays, the outline lies on the cut's outer edge (within
  // 3 px of the outermost cut-face pixel; the line is drawn over the edge, with anti-aliasing on both sides).
  let cx = 0;
  let cy = 0;
  let n = 0;
  for (let p = 0; p < cap.mask.length; p++) {
    if (!cap.mask[p]) continue;
    cx += p % img.width;
    cy += Math.floor(p / img.width);
    n += 1;
  }
  cx /= n;
  cy /= n;
  let rays = 0;
  let outlined = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    let last = -1;
    for (let r = 1; r < 600; r++) {
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) break;
      if (cap.mask[y * img.width + x]) last = r;
    }
    if (last < 0) continue;
    rays += 1;
    for (let r = last - 3; r <= last + 3; r++) {
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (x >= 0 && y >= 0 && x < img.width && y < img.height && isOutline(pixel(img, x, y))) {
        outlined += 1;
        break;
      }
    }
  }
  check(outlined / rays >= 0.85, `outline: only ${outlined}/${rays} rays find the outline just outside the cut`);
  notes.push(`outline: ${outlined}/${rays} rays from the middle of the cut find the outline just outside its edge`);
  check(s.label?.state === 'visible' && s.label.settled, `label while sectioning: ${JSON.stringify(s.label)}`);

  const box = await canvasBox(page);
  // A click on the cut face is a click on the left ventricle (it is its wall); nothing changes.
  await page.mouse.click(box.x + s.section.probe[0], box.y + s.section.probe[1]);
  await pause(300);
  let after = await state(page);
  check(after.hitMesh === LV_MESH && after.selected === LV && after.section?.mm === DEFAULT_MM, `click on the cut face: ${JSON.stringify({ hit: after.hitMesh, selected: after.selected, section: after.section?.mm })}`);
  // A click where the label points is a click on the ventricle too.
  await page.mouse.click(box.x + after.label.x, box.y + after.label.y);
  await pause(150);
  after = await state(page);
  check(after.hitMesh === LV_MESH && after.selected === LV, `click at the label's anchor: hit ${after.hitMesh}`);
  // A click well away from the ventricle (a ghost or empty space) changes nothing.
  await page.mouse.click(box.x + 40, box.y + box.height / 2);
  await pause(150);
  after = await state(page);
  check(after.hitMesh !== LV_MESH && after.selected === LV && after.inspected === LV && after.section?.mm === DEFAULT_MM, `click away from the ventricle: ${JSON.stringify({ hit: after.hitMesh, selected: after.selected, section: after.section?.mm })}`);
  notes.push(`picking while sectioning: cut face -> ${LV_MESH}; label anchor -> ${LV_MESH}; elsewhere -> "${after.hitMesh}", nothing changed`);
}

async function checkSliderAndView(page) {
  const input = slider(page);
  await input.focus();
  let s;
  for (let i = 0; i < 3; i++) s = await act(page, 'ArrowRight on the slider', () => page.keyboard.press('ArrowRight'));
  checkSectionState(s, 48, 'keyboard ArrowRight x3');
  check(s.slider.text === 'Mid-ventricular third, 48 mm from the apex', `keyboard: slider text "${s.slider.text}"`);
  s = await act(page, 'End on the slider', () => page.keyboard.press('End'));
  checkSectionState(s, 98, 'keyboard End');
  s = await act(page, 'Home on the slider', () => page.keyboard.press('Home'));
  checkSectionState(s, 2, 'keyboard Home');
  check(/Apical third, 2 mm from the apex/.test(s.slider.text), `keyboard Home: "${s.slider.text}"`);
  s = await act(page, 'Reset section', () => page.getByRole('button', { name: 'Reset section' }).click());
  checkSectionState(s, DEFAULT_MM, 'Reset section');
  check(await page.getByRole('button', { name: 'Reset section' }).isDisabled(), 'Reset section should be disabled at the default position');

  // Rotate and zoom while sectioning: the camera moves, the section stays.
  const before = await state(page);
  s = await act(page, 'orbit while sectioning', () => dragOnCanvas(page, -200, 40));
  check(dist(s.cameraPosition, before.cameraPosition) > 5 && s.section?.mm === DEFAULT_MM && s.mode === 'sectioning', 'orbit while sectioning: the camera should move and the section stay');
  const box = await canvasBox(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  s = await act(page, 'wheel zoom while sectioning', () => page.mouse.wheel(0, -300));
  check(s.distance < before.distance - 5 && s.section?.mm === DEFAULT_MM, `zoom while sectioning: ${before.distance} -> ${s.distance} mm`);
  s = await act(page, 'Reset view', () => page.getByRole('button', { name: 'Reset view' }).click());
  check(offAxisDeg(s) < 0.5 && Math.abs(s.distance - before.distance) < 0.5, `Reset view while sectioning: ${offAxisDeg(s).toFixed(2)} deg, ${s.distance} mm`);
}

function inspectingOnly(s, what) {
  check(s.mode === 'inspecting' && s.pageMode === 'inspecting' && s.inspected === LV && s.section === null && s.slider === null && s.ghosted === 31, `${what}: expected plain Inspect, got ${JSON.stringify({ mode: s.mode, inspected: s.inspected, section: s.section, ghosted: s.ghosted })}`);
}

/** From plain Inspect of the left ventricle. */
async function checkReturnPaths(page) {
  await act(page, 'Section', () => action(page, 'Section').click());
  let s = await act(page, 'Escape on the canvas', async () => {
    await page.locator('.hx-canvas').focus();
    await page.keyboard.press('Escape');
  });
  inspectingOnly(s, 'Escape (1)');
  s = await act(page, 'Escape again', () => page.keyboard.press('Escape'));
  check(s.mode === 'overview' && s.pageMode === 'selected' && s.selected === LV && s.inspected === null && s.ghosted === 0, `Escape (2): ${JSON.stringify({ mode: s.mode, page: s.pageMode, selected: s.selected })}`);
  await act(page, 'Inspect', () => action(page, 'Inspect').click());

  s = await act(page, 'Section', () => action(page, 'Section').click());
  checkSectionState(s, DEFAULT_MM, 'Section again');
  s = await act(page, 'Escape from the slider', async () => {
    await slider(page).focus();
    await page.keyboard.press('Escape');
  });
  inspectingOnly(s, 'Escape with focus on the slider');

  await act(page, 'Section', () => action(page, 'Section').click());
  s = await act(page, 'breadcrumb "Left ventricle"', () => page.locator('.hx-crumbs').getByRole('button', { name: 'Left ventricle' }).click());
  inspectingOnly(s, 'breadcrumb');

  await act(page, 'Section', () => action(page, 'Section').click());
  s = await act(page, 'Remove section', () => action(page, 'Remove section').click());
  inspectingOnly(s, 'Remove section');

  await act(page, 'Section', () => action(page, 'Section').click());
  s = await act(page, 'Back to whole heart', () => action(page, 'Back to whole heart').click());
  check(s.pageMode === 'selected' && s.inspected === null && s.section === null && s.ghosted === 0 && s.selected === LV, `Back to whole heart from a section: ${JSON.stringify({ page: s.pageMode, section: s.section, ghosted: s.ghosted })}`);

  await act(page, 'Inspect', () => action(page, 'Inspect').click());
  await act(page, 'Section', () => action(page, 'Section').click());
  s = await act(page, 'choose the right ventricle', () => listButton(page, 'right-ventricle').click());
  check(s.selected === 'right-ventricle' && s.inspected === null && s.section === null && s.ghosted === 0 && s.pageMode === 'selected', `list change from a section: ${JSON.stringify({ selected: s.selected, section: s.section })}`);
}

async function checkInterruptions(page) {
  await act(page, 'select LV', () => listButton(page, LV).click());
  await act(page, 'Inspect', () => action(page, 'Inspect').click());
  // Escape while the plane is still sweeping in: it reverses and the section ends cleanly.
  const before = await restSeq(page);
  await action(page, 'Section').click();
  await pause(120);
  const mid = await page.evaluate(() => document.querySelector('.hx-stage').dataset.camera);
  check(mid === 'moving', `interrupt: the view should still be moving 120 ms into Section (got ${mid})`);
  await page.keyboard.press('Escape');
  await untilRest(page, before, 'Escape half-way into Section');
  inspectingOnly(await state(page), 'Escape half-way into Section');
  // Rapid toggling (7 = odd, so it ends with the section shown).
  for (let i = 0; i < 7; i++) {
    await page.locator('.hx-details .hx-action', { hasText: /^(Section|Remove section)$/ }).click();
    await pause(60);
  }
  await untilRest(page, await restSeq(page), 'rapid toggling').catch(() => {});
  await pause(600);
  const s = await state(page);
  checkSectionState(s, DEFAULT_MM, 'rapid toggling (7 = odd)');
}

async function checkPlaneMovementPerf(page) {
  const input = slider(page);
  await input.focus();
  const moving = await frameTimes(page, async () => {
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press(i < 15 ? 'ArrowRight' : 'ArrowLeft');
      await pause(35);
    }
    await pause(600);
  });
  notes.push(perfLine('moving the section plane (30 key steps)', moving));
  check(moving.maxMs < 120, `moving the plane: a ${moving.maxMs.toFixed(0)} ms frame`);
  await act(page, 'Reset section', () => page.getByRole('button', { name: 'Reset section' }).click()).catch(() => {});
  const orbit = await frameTimes(page, () => act(page, 'orbit drag while sectioning', () => dragOnCanvas(page, 260, 0, 40)));
  notes.push(perfLine('orbit drag while sectioning', orbit));
  const idle = await frameTimes(page, () => pause(1500));
  check(idle.drawnFrames === 0, `idle while sectioning should draw nothing (render on demand), drew ${idle.drawnFrames} frames`);
  notes.push(`perf, idle while sectioning: ${idle.frames} rAF ticks in 1.5 s, ${idle.drawnFrames} frames drawn`);
  await act(page, 'Reset view', () => page.getByRole('button', { name: 'Reset view' }).click());
}

async function checkReducedMotion(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await context.addInitScript(instrument);
  const page = await context.newPage();
  const errors = watch(page, 'reduced-motion');
  await open(page);
  await act(page, 'select LV', () => listButton(page, LV).click());
  await act(page, 'Inspect', () => action(page, 'Inspect').click());
  const t0 = Date.now();
  let s = await act(page, 'Section with reduced motion', () => action(page, 'Section').click());
  const ms = Date.now() - t0;
  checkSectionState(s, DEFAULT_MM, 'reduced motion');
  check(offAxisDeg(s) < 0.5, 'reduced motion: the camera should cut straight to the section view');
  check(ms < 600, `reduced motion: Section should cut, took ${ms} ms to rest`);
  const twoFrames = (key) =>
    page.evaluate(async (k) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return document.querySelector('.hx-stage').dataset[k] ?? null;
    }, key);
  await slider(page).focus();
  await page.keyboard.press('ArrowRight');
  const moved = await twoFrames('sectionMm');
  check(moved === '46.00', `reduced motion: the plane should arrive within two frames (data-section-mm ${moved})`);
  await shot(page, 'b5-reduced-motion');
  await page.keyboard.press('Escape');
  const gone = await twoFrames('sectionMm');
  check(gone === null, `reduced motion: the section should be gone within two frames of Escape (${gone})`);
  notes.push(`reduced motion: Section at rest ${ms} ms after the click; the plane moves and leaves within two frames`);
  await context.close();
  return errors;
}

async function checkPhone(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = watch(page, 'phone');
  await open(page);
  await act(page, 'tap LV', () => listButton(page, LV).tap());
  await act(page, 'tap Inspect', () => action(page, 'Inspect').tap());
  let s = await act(page, 'tap Section', () => action(page, 'Section').tap());
  checkSectionState(s, DEFAULT_MM, 'phone');
  const boxes = await page.evaluate(() => {
    const r = (sel) => {
      const b = document.querySelector(sel)?.getBoundingClientRect();
      return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
    };
    return {
      viewport: r('.hx-viewport'),
      section: r('.hx-section'),
      controls: r('.hx-controls'),
      badge: r('.hx-provenance'),
      crumbs: r('.hx-crumbs'),
      slider: r('.hx-section input'),
      reset: r('.hx-section-head button'),
    };
  });
  const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  check(inside(boxes.section, boxes.viewport), `phone: the section control should sit inside the 3D view ${JSON.stringify(boxes)}`);
  for (const other of ['controls', 'badge', 'crumbs']) check(!overlap(boxes.section, boxes[other]), `phone: the section control overlaps the ${other}`);
  check(boxes.slider.h >= 24 && boxes.reset.h >= 24, `phone: touch targets too small (slider ${boxes.slider.h}px, reset ${boxes.reset.h}px tall)`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 0, `phone: horizontal overflow ${overflow}px`);
  s = await setSection(page, 75);
  checkSectionState(s, 75, 'phone slider');
  await page.locator('.hx-viewport').scrollIntoViewIfNeeded();
  await shot(page, 'b5-phone-basal-75mm');
  s = await act(page, 'tap breadcrumb "Left ventricle"', () => page.locator('.hx-crumbs').getByRole('button', { name: 'Left ventricle' }).tap());
  inspectingOnly(s, 'phone breadcrumb');
  notes.push(`phone 390x844: section control ${Math.round(boxes.section.w)}x${Math.round(boxes.section.h)} px inside the view, no overlaps, slider ${Math.round(boxes.slider.h)} px tall`);
  await context.close();
  return errors;
}

const allErrors = [];
function watch(page, label) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${label}: console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${label}: page error: ${err.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${label}: HTTP ${response.status()} ${response.url()}`);
  });
  allErrors.push(errors);
  return errors;
}

async function watchForeignScripts(context, page) {
  const cdp = await context.newCDPSession(page);
  const foreign = new Set();
  const origin = new URL(BASE).origin;
  cdp.on('Debugger.scriptParsed', (event) => {
    if (event.url && !event.url.startsWith(origin) && !event.url.startsWith('debugger://')) foreign.add(event.url);
  });
  await cdp.send('Debugger.enable');
  return async () => {
    await cdp.send('Debugger.disable').catch(() => {});
    return [...foreign];
  };
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: [...ISOLATION_ARGS, '--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(instrument);
    const page = await context.newPage();
    watch(page, 'desktop');
    const foreignScripts = await watchForeignScripts(context, page);
    await open(page);
    const injected = await foreignScripts();
    if (injected.length) {
      const message = `browser host injected ${injected.length} script(s) not from the site: ${injected.map(decodeURIComponent).join(', ')}`;
      if (REQUIRE_CLEAN) failures.push(message);
      else warnings.push(message);
    }
    const renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    notes.push(`WebGL renderer: ${renderer}`);
    const stencilBits = await page.evaluate(() => {
      const gl = document.querySelector('.hx-canvas').getContext('webgl2');
      return gl.getContextAttributes().stencil ? gl.getParameter(gl.STENCIL_BITS) : 0;
    });
    check(stencilBits >= 8, `the canvas should have an 8-bit stencil buffer (has ${stencilBits})`);
    notes.push(`canvas stencil buffer: ${stencilBits} bits`);

    // Plain Inspect first (B4), as the reference: its look and its cost.
    await act(page, 'select LV', () => listButton(page, LV).click());
    await act(page, 'Inspect', () => action(page, 'Inspect').click());
    const inspectPerf = await frameTimes(page, () => act(page, 'orbit drag while inspecting', () => dragOnCanvas(page, 260, 0, 40)));
    notes.push(perfLine('orbit drag while inspecting (B4, no section)', inspectPerf));
    await act(page, 'Reset view', () => page.getByRole('button', { name: 'Reset view' }).click());
    await shot(page, 'b5-00-inspect-before');
    const reference = await canvasPixels(page);
    const gpuInspect = await gpu(page);

    const entered = await enterSection(page);
    await checkEntered(page, entered);
    const gpuSection = await gpu(page);
    await checkPositions(page);
    await checkStability(page);
    await checkOutlineLabelAndPicking(page);
    await checkSliderAndView(page);
    await checkPlaneMovementPerf(page);

    // Repeated use must not leak GPU objects.
    for (let i = 0; i < 5; i++) {
      await act(page, 'Remove section', () => action(page, 'Remove section').click());
      await act(page, 'Section', () => action(page, 'Section').click());
      await setSection(page, 20 + i * 15);
    }
    await setSection(page, DEFAULT_MM);
    const gpuAfter = await gpu(page);
    check(JSON.stringify(gpuSection) === JSON.stringify(gpuAfter), `GPU objects changed over repeated sections: ${JSON.stringify(gpuSection)} -> ${JSON.stringify(gpuAfter)}`);
    notes.push(`GPU objects: plain Inspect ${JSON.stringify(gpuInspect)}; first section ${JSON.stringify(gpuSection)}; after 5 more sections ${JSON.stringify(gpuAfter)}`);

    // The model is unchanged: plain Inspect, framed the same way, looks the same as before any section.
    await act(page, 'Remove section', () => action(page, 'Remove section').click());
    await act(page, 'Reset view', () => page.getByRole('button', { name: 'Reset view' }).click());
    await shot(page, 'b5-09-inspect-after');
    const changed = diffCount(reference, await canvasPixels(page));
    check(changed <= 50, `after sectioning, plain Inspect differs from before in ${changed} pixels`);
    notes.push(`model unchanged: plain Inspect after sectioning differs from before in ${changed} of ${reference.width * reference.height} pixels`);

    await checkReturnPaths(page);
    await checkInterruptions(page);
    await checkReducedMotion(browser);
    await checkPhone(browser);
    await context.close();
  } catch (error) {
    failures.push(`aborted: ${error.stack || error.message}`);
  } finally {
    await browser.close();
  }
  for (const errors of allErrors) failures.push(...errors);
  for (const n of notes) console.log(n);
  if (rows.length) {
    console.log('\ncut face, rendered vs measured (looking straight at the cut):');
    console.log('   mm  region          mesh: solids holes   wall mm2   hole mm2 | rendered: pieces holes      px  expected  ratio  colour (max deviation)');
    for (const r of rows) {
      console.log(
        `  ${String(r.mm).padStart(3)}  ${(r.name || '').padEnd(14)}       ${r.solids}     ${r.holes}  ${r.wallMm2.toFixed(1).padStart(9)}  ${r.holeMm2.toFixed(1).padStart(9)} |` +
          `           ${r.pieces}     ${r.renderedHoles}  ${String(r.px).padStart(6)}  ${String(r.expectedPx).padStart(8)}  ${r.ratio.toFixed(3)}  rgb(${r.colour}) (${r.maxDev})`
      );
    }
  }
  for (const w of warnings) console.log(`WARNING: ${w}`);
  if (failures.length) {
    console.log(`\nFAILED (${failures.length}):`);
    for (const f of failures) console.log(f);
    process.exit(1);
  }
  console.log(`\nAll section checks passed: the cut face matched the mesh at ${rows.length} plane positions.`);
})();
