// Rendered check of the 3D Heart Explorer in real Chrome with WebGL.
//
// Usage: build and start the site (npm run build && npx next start -p 3300), then
//   node scripts/verify_heart_explorer.cjs [baseUrl] [--passes 3] [--screenshots dir] [--require-clean-browser]
// Needs playwright-core (not a project dependency): set PLAYWRIGHT_CORE to its directory, or keep the optional local
// copy in .visual-tools/node_modules/playwright-core. Set CHROME to a Chrome/Chromium executable if needed.
//
// Checks: the model loads; every mapped structure can be selected from the list (each pass, every structure); its
// label anchor reports a settled state, the label's message and marker match it, and the state is true: an occluded
// anchor's pixel must show something else; an unclear one (a sliver too thin to see) has no marker. Model clicks are
// tested separately from list selection: the selection is cleared first and the click goes to the anchor's click
// target for the unselected structure (data-home-x/y: a selected structure lifts outward, so the label anchor is not
// where the structure is once the selection is cleared). The click must resolve to one of that structure's own meshes
// (a hit on an overlapping structure is a failure). Every structure must be clicked successfully from at least one
// view, and every pass must produce the same click targets. Also: selection changes and
// clears (empty space, Escape, list); zoom, rotate, pan and reset; wheel does not scroll the page; keyboard control;
// reduced motion; the narrow layout; the WebGL-unavailable fallback; a failed download with retry; no console errors;
// and every WebGL context is released on navigation. Anatomy content: exactly 32 structures with unique ids, the
// aortic root listed under Great vessels with its source mesh, source label and limits, the LAD's corrected name with
// its source label, and the circumflex, epicardial fat, post-mortem and colour disclosures. With --screenshots it
// also saves the anterior, patient-right, posterior and patient-left views, plain and with the aortic root selected.
//
// Selection look, measured on canvas screenshots (same camera with and without a selection): a thin ivory outline
// appears around the selected structure (its line width in CSS pixels at three zoom levels and at a high pixel ratio),
// encloses the selected structure, and is absent for a structure hidden behind others; the selected structure keeps its
// own colour; dimmed chambers and thin vessels keep their hue and most of their chroma and stay distinct; clearing the
// selection restores exactly the never-selected image; and selecting and clearing repeatedly creates no GPU objects.
//
// Timing: nothing waits a fixed time for the camera. The viewer exposes data-camera ("moving" | "rest") and
// data-rest-seq (incremented whenever the view comes to rest) on .hx-stage, and data-anchor-settled on the label;
// every action waits for the next rest after it. Clicks use full-precision coordinates, measured against the stage
// only once the page itself has stopped scrolling (the site scrolls smoothly, so the stage can still be sliding).
//
// Browser isolation: each run uses fresh temporary profiles with extensions disabled. The run also lists any script
// the browser host injects into the page from outside the site (some machines inject one into every Chromium
// process); with --require-clean-browser that is a failure, otherwise a warning.
//
// If the run aborts, it prints a diagnostic report (scripts/heart_explorer_diagnostics.cjs) instead of only the error:
// every console and page error collected so far, browser events, the last completed step and the one in progress, the
// viewer's state, its frame loop and camera, and whether the evidence points at the application, the test harness or
// the environment. With --diagnostics <file> the report is also written as JSON.
const path = require('path');
const fs = require('fs');
const diagnostics = require('./heart_explorer_diagnostics.cjs');

const core = process.env.PLAYWRIGHT_CORE || path.join(__dirname, '..', '.visual-tools', 'node_modules', 'playwright-core');
const { chromium } = require(core);

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const BASE = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:3300';
const shotDir = option('--screenshots', null);
const PASSES = Number(option('--passes', 3));
const REQUIRE_CLEAN = args.includes('--require-clean-browser');
const DIAGNOSTICS_FILE = option('--diagnostics', shotDir ? path.join(shotDir, 'failure-diagnostics.json') : null);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ISOLATION_ARGS = [
  '--disable-extensions',
  '--disable-component-extensions-with-background-pages',
  '--no-first-run',
  '--no-default-browser-check',
];
const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'anatomy', 'heart-male.v1.json'), 'utf8')
);
/** Smallest anchor margin (CSS px) trusted for a click: every pixel within it was confirmed to show the structure. */
const MIN_CLICK_MARGIN = 0.75;
const REST_TIMEOUT = 20000;

const failures = [];
const notes = [];
const warnings = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  return ok;
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// What the run has seen so far, for the report if it aborts.
const diag = diagnostics.createRecorder();

// Track every WebGL context the page creates so the cleanup check can see whether each was released.
const trackContexts = () => {
  const original = HTMLCanvasElement.prototype.getContext;
  window.__glContexts = [];
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = original.call(this, type, ...rest);
    if (ctx && /webgl/.test(type) && !window.__glContexts.includes(ctx)) window.__glContexts.push(ctx);
    return ctx;
  };
  // Live GPU object counts (created minus deleted), for the selection leak check.
  window.__glLive = {};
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
};

// ─── Camera rest ───

const restSeq = async (page) => Number((await page.locator('.hx-stage').getAttribute('data-rest-seq')) || 0);

/** Waits until the view has come to rest after `before` and the label (if any) is settled. */
async function untilRest(page, before, what) {
  const waitStarted = Date.now();
  try {
    await page.waitForFunction(
      (seq) => {
        const stage = document.querySelector('.hx-stage');
        const label = document.querySelector('.hx-label');
        return (
          Number(stage.dataset.restSeq || 0) > seq &&
          stage.dataset.camera === 'rest' &&
          (label.hidden || label.dataset.anchorSettled === 'true')
        );
      },
      before,
      { timeout: REST_TIMEOUT }
    );
  } catch {
    // Record why, so a failure can be diagnosed: which of the three conditions never held.
    const state = await page
      .evaluate(() => {
        const stage = document.querySelector('.hx-stage');
        const label = document.querySelector('.hx-label');
        return JSON.stringify({
          camera: stage.dataset.camera,
          restSeq: stage.dataset.restSeq,
          selectedId: stage.dataset.selectedId || null,
          hitMesh: stage.dataset.hitMesh,
          labelHidden: label.hidden,
          anchorSettled: label.dataset.anchorSettled,
          labelText: label.textContent.slice(0, 80),
        });
      })
      .catch((e) => `unavailable (${e.message})`);
    if (shotDir) await page.screenshot({ path: path.join(shotDir, 'failure-not-at-rest.png') }).catch(() => {});
    const error = new Error(`the view did not come to rest after ${what} (rest sequence before: ${before}; now: ${state})`);
    error.diagnostic = { kind: 'rest-timeout', step: what, restSeqBefore: before, timeoutMs: REST_TIMEOUT, waitedMs: Date.now() - waitStarted };
    throw error;
  }
}

