/**
 * Asks the assistant its fixed questions (experiments/assistant/questions.json), with the language model off.
 *
 *     node scripts/evaluate-assistant.ts practice   # as often as needed
 *     node scripts/evaluate-assistant.ts final      # writes experiments/results/assistant_questions.json, once
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { load } from "./lib/load-app.ts";

const { understand, commandText } = await load<typeof import("../src/features/heart-chat/engine/understand")>("features/heart-chat/engine/understand.ts");
const { makeSearch } = await load<typeof import("../src/features/heart-chat/engine/search")>("features/heart-chat/engine/search.ts");
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const part = process.argv[2] === "final" ? "final" : "practice";
const result = new URL("../experiments/results/assistant_questions.json", import.meta.url);
if (part === "final" && existsSync(result)) throw new Error("The final questions have already been scored once.");

const search = makeSearch(read("../src/content/assistant-passages.json"));
const structures = read("../src/content/anatomy/heart-anatomy-v3.json").structures;
const rows = (read("../experiments/assistant/questions.json")[part] as { ask: string; kind: string; want: string[] }[]).map(({ ask, kind, want }) => {
  const u = understand(ask, structures);
  const hits = u.kind === "question" ? search(ask) : [];
  const gotKind = u.kind === "question" ? (hits.length ? "answer" : "none") : u.kind;
  const got = u.kind === "action" ? commandText(u.command) : (hits[0]?.passage.id ?? "");
  return { ask, kind, want, gotKind, got, right: gotKind === kind && (!want.length || want.some((w) => got.startsWith(w))) };
});
const score = Object.fromEntries([...new Set(rows.map((r) => r.kind))].map((k) => [k, `${rows.filter((r) => r.kind === k && r.right).length}/${rows.filter((r) => r.kind === k).length}`]));
console.log(part, `${rows.filter((r) => r.right).length}/${rows.length}`, score);
for (const r of rows) if (!r.right) console.log(`  "${r.ask}" wanted ${r.kind} ${r.want.join(" | ")}, got ${r.gotKind} ${r.got}`);
if (part === "final") writeFileSync(result, `${JSON.stringify({ part, language_model: "off", right: rows.filter((r) => r.right).length, questions: rows.length, by_kind: score, rows }, null, 2)}\n`);
