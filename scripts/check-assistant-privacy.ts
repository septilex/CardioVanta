/**
 * Keeps the Heart Assistant blind to the visitor's answers and estimate. Run: node scripts/check-assistant-privacy.ts
 * (Node 22.18+ runs it as is). Fails if a file in features/heart-assistant imports anything from outside the feature
 * that is not listed here (so no Assessment form state, results data or prediction code), reads a field's value or the
 * page's text, or makes a network request.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);
const feature = new URL("features/heart-assistant/", src);

const PACKAGES = new Set(["react", "next/link", "next/navigation", "next/dynamic", "lucide-react"]);
/** Outside the feature, from src/: written content and a constant, nothing that holds a visitor's data. */
const MODULES = new Set(["content/knowledge/hub", "app/explorer/unified/facts", "lib/motion"]);

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(["'`])([^"'`]+)\1/g;
const FORBIDDEN: [RegExp, string][] = [
  [/\.(value|checked|selectedOptions|files)\b|\bFormData\b|["']value["']/, "reads a form value"],
  [/\.(textContent|innerText|innerHTML|outerHTML)\b/, "reads the page's text"],
  [/\.(key|code|data)\b/, "reads what was typed"],
  [/\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, "makes a network request"],
];
/** The panel's own Escape key, inside the panel. */
const ALLOWED = ['if (e.key !== "Escape") return;'];

const problems: string[] = [];
const files = readdirSync(feature, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
for (const name of files) {
  const file = new URL(name.replaceAll("\\", "/"), feature);
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  for (const [, , specifier] of text.matchAll(IMPORT)) {
    if (!specifier.startsWith(".")) {
      if (!PACKAGES.has(specifier)) problems.push(`${name}: imports "${specifier}", which is not on the allowed list`);
      continue;
    }
    const target = new URL(specifier, file).href;
    if (target.startsWith(feature.href) || MODULES.has(target.slice(src.href.length))) continue;
    problems.push(`${name}: imports "${specifier}", outside the assistant and not on the allowed list`);
  }
  text.split("\n").forEach((line) => {
    if (ALLOWED.includes(line.trim())) return;
    for (const [pattern, why] of FORBIDDEN) if (pattern.test(line)) problems.push(`${name}: ${why}: ${line.trim()}`);
  });
}
if (files.length === 0) problems.push(`no files found in ${fileURLToPath(feature)}`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${files.length} files checked: the assistant imports no Assessment, results or prediction code, reads no values and makes no requests.`);