/** Runs an action that changes the view and waits for the view to settle again. */
async function act(page, what, action) {
  const step = diag.begin(what);
  const before = await restSeq(page);
  await action();
  await untilRest(page, before, what);
  diag.complete(step);
}

async function open(page, url = `${BASE}/explorer`) {
  const step = diag.begin(`open ${new URL(url).pathname}`);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hx-viewport[data-viewer-state="ready"]', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('.hx-stage').dataset.camera === 'rest', null, {
    timeout: REST_TIMEOUT,
  });
  diag.complete(step);
}

const stageBox = (page) => page.locator('.hx-stage').boundingBox();
const selectedId = (page) => page.locator('.hx-stage').getAttribute('data-selected-id');
const hitMesh = (page) => page.locator('.hx-stage').getAttribute('data-hit-mesh');
const listButton = (page, id) => page.locator(`.hx-list button[data-structure-id="${id}"]`);
const resetButton = (page) => page.locator('.hx-controls button[aria-label="Reset view"]');

async function anchor(page) {
  return page.evaluate(() => {
    const label = document.querySelector('.hx-label');
    if (!label || label.hidden) return null;
    const x = Number(label.dataset.anchorX);
    const y = Number(label.dataset.anchorY);
    const stage = document.querySelector('.hx-stage').getBoundingClientRect();
    const box = label.getBoundingClientRect();
    const lx = x + stage.left;
    const ly = y + stage.top;
    const shown = (selector) => getComputedStyle(label.querySelector(selector)).display !== 'none';
    const drawn = (selector) => getComputedStyle(document.querySelector(selector)).display !== 'none';
    const home = label.dataset.homeX === undefined ? null : label.dataset;
    return {
      x,
      y,
      state: label.dataset.anchorState,
      margin: Number(label.dataset.anchorMargin),
      settled: label.dataset.anchorSettled === 'true',
      covered: lx > box.left && lx < box.right && ly > box.top && ly < box.bottom,
      hiddenHint: shown('.hx-label-hint--occluded'),
      unclearHint: shown('.hx-label-hint--unclear'),
      outsideHint: shown('.hx-label-hint--unavailable'),
      marker: drawn('.hx-leader circle') && drawn('.hx-leader line'),
      home: home && { x: Number(home.homeX), y: Number(home.homeY), margin: Number(home.homeMargin) },
      name: label.querySelector('.hx-label-name').textContent,
    };
  });
}

/**
 * Clears and re-selects a structure from the list and returns its anchor. The anchor search is deterministic for a
 * given camera pose, so two such anchors coincide exactly when the camera pose is the same. (A kept anchor cannot be
 * used for this: once the camera moves, an anchor that becomes unstable is legitimately replaced.)
 */
async function freshAnchor(page, id) {
  if ((await selectedId(page)) === id) await act(page, `clearing ${id}`, () => listButton(page, id).click());
  await act(page, `selecting ${id}`, () => listButton(page, id).click());
  return anchor(page);
}

async function shot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
}

async function rotateBy(page, presses) {
  await page.locator('.hx-canvas').focus();
  await act(page, `${presses} arrow presses`, async () => {
    for (let i = 0; i < presses; i++) await page.keyboard.press('ArrowLeft');
  });
}

/**
 * Resolves once the page has not scrolled for three consecutive animation frames. The site scrolls smoothly (CSS
 * scroll-behavior and an eased wheel scroller), so after Playwright scrolls a list entry into view the stage can still
 * be sliding for a moment; a smooth scroll moves every frame, so three unchanged frames mean it has finished.
 */
const scrollAtRest = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let last = `${window.scrollX},${window.scrollY}`;
        let same = 0;
        const tick = () => {
          const now = `${window.scrollX},${window.scrollY}`;
          same = now === last ? same + 1 : 0;
          last = now;
          if (same >= 3) done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })
  );

async function clickStage(page, x, y, what) {
  await scrollAtRest(page);
  const box = await stageBox(page);
  await act(page, what, () => page.mouse.click(box.x + x, box.y + y));
}

/** Clears the selection with Escape on the canvas (only when something is selected; otherwise nothing renders). */
async function clearSelection(page) {
  if (!(await selectedId(page))) return;
  await page.locator('.hx-canvas').focus();
  await act(page, 'Escape', () => page.keyboard.press('Escape'));
}

// ─── Every structure, from the list and on the model ───

