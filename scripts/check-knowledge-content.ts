/**
 * Checks the Knowledge Centre's content. Run: node scripts/check-knowledge-content.ts (Node 22.18+ runs it as is).
 * Fails if any passage has no source, names an unknown source or runs past three sentences, or if a topic's source
 * list differs from the sources its text uses.
 */
import { readdirSync } from "node:fs";

const dir = new URL("../src/content/knowledge/", import.meta.url);
const load = async (file: string) => (await import(new URL(file, dir).href)) as Record<string, unknown>;

const SOURCES = (await load("sources.ts")).SOURCES as Record<string, unknown>;
const problems: string[] = [];
const usedAnywhere = new Set<string>();
let checked = 0;

function checkPassage(entry: Record<string, unknown>, path: string, used: Set<string>) {
  checked += 1;
  const ids = Array.isArray(entry.sources) ? (entry.sources as string[]) : [];
  if (ids.length === 0) problems.push(`${path}: no source`);
  for (const id of ids) {
    if (!Object.hasOwn(SOURCES, id)) problems.push(`${path}: unknown source "${id}"`);
    used.add(id);
  }
  const sentences = String(entry.text).split(/[.!?]["”]?\s+(?=[A-Z“])/).length;
  if (sentences > 3) problems.push(`${path}: ${sentences} sentences, at most 3 allowed`);
}

function walk(node: unknown, path: string, used: Set<string>) {
  if (Array.isArray(node)) {
    // A paragraph written as a bare string would be shown without a source.
    if (path.endsWith(".paragraphs") && (node.length === 0 || node.some((p) => typeof p === "string"))) {
      problems.push(`${path}: empty, or holds a paragraph without sources`);
    }
    node.forEach((child, i) => walk(child, `${path}[${i}]`, used));
    return;
  }
  if (!node || typeof node !== "object") return;
  const entry = node as Record<string, unknown>;
  if ("text" in entry) checkPassage(entry, path, used);
  for (const [key, child] of Object.entries(entry)) if (key !== "sources") walk(child, `${path}.${key}`, used);
}

const notContent = new Set(["index.ts", "sources.ts", "types.ts"]);
for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts") && !notContent.has(f))) {
  for (const [name, value] of Object.entries(await load(file))) {
    const used = new Set<string>();
    walk(value, name, used);
    used.forEach((id) => usedAnywhere.add(id));
    const topic = value as { slug?: string; sources?: string[] };
    if (!topic.slug) continue;
    const listed = new Set(topic.sources ?? []);
    for (const id of used) if (!listed.has(id)) problems.push(`${name}: "${id}" is used but not in its source list`);
    for (const id of listed) if (!used.has(id)) problems.push(`${name}: "${id}" is in its source list but not used`);
  }
}
for (const id of Object.keys(SOURCES)) if (!usedAnywhere.has(id)) problems.push(`sources.ts: "${id}" is never used`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Knowledge Centre content: ${checked} passages checked, ${usedAnywhere.size} sources in use, no problems.`);

export {};
