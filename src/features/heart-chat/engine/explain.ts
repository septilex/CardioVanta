/** Turns what he knows into steps: a lesson, a part of the heart, or a passage quoted from a page. */
import FACTS from "../../../content/facts.json";
import LESSONS from "../../../content/lessons.json";
import { BY_ID, STRUCTURES, shortName } from "../../../app/explorer/unified/content";
import { FACT_LABELS, factsOf, partsOf } from "../../../app/explorer/unified/facts";
import { makeFacts, type FactMap } from "./facts";
import { showing } from "./subject";
import { sceneFor } from "./scene";
import { makeTeacher, type Lesson, type Step } from "./teach";
import { partIn } from "./understand";
import { drawingOfPart } from "../sketch/plan";

export type { Step };
interface Source {
  title: string;
  url: string;
}
export interface Explained {
  text: string;
  steps: Step[];
  sources: Source[];
  asked?: string;
  lesson?: string;
  /** Put together from the fact map (content/facts.json). */
  facts?: true;
}
const lessons = LESSONS.lessons as Lesson[];
const titles = LESSONS.sources as Record<string, string>;
const joined = (steps: readonly Step[]) => steps.map((s) => s.text).join(" ");

export function lessonOf(id: string): Explained | null {
  const lesson = lessons.find((l) => l.id === id);
  return lesson ? { text: joined(lesson.steps), steps: lesson.steps, sources: lesson.from.map((url) => ({ title: titles[url], url })), asked: lesson.title, lesson: lesson.id } : null;
}
const teach = makeTeacher(lessons);
export const lessonFor = (question: string): Explained | null => {
  const hit = teach(question);
  return hit && lessonOf(hit.lesson.id);
};

const map = makeFacts(FACTS as unknown as FactMap, new Set(lessons.flatMap((l) => [...l.ask, joined(l.steps)]).join(" ").toLowerCase().split(/[^a-z']+/)));
/** What the fact map is asked for. A question a lesson is taught word for word stays with that lesson. */
export const factsAsked = (question: string) => (teach(question)?.fit === 1 ? null : map.read(question));
export function factsFor(question: string): Explained | null {
  const asked = factsAsked(question);
  if (!asked) return null;
  const { steps, sources } = map.answer(asked);
  // The map knows the heart only: "what can cause a fever?" must not sound as if every fever came from there.
  if ("back" in asked && asked.links[0] === "sign" && !/\b(heart|cardi\w*|valves?|arter\w+|chest)\b/i.test(question)) {
    const wider = lessonFor(question);
    if (wider) return wider;
    steps[0].text = steps[0].text.replace(/^\w(?=.*? can be a sign of:)/, (first) => `Among heart problems, ${first.toLowerCase()}`);
  }
  return { text: joined(steps), steps, sources, facts: true };
}
/** A lesson is taught for this question word for word, so it stays with that lesson. */
export const taught = (question: string) => teach(question)?.fit === 1;

/** A part of the heart from its checked facts (explorer/unified/facts.ts). Null when no fact describes it. */
export function partExplained(id: string): Explained | null {
  const facts = factsOf({ id });
  const part = BY_ID.get(id);
  if (!facts || !part) return null;
  const see = showing(id);
  const draw = drawingOfPart(id);
  const rows = facts.rows.map(([kind, value]): Step => {
    const pieces = partsOf(value);
    const other = pieces.find((p) => p.id && BY_ID.has(p.id))?.id;
    const text = pieces.map((p) => p.text).join("");
    return { head: FACT_LABELS[kind], text: `${text[0].toUpperCase()}${text.slice(1)}.`, see: other && kind !== "wall" ? showing(other) : see, draw: (other && kind !== "wall" && drawingOfPart(other)) || draw };
  });
  const steps = [{ head: shortName(part), text: facts.summary, see, draw }, ...rows, ...(facts.key ? [{ head: "Good to know", text: facts.key, see, draw }] : [])];
  return { text: joined(steps), steps, sources: facts.sources.map(({ title, url }) => ({ title, url })) };
}

const NAME_WORDS = new Set(`${STRUCTURES.map((s) => shortName(s).toLowerCase()).join(" ")} valve node lad rca circumflex septum sinoatrial mitral bicuspid tricuspid aortic pulmonary aorta artery`.split(/[^a-z]+/));
/** "What does the left ventricle do?": the part, when the question is about that part and nothing else. */
export function partAsked(question: string): string | null {
  const q = question.toLowerCase().replace(/[?!.,]+/g, "").trim();
  const name = /^(?:what|where)(?:'s| is| are| does| do)? (?:the |a |an )?(.+?)(?: do| located| found| for)?(?: in the heart)?$/.exec(q)?.[1];
  return name?.split(/[^a-z]+/).every((w) => NAME_WORDS.has(w)) ? partIn(name, STRUCTURES) : null;
}

const HEADS = ["In short", "The details", "Good to know", "One more thing"];
const STEP_LENGTH = 220;
/** The sentences of a quoted text as at most four steps, word for word. */
export function stepsOf(text: string, question: string): Step[] {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z"“0-9])/).filter(Boolean);
  const size = Math.max(1, Math.ceil(sentences.length / HEADS.length));
  const steps: string[] = [];
  for (let i = 0; i < sentences.length && steps.length < HEADS.length; ) {
    let step = sentences[i++];
    while (i < sentences.length && (step.length + sentences[i].length <= STEP_LENGTH / 2 || (step.length + sentences[i].length <= STEP_LENGTH && size > 1))) step += ` ${sentences[i++]}`;
    steps.push(step);
  }
  return seen(steps.map((step, i) => ({ head: HEADS[i], text: step })), question);
}

/** Gives each step what the heart shows: what it is about itself, or else what the question is about. */
export function seen(steps: readonly { head: string; text: string }[], question: string): Step[] {
  const place = sceneFor(question);
  // A question about this website has no place in the heart, whatever a step mentions.
  const about = /\b(website|site|app|model|cardiovanta)\b/i.test(question);
  return steps.map((s, i) => ({ head: s.head || HEADS[Math.min(i, HEADS.length - 1)], text: s.text, see: about ? "" : sceneFor(`${s.head}. ${s.text}`) || place }));
}