async function checkStructures(page, pass) {
  // Views tried in turn until the structure can be clicked, named by the patient's side that faces the camera
  // (checked against the screenshots: after the first 9 presses the venae cavae face the camera, so that is the
  // patient's right side).
  const views = [
    { name: 'anterior', presses: 0 },
    { name: 'patient-right', presses: 9 },
    { name: 'posterior', presses: 9 },
    { name: 'patient-left', presses: 9 },
  ];
  const record = {};
  const counts = { clicked: 0, occludedConfirmed: 0, unclear: 0, thin: 0, unavailable: 0 };
  for (const s of manifest.structures) {
    let verified = false;
    const seen = [];
    await clearSelection(page);
    await act(page, 'reset view', () => resetButton(page).click());
    for (const view of views) {
      if (view.presses) await rotateBy(page, view.presses);
      await act(page, `selecting ${s.id} from the list`, () => listButton(page, s.id).click());
      const a = await anchor(page);
      const where = `pass ${pass}, ${s.id}, ${view.name} view`;
      if (!check(a, `${where}: no label after selecting from the list`)) continue;
      check(a.name === s.name, `${where}: label shows "${a.name}" instead of "${s.name}"`);
      check((await selectedId(page)) === s.id, `${where}: list selection did not reach the 3D view`);
      check(a.settled, `${where}: anchor not settled although the view is at rest`);
      check(['visible', 'unclear', 'occluded', 'unavailable'].includes(a.state), `${where}: unknown anchor state "${a.state}"`);
      check(a.hiddenHint === (a.state === 'occluded'), `${where}: hidden-behind message does not match state ${a.state}`);
      check(a.unclearHint === (a.state === 'unclear'), `${where}: not-clearly-visible message does not match ${a.state}`);
      check(a.outsideHint === (a.state === 'unavailable'), `${where}: outside-view message does not match ${a.state}`);
      const pointable = a.state === 'visible' || a.state === 'occluded';
      check(a.marker === pointable, `${where}: marker ${a.marker ? 'drawn' : 'missing'} for a ${a.state} anchor`);
      if (pointable) check(!a.covered, `${where}: the label covers its own anchor`);
      check(a.state === 'visible' ? a.margin >= MIN_CLICK_MARGIN : a.margin === 0, `${where}: ${a.state} anchor has margin ${a.margin}px`);
      check(Boolean(a.home) === (a.state === 'visible'), `${where}: click target ${a.home ? 'given' : 'missing'} for a ${a.state} anchor`);
      seen.push(`${view.name}:${a.state}${a.state === 'visible' ? `/${a.margin}px` : ''}`);

      if (a.state === 'occluded') {
        // Independent check of the reported state: the anchor's pixel must show some other structure (or nothing).
        await clickStage(page, a.x, a.y, `clicking ${s.id}'s occluded anchor`);
        const picked = await selectedId(page);
        check(picked !== s.id, `${where}: anchor reported occluded, but clicking it selected ${s.id}`);
        counts.occludedConfirmed += 1;
        await clearSelection(page);
        continue;
      }
      if (a.state === 'unavailable' || a.state === 'unclear') {
        // Nothing to point at or click from this angle; the label says so (checked above). Try the next view.
        counts[a.state] += 1;
        await act(page, `clearing ${s.id}`, () => listButton(page, s.id).click());
        continue;
      }
      if (a.home.margin < MIN_CLICK_MARGIN) {
        // Clearly visible while lifted, but with the selection cleared this point is only an edge: not a stable click
        // target from this angle. Try the next view.
        counts.thin += 1;
        seen[seen.length - 1] += `(home ${a.home.margin}px)`;
        await act(page, `clearing ${s.id}`, () => listButton(page, s.id).click());
        continue;
      }
      // Model click, tested apart from the list selection: clear the selection, so the structure is back in its
      // unselected position, then click its click target (full precision) as a user would.
      await clearSelection(page);
      check((await anchor(page)) === null && !(await selectedId(page)), `${where}: selection not cleared before the click`);
      await page.evaluate(() => {
        document.querySelector('.hx-stage').dataset.hitMesh = '';
      });
      await clickStage(page, a.home.x, a.home.y, `clicking ${s.id} on the model`);
      const picked = await selectedId(page);
      const mesh = await hitMesh(page);
      const after = await anchor(page);
      const ok = [
        check(picked === s.id, `${where}: clicking it (margin ${a.home.margin}px) selected ${picked || 'nothing'} (hit ${mesh || 'nothing'})`),
        check(s.meshes.includes(mesh), `${where}: click hit mesh ${mesh || 'nothing'}, not one of ${s.id}'s meshes`),
        check(after && after.name === s.name, `${where}: label after the click shows "${after && after.name}"`),
        check(after && after.state === 'visible', `${where}: the clicked point is reported ${after && after.state}`),
      ].every(Boolean);
      if (ok) {
        check((await listButton(page, s.id).getAttribute('aria-pressed')) === 'true', `${where}: list entry not marked`);
        check((await page.locator('#hx-details-title').textContent()) === s.name, `${where}: details do not show it`);
        counts.clicked += 1;
        record[s.id] = { view: view.name, x: a.home.x, y: a.home.y, margin: a.home.margin, mesh };
        verified = true;
      }
      await clearSelection(page);
      if (verified) break;
    }
    check(verified, `pass ${pass}, ${s.id}: no view gave a click target that a click resolved to it (${seen.join(', ')})`);
    notes.push(`pass ${pass} ${s.id}: ${seen.join(' ')}${verified ? ` -> clicked in ${record[s.id].view}, hit ${record[s.id].mesh}` : ''}`);
  }
  notes.push(
    `pass ${pass}: ${counts.clicked}/${manifest.structures.length} clicked on the model from an empty selection; ` +
      `${counts.occludedConfirmed} occluded anchors confirmed hidden; ${counts.unclear} not clearly visible; ` +
      `${counts.thin} click targets below ${MIN_CLICK_MARGIN}px skipped; ${counts.unavailable} outside the view`
  );
  return record;
}

function compareRecords(passes) {
  const [first, ...rest] = passes;
  rest.forEach((record, i) => {
    for (const id of new Set([...Object.keys(first), ...Object.keys(record)])) {
      const a = first[id];
      const b = record[id];
      const same = a && b && a.view === b.view && Math.hypot(a.x - b.x, a.y - b.y) < 1e-3 && a.mesh === b.mesh;
      check(same, `pass ${i + 2}, ${id}: result differs from pass 1 (${JSON.stringify(a)} vs ${JSON.stringify(b)})`);
    }
  });
}

// ─── Selection and camera ───

