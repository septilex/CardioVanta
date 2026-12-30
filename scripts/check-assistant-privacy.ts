/**
 * Keeps the Heart Assistant blind to the visitor's Assessment answers and estimate. Run:
 * node scripts/check-assistant-privacy.ts (Node 22.18+ runs it as is). Two features are checked. Each may import only
 * the modules listed for it (so no Assessment form state, results or prediction code). heart-assistant may read no
 * field and no page text. heart-chat may read its own question box and the slider of its drawings, and work the invented
 * cases of Case Studio.
 * Neither may make a network request itself. heart-chat may ask src/lib/library.ts, whose one address must stay
 * /library-api (the library on the same computer), and which must stay off unless next.config.ts was given that library.
 * It may also ask src/lib/heartFacts.ts, which sends the question, and nothing else, to our own server for linked facts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);

const PACKAGES = new Set(["react", "next/image", "next/link", "next/navigation", "next/dynamic", "lucide-react"]);
/** Outside the feature, from src/: written content and a constant, nothing that holds a visitor's data. */
const MODULES = new Set(["content/knowledge/hub", "app/explorer/unified/facts", "lib/motion", "features/heart-chat/Chat"]);
/** The question box: written content, code labels, and the invented cases. Still nothing from the Assessment's state. */
const CHAT_MODULES = new Set([
  "app/explorer/unified/content", "app/explorer/unified/facts", "app/assessment/studio/fields", "content/assistant-passages.json", "content/cases", "content/ecg", "content/knowledge", "content/lessons.json", "content/assistant-lines.json", "content/talk.json",
  // The 3D heart he shows: the viewer, and fixed facts about the model.
  "app/explorer/unified/CanonicalViewport", "content/anatomy/heart-anatomy-v3.drawing.json", "content/anatomy/heart-anatomy-v3.turns.json", "lib/explorer/engine/HeartViewerEngine", "lib/explorer/engine/realism/beat", "lib/explorer/types",
  "content/knowledge/hub", "content/knowledge/sources", "content/knowledge/types", "lib/assessmentValidation", "lib/caseRecord", "lib/explorer/lvWalls", "lib/heartFacts", "lib/heartStage", "lib/library", "lib/voice", "types/generated-features",
]);

/** The chat's character is drawn with the 3D library. */
const CHAT_PACKAGES = new Set(["three", "three/addons/environments/RoomEnvironment.js", "three/addons/geometries/RoundedBoxGeometry.js"]);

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
/** The one slider of the interactive drawings: it moves the picture, and its position is neither kept nor sent. */
const SLIDER = "onChange={(e) => onChange(Number(e.target.value))}";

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
      if (!PACKAGES.has(specifier) && !(chat && CHAT_PACKAGES.has(specifier))) problems.push(`${name}: imports "${specifier}", which is not on the allowed list`);
      continue;
    }
    const target = new URL(specifier, file).href;
    if (target.startsWith(feature.href) || modules.has(target.slice(src.href.length))) continue;
    problems.push(`${name}: imports "${specifier}", outside the assistant and not on the allowed list`);
  }
  text.split("\n").forEach((line) => {
    if (ALLOWED.includes(line.trim())) return;
    if (chat) line = line.replace(QUESTION_BOX, "").replace(/\b(command|c)\.value\b|\bfacts\.key\b/g, "");
    if (chat && /^sketch[\\/]kit\.tsx$/.test(name) && line.includes('<input type="range"')) line = line.replace(SLIDER, "");
    for (const [pattern, why] of FORBIDDEN) if (pattern.test(line)) problems.push(`${name}: ${why}: ${line.trim()}`);
  });
}
if (files.length === 0) problems.push(`no files found in ${fileURLToPath(feature)}`);
count += files.length;
}

const library = readFileSync(new URL("lib/library.ts", src), "utf8");
const requests = library.match(/\bfetch\([^,)]*/g) ?? [];
if (requests.length !== 1 || !requests[0].startsWith("fetch(`/library-api/")) problems.push("lib/library.ts: may only call /library-api");
if (!library.includes("if (!ON) return null;") || !library.includes('process.env.LIBRARY_ON === "1"')) problems.push("lib/library.ts: must stay off without the local library");
const facts = readFileSync(new URL("lib/heartFacts.ts", src), "utf8");
if ((facts.match(/\bfetch\([^,)]*/g) ?? []).join() !== "fetch(`${API_BASE_URL}/api/v1/heart-facts`" || !facts.includes("body: JSON.stringify({ question }),")) problems.push("lib/heartFacts.ts: may only send the question to /api/v1/heart-facts");
const voice = readFileSync(new URL("lib/voice.ts", src), "utf8");
const said = [...voice.matchAll(/\bfetch\([^,)]*/g)].map((m) => m[0]);
if (said.join() !== "fetch(`/library-api/say`,fetch(`/library-api/hear`" || /XMLHttpRequest|sendBeacon|WebSocket|EventSource|SpeechRecognition|https?:/.test(voice)) problems.push("lib/voice.ts: may only call /library-api/say and /library-api/hear");
if ((voice.match(/if \(!ON/g) ?? []).length !== 2 || !voice.includes('process.env.LIBRARY_ON === "1"')) problems.push("lib/voice.ts: must neither speak live nor listen without the local library");
if (!readFileSync(new URL("../next.config.ts", src), "utf8").includes('process.env.NODE_ENV === "development" ? "http://127.0.0.1:8010" : ""')) problems.push("next.config.ts: the library may only default to this computer, and only in development");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${count} files checked: the assistant imports no Assessment answers or results, reads only its own question box and the slider of its drawings, and sends a question to nothing but our own server (linked facts) and the library on the same computer (off on the public site).`);
