// Browser verification of the Heart Explorer's Inspect mode (B4: left ventricle in place, Surface rung only).
//
// Usage: node scripts/verify_heart_inspect.cjs [base-url] [--screenshots <dir>] [--require-clean-browser]
//
// Runs against a production build (next build && next start) with the API reachable, in a fresh, extension-free Chrome
// profile, the same way scripts/verify_heart_explorer.cjs does (that verifier still covers selection, labels, outlines
// and picking for all 32 structures; run both). It checks, from what the page really renders:
//
// - entering Inspect from the panel button, Enter on the canvas and a double-click on the left ventricle;
// - ghosting: 31 structures faded, a click on a ghost or on empty space neither selects nor leaves the inspection;
// - the left ventricle in its original position (no selection lift) and its outline continuous through the ghosts;
// - the camera framing the left ventricle and orbiting around it; rotate and zoom while inspecting;
// - returning to the whole heart with Escape, the panel's Back button and the breadcrumb, keeping the selection;
// - interrupted transitions: Back half-way into an inspection, a drag half-way in, and rapid toggling;
// - reduced motion: instant cuts; a phone-sized touch layout; the provenance badge in every view;
// - no console errors, no GPU objects leaking over repeated inspections; frame times and draw calls for the report.
//
// Hooks read from the page (written by the engine for tools): .hx-stage data-camera, data-rest-seq, data-selected-id,
// data-inspected-id, data-ghosted, data-orbit-target and data-camera-distance (mm, at rest), data-focus-centre (mm),
// data-hit-mesh; the label's data-anchor-* and data-home-*; .hx-viewport data-mode.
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
const PROVENANCE = 'Donor geometry · HRA/VHM';
const CANVAS_ONLY = '.hx-label, .hx-leader, .hx-hint, .hx-controls, .hx-provenance, .hx-crumbs { visibility: hidden !important; }';

const failures = [];
const notes = [];
const warnings = [];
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
  const drawElements = proto.drawElements;
  proto.drawElements = function (mode, count, ...rest) {
    window.__draws.calls += 1;
    window.__draws.triangles += mode === 4 ? count / 3 : 0;
    return drawElements.call(this, mode, count, ...rest);
  };
  const drawArrays = proto.drawArrays;
  proto.drawArrays = function (mode, first, count) {
    window.__draws.calls += 1;
    window.__draws.triangles += mode === 4 ? count / 3 : 0;
    return drawArrays.call(this, mode, first, count);
  };
};

// ─── Page state ───