async function checkSelectionAndCamera(page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await act(page, 'reset view', () => resetButton(page).click());

  // Change selection by clicking one structure then another, then clear by clicking empty space.
  await act(page, 'select LV', () => listButton(page, 'left-ventricle').click());
  const lv = await anchor(page);
  await act(page, 'clear LV', () => listButton(page, 'left-ventricle').click());
  await act(page, 'select RV', () => listButton(page, 'right-ventricle').click());
  const rv = await anchor(page);
  await act(page, 'clear RV', () => listButton(page, 'right-ventricle').click());
  check(lv.state === 'visible' && lv.home && lv.home.margin >= 3, `left ventricle click target not clear (${lv.state}, ${JSON.stringify(lv.home)})`);
  check(rv.state === 'visible' && rv.home && rv.home.margin >= 3, `right ventricle click target not clear (${rv.state}, ${JSON.stringify(rv.home)})`);
  // Click targets for the unselected structures (both selections were cleared above).
  await clickStage(page, lv.home.x, lv.home.y, 'clicking the left ventricle');
  check((await selectedId(page)) === 'left-ventricle', 'click on the left ventricle did not select it');
  await clickStage(page, rv.home.x, rv.home.y, 'clicking the right ventricle');
  check((await selectedId(page)) === 'right-ventricle', 'clicking another structure did not change the selection');
  await shot(page, 'desktop-selected-right-ventricle');
  let box = await stageBox(page);
  await clickStage(page, 24, box.height - 24, 'clicking empty space');
  check(!(await selectedId(page)), 'clicking empty space did not clear the selection');
  check((await anchor(page)) === null, 'label still shown after clearing');
  check((await page.locator('#hx-details-title').textContent()) === 'No structure selected', 'details not cleared');

  // Camera: zoom, rotate (drag), pan (right-drag), reset; measured through the label anchor's screen position.
  await act(page, 'select LV', () => listButton(page, 'left-ventricle').click());
  box = await stageBox(page);
  const home = await anchor(page);
  const moved = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  await act(page, 'zoom in', () => page.locator('.hx-controls button[aria-label="Zoom in"]').click());
  const zoomed = await anchor(page);
  check(moved(home, zoomed) > 10, 'zoom in did not change the view');
  await act(page, 'zoom out twice', async () => {
    await page.locator('.hx-controls button[aria-label="Zoom out"]').click();
    await page.locator('.hx-controls button[aria-label="Zoom out"]').click();
  });
  check(moved(zoomed, await anchor(page)) > 10, 'zoom out did not change the view');

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await act(page, 'drag', async () => {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 180, cy + 20, { steps: 12 });
    await page.mouse.up();
  });
  check((await selectedId(page)) === 'left-ventricle', 'a drag changed the selection (drag treated as a click)');
  const rotated = await anchor(page);
  check(moved(home, rotated) > 20, 'dragging did not rotate the model');
  await shot(page, 'desktop-rotated');

  await act(page, 'right-drag', async () => {
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(cx + 80, cy + 40, { steps: 8 });
    await page.mouse.up({ button: 'right' });
  });
  check(moved(rotated, await anchor(page)) > 20, 'right-drag did not pan the view');

  await act(page, 'reset view', () => resetButton(page).click());
  const back = await freshAnchor(page, 'left-ventricle');
  check(moved(home, back) < 0.01, `reset view did not return to the start (${moved(home, back).toFixed(3)} px off)`);

  // Wheel over the model zooms it and never scrolls the page, even at the zoom limit.
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await act(page, 'wheel', async () => {
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 25; i++) await page.mouse.wheel(0, 400);
  });
  check((await page.evaluate(() => window.scrollY)) === scrollBefore, 'wheel over the model scrolled the page');
  await act(page, 'reset view', () => resetButton(page).click());

  // Keyboard on the canvas.
  await page.locator('.hx-canvas').focus();
  await act(page, 'two arrow presses', async () => {
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
  });
  check(moved(home, await anchor(page)) > 10, 'arrow keys did not rotate the model');
  await act(page, '+', () => page.keyboard.press('+'));
  await act(page, '0', () => page.keyboard.press('0'));
  const reset = await freshAnchor(page, 'left-ventricle');
  check(moved(home, reset) < 0.01, `0 did not reset the view (${moved(home, reset).toFixed(3)} px off)`);
  await page.locator('.hx-canvas').focus();
  await act(page, 'Escape', () => page.keyboard.press('Escape'));
  check(!(await selectedId(page)), 'Escape did not clear the selection');

  // Keyboard on the list: Tab to an entry and press Enter / Space.
  await listButton(page, 'aortic-arch').focus();
  await act(page, 'Enter on a list entry', () => page.keyboard.press('Enter'));
  check((await selectedId(page)) === 'aortic-arch', 'Enter on a list entry did not select it');
  const live = await page.locator('.hx [role="status"][aria-live="polite"]').textContent();
  check(live === 'Selected: Arch of aorta', `live region says "${live}"`);
  await act(page, 'Space on a list entry', () => page.keyboard.press('Space'));
  check(!(await selectedId(page)), 'Space on the selected list entry did not clear it');

  // A selection changed while the camera is still turning is re-checked once it stops.
  await act(page, 'reset view', () => resetButton(page).click());
  await page.locator('.hx-canvas').focus();
  const before = await restSeq(page);
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft');
  await listButton(page, 'left-ventricle').click();
  await listButton(page, 'posterior-vein-of-left-ventricle').click();
  const early = await anchor(page);
  check(!early || early.settled === false || (await page.locator('.hx-stage').getAttribute('data-camera')) === 'rest',
    'an anchor chosen while the camera was turning was reported settled');
  await untilRest(page, before, 'turning while changing the selection');
  const late = await anchor(page);
  check(late && late.settled && late.name === 'Posterior vein of the left ventricle', 'selection during motion did not settle');
  await clearSelection(page);
}

// ─── Selection look: outline, colour and dimming, measured on the canvas ───

/**
 * The canvas as PNG (base64), taken once the page has stopped scrolling. An element screenshot also captures whatever
 * HTML sits over the canvas (the label card, its leader line, the hint, the buttons and the canvas focus ring), so those
 * are hidden for the screenshot only: the comparison is of the WebGL rendering itself.
 */
const CANVAS_ONLY =
  '.hx-label, .hx-leader, .hx-hint, .hx-controls, .hx-overlay { visibility: hidden !important; } ' +
  '.hx-canvas { outline: none !important; }';
async function canvasShot(page) {
  await scrollAtRest(page);
  // A focused canvas also gets rounded corners (explorer.css), which would differ between shots; focus has no effect on
  // the rendering, so it is released for the screenshot.
  await page.evaluate(() => document.activeElement?.blur());
  return (await page.locator('.hx-canvas').screenshot({ style: CANVAS_ONLY })).toString('base64');
}

/** Stage coordinates (label anchors) to canvas coordinates. */
async function canvasOffset(page) {
  const stage = await stageBox(page);
  const canvas = await page.locator('.hx-canvas').boundingBox();
  return { x: canvas.x - stage.x, y: canvas.y - stage.y };
}

/**
 * Compares a canvas screenshot with a selection against one of the same view without it, in a blank page (`tool`).
 * Outline pixels: light warm-neutral pixels (the outline's colour at nearly full coverage) that the reference does not
 * have. Returns their count, their bounding box and median line width (CSS px: per pixel the shorter of its horizontal
 * and vertical run), the share of pixels that differ at all, and CIELAB values at the given points (CSS px).
 */
async function compareShots(tool, selected, reference, points = [], dpr = 1) {
  return tool.evaluate(
    async ({ selected, reference, points, dpr }) => {
      const decode = async (b64) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const a = await decode(selected);
      const b = await decode(reference);
      const { width: w, height: h } = a;
      const ivory = (d, i) => {
        const r = d[i], g = d[i + 1], bl = d[i + 2];
        return r >= 200 && g >= 188 && bl >= 160 && r >= g - 3 && g >= bl - 3 && r - bl >= 4 && r - bl <= 50;
      };
      const added = new Uint8Array(w * h);
      let count = 0, changed = 0;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > 2) changed++;
          if (ivory(a.data, i) && !ivory(b.data, i)) {
            added[y * w + x] = 1;
            count++;
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
        }
      }
      const runs = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!added[y * w + x]) continue;
          let l = x, r = x, t = y, bt = y;
          while (l > 0 && added[y * w + l - 1]) l--;
          while (r < w - 1 && added[y * w + r + 1]) r++;
          while (t > 0 && added[(t - 1) * w + x]) t--;
          while (bt < h - 1 && added[(bt + 1) * w + x]) bt++;
          runs.push(Math.min(r - l + 1, bt - t + 1));
        }
      }
      runs.sort((p, q) => p - q);
      const lab = (d, x, y) => {
        const i = (Math.round(y * dpr) * w + Math.round(x * dpr)) * 4;
        const lin = [0, 1, 2].map((k) => { const c = d[i + k] / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
        const X = f((0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]) / 0.95047);
        const Y = f(0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]);
        const Z = f((0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]) / 1.08883);
        return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
      };
      return {
        added: count,
        width: runs.length ? runs[Math.floor(runs.length / 2)] / dpr : 0,
        box: count ? { x0: x0 / dpr, y0: y0 / dpr, x1: (x1 + 1) / dpr, y1: (y1 + 1) / dpr } : null,
        changed: changed / (w * h),
        samples: points.map((p) => ({ selected: lab(a.data, p.x, p.y), reference: lab(b.data, p.x, p.y) })),
      };
    },
    { selected, reference, points, dpr }
  );
}

