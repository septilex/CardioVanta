/**
 * Whether a question reaches the lesson that answers it.
 *
 *     node scripts/evaluate-lessons.ts            # taught questions, each one left out of what is known while it is asked
 *     node scripts/evaluate-lessons.ts --final    # the questions kept aside (experiments/lesson_questions.json): once only
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { load } from "./lib/load-app.ts";
const { makeTeacher } = await load<typeof import("../src/features/heart-chat/engine/teach")>("features/heart-chat/engine/teach.ts");

const root = new URL("../", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const { lessons } = read("src/content/lessons.json");
type Row = { ask: string; want: string | null; got: string | null; fit: number };
const rows: Row[] = [];
const RESULT = new URL("experiments/results/lesson_questions_public.json", root);
if (process.argv.includes("--final")) {
  if (existsSync(RESULT)) throw new Error("Already scored once. The kept-aside questions are not used again.");
  const teach = makeTeacher(lessons);
  for (const { ask, lesson } of read("experiments/lesson_questions.json")) {
    const hit = teach(ask);
    rows.push({ ask, want: lesson, got: hit?.lesson.id ?? null, fit: Number((hit?.fit ?? 0).toFixed(3)) });
  }
} else {
  for (const lesson of lessons)
    for (const ask of lesson.ask) {
      const hit = makeTeacher(lessons.map((l: typeof lesson) => (l === lesson ? { ...l, ask: l.ask.filter((a: string) => a !== ask) } : l)))(ask);
      rows.push({ ask, want: lesson.id, got: hit?.lesson.id ?? null, fit: Number((hit?.fit ?? 0).toFixed(3)) });
    }
}
const fits = rows.filter((r) => r.want);
const none = rows.filter((r) => !r.want);
const summary = {
  questions: rows.length,
  has_a_lesson: fits.length,
  right_lesson: fits.filter((r) => r.got === r.want).length,
  no_lesson_found: fits.filter((r) => !r.got).length,
  wrong_lesson: fits.filter((r) => r.got && r.got !== r.want).length,
  has_no_lesson: none.length,
  rightly_left_to_the_library: none.filter((r) => !r.got).length,
};
if (process.argv.includes("--final")) writeFileSync(RESULT, `${JSON.stringify({ ...summary, rows }, null, 1)}\n`);
console.log(summary);
for (const r of rows) if (r.got !== r.want) console.log(`${(r.want ?? "-").padEnd(16)} ${(r.got ?? "-").padEnd(16)} ${r.fit}  ${r.ask}`);