const stage = (page) => page.locator('.hx-stage');
const data = (page, name) => stage(page).getAttribute(`data-${name}`);
const restSeq = async (page) => Number((await data(page, 'rest-seq')) || 0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

async function state(page) {
  return page.evaluate(() => {
    const s = document.querySelector('.hx-stage').dataset;
    const label = document.querySelector('.hx-label');
    return {
      camera: s.camera,
      restSeq: Number(s.restSeq || 0),
      selected: s.selectedId || null,
      inspected: s.inspectedId || null,
      ghosted: Number(s.ghosted || 0),
      orbit: s.orbitTarget ? s.orbitTarget.split(',').map(Number) : null,
      distance: Number(s.cameraDistance || 0),
      focus: s.focusCentre ? s.focusCentre.split(',').map(Number) : null,
      hitMesh: s.hitMesh ?? null,
      mode: document.querySelector('.hx-viewport').dataset.mode,
      pageMode: document.querySelector('.hx').dataset.mode,
      label: label.hidden
        ? null
        : {
            x: Number(label.dataset.anchorX),
            y: Number(label.dataset.anchorY),
            state: label.dataset.anchorState,
            settled: label.dataset.anchorSettled === 'true',
            home: label.dataset.homeX === undefined ? null : { x: Number(label.dataset.homeX), y: Number(label.dataset.homeY) },
          },
      badge: document.querySelector('.hx-provenance')?.textContent ?? null,
    };
  });
}

async function untilRest(page, before, what) {
  try {
    await page.waitForFunction(
      (seq) => {
        const s = document.querySelector('.hx-stage');
        const label = document.querySelector('.hx-label');
        return (
          Number(s.dataset.restSeq || 0) > seq && s.dataset.camera === 'rest' && (label.hidden || label.dataset.anchorSettled === 'true')
        );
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
// The panel's Inspect / Back to whole heart button. Since B5 the panel can also hold a Section button (left ventricle
// while inspecting), so the button is picked by its two labels; every check below is unchanged.
const panelAction = (page) => page.locator('.hx-details .hx-action', { hasText: /^(Inspect|Back to whole heart)$/ });

async function stageBox(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return stage(page).boundingBox();
}

/**
 * The canvas area without DOM overlays, decoded to RGBA in the page. With `backgroundOnly` the canvas itself is hidden
 * too, leaving the stage's background gradient: the reference that tells faint ghosts apart from empty background.
 */
async function canvasPixels(page, backgroundOnly = false) {
  await page.evaluate(() => document.activeElement?.blur());
  const clip = await page.locator('.hx-canvas').boundingBox();
  const style = CANVAS_ONLY + (backgroundOnly ? ' .hx-canvas { visibility: hidden !important; }' : '');
  const png = (await page.screenshot({ clip, style })).toString('base64');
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

const isOutline = (d, i) => {
  // The selection outline is warm ivory (239, 230, 214) at 92% opacity: light, warm-neutral pixels.
  const r = d[i], g = d[i + 1], b = d[i + 2];
  return r >= 200 && g >= 188 && b >= 160 && r >= g - 3 && g >= b - 3 && r - b >= 4 && r - b <= 50;
};

/**
 * Outline continuity around the inspected structure: from the canvas centre (the orbit target, which is the inspected
 * structure's centre), how many of `n` radial rays cross the outline, and where (the last outline pixel on each ray,
 * which is the silhouette's outer edge). Also finds a pixel beyond the silhouette that shows a ghost, not background.
 */
function outlineRing({ data, width, height }, reference, n = 72) {
  const cx = width / 2, cy = height / 2;
  // Background: the pixel matches the stage gradient with the canvas hidden (a 15% ghost shifts it by more than this).
  const ref = reference.data;
  const background = (i) =>
    Math.max(Math.abs(data[i] - ref[i]), Math.abs(data[i + 1] - ref[i + 1]), Math.abs(data[i + 2] - ref[i + 2])) <= 4;
  let hits = 0;
  const edges = [];
  let ghostPoint = null;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    let last = -1;
    for (let r = 4; ; r++) {
      const x = Math.round(cx + dx * r), y = Math.round(cy + dy * r);
      if (x < 0 || y < 0 || x >= width || y >= height) break;
      if (isOutline(data, (y * width + x) * 4)) last = r;
    }
    if (last > 0) {
      hits++;
      edges.push(last);
      if (!ghostPoint) {
        for (let r = last + 14; r < last + 120; r += 2) {
          const x = Math.round(cx + dx * r), y = Math.round(cy + dy * r);
          if (x < 0 || y < 0 || x >= width || y >= height) break;
          const i = (y * width + x) * 4;
          if (!background(i) && !isOutline(data, i)) {
            ghostPoint = { x, y };
            break;
          }
        }
      }
    }
  }
  edges.sort((p, q) => p - q);
  return { hits, rays: n, medianEdge: edges.length ? edges[Math.floor(edges.length / 2)] : 0, ghostPoint };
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
      if (window.__frames.length < 2000 && !window.__stopFrames) requestAnimationFrame(tick);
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
      medianMs: q(0.5),
      p95Ms: q(0.95),
      maxMs: f.length ? f[f.length - 1] : 0,
      drawCalls: med(drawn.map(([c]) => c)),
      triangles: med(drawn.map(([, t]) => t)),
    };
  });
}

async function dragOnCanvas(page, dx, steps = 12) {
  const box = await stageBox(page);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(x + (dx * i) / steps, y + (i % 2), { steps: 1 });
  await page.mouse.up();
}

// ─── Checks ───

async function checkEnterAndInspect(page, home) {
  let s = await act(page, 'select the left ventricle', () => listButton(page, LV).click());
  check(s.selected === LV && s.mode === 'overview', `select: expected LV selected in overview, got ${JSON.stringify(s)}`);
  check((await panelAction(page).textContent()) === 'Inspect', 'select: the panel should offer Inspect');
  // Selected (not inspected): the LV is lifted 2 mm, so its label anchor differs from the unlifted home point.
  const liftedApart = s.label?.home ? Math.hypot(s.label.x - s.label.home.x, s.label.y - s.label.home.y) : null;
  await shot(page, 'b4-01-selected');

  const perf = await frameTimes(page, async () => {
    s = await act(page, 'Inspect (panel button)', () => panelAction(page).click());
  });
  check(perf.maxMs < 120, `first Inspect transition: a ${perf.maxMs.toFixed(0)} ms frame (shader compilation stall?)`);
  notes.push(
    `perf, first Inspect transition (desktop 1440x900): ${perf.frames} frames, median ${perf.medianMs.toFixed(1)} ms, ` +
      `p95 ${perf.p95Ms.toFixed(1)} ms, max ${perf.maxMs.toFixed(1)} ms; ${perf.drawCalls} draw calls and ` +
      `${Math.round(perf.triangles)} triangles per rendered frame`
  );
  check(s.inspected === LV && s.selected === LV, `inspect: expected LV inspected and selected, got ${JSON.stringify(s)}`);
  check(s.mode === 'inspecting' && s.pageMode === 'inspecting', `inspect: mode ${s.mode}/${s.pageMode}`);
  check(s.ghosted === 31, `inspect: expected 31 ghosted structures, got ${s.ghosted}`);
  check(s.orbit && s.focus && dist(s.orbit, s.focus) < 0.05, `inspect: orbit target ${s.orbit} is not the LV centre ${s.focus}`);
  check(s.distance < home.distance * 0.75, `inspect: camera ${s.distance} mm should be closer than the whole-heart ${home.distance} mm`);
  check(s.label?.state === 'visible' && s.label.settled, `inspect: LV label should be visible and settled, got ${JSON.stringify(s.label)}`);
  // In place: no lift while inspecting, so the anchor is exactly its unlifted home point.
  const apart = s.label?.home ? Math.hypot(s.label.x - s.label.home.x, s.label.y - s.label.home.y) : null;
  check(apart !== null && apart < 0.01, `inspect: LV should be in its original position (anchor vs home ${apart} px)`);
  notes.push(
    `inspect: orbit target = LV centre (${s.focus.map((v) => v.toFixed(1)).join(', ')} mm); camera ${home.distance.toFixed(1)} -> ` +
      `${s.distance.toFixed(1)} mm; LV anchor vs unlifted point: ${liftedApart?.toFixed(2)} px while selected, ${apart?.toFixed(3)} px while inspecting`
  );
  check(s.badge === PROVENANCE, `inspect: provenance badge "${s.badge}"`);
  const crumbs = await page.locator('.hx-crumbs').textContent();
  check(/Heart/.test(crumbs) && /Chambers/.test(crumbs) && /Left ventricle/.test(crumbs), `inspect: breadcrumb "${crumbs}"`);
  check((await panelAction(page).textContent()) === 'Back to whole heart', 'inspect: the panel should offer Back to whole heart');
  await shot(page, 'b4-02-inspect-anterior');

  // Outline: continuous around the LV, because ghosts do not write depth.
  const ring = outlineRing(await canvasPixels(page), await canvasPixels(page, true));
  check(ring.hits / ring.rays >= 0.9, `inspect: outline should surround the LV (${ring.hits}/${ring.rays} rays cross it)`);
  notes.push(`inspect: outline crosses ${ring.hits}/${ring.rays} radial rays from the LV centre (silhouette radius ~${ring.medianEdge} px)`);
  return ring;
}

async function checkGhostsAreNotPickable(page, ring) {
  const box = await stageBox(page);
  // A ghost pixel just outside the LV silhouette: clicking it must not select the ghost or leave the inspection.
  if (check(ring.ghostPoint, 'ghost click: no ghost pixel found beside the LV')) {
    const canvasBox = await page.locator('.hx-canvas').boundingBox();
    // Screenshot pixels are device pixels; this context's device scale factor is 1, so they are CSS pixels too.
    await page.mouse.click(canvasBox.x + ring.ghostPoint.x, canvasBox.y + ring.ghostPoint.y);
    notes.push(`ghost click at canvas (${ring.ghostPoint.x}, ${ring.ghostPoint.y}), outside the LV silhouette`);
    await pause(250);
    const s = await state(page);
    check(s.inspected === LV && s.selected === LV && s.hitMesh === '', `ghost click: ${JSON.stringify({ ...s, label: undefined })}`);
  }
  // Empty background.
  await page.mouse.click(box.x + 12, box.y + box.height - 12);
  await pause(250);
  let s = await state(page);
  check(s.inspected === LV && s.selected === LV, `background click left the inspection: ${JSON.stringify(s)}`);
  // The LV itself (the canvas centre is its centre): still selected and inspected, the hit is the LV mesh.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await pause(250);
  s = await state(page);
  check(s.inspected === LV && s.hitMesh === 'VH_M_heart_left_ventricle', `LV click while inspecting: ${JSON.stringify(s)}`);
}

async function checkRotateAndZoom(page) {
  const before = await state(page);
  let perf;
  let s;
  perf = await frameTimes(page, async () => {
    s = await act(page, 'drag to rotate while inspecting', () => dragOnCanvas(page, 260, 40));
  });
  notes.push(
    `perf, orbit drag while inspecting: ${perf.frames} frames, median ${perf.medianMs.toFixed(1)} ms, p95 ${perf.p95Ms.toFixed(1)} ms; ` +
      `${perf.drawCalls} draw calls, ${Math.round(perf.triangles)} triangles per frame`
  );
  check(s.inspected === LV && s.ghosted === 31, `rotate: inspection should continue, got ${JSON.stringify(s)}`);
  check(dist(s.orbit, s.focus) < 0.05, `rotate: orbit should stay centred on the LV (${s.orbit} vs ${s.focus})`);
  check(Math.abs(s.distance - before.distance) < 0.5, `rotate: distance changed ${before.distance} -> ${s.distance}`);
  await shot(page, 'b4-03-inspect-rotated');
  // Keyboard rotation too.
  await page.locator('.hx-canvas').focus();
  s = await act(page, 'arrow keys while inspecting', async () => {
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
  });
  check(dist(s.orbit, s.focus) < 0.05 && s.inspected === LV, 'arrow keys: orbit should stay on the LV');
  // Zoom in with the wheel.
  const box = await stageBox(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const zoomed = await act(page, 'wheel zoom while inspecting', async () => {
    for (let i = 0; i < 3; i++) {
      await page.mouse.wheel(0, -240);
      await pause(60);
    }
  });
  check(zoomed.distance < s.distance - 1, `zoom: distance should shrink (${s.distance} -> ${zoomed.distance})`);
  check(zoomed.inspected === LV, 'zoom: inspection should continue');
  notes.push(`zoom while inspecting: ${s.distance.toFixed(1)} -> ${zoomed.distance.toFixed(1)} mm`);
  await shot(page, 'b4-04-inspect-zoomed');
  // Reset view while inspecting re-frames the LV from the standard anterior direction.
  const reset = await act(page, 'Reset view while inspecting', () => page.getByRole('button', { name: 'Reset view' }).click());
  check(reset.inspected === LV && dist(reset.orbit, reset.focus) < 0.05, `reset while inspecting: ${JSON.stringify(reset)}`);
}

function checkWhole(s, home, what) {
  check(s.inspected === null && s.selected === LV, `${what}: expected LV still selected, not inspected: ${JSON.stringify(s)}`);
  check(s.mode === 'overview' && s.pageMode === 'selected', `${what}: mode ${s.mode}/${s.pageMode}`);
  check(s.ghosted === 0, `${what}: expected no ghosts, got ${s.ghosted}`);
  check(s.orbit && dist(s.orbit, home.orbit) < 0.05, `${what}: orbit target ${s.orbit} should be the heart centre ${home.orbit}`);
  check(Math.abs(s.distance - home.distance) / home.distance < 0.005, `${what}: camera ${s.distance} mm vs whole-heart ${home.distance} mm`);
  check(s.badge === PROVENANCE, `${what}: provenance badge "${s.badge}"`);
}

async function checkReturnPaths(page, home) {
  // Escape on the canvas.
  await page.locator('.hx-canvas').focus();
  let s = await act(page, 'Escape (canvas) while inspecting', () => page.keyboard.press('Escape'));
  checkWhole(s, home, 'Escape');
  await shot(page, 'b4-05-back-escape');
  check((await panelAction(page).textContent()) === 'Inspect', 'Escape: panel should offer Inspect again');
  // Enter on the canvas with the LV selected.
  await page.locator('.hx-canvas').focus();
  const repeat = await frameTimes(page, async () => {
    s = await act(page, 'Enter (canvas)', () => page.keyboard.press('Enter'));
  });
  notes.push(
    `perf, Inspect transition again (Enter): ${repeat.frames} frames, median ${repeat.medianMs.toFixed(1)} ms, ` +
      `p95 ${repeat.p95Ms.toFixed(1)} ms, max ${repeat.maxMs.toFixed(1)} ms`
  );
  check(s.inspected === LV && s.ghosted === 31, `Enter: expected inspection, got ${JSON.stringify(s)}`);
  // Panel Back button.
  s = await act(page, 'Back to whole heart (panel)', () => panelAction(page).click());
  checkWhole(s, home, 'panel Back');
  // Breadcrumb "Heart".
  await act(page, 'Inspect again', () => panelAction(page).click());
  s = await act(page, 'breadcrumb Heart', () => page.locator('.hx-crumbs button').click());
  checkWhole(s, home, 'breadcrumb');
  // Escape with focus outside the canvas (on the panel button): the page-level handler.
  await act(page, 'Inspect again', () => panelAction(page).click());
  await panelAction(page).focus();
  s = await act(page, 'Escape (panel focus)', () => page.keyboard.press('Escape'));
  checkWhole(s, home, 'Escape from the panel');
  // Double-click on the LV from an empty selection.
  const label = s.label;
  await page.locator('.hx-canvas').focus();
  await act(page, 'clear selection', () => page.keyboard.press('Escape'));
  if (check(label?.home, 'double-click: no unlifted LV click point available')) {
    const box = await stageBox(page);
    s = await act(page, 'double-click the LV', () => page.mouse.dblclick(box.x + label.home.x, box.y + label.home.y));
    check(s.inspected === LV && s.selected === LV, `double-click: expected LV inspected, got ${JSON.stringify(s)}`);
    s = await act(page, 'Escape after double-click', () => page.keyboard.press('Escape'));
    checkWhole(s, home, 'Escape after double-click');
  }
  // Another structure from the list ends the inspection.
  await act(page, 'Inspect again', () => panelAction(page).click());
  s = await act(page, 'select right ventricle from the list', () => listButton(page, 'right-ventricle').click());
  check(s.inspected === null && s.selected === 'right-ventricle' && s.ghosted === 0, `list change: ${JSON.stringify(s)}`);
  check((await panelAction(page).count()) === 0, 'list change: no Inspect for the right ventricle in B4');
  await act(page, 'reselect the left ventricle', () => listButton(page, LV).click());
}

async function checkInterruptions(page, home) {
  // 1. Back pressed half-way into an inspection: reverses from where the camera is.
  const before = await restSeq(page);
  await panelAction(page).click();
  await pause(220);
  const mid = await state(page);
  check(mid.camera === 'moving', `interrupt: the camera should be moving 220 ms in (got ${mid.camera})`);
  await shot(page, 'b4-06-mid-transition');
  await page.keyboard.press('Escape');
  await untilRest(page, before, 'Back half-way into Inspect');
  let s = await state(page);
  checkWhole(s, home, 'Back half-way');

  // 2. A drag half-way in: the move stops where it is and the inspection continues; Reset view re-frames the LV.
  const before2 = await restSeq(page);
  await panelAction(page).click();
  await pause(200);
  await dragOnCanvas(page, 120, 10);
  await untilRest(page, before2, 'drag half-way into Inspect');
  s = await state(page);
  check(s.inspected === LV && s.ghosted === 31, `drag interrupt: inspection should continue, got ${JSON.stringify(s)}`);
  const offCentre = dist(s.orbit, s.focus);
  s = await act(page, 'Reset view after interrupted move', () => page.getByRole('button', { name: 'Reset view' }).click());
  check(dist(s.orbit, s.focus) < 0.05, `drag interrupt: Reset view should re-centre on the LV (${s.orbit} vs ${s.focus})`);
  notes.push(`interrupt by drag: orbit stopped ${offCentre.toFixed(1)} mm from the LV centre; Reset view re-centred it`);
  await act(page, 'Back', () => panelAction(page).click());

  // 3. Rapid toggling: the last request wins and nothing leaks.
  const gpuBefore = await page.evaluate(() => ({ ...window.__glLive }));
  const before3 = await restSeq(page);
  for (let i = 0; i < 7; i++) {
    await panelAction(page).click();
    await pause(70);
  }
  await untilRest(page, before3, 'rapid toggling');
  s = await state(page);
  check(s.inspected === LV && s.ghosted === 31 && dist(s.orbit, s.focus) < 0.05, `rapid toggle (7 = odd): ${JSON.stringify(s)}`);
  s = await act(page, 'Back after rapid toggling', () => panelAction(page).click());
  checkWhole(s, home, 'after rapid toggling');
  const gpuAfter = await page.evaluate(() => ({ ...window.__glLive }));
  check(JSON.stringify(gpuBefore) === JSON.stringify(gpuAfter), `GPU objects changed over repeated inspections: ${JSON.stringify(gpuBefore)} -> ${JSON.stringify(gpuAfter)}`);
  notes.push(`GPU objects after repeated inspections unchanged: ${JSON.stringify(gpuAfter)}`);
}

async function checkReducedMotion(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await context.addInitScript(instrument);
  const page = await context.newPage();
  const errors = watch(page, 'reduced-motion');
  await open(page);
  const home = await state(page);
  await act(page, 'select LV', () => listButton(page, LV).click());
  const t0 = Date.now();
  let s = await act(page, 'Inspect with reduced motion', () => panelAction(page).click());
  const ms = Date.now() - t0;
  // Two animation frames after the click everything has already arrived: no animated move or fade.
  check(s.inspected === LV && s.ghosted === 31 && dist(s.orbit, s.focus) < 0.05, `reduced motion: ${JSON.stringify(s)}`);
  check(ms < 600, `reduced motion: Inspect should cut, took ${ms} ms to rest`);
  const restBefore = await restSeq(page);
  await panelAction(page).click();
  const twoFrames = await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const d = document.querySelector('.hx-stage').dataset;
            done({ ghosted: Number(d.ghosted), camera: d.camera });
          })
        )
      )
  );
  check(twoFrames.ghosted === 0, `reduced motion: ghosts should clear at once, ${JSON.stringify(twoFrames)}`);
  await untilRest(page, restBefore, 'Back with reduced motion');
  s = await state(page);
  check(Math.abs(s.distance - home.distance) / home.distance < 0.005 && s.inspected === null, `reduced motion Back: ${JSON.stringify(s)}`);
  notes.push(`reduced motion: Inspect at rest ${ms} ms after the click; ghosts cleared within two frames of Back`);
  await act(page, 'Inspect for screenshot', () => panelAction(page).click());
  await shot(page, 'b4-07-reduced-motion');
  await context.close();
  return errors;
}

