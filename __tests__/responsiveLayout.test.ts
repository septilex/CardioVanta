/**
 * Responsive layout & styling competence verification across CardioVanta CSS and viewport check scripts.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");

function readCss(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

describe("Responsive layout and CSS architecture", () => {
  test("assessment, shell, global, and workspace stylesheets use Grid, Flexbox, clamp, breakpoints, and reduced-motion", () => {
    const assessment = readCss("src/app/assessment/assessment.css");
    const shell = readCss("src/app/app-shell.css");
    const globals = readCss("src/app/globals.css");
    const workspace = readCss("src/app/workspace.css");

    expect(assessment).toContain("display: grid");
    expect(assessment).toContain("display: flex");
    expect(assessment).toContain("clamp(");
    expect(assessment).toMatch(/@media\s*\(max-width:/);
    expect(shell).toMatch(/@media\s*\(max-width:/);
    expect(workspace).toMatch(/@media\s*\(max-width:/);
    expect(globals + assessment + shell).toContain("prefers-reduced-motion");
  });

  test("visual viewport script checks desktop (1440px) and mobile (390px) with zero horizontal overflow", () => {
    const script = fs.readFileSync(path.join(ROOT, "scripts/verify_workspace_ui.cjs"), "utf8");
    expect(script).toContain("width:1440");
    expect(script).toContain("width:390");
    expect(script).toContain("scrollWidth>innerWidth");
  });
});
