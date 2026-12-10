// Rendered check of the 3D Heart Explorer in real Chrome with WebGL.
//
// Usage: build and start the site (npm run build && npx next start -p 3300), then
//   node scripts/verify_heart_explorer.cjs [baseUrl] [--screenshots dir]
// Needs playwright-core (not a project dependency): set PLAYWRIGHT_CORE to its directory, or keep the optional local
// copy in .visual-tools/node_modules/playwright-core. Set CHROME to a Chrome/Chromium executable if needed.
//
// Checks: the model loads; every mapped structure can be selected from the list, and clicking the 3D model where its
// label points selects the same structure (the hit mesh must be one of that structure's source meshes, the label
// must show its manifest name); selection changes and clears (empty space, Escape, list); zoom, rotate, pan and reset;
// wheel does not scroll the page; keyboard control; reduced motion; the narrow layout; the WebGL-unavailable
// fallback; a failed download with retry; no console errors; and every WebGL context is released on navigation.
const path = require('path');
const fs = require('fs');

const core = process.env.PLAYWRIGHT_CORE || path.join(__dirname, '..', '.visual-tools', 'node_modules', 'playwright-core');
const { chromium } = require(core);

const args = process.argv.slice(2);
const BASE = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:3300';
const shotDir = args.includes('--screenshots') ? args[args.indexOf('--screenshots') + 1] : null;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const manifest = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'anatomy', 'heart-male.v1.json'), 'utf8')
);

const failures = [];
const notes = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  return ok;
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Track every WebGL context the page creates so the cleanup check can see whether each was released.
const trackContexts = () => {
  const original = HTMLCanvasElement.prototype.getContext;
  window.__glContexts = [];
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = original.call(this, type, ...rest);
    if (ctx && /webgl/.test(type) && !window.__glContexts.includes(ctx)) window.__glContexts.push(ctx);
    return ctx;
  };
};

async function open(page, url = `${BASE}/explorer`) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hx-viewport[data-viewer-state="ready"]', { timeout: 30000 });
  await pause(400);
}

const stageBox = (page) => page.locator('.hx-stage').boundingBox();
const selectedId = (page) => page.locator('.hx-stage').getAttribute('data-selected-id');
const hitMesh = (page) => page.locator('.hx-stage').getAttribute('data-hit-mesh');
const listButton = (page, id) => page.locator(`.hx-list button[data-structure-id="${id}"]`);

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
    return {
      x,
      y,
      covered: lx > box.left && lx < box.right && ly > box.top && ly < box.bottom,
      occluded: label.classList.contains('is-occluded'),
      name: label.querySelector('.hx-label-name').textContent,
    };
  });
}

async function shot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
}

async function rotateBy(page, presses) {
  await page.locator('.hx-canvas').focus();
  for (let i = 0; i < presses; i++) await page.keyboard.press('ArrowLeft');
  await pause(700);
}

async function checkStructures(page) {
  // Views tried in turn until the structure's label anchor is visible: front, left side, back, right side, below.
  const views = [
    { name: 'front', presses: 0 },
    { name: 'left', presses: 9 },
    { name: 'back', presses: 9 },
    { name: 'right', presses: 9 },
  ];
  for (const s of manifest.structures) {
    let verified = false;
    await page.locator('.hx-controls button[aria-label="Reset view"]').click();
    await pause(800);
    for (const view of views) {
      if (view.presses) await rotateBy(page, view.presses);
      await listButton(page, s.id).click();
      await pause(450);
      const a = await anchor(page);
      check(a && a.name === s.name, `${s.id}: label shows "${a && a.name}" instead of "${s.name}"`);
      check(a && !a.covered, `${s.id}: the label covers its own anchor in the ${view.name} view`);
      check((await selectedId(page)) === s.id, `${s.id}: list selection did not reach the 3D view`);
      await listButton(page, s.id).click(); // clear
      await pause(450);
      if (!a || a.occluded) continue;
      const box = await stageBox(page);
      await page.mouse.click(box.x + a.x, box.y + a.y);
      await pause(350);
      const picked = await selectedId(page);
      const mesh = await hitMesh(page);
      const after = await anchor(page);
      if (picked === s.id && s.meshes.includes(mesh) && after && after.name === s.name) {
        const pressed = await listButton(page, s.id).getAttribute('aria-pressed');
        const heading = await page.locator('#hx-details-title').textContent();
        check(pressed === 'true', `${s.id}: canvas click did not mark the list entry`);
        check(heading === s.name, `${s.id}: details show "${heading}"`);
        notes.push(`${s.id}: clicked in ${view.name} view, hit ${mesh}`);
        verified = true;
      } else {
        notes.push(`${s.id}: ${view.name} view click hit ${mesh || 'nothing'} (selected ${picked || 'none'})`);
      }
      await page.keyboard.press('Escape');
      await pause(300);
      if (verified) break;
    }
    check(verified, `${s.id}: could not be selected by clicking the model in any view`);
  }
}

