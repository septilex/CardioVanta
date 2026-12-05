// CV-04 rendered check: the landing page must not overflow horizontally at any supported viewport.
// Usage: start the site (npm run build && npx next start -p 3100), then
//   node scripts/verify_landing_layout.cjs [baseUrl]
// Uses the optional local Playwright copy in .visual-tools (as scripts/verify_workspace_ui.cjs does); it is not a
// project dependency. Exits 1 if any viewport overflows or any heading/text/link is clipped.
const { chromium } = require('../.visual-tools/node_modules/playwright-core');

const BASE = process.argv[2] || 'http://127.0.0.1:3100';
const WIDTHS = [320, 360, 375, 390, 414, 600, 768, 820, 1024, 1280, 1366, 1440, 1920];

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const failures = [];
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 768 });
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    const result = await page.evaluate(() => {
      const de = document.documentElement, cw = de.clientWidth;
      const clipRight = el => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (/hidden|clip/.test(ox)) return Math.min(p.getBoundingClientRect().right, cw);
          if (/auto|scroll/.test(ox)) return Infinity; // intentional horizontal scroller
        }
        return cw;
      };
      const clipped = [...document.querySelectorAll('.lp-root h1,.lp-root h2,.lp-root h3,.lp-root p,.lp-root a,.lp-root button,.cv-sample-scale,.cv-sample-score-wrap,.lp-footer img')]
        .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > clipRight(e) + 1; })
        .map(e => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`);
      return { scrollWidth: de.scrollWidth, clientWidth: cw, clipped };
    });
    const ok = result.scrollWidth <= result.clientWidth && result.clipped.length === 0;
    console.log(`${String(width).padStart(4)}px  scrollWidth=${result.scrollWidth} clientWidth=${result.clientWidth}  ${ok ? 'ok' : 'FAIL ' + result.clipped.join(', ')}`);
    if (!ok) failures.push(width);
    await page.close();
  }
  await browser.close();
  if (failures.length) { console.error('Overflow or clipping at', failures.join(', ')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
