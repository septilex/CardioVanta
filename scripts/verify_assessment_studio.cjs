// Rendered check of the Assessment Studio at every supported viewport.
//
// Usage: build and start the site (npm run build && npx next start -p 3300), then
//   node scripts/verify_assessment_studio.cjs [baseUrl] [--screenshots dir]
// Needs playwright-core (not a project dependency): set PLAYWRIGHT_CORE to its directory, or keep the optional local
// copy in .visual-tools/node_modules/playwright-core. Set CHROME to a Chrome/Chromium executable if needed.
//
// For each width it walks Discover → Guided Assessment (all nine questions, each empty then filled with synthetic
// test values: numeric fields typed, choice cards clicked) → Review → switches to Research / Advanced Assessment and
// checks that every value was kept → the labelled sample mode. It fails on horizontal overflow, clipped text or
// controls, a missing h1, unlabelled controls, touch targets under 24px, a one-word choice label split across lines,
// or a value lost when switching modes. It does not submit: no request reaches the prediction service.
const path = require('path');
const fs = require('fs');

const core = process.env.PLAYWRIGHT_CORE || path.join(__dirname, '..', '.visual-tools', 'node_modules', 'playwright-core');
const { chromium } = require(core);

const args = process.argv.slice(2);
const BASE = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:3300';
const shotDir = args.includes('--screenshots') ? args[args.indexOf('--screenshots') + 1] : null;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const WIDTHS = [320, 360, 390, 414, 600, 768, 820, 1024, 1280, 1440, 1920];
// Synthetic test values (not a real person), entered one guided question at a time.
const GUIDED_VALUES = [
  { age: '58', sex: '1' },
  { trestbps: '140' },
  { chol: '260', fbs: '0' },
  { restecg: '2' },
  { thalach: '132', exang: '1' },
  { oldpeak: '1.8', slope: '1' },
  { cp: '0' },
  { ca: '2' },
  { thal: '3' },
];