async function checkPhone(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = watch(page, 'phone');
  await open(page);
  await act(page, 'tap LV in the list', () => listButton(page, LV).tap());
  let s = await act(page, 'tap Inspect', () => panelAction(page).tap());
  check(s.inspected === LV && s.ghosted === 31, `phone: ${JSON.stringify(s)}`);
  check(s.badge === PROVENANCE, 'phone: provenance badge missing');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 0, `phone: horizontal overflow ${overflow}px`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'b4-08-phone-inspect');
  s = await act(page, 'tap Heart breadcrumb', () => page.locator('.hx-crumbs button').tap());
  check(s.inspected === null && s.selected === LV, `phone back: ${JSON.stringify(s)}`);
  await context.close();
  return errors;
}

const allErrors = [];
function watch(page, label) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/Refused to display 'https:\/\/gemini\.google\.com\/'/.test(msg.text())) errors.push(`${label}: console: ${msg.text()}`);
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
    const home = await state(page);
    check(home.badge === PROVENANCE, `overview: provenance badge "${home.badge}"`);
    check(home.mode === 'overview' && home.ghosted === 0 && home.orbit, `overview: ${JSON.stringify(home)}`);
    await shot(page, 'b4-00-overview');
    const idle = await frameTimes(page, () => pause(1500));
    notes.push(`perf, idle: ${idle.frames} rAF ticks in 1.5 s with ${idle.drawCalls} draw calls (render on demand: 0 means nothing was drawn)`);
    // Baseline without Inspect (what the explorer did before B4): orbiting the whole heart.
    const baseline = await frameTimes(page, () => act(page, 'baseline orbit drag (whole heart)', () => dragOnCanvas(page, 260, 40)));
    notes.push(
      `perf, baseline orbit drag (whole heart, nothing selected): ${baseline.frames} frames, median ${baseline.medianMs.toFixed(1)} ms, ` +
        `p95 ${baseline.p95Ms.toFixed(1)} ms; ${baseline.drawCalls} draw calls, ${Math.round(baseline.triangles)} triangles per frame`
    );
    const reset = await act(page, 'Reset view after baseline', () => page.getByRole('button', { name: 'Reset view' }).click());
    check(dist(reset.orbit, home.orbit) < 0.05 && Math.abs(reset.distance - home.distance) < 0.5, 'baseline: Reset view should return home');

    const ring = await checkEnterAndInspect(page, home);
    await checkGhostsAreNotPickable(page, ring);
    await checkRotateAndZoom(page);
    await checkReturnPaths(page, home);
    await checkInterruptions(page, home);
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
  for (const w of warnings) console.log(`WARNING: ${w}`);
  if (failures.length) {
    console.log(`\nFAILED (${failures.length}):`);
    for (const f of failures) console.log(f);
    process.exit(1);
  }
  console.log('\nAll Inspect checks passed.');
})();
