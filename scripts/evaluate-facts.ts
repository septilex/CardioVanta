/**
 * Whether Maya's fact map answers a question from the right link, as on the public site (the library is off).
 *
 *     node scripts/evaluate-facts.ts FILE      # practice, with questions of your own in the same form
 *     node scripts/evaluate-facts.ts --final   # the questions kept aside (experiments/fact_questions.json): once only
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { load } from "./lib/load-app.ts";
const { ask, getChat, forget } = await load<typeof import("../src/features/heart-chat/store")>("features/heart-chat/store.ts");
const { factsAsked } = await load<typeof import("../src/features/heart-chat/engine/explain")>("features/heart-chat/engine/explain.ts");
const LINES = JSON.parse(readFileSync(new URL("../src/content/assistant-lines.json", import.meta.url), "utf8"));

const RESULT = new URL("../experiments/results/fact_questions.json", import.meta.url);
const final = process.argv.includes("--final");
if (final && existsSync(RESULT)) throw new Error("Already scored once. The kept-aside questions are not used again.");
const file = final ? new URL("../experiments/fact_questions.json", import.meta.url) : process.argv[2];
const questions: [string, string][] = JSON.parse(readFileSync(file, "utf8")).questions;

type Row = { question: string; want: string; by: string; from: string[]; right: boolean; text: string };
const rows: Row[] = [];
for (const [question, want] of questions) {
  forget();
  await ask(question);
  const reply = getChat().messages.at(-1)!;
  const asked = reply.facts ? factsAsked(question) : null;
  const heads = reply.steps?.map((s) => s.head) ?? [];
  const from: string[] = [];
  if (asked && "item" in asked) from.push(`${asked.thing}|${asked.link}`);
  else if (asked) {
    from.push(...asked.links.map((link) => `${asked.back ? "?" : ""}${asked.thing}|${link}`));
    if (heads.includes("What raises the chance")) from.push(`${asked.thing}|risk`);
    if (heads.some((h) => h.includes("play a part") || h.includes("plays a part"))) from.push(`?${asked.thing}|cause`, `?${asked.thing}|risk`);
  }
  const by = reply.facts ? "facts" : reply.urgent || reply.text === LINES.personal ? "safety" : reply.lesson ? `lesson ${reply.lesson}` : reply.text === LINES.nothing ? "no answer" : "page";
  const right = want === "safety" ? by === "safety" : want === "none" ? by !== "facts" : from.includes(want);
  rows.push({ question, want, by, from: [...new Set(from)], right, text: reply.text });
}
const count = (list: typeof rows) => `${list.filter((r) => r.right).length}/${list.length}`;
const facts = rows.filter((r) => r.want.includes("|"));
const score = {
  right: count(rows),
  fact_questions: count(facts),
  stays_out: count(rows.filter((r) => r.want === "none")),
  safety: count(rows.filter((r) => r.want === "safety")),
  fact_questions_missed: { wrong_facts: facts.filter((r) => !r.right && r.by === "facts").length, given_a_lesson: facts.filter((r) => r.by.startsWith("lesson")).length, other: facts.filter((r) => !r.right && r.by !== "facts" && !r.by.startsWith("lesson")).length },
};
if (final) writeFileSync(RESULT, `${JSON.stringify({ about: "Maya's fact map on 60 questions, scored once, library off. The same assistant wrote the questions, the facts and the code.", ...score, rows }, null, 1)}\n`);
console.log(score);
for (const r of rows) if (!r.right) console.log(`"${r.question}" wanted ${r.want}, got ${r.by} ${r.from.join(" ")}`);