const chromaOf = (lab) => Math.hypot(lab[1], lab[2]);
const deltaE76 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const inBox = (box, p, pad = 2) => box && p.x >= box.x0 - pad && p.x <= box.x1 + pad && p.y >= box.y0 - pad && p.y <= box.y1 + pad;
/** Outline line width bounds in CSS px (the line is ~1.75 px; its fully covered core is ~1–1.5 px). */
const LINE_MIN = 0.75;
const LINE_MAX = 2.5;

async function checkSelectionLook(page, tool) {
  await clearSelection(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await act(page, 'reset view', () => resetButton(page).click());
  const offset = await canvasOffset(page);
  const at = (p) => ({ x: p.x - offset.x, y: p.y - offset.y });
  const plain = await canvasShot(page);

  // Click targets of unselected structures (home points), for colour samples while something else is selected.
  const homes = {};
  for (const id of ['left-ventricle', 'left-anterior-descending-artery', 'great-cardiac-vein', 'right-coronary-artery']) {
    const a = await freshAnchor(page, id);
    check(a && a.home && a.home.margin >= 1, `selection look: no clear click target for ${id}`);
    if (a && a.home) homes[id] = at(a.home);
  }
  await clearSelection(page);

  // A selected chamber: outlined, thin line, around the structure.
  await act(page, 'select LV', () => listButton(page, 'left-ventricle').click());
  const lvAnchor = await anchor(page);
  const lv = await compareShots(tool, await canvasShot(page), plain);
  notes.push(`outline, left ventricle: ${lv.added} px, line ${lv.width.toFixed(2)} CSS px`);
  check(lv.added >= 150, `outline: left ventricle shows only ${lv.added} outline pixels`);
  check(lv.width >= LINE_MIN && lv.width <= LINE_MAX, `outline: left ventricle line is ${lv.width} CSS px wide`);
  check(inBox(lv.box, at(lvAnchor)), 'outline: the left ventricle outline does not enclose the left ventricle');

  // Clearing restores the never-selected image exactly (no outline, dimming or lift left behind).
  await clearSelection(page);
  const cleared = await compareShots(tool, await canvasShot(page), plain);
  check(cleared.changed <= 0.0005 && cleared.added === 0,
    `clearing: ${(cleared.changed * 100).toFixed(3)}% of pixels differ from the never-selected view (${cleared.added} outline pixels left)`);

  // A selected thin vessel (no lift): outlined, and its own pixels keep exactly their unselected colour.
  await act(page, 'select LAD', () => listButton(page, 'left-anterior-descending-artery').click());
  const ladAnchor = await anchor(page);
  const lad = await compareShots(tool, await canvasShot(page), plain, [at(ladAnchor), homes['left-ventricle']]);
  notes.push(`outline, LAD: ${lad.added} px, line ${lad.width.toFixed(2)} CSS px`);
  check(lad.added >= 60, `outline: LAD shows only ${lad.added} outline pixels`);
  check(lad.width >= LINE_MIN && lad.width <= LINE_MAX, `outline: LAD line is ${lad.width} CSS px wide`);
  check(inBox(lad.box, at(ladAnchor)), 'outline: the LAD outline does not enclose the LAD');
  const [ladOwn, lvDimmed] = lad.samples;
  check(deltaE76(ladOwn.selected, ladOwn.reference) <= 3,
    `selected colour: the LAD changes by ΔE ${deltaE76(ladOwn.selected, ladOwn.reference).toFixed(1)} when selected`);
  // A dimmed chamber is darker but not grey.
  check(lvDimmed.selected[0] < lvDimmed.reference[0] - 3, 'dimming: the left ventricle is not darker while the LAD is selected');
  check(chromaOf(lvDimmed.selected) >= 0.5 * chromaOf(lvDimmed.reference),
    `dimming: the left ventricle keeps only ${(100 * chromaOf(lvDimmed.selected) / chromaOf(lvDimmed.reference)).toFixed(0)}% of its chroma`);

  // Thin vessels while dimmed: keep their chroma and stay clearly distinct from the dimmed left ventricle (ΔE76 ≥ 10,
  // about four just-noticeable differences; a pair already closer than that undimmed must keep 90% of its difference).
  // Darkening both colours shrinks absolute differences, so a share of the undimmed difference is not required. The
  // old HSL mute failed this: it lightened as it desaturated, which brought the dimmed RCA to ΔE76 ≈ 3 from the LV.
  await act(page, 'select RV', () => listButton(page, 'right-ventricle').click());
  const rv = await compareShots(tool, await canvasShot(page), plain,
    [homes['left-anterior-descending-artery'], homes['great-cardiac-vein'], homes['right-coronary-artery'], homes['left-ventricle']]);
  const [ladDim, gcvDim, rcaDim, lvDim] = rv.samples;
  const separations = [];
  for (const [name, s] of [['LAD', ladDim], ['great cardiac vein', gcvDim], ['RCA', rcaDim]]) {
    const kept = chromaOf(s.selected) / chromaOf(s.reference);
    const plainDe = deltaE76(s.reference, lvDim.reference);
    const dimDe = deltaE76(s.selected, lvDim.selected);
    separations.push(`${name}–LV ΔE76 ${plainDe.toFixed(1)} → ${dimDe.toFixed(1)}, chroma kept ${(100 * kept).toFixed(0)}%`);
    check(kept >= 0.5, `dimming: the ${name} keeps only ${(100 * kept).toFixed(0)}% of its chroma`);
    check(dimDe >= Math.min(10, 0.9 * plainDe), `dimming: the ${name} is ΔE76 ${plainDe.toFixed(1)} from the left ventricle, but only ${dimDe.toFixed(1)} when both are dimmed`);
  }
  notes.push(`dimmed (RV selected): ${separations.join('; ')}`);

  // Zoom: the same apparent line width close up and far away.
  for (const [what, button, presses] of [['zoomed in', 'Zoom in', 2], ['zoomed out', 'Zoom out', 2]]) {
    await clearSelection(page);
    await act(page, 'reset view', () => resetButton(page).click());
    await act(page, what, async () => {
      for (let i = 0; i < presses; i++) await page.locator(`.hx-controls button[aria-label="${button}"]`).click();
    });
    const reference = await canvasShot(page);
    await act(page, 'select LAD', () => listButton(page, 'left-anterior-descending-artery').click());
    const z = await compareShots(tool, await canvasShot(page), reference);
    notes.push(`outline, LAD ${what}: ${z.added} px, line ${z.width.toFixed(2)} CSS px`);
    check(z.added >= 30, `outline: LAD ${what} shows only ${z.added} outline pixels`);
    check(z.width >= LINE_MIN && z.width <= LINE_MAX, `outline: LAD ${what} line is ${z.width} CSS px wide`);
  }

  // Occlusion: a structure hidden behind others gets no outline.
  for (const [id, presses] of [['posterior-vein-of-left-ventricle', 0], ['aortic-root', 18]]) {
    await clearSelection(page);
    await act(page, 'reset view', () => resetButton(page).click());
    if (presses) await rotateBy(page, presses);
    const reference = await canvasShot(page);
    await act(page, `select ${id}`, () => listButton(page, id).click());
    const a = await anchor(page);
    const o = await compareShots(tool, await canvasShot(page), reference);
    notes.push(`outline, ${id} (${presses ? 'posterior' : 'anterior'} view, anchor ${a.state}): ${o.added} px`);
    if (id === 'posterior-vein-of-left-ventricle') check(a.state === 'occluded', `occlusion: ${id} is not reported hidden from the front`);
    if (a.state === 'occluded') check(o.added <= 12, `occlusion: hidden ${id} still shows ${o.added} outline pixels`);
  }

  // Repeated select and clear: no GPU objects created after the first selection.
  await clearSelection(page);
  await act(page, 'reset view', () => resetButton(page).click());
  const live = () => page.evaluate(() => ({ ...window.__glLive }));
  const before = await live();
  for (let i = 0; i < 6; i++) {
    for (const id of ['left-ventricle', 'left-anterior-descending-artery', 'aortic-arch']) {
      await act(page, `select ${id}`, () => listButton(page, id).click());
    }
    await clearSelection(page);
  }
  const after = await live();
  check(JSON.stringify(before) === JSON.stringify(after), `selection leak: GPU objects ${JSON.stringify(before)} became ${JSON.stringify(after)}`);
  notes.push(`selection churn (18 selections): GPU objects unchanged ${JSON.stringify(after)}`);
}

// ─── Structure count, aortic root, corrected labels and model limitations ───

const EXPECTED_STRUCTURES = 32;
const CIRCUMFLEX_TEXT =
  'The circumflex artery is not represented in this male reference model. No replacement geometry has been added.';
const COLOUR_TEXT = 'Colours are illustrative educational conventions, not the natural tissue colours of a living heart.';

/** Expects the LAD to be selected on entry and leaves it selected. */
async function checkLabelsAndDisclosures(page) {
  check(manifest.structures.length === EXPECTED_STRUCTURES, `manifest has ${manifest.structures.length} structures, not ${EXPECTED_STRUCTURES}`);
  const listed = await page.locator('.hx-list button[data-structure-id]').count();
  check(listed === EXPECTED_STRUCTURES, `list shows ${listed} structures, not ${EXPECTED_STRUCTURES}`);
  const ids = await page.locator('.hx-list button[data-structure-id]').evaluateAll((els) => els.map((e) => e.dataset.structureId));
  check(new Set(ids).size === ids.length, 'list has duplicate structure ids');

  const lad = (await page.locator('.hx-details').textContent()) || '';
  check(lad.includes('Left anterior descending artery'), 'LAD details: display name missing');
  check(
    lad.includes('“Anterior descending branch of left pulmonary artery” (FMA:8636), shown here as “Left anterior descending artery”.'),
    'LAD details: source label not traceable'
  );

  const group = await listButton(page, 'aortic-root').evaluate((el) => el.closest('section').querySelector('h3').textContent);
  check(group === 'Great vessels', `aortic root is listed under "${group}", not Great vessels`);
  await act(page, 'select aortic root', () => listButton(page, 'aortic-root').click());
  const root = (await page.locator('.hx-details').textContent()) || '';
  check((await page.locator('#hx-details-title').textContent()) === 'Aortic root', 'aortic root: details title wrong');
  check(root.includes('VH_M_aortic_valve'), 'aortic root: source mesh name missing');
  check(root.includes('“aortic valve” (UBERON:0002137), shown here as “Aortic root”.'), 'aortic root: source label missing');
  check(root.includes('not separately resolved') && root.includes('Not reviewed by a qualified anatomist'), 'aortic root: limits missing');
  await shot(page, 'desktop-selected-aortic-root');
  await act(page, 'select LAD again', () => listButton(page, 'left-anterior-descending-artery').click());

  const footer = (await page.locator('footer.hx-credit').textContent()) || '';
  check(footer.includes(`Circumflex artery. ${CIRCUMFLEX_TEXT}`), 'limitations: circumflex disclosure missing');
  check(footer.includes('Epicardial fat is not represented in the source model'), 'limitations: epicardial fat disclosure missing');
  check(footer.includes('Its cardiac phase and preservation state are unknown'), 'limitations: post-mortem disclosure missing');
  // The colour statement sits with the colour dots it explains, at the top of the structure list.
  const colourNote = page.locator('.hx-list .hx-list-note');
  check((await colourNote.isVisible()) && (await colourNote.textContent()) === COLOUR_TEXT, 'colour statement not visible next to the list');
  check(((await page.locator('footer.hx-credit > p').nth(1).textContent()) || '').includes('does not endorse CardioVanta'), 'no-endorsement statement missing');
  check(!/circumflex|marginal branch/i.test(ids.join(' ')), 'a circumflex or left marginal structure is selectable');
  await checkListColours(page);
}

// Palette colours (src/lib/explorer/engine/palette.ts) for the structures whose list dot used to disagree with the model.
const DEOXYGENATED = 'rgb(92, 111, 158)'; // #5c6f9e
const PULMONARY_VEIN = 'rgb(185, 90, 80)'; // #b95a50
const EXPECTED_DOTS = {
  'pulmonary-trunk': DEOXYGENATED, 'right-pulmonary-artery': DEOXYGENATED, 'left-pulmonary-artery': DEOXYGENATED,
  'superior-vena-cava': DEOXYGENATED, 'inferior-vena-cava': DEOXYGENATED,
  'right-superior-pulmonary-vein': PULMONARY_VEIN, 'right-inferior-pulmonary-vein': PULMONARY_VEIN,
  'left-superior-pulmonary-vein': PULMONARY_VEIN, 'left-inferior-pulmonary-vein': PULMONARY_VEIN,
  'right-atrium': 'rgb(157, 81, 73)', 'left-atrium': 'rgb(148, 71, 63)', 'left-ventricle': 'rgb(126, 55, 50)',
};

/** Every list dot shows its structure's palette colour (the colour the model's material is built from). */
async function checkListColours(page) {
  const dots = await page.locator('.hx-list button[data-structure-id]').evaluateAll((els) =>
    els.map((el) => {
      const dot = el.querySelector('.hx-swatch');
      const hex = dot.dataset.colour || '';
      const n = parseInt(hex.slice(1), 16);
      return { id: el.dataset.structureId, shown: getComputedStyle(dot).backgroundColor, expected: `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})` };
    })
  );
  check(dots.length === EXPECTED_STRUCTURES, `list has ${dots.length} colour dots`);
  for (const d of dots) {
    check(/^rgb\(/.test(d.expected) && d.shown === d.expected, `${d.id}: list dot shows ${d.shown}, palette colour is ${d.expected}`);
    if (EXPECTED_DOTS[d.id]) check(d.shown === EXPECTED_DOTS[d.id], `${d.id}: list dot shows ${d.shown}, expected ${EXPECTED_DOTS[d.id]}`);
  }
}

/** Screenshots of the four standard views (the same views the structure check uses), plain and with the root selected. */
async function anatomyViews(page) {
  if (!shotDir) return;
  const views = [['anterior', 0], ['patient-right', 9], ['posterior', 9], ['patient-left', 9]];
  for (const selected of [null, 'aortic-root']) {
    await clearSelection(page);
    await act(page, 'reset view', () => resetButton(page).click());
    if (selected) await act(page, `select ${selected}`, () => listButton(page, selected).click());
    for (const [name, presses] of views) {
      if (presses) await rotateBy(page, presses);
      await shot(page, `view-${name}${selected ? `-${selected}` : ''}`);
    }
  }
  await clearSelection(page);
  await act(page, 'reset view', () => resetButton(page).click());
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Lists scripts in the page that did not come from the site itself (injected by the browser host). */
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
  browser.on('disconnected', () => diag.browserEvent('browser', 'disconnected'));
  // Every context gets the frame-loop and camera probe (observation only), so an abort can report them.
  const newContext = async (options) => {
    const context = await browser.newContext(options);
    await context.addInitScript(diagnostics.installFrameProbe);
    return context;
  };
  const errors = [];
  // Installed Chrome builds try to frame gemini.google.com for their own side panel; that is not this page.
  const browserNoise = (text) => /Refused to display 'https:\/\/gemini\.google\.com\/'/.test(text);
  const watch = (page, label, allow = () => false) => {
    diag.track(page, label);
    diag.section(label);
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !allow(msg.text()) && !browserNoise(msg.text())) {
        errors.push(`${label}: ${msg.text()}`);
        diag.console(label, msg.text());
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`${label}: ${err.message}`);
      diag.pageError(label, err);
    });
    page.on('crash', () => diag.browserEvent(label, 'page crashed'));
    // Console 404 messages do not say which resource; record the URL alongside.
    page.on('response', (response) => {
      if (response.status() >= 400 && !allow(`Failed to load resource: the server responded with a status of ${response.status()}`)) {
        errors.push(`${label}: HTTP ${response.status()} ${response.url()}`);
        diag.console(label, `HTTP ${response.status()} ${response.url()}`);
      }
    });
  };

  // ─── Desktop ───
  const desktop = await newContext({ viewport: { width: 1440, height: 900 } });
  await desktop.addInitScript(trackContexts);
  const page = await desktop.newPage();
  watch(page, 'desktop');
  const foreignScripts = await watchForeignScripts(desktop, page);
  diag.foreignFrom(foreignScripts);
  const t0 = Date.now();
  await open(page);
  notes.push(`desktop: model ready and at rest in ${Date.now() - t0} ms`);
  const injected = await foreignScripts();
  diag.foreign(injected);
  if (injected.length) {
    const message = `browser host injected ${injected.length} script(s) not from the site: ${injected.map(decodeURIComponent).join(', ')}`;
    if (REQUIRE_CLEAN) failures.push(message);
    else warnings.push(message);
  }
  await shot(page, 'desktop-default');
  check((await overflow(page)) <= 0, 'desktop: horizontal overflow');
  check((await page.locator('h1').count()) === 1, 'desktop: expected one h1');
  await act(page, 'select LAD', () => listButton(page, 'left-anterior-descending-artery').click());
  await shot(page, 'desktop-selected-lad');
  await checkLabelsAndDisclosures(page);
  await act(page, 'clear LAD', () => listButton(page, 'left-anterior-descending-artery').click());
  await anatomyViews(page);
  await rotateBy(page, 18);
  await act(page, 'select coronary sinus', () => listButton(page, 'coronary-sinus').click());
  await shot(page, 'desktop-back-coronary-sinus');
  await act(page, 'clear coronary sinus', () => listButton(page, 'coronary-sinus').click());
  const tool = await desktop.newPage(); // blank page for screenshot analysis
  diag.section('desktop: selection look');
  await checkSelectionLook(page, tool);
  await tool.close();

  const records = [];
  for (let pass = 1; pass <= PASSES; pass++) {
    diag.section(`desktop: structures, pass ${pass} of ${PASSES}`);
    records.push(await checkStructures(page, pass));
  }
  compareRecords(records);
  diag.section('desktop: selection and camera');
  await checkSelectionAndCamera(page);
  diag.section('desktop: cleanup on navigation');

  // Cleanup: leave the page with client-side navigation, come back, leave again; every context must be released.
  for (let i = 0; i < 3; i++) {
    await page.locator('header a[href="/assessment"]').first().click();
    await page.waitForURL(/\/assessment$/);
    await page.goBack();
    await page.waitForSelector('.hx-viewport[data-viewer-state="ready"]', { timeout: 30000 });
  }
  await page.locator('header a[href="/assessment"]').first().click();
  await page.waitForURL(/\/assessment$/);
  await page.waitForFunction(() => !document.querySelector('canvas.hx-canvas'));
  await pause(500); // context release is asynchronous after the canvas is removed
  const contexts = await page.evaluate(() => ({
    total: window.__glContexts.length,
    live: window.__glContexts.filter((gl) => !gl.isContextLost()).length,
    canvases: document.querySelectorAll('canvas.hx-canvas').length,
  }));
  notes.push(`cleanup: ${contexts.total} WebGL contexts created over 4 visits, ${contexts.live} still live after leaving`);
  check(contexts.live === 0 && contexts.canvases === 0, `cleanup: ${contexts.live} WebGL contexts still live`);
  await desktop.close();

  // ─── Reduced motion: reset and selection take effect without animation ───
  // These deliberately sample over time: the check is that nothing moves after the first frame.
  const reduced = await newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const rpage = await reduced.newPage();
  watch(rpage, 'reduced-motion');
  await open(rpage);
  await listButton(rpage, 'left-ventricle').click();
  await pause(120);
  const r0 = await anchor(rpage);
  await pause(500);
  const r1 = await anchor(rpage);
  check(Math.hypot(r0.x - r1.x, r0.y - r1.y) < 0.5, 'reduced motion: selection still animating after 120 ms');
  await rpage.locator('.hx-canvas').focus();
  await rpage.keyboard.press('ArrowLeft');
  await pause(80);
  const k0 = await anchor(rpage);
  await pause(500);
  const k1 = await anchor(rpage);
  check(Math.hypot(k0.x - k1.x, k0.y - k1.y) < 0.5, 'reduced motion: keyboard rotation is damped');
  await rpage.locator('.hx-controls button[aria-label="Reset view"]').click();
  await pause(80);
  const k2 = await anchor(rpage);
  check(Math.hypot(k2.x - r1.x, k2.y - r1.y) < 1, 'reduced motion: reset view is animated');
  await reduced.close();

  // ─── Phone ───
  const phone = await newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const ppage = await phone.newPage();
  watch(ppage, 'phone');
  await open(ppage);
  check((await overflow(ppage)) <= 0, 'phone: horizontal overflow');
  const vp = await ppage.locator('.hx-viewport').boundingBox();
  const panel = await ppage.locator('.hx-panel').boundingBox();
  check(vp.width >= 340 && vp.height >= 300, `phone: viewport too small (${vp.width}x${vp.height})`);
  check(panel.y >= vp.y + vp.height, 'phone: list is not below the model');
  check(await ppage.locator('.hx-hint-touch').isVisible(), 'phone: touch hint not shown');
  await shot(ppage, 'phone-default');
  await act(ppage, 'tap right atrium in the list', () => listButton(ppage, 'right-atrium').tap());
  const pa = await anchor(ppage);
  check(pa && pa.name === 'Right atrium', 'phone: list tap did not label the right atrium');
  check(pa && pa.state === 'visible' && pa.margin >= 3, `phone: right atrium anchor not clearly visible`);
  check(pa && pa.home && pa.home.margin >= 3, `phone: right atrium click target not clear (${JSON.stringify(pa && pa.home)})`);
  check(pa && !pa.covered, 'phone: the label covers its own anchor');
  await ppage.evaluate(() => window.scrollTo(0, 0));
  await shot(ppage, 'phone-selected-right-atrium');
  await act(ppage, 'tap right atrium again to clear', () => listButton(ppage, 'right-atrium').tap());
  await ppage.evaluate(() => window.scrollTo(0, 0));
  await scrollAtRest(ppage);
  const pbox = await stageBox(ppage);
  await act(ppage, 'tap the model', () => ppage.touchscreen.tap(pbox.x + pa.home.x, pbox.y + pa.home.y));
  check((await selectedId(ppage)) === 'right-atrium', 'phone: tapping the model did not select the right atrium');
  const sizes = await ppage.evaluate(() =>
    [...document.querySelectorAll('.hx-controls button, .hx-list button')].map((b) => b.getBoundingClientRect().height)
  );
  check(Math.min(...sizes) >= 24, `phone: a control is under 24px tall (${Math.min(...sizes)})`);
  // The outline at a high pixel ratio (device scale 3, drawing buffer capped at 2): the same apparent width.
  await act(ppage, 'tap right atrium again to clear', () => listButton(ppage, 'right-atrium').tap());
  const phoneTool = await phone.newPage();
  const phonePlain = await canvasShot(ppage);
  await act(ppage, 'tap LAD in the list', () => listButton(ppage, 'left-anterior-descending-artery').tap());
  const pz = await compareShots(phoneTool, await canvasShot(ppage), phonePlain, [], 3);
  notes.push(`outline, LAD on the phone (device scale 3): ${pz.added} device px, line ${pz.width.toFixed(2)} CSS px`);
  check(pz.added >= 60, `phone: LAD shows only ${pz.added} outline pixels`);
  check(pz.width >= LINE_MIN && pz.width <= LINE_MAX, `phone: LAD outline is ${pz.width} CSS px wide`);
  await phoneTool.close();
  await phone.close();

  // ─── Tablet width ───
  const tablet = await newContext({ viewport: { width: 820, height: 1180 } });
  const tpage = await tablet.newPage();
  watch(tpage, 'tablet');
  await open(tpage);
  check((await overflow(tpage)) <= 0, 'tablet: horizontal overflow');
  await tablet.close();

  // ─── WebGL unavailable ───
  const nogl = await newContext({ viewport: { width: 1280, height: 800 } });
  await nogl.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/.test(type) ? null : original.call(this, type, ...rest);
    };
  });
  const npage = await nogl.newPage();
  watch(npage, 'no-webgl');
  await npage.goto(`${BASE}/explorer`, { waitUntil: 'domcontentloaded' });
  await npage.waitForSelector('.hx-viewport[data-viewer-state="unsupported"]', { timeout: 30000 });
  check(await npage.getByText('This browser cannot show the 3D view.').isVisible(), 'no-webgl: message missing');
  await listButton(npage, 'pulmonary-trunk').click();
  check((await npage.locator('#hx-details-title').textContent()) === 'Pulmonary trunk', 'no-webgl: list does not work');
  await shot(npage, 'fallback-no-webgl');
  await nogl.close();

  // ─── Failed download, then retry ───
  const failing = await newContext({ viewport: { width: 1280, height: 800 } });
  const fpage = await failing.newPage();
  watch(fpage, 'load-error', (text) => /Failed to load resource: the server responded with a status of 404/.test(text));
  await fpage.route('**/models/explorer/*.glb', (route) => route.fulfill({ status: 404, body: 'missing' }));
  await fpage.goto(`${BASE}/explorer`, { waitUntil: 'domcontentloaded' });
  await fpage.waitForSelector('.hx-viewport[data-viewer-state="error"]', { timeout: 30000 });
  check(await fpage.getByRole('alert').getByText(/HTTP 404/).isVisible(), 'load-error: message missing');
  await shot(fpage, 'error-load-failed');
  await fpage.unroute('**/models/explorer/*.glb');
  await fpage.getByRole('button', { name: 'Try again' }).click();
  await fpage.waitForSelector('.hx-viewport[data-viewer-state="ready"]', { timeout: 30000 });
  check((await fpage.locator('canvas.hx-canvas').count()) === 1, 'load-error: retry left more than one canvas');
  await failing.close();

  await browser.close();

  for (const e of errors) failures.push(`console: ${e}`);
  console.log(notes.join('\n'));
  for (const w of warnings) console.warn(`\nWARNING: ${w}`);
  if (failures.length) {
    console.error(`\nFAILED (${failures.length}):\n${failures.join('\n')}`);
    process.exit(1);
  }
  console.log(
    `\nAll checks passed: ${manifest.structures.length} structures selected from the list and clicked on the model, ` +
      `${PASSES} identical passes.`
  );
})().catch(async (err) => {
  // Keep everything collected so far: the original error, every console and page error, the viewer's last state.
  await diagnostics.reportAbort(err, diag, {
    jsonPath: DIAGNOSTICS_FILE,
    writeJson: (file, text) => fs.writeFileSync(file, text),
  });
  process.exit(1);
});
