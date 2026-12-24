/**
 * Writes src/content/assistant-passages.json from the site's own cited content. Run: node scripts/build-assistant-passages.ts
 * With --check it only compares, and fails if the file is out of date.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { load } from "./lib/load-app.ts";

const { buildPassages } = await load<typeof import("../src/features/heart-chat/engine/passages")>("features/heart-chat/engine/passages.ts");
const target = new URL("../src/content/assistant-passages.json", import.meta.url);
const passages = buildPassages();
if (new Set(passages.map((p) => p.id)).size !== passages.length) throw new Error("two passages share an id");
const text = `${JSON.stringify(passages, null, 1)}\n`;
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8").replaceAll("\r\n", "\n") !== text) {
    console.error("src/content/assistant-passages.json is out of date: run node scripts/build-assistant-passages.ts");
    process.exit(1);
  }
} else writeFileSync(target, text);
console.log(`${passages.length} passages, ${new Set(passages.flatMap((p) => p.sources.map((s) => s.url))).size} sources.`);
