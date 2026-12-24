/**
 * Keeps the Heart Assistant blind to the visitor's Assessment answers and estimate. Run:
 * node scripts/check-assistant-privacy.ts (Node 22.18+ runs it as is). Two features are checked. Each may import only
 * the modules listed for it (so no Assessment form state, results or prediction code). heart-assistant may read no
 * field and no page text. heart-chat may read its own question box and work the invented cases of Case Studio.
 * Neither may make a network request, so a question never leaves the browser.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);

const PACKAGES = new Set(["react", "next/link", "next/navigation", "next/dynamic", "lucide-react"]);
/** Outside the feature, from src/: written content and a constant, nothing that holds a visitor's data. */
const MODULES = new Set(["content/knowledge/hub", "app/explorer/unified/facts", "lib/motion", "features/heart-chat/Chat"]);
/** The question box: written content, code labels, and the invented cases. Still nothing from the Assessment's state. */
const CHAT_MODULES = new Set([
  "app/explorer/unified/content", "app/explorer/unified/facts", "app/assessment/studio/fields", "content/assistant-passages.json", "content/cases", "content/ecg", "content/knowledge",
  "content/knowledge/hub", "content/knowledge/sources", "content/knowledge/types", "lib/assessmentValidation", "lib/caseRecord", "lib/explorer/lvWalls", "lib/heartStage", "types/generated-features",
]);

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(["'`])([^"'`\s]+)\1/g;
const FORBIDDEN: [RegExp, string][] = [
  [/\.(value|checked|selectedOptions|files)\b|\bFormData\b|["']value["']/, "reads a form value"],
  [/\.(textContent|innerText|innerHTML|outerHTML)\b/, "reads the page's text"],
  [/\.(key|code|data)\b/, "reads what was typed"],
  [/\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, "makes a network request"],
];
/** The panel's own Escape key, and the chat's own question box. */
const ALLOWED = ['if (e.key !== "Escape") return;'];
const QUESTION_BOX = /\bbox\.current\.value\b/g;

const problems: string[] = [];
let count = 0;
for (const [folder, modules] of [["features/heart-assistant/", MODULES], ["features/heart-chat/", CHAT_MODULES]] as const) {
const chat = modules === CHAT_MODULES;
const feature = new URL(folder, src);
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
    if (target.startsWith(feature.href) || modules.has(target.slice(src.href.length))) continue;
    problems.push(`${name}: imports "${specifier}", outside the assistant and not on the allowed list`);
  }
  text.split("\n").forEach((line) => {
    if (ALLOWED.includes(line.trim())) return;
    if (chat) line = line.replace(QUESTION_BOX, "").replace(/\b(command|c)\.value\b|\bfacts\.key\b/g, "");
    for (const [pattern, why] of FORBIDDEN) if (pattern.test(line)) problems.push(`${name}: ${why}: ${line.trim()}`);
  });
}
if (files.length === 0) problems.push(`no files found in ${fileURLToPath(feature)}`);
count += files.length;
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${count} files checked: the assistant imports no Assessment answers or results, reads only its own question box, and sends no question anywhere.`);