async function audit(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const cw = de.clientWidth;
    const inScroller = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    };
    const visible = (el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]');
    };
    const clipped = [...document.querySelectorAll('.studio h1,.studio h2,.studio h3,.studio p,.studio a,.studio button,.studio input,.studio select,.studio label,.studio dd,.studio dt,.studio li')]
      .filter((e) => visible(e) && !inScroller(e) && e.getBoundingClientRect().right > cw + 1)
      .slice(0, 4)
      .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`);
    const controls = [...document.querySelectorAll('.studio input, .studio select')].filter(visible);
    const unlabelled = controls.filter((c) => !(c.labels && c.labels.length) && !c.getAttribute('aria-label')).map((c) => c.id || c.name);
    // A choice card's radio is visually hidden; the whole card (its <label>) is the touch target.
    const targets = [...document.querySelectorAll('.studio button, .studio a, .studio input:not(.st-choice-input), .studio select, .studio label.st-choice')]
      .filter((e) => visible(e) && getComputedStyle(e).display !== 'inline');
    const small = targets.filter((e) => {
      const b = e.getBoundingClientRect();
      return b.width < 24 || b.height < 24;
    }).map((e) => (e.textContent || e.id || e.tagName).trim().slice(0, 24));
    // A one-word choice label (e.g. "Downsloping") must never be split across lines.
    const brokenWords = [...document.querySelectorAll('.studio .st-choice-label')]
      .filter((el) => visible(el) && !/\s/.test(el.textContent.trim()))
      .filter((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      })
      .map((el) => el.textContent.trim());
    return { overflow: de.scrollWidth > cw ? `${de.scrollWidth}>${cw}` : '', clipped, h1: document.querySelectorAll('h1').length, unlabelled, small, brokenWords };
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true });
  const failures = [];
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 768, hasTouch: width < 768, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${BASE}/assessment`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Begin Guided Assessment');
    const phases = [];
    const check = async (name) => {
      const r = await audit(page);
      const problems = [];
      if (r.overflow) problems.push(`overflow ${r.overflow}`);
      if (r.clipped.length) problems.push(`clipped ${r.clipped.join(',')}`);
      if (r.h1 !== 1) problems.push(`${r.h1} h1`);
      if (r.unlabelled.length) problems.push(`unlabelled ${r.unlabelled.join(',')}`);
      if (r.small.length) problems.push(`targets <24px ${r.small.join(',')}`);
      if (r.brokenWords.length) problems.push(`word broken across lines: ${r.brokenWords.join(',')}`);
      phases.push(problems.length ? `${name}: ${problems.join('; ')}` : null);
      if (shotDir && [320, 390, 768, 820, 1024, 1440].includes(width)) {
        await page.screenshot({ path: path.join(shotDir, `${width}-${name}.png`), fullPage: true });
      }
    };
    await check('discover');
    // The assessment opens with demo values; a blank one is a separate, explicit action.
    await page.click('text=Start Blank Assessment');
    for (let i = 0; i < GUIDED_VALUES.length; i++) {
      await check(`q${i + 1}-empty`);
      for (const [id, value] of Object.entries(GUIDED_VALUES[i])) {
        const role = await page.$eval(`#${id}`, (el) => el.getAttribute('role'));
        if (role === 'radiogroup') await page.click(`label.st-choice:has(input[name="${id}"][value="${value}"])`);
        else await page.fill(`#${id}`, value);
      }
      await check(`q${i + 1}`);
      await page.click(i === GUIDED_VALUES.length - 1 ? 'button:has-text("Review answers")' : 'button:has-text("Continue")');
    }
    await page.waitForSelector('text=Review your answers');
    await check('review');
    // Back to entry, then into Research / Advanced: every value must still be there.
    await page.click('.st-actions button:has-text("Back")');
    await page.click('text=Switch to Research / Advanced');
    await page.waitForSelector('text=Enter all 13 measurements');
    await check('advanced');
    const lost = await page.evaluate((all) => {
      const out = [];
      for (const [id, value] of Object.entries(all)) {
        const el = document.getElementById(id);
        const got = el.getAttribute('role') === 'radiogroup' ? el.querySelector('input:checked')?.value : el.value;
        if (got !== value) out.push(`${id}=${got}`);
      }
      return out;
    }, Object.assign({}, ...GUIDED_VALUES));
    if (lost.length) phases.push(`advanced: values lost on switch ${lost.join(',')}`);
    await page.goto(`${BASE}/assessment`, { waitUntil: 'networkidle' });
    await page.click('text=Start Blank Assessment');
    await page.click('text=Switch to Research / Advanced');
    await page.waitForSelector('text=Enter all 13 measurements');
    await check('advanced-empty');
    await page.goto(`${BASE}/assessment`, { waitUntil: 'networkidle' });
    await page.click('button:has-text("Research / Advanced Assessment")');
    await page.waitForSelector('text=Enter all 13 measurements');
    await check('advanced-demo');
    await page.goto(`${BASE}/assessment`, { waitUntil: 'networkidle' });
    await check('discover-demo');
    await page.click('text=Begin Guided Assessment');
    await page.waitForSelector('text=Exit sample mode');
    // Demo values must be inside the input fields, not only on the review.
    const demoInFields = await page.evaluate((all) => Object.entries(all).every(([id, v]) => {
      const el = document.getElementById(id);
      return el && (el.getAttribute('role') === 'radiogroup' ? el.querySelector('input:checked')?.value === v : el.value === v);
    }), Object.assign({}, ...GUIDED_VALUES.slice(0, 2)));
    if (!demoInFields) phases.push('sample: demo values not in the input fields');
    await check('sample');
    const bad = phases.filter(Boolean);
    console.log(`${String(width).padStart(4)}px ${bad.length ? 'FAIL ' + bad.join(' | ') : 'ok (discover, 9 guided questions empty and filled, review, advanced filled, empty and demo, demo)'}`);
    if (bad.length) failures.push(width);
    await context.close();
  }
  await browser.close();
  if (failures.length) {
    console.error(`\nFailed at ${failures.join(', ')}px`);
    process.exit(1);
  }
  console.log(`\nAll ${WIDTHS.length} widths passed across 26 screens each.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
