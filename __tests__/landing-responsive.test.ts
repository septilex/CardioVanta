/**
 * CV-04 regression guard for the landing page's horizontal overflow.
 *
 * jsdom does not lay out pages, so these checks pin the CSS that caused each measured overflow (2026-12-05:
 * 664px document width at 320-414px viewports). The full rendered check, scrollWidth against clientWidth at
 * 13 viewports, is scripts/verify_landing_layout.cjs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(__dirname, "..", "src", "app", "landing.css"), "utf8").replace(/\r\n/g, "\n");
const page = readFileSync(join(__dirname, "..", "src", "app", "page.tsx"), "utf8");

/** Declarations of the first top-level rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`no rule for ${selector}`);
  return css.slice(start, css.indexOf("}", start));
}

test("the footer logo is sized by its height, not its 640px width attribute", () => {
  expect(page).toMatch(/className="lp-footer-brand-logo"/);
  const logo = rule(".lp-footer-brand-logo");
  expect(logo).toMatch(/width:\s*auto/);
  expect(logo).toMatch(/max-width:\s*100%/);
});

test("the stretched hero title is sized so its glyphs fit the column", () => {
  const title = rule(".lp-hero-title");
  const stretch = /scale\(([\d.]+),/.exec(title)?.[1];
  expect(stretch).toBeDefined();
  expect(title).toContain(`calc(100% / ${stretch})`);
});

test.each([".lp-intro-text h2", ".lp-model-content h2"])("%s keeps the 92%% cap that offsets the 1.08 heading stretch", (selector) => {
  expect(rule(selector)).toMatch(/max-width:\s*min\(\d+px,\s*92%\)/);
});

test("the sample probability caption can wrap instead of pushing the scale out of the card", () => {
  const wrap = rule(".cv-sample-score-wrap");
  expect(wrap).not.toMatch(/flex-shrink:\s*0/);
  expect(wrap).toMatch(/min-width:\s*0/);
  expect(rule(".cv-sample-scale")).toMatch(/min-width:\s*0/);
});

test("the explain panel's slide-in offset is clipped to its section", () => {
  expect(rule(".lp-explain")).toMatch(/overflow-x:\s*clip/);
});

test("overflow is not hidden page-wide as a workaround", () => {
  for (const selector of ["html", "body", ".lp-root"]) {
    const start = css.indexOf(`\n${selector} {`);
    if (start >= 0) expect(css.slice(start, css.indexOf("}", start))).not.toMatch(/overflow(-x)?:\s*(hidden|clip)/);
  }
});