async function checkSelectionAndCamera(page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  let box = await stageBox(page);
  await page.locator('.hx-controls button[aria-label="Reset view"]').click();
  await pause(800);

  // Change selection by clicking one structure then another, then clear by clicking empty space.
  await listButton(page, 'left-ventricle').click();
  await pause(450);
  const lv = await anchor(page);
  await listButton(page, 'left-ventricle').click();
  await listButton(page, 'right-ventricle').click();
  await pause(450);
  const rv = await anchor(page);
  await listButton(page, 'right-ventricle').click();
  await pause(450);
  box = await stageBox(page);
  await page.mouse.click(box.x + lv.x, box.y + lv.y);
  await pause(300);
  check((await selectedId(page)) === 'left-ventricle', 'click on the left ventricle did not select it');
  await page.mouse.click(box.x + rv.x, box.y + rv.y);
  await pause(300);
  check((await selectedId(page)) === 'right-ventricle', 'clicking another structure did not change the selection');
  await shot(page, 'desktop-selected-right-ventricle');
  await page.mouse.click(box.x + 24, box.y + box.height - 24);
  await pause(300);
  check(!(await selectedId(page)), 'clicking empty space did not clear the selection');
  check((await anchor(page)) === null, 'label still shown after clearing');
  check((await page.locator('#hx-details-title').textContent()) === 'No structure selected', 'details not cleared');

  // Camera: zoom, rotate (drag), pan (right-drag), reset; measured through the label anchor's screen position.
  await listButton(page, 'left-ventricle').click();
  await pause(600);
  box = await stageBox(page);
  const home = await anchor(page);
  const moved = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  await page.locator('.hx-controls button[aria-label="Zoom in"]').click();
  await pause(500);
  const zoomed = await anchor(page);
  check(moved(home, zoomed) > 10, 'zoom in did not change the view');
  await page.locator('.hx-controls button[aria-label="Zoom out"]').click();
  await page.locator('.hx-controls button[aria-label="Zoom out"]').click();
  await pause(500);
  check(moved(zoomed, await anchor(page)) > 10, 'zoom out did not change the view');

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 180, cy + 20, { steps: 12 });
  await page.mouse.up();
  await pause(900);
  check((await selectedId(page)) === 'left-ventricle', 'a drag changed the selection (drag treated as a click)');
  const rotated = await anchor(page);
  check(moved(home, rotated) > 20, 'dragging did not rotate the model');
  await shot(page, 'desktop-rotated');

  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 80, cy + 40, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await pause(700);
  check(moved(rotated, await anchor(page)) > 20, 'right-drag did not pan the view');

  await page.locator('.hx-controls button[aria-label="Reset view"]').click();
  await pause(1000);
  const back = await anchor(page);
  check(moved(home, back) < 3, `reset view did not return to the start (${moved(home, back).toFixed(1)} px off)`);

  // Wheel over the model zooms it and never scrolls the page, even at the zoom limit.
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 25; i++) await page.mouse.wheel(0, 400);
  await pause(500);
  check((await page.evaluate(() => window.scrollY)) === scrollBefore, 'wheel over the model scrolled the page');
  await page.locator('.hx-controls button[aria-label="Reset view"]').click();
  await pause(1000);

  // Keyboard on the canvas.
  await page.locator('.hx-canvas').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await pause(700);
  check(moved(home, await anchor(page)) > 10, 'arrow keys did not rotate the model');
  await page.keyboard.press('+');
  await pause(300);
  await page.keyboard.press('0');
  await pause(1000);
  check(moved(home, await anchor(page)) < 3, '0 did not reset the view');
  await page.keyboard.press('Escape');
  await pause(300);
  check(!(await selectedId(page)), 'Escape did not clear the selection');

  // Keyboard on the list: Tab to an entry and press Enter / Space.
  await listButton(page, 'aortic-arch').focus();
  await page.keyboard.press('Enter');
  await pause(300);
  check((await selectedId(page)) === 'aortic-arch', 'Enter on a list entry did not select it');
  const live = await page.locator('.hx [role="status"][aria-live="polite"]').textContent();
  check(live === 'Selected: Arch of aorta', `live region says "${live}"`);
  await page.keyboard.press('Space');
  await pause(300);
  check(!(await selectedId(page)), 'Space on the selected list entry did not clear it');
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--enable-unsafe-swiftshader'] });
  const errors = [];
  // Installed Chrome builds try to frame gemini.google.com for their own side panel; that is not this page.
  const browserNoise = (text) => /Refused to display 'https:\/\/gemini\.google\.com\/'/.test(text);
  const watch = (page, label, allow = () => false) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !allow(msg.text()) && !browserNoise(msg.text())) errors.push(`${label}: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`${label}: ${err.message}`));
  };

  // ─── Desktop ───
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await desktop.addInitScript(trackContexts);
  const page = await desktop.newPage();
  watch(page, 'desktop');
  const t0 = Date.now();
  await open(page);
  notes.push(`desktop: model ready in ${Date.now() - t0} ms`);
  await shot(page, 'desktop-default');
  check((await overflow(page)) <= 0, 'desktop: horizontal overflow');
  check((await page.locator('h1').count()) === 1, 'desktop: expected one h1');
  await listButton(page, 'left-anterior-descending-artery').click();
  await pause(600);
  await shot(page, 'desktop-selected-lad');
  await listButton(page, 'left-anterior-descending-artery').click();
  await rotateBy(page, 18);
  await listButton(page, 'coronary-sinus').click();
  await pause(600);
  await shot(page, 'desktop-back-coronary-sinus');
  await listButton(page, 'coronary-sinus').click();

  await checkStructures(page);
  await checkSelectionAndCamera(page);

  // Cleanup: leave the page with client-side navigation, come back, leave again; every context must be released.
  for (let i = 0; i < 3; i++) {
    await page.locator('header a[href="/assessment"]').first().click();
    await page.waitForURL(/\/assessment$/);
    await pause(500);
    await page.goBack();
    await page.waitForSelector('.hx-viewport[data-viewer-state="ready"]', { timeout: 30000 });
    await pause(300);
  }
  await page.locator('header a[href="/assessment"]').first().click();
  await page.waitForURL(/\/assessment$/);
  await pause(800);
  const contexts = await page.evaluate(() => ({
    total: window.__glContexts.length,
    live: window.__glContexts.filter((gl) => !gl.isContextLost()).length,
    canvases: document.querySelectorAll('canvas.hx-canvas').length,
  }));
  notes.push(`cleanup: ${contexts.total} WebGL contexts created over 4 visits, ${contexts.live} still live after leaving`);
  check(contexts.live === 0 && contexts.canvases === 0, `cleanup: ${contexts.live} WebGL contexts still live`);
  await desktop.close();

  // ─── Reduced motion: reset and selection take effect without animation ───
  const reduced = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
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
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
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
  await listButton(ppage, 'right-atrium').tap();
  await pause(500);
  const pa = await anchor(ppage);
  check(pa && pa.name === 'Right atrium', 'phone: list tap did not label the right atrium');
  check(pa && !pa.covered, 'phone: the label covers its own anchor');
  await ppage.evaluate(() => window.scrollTo(0, 0));
  await pause(200);
  await shot(ppage, 'phone-selected-right-atrium');
  await listButton(ppage, 'right-atrium').tap();
  await pause(500);
  await ppage.evaluate(() => window.scrollTo(0, 0));
  await pause(200);
  const pbox = await stageBox(ppage);
  await ppage.touchscreen.tap(pbox.x + pa.x, pbox.y + pa.y);
  await pause(400);
  check((await selectedId(ppage)) === 'right-atrium', 'phone: tapping the model did not select the right atrium');
  const sizes = await ppage.evaluate(() =>
    [...document.querySelectorAll('.hx-controls button, .hx-list button')].map((b) => b.getBoundingClientRect().height)
  );
  check(Math.min(...sizes) >= 24, `phone: a control is under 24px tall (${Math.min(...sizes)})`);
  await phone.close();

  // ─── Tablet width ───
  const tablet = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const tpage = await tablet.newPage();
  watch(tpage, 'tablet');
  await open(tpage);
  check((await overflow(tpage)) <= 0, 'tablet: horizontal overflow');
  await tablet.close();

  // ─── WebGL unavailable ───
  const nogl = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
  const failing = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
  if (failures.length) {
    console.error(`\nFAILED (${failures.length}):\n${failures.join('\n')}`);
    process.exit(1);
  }
  console.log(`\nAll checks passed: ${manifest.structures.length} structures selected by list and by clicking the model.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
