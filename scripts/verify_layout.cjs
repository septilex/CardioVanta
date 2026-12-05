// V2 rendered layout and accessibility check for every route at every supported viewport.
//
// Usage: build and start the site (npm run build && npx next start -p 3100), then
//   node scripts/verify_layout.cjs [baseUrl] [--screenshots dir]
// Needs playwright-core (not a project dependency): set PLAYWRIGHT_CORE to its directory, or keep the optional local
// copy in .visual-tools/node_modules/playwright-core. Set CHROME to a Chrome/Chromium executable if needed.
//
// Fails (exit 1) on: horizontal overflow; visible text, links or controls clipped at the viewport edge; a page without
// exactly one h1; an image without an alt attribute; a link or button without an accessible name; an interactive
// target smaller than 24x24 CSS px (WCAG 2.2 SC 2.5.8, minimum). Targets under 44px are reported, not failed.
const path = require('path');
const fs = require('fs');

const core = process.env.PLAYWRIGHT_CORE || path.join(__dirname, '..', '.visual-tools', 'node_modules', 'playwright-core');
const { chromium } = require(core);

const args = process.argv.slice(2);
const BASE = args.find((a) => /^https?:/.test(a)) || 'http://127.0.0.1:3100';
const shotDir = args.includes('--screenshots') ? args[args.indexOf('--screenshots') + 1] : null;
const WIDTHS = [320, 360, 390, 414, 600, 768, 1024, 1280, 1440, 1920];
const ROUTES = ['/', '/assessment', '/model', '/learn', '/research', '/research/evaluations', '/research/workspace', '/about', '/privacy', '/support', '/platform-status', '/does-not-exist'];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true });
  const failures = [];
  const smallTargets = new Map();
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 768, hasTouch: width < 768, reducedMotion: 'reduce' });
    const page = await context.newPage();
    for (const route of ROUTES) {
      await page.goto(BASE + route, { waitUntil: 'networkidle' });
      const r = await page.evaluate(() => {
        const de = document.documentElement;
        const cw = de.clientWidth;
        const scrollParent = (el) => {
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true;
          }
          return false;
        };
        const visible = (el) => {
          const s = getComputedStyle(el);
          const b = el.getBoundingClientRect();
          return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && !el.closest('[hidden],[aria-hidden="true"]');
        };
        const clipped = [...document.querySelectorAll('h1,h2,h3,p,a,button,input,select,label,td,th,li,img')]
          .filter((e) => visible(e) && !scrollParent(e) && e.getBoundingClientRect().right > cw + 1)
          .slice(0, 4)
          .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`);
        const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || e.querySelector('img[alt]')?.alt || '').trim();
        const interactive = [...document.querySelectorAll('a[href],button,input,select,summary')].filter(visible);
        const unnamed = interactive.filter((e) => e.tagName !== 'INPUT' && e.tagName !== 'SELECT' && !name(e)).map((e) => e.outerHTML.slice(0, 60));
        const unlabelled = [...document.querySelectorAll('input:not([type=hidden]),select')].filter(visible)
          .filter((e) => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.closest('label')).map((e) => e.name || e.id);
        // Inline links inside running text are exempt from target size (WCAG 2.5.8 "inline" exception).
        const isInline = (e) => e.tagName === 'A' && getComputedStyle(e).display === 'inline';
        const sizes = interactive.filter((e) => !isInline(e)).map((e) => ({ e, b: e.getBoundingClientRect() }));
        const under24 = sizes.filter(({ b }) => b.width < 24 || b.height < 24).map(({ e }) => name(e).slice(0, 30) || e.tagName);
        const under44 = sizes.filter(({ b }) => b.height < 44 || b.width < 44).map(({ e }) => name(e).slice(0, 30) || e.tagName);
        return {
          scrollWidth: de.scrollWidth,
          clientWidth: cw,
          clipped,
          h1: document.querySelectorAll('h1').length,
          noAlt: document.querySelectorAll('img:not([alt])').length,
          unnamed,
          unlabelled,
          under24,
          under44,
        };
      });
      const problems = [];
      if (r.scrollWidth > r.clientWidth) problems.push(`overflow ${r.scrollWidth}>${r.clientWidth}`);
      if (r.clipped.length) problems.push(`clipped ${r.clipped.join(',')}`);
      if (r.h1 !== 1) problems.push(`${r.h1} h1`);
      if (r.noAlt) problems.push(`${r.noAlt} img without alt`);
      if (r.unnamed.length) problems.push(`unnamed ${r.unnamed.join(' | ')}`);
      if (r.unlabelled.length) problems.push(`unlabelled ${r.unlabelled.join(',')}`);
      if (r.under24.length) problems.push(`targets <24px: ${r.under24.join(', ')}`);
      if (r.under44.length) smallTargets.set(route, new Set([...(smallTargets.get(route) || []), ...r.under44]));
      console.log(`${String(width).padStart(4)}px ${route.padEnd(22)} ${problems.length ? 'FAIL ' + problems.join('; ') : 'ok'}`);
      if (problems.length) failures.push(`${width} ${route}`);
      if (shotDir && [320, 390, 768, 1440].includes(width)) {
        await page.screenshot({ path: path.join(shotDir, `${route.replace(/\//g, '_') || 'home'}-${width}.png`), fullPage: true });
      }
    }
    await context.close();
  }
  await browser.close();
  if (smallTargets.size) {
    console.log('\nTargets under 44px (advisory, WCAG 2.5.5 enhanced):');
    for (const [route, names] of smallTargets) console.log(`  ${route}: ${[...names].slice(0, 8).join(', ')}`);
  }
  if (failures.length) {
    console.error(`\n${failures.length} page/viewport combinations failed.`);
    process.exit(1);
  }
  console.log(`\nAll ${WIDTHS.length * ROUTES.length} page/viewport combinations passed.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
