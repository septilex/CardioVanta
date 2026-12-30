/**
 * Finds the lesson that answers a question, by comparing it with the questions each lesson is known to answer
 * (content/lessons.json). It runs in the browser, so it works on the public site too. When no lesson clearly fits it
 * says nothing, and the library is searched instead: a wrong lesson is worse than none.
 */
import { words } from "./search";

export interface Step {
  head: string;
  text: string;
  /** What the 3D heart shows while he says it: see engine/scene.ts. */
  see: string;
  /** The interactive drawing beside it (sketch/plan.ts), when it is already known here; empty for the 3D heart. */
  draw?: string;
}
export interface Lesson {
  id: string;
  title: string;
  /** Links of the pages it is written from. */
  from: string[];
  ask: string[];
  steps: Step[];
}

/** One spelling for everyday words that mean the same in a question here. */
const SAME: Record<string, string> = {
  symptom: "sign", warn: "sign", recogniz: "sign", recognis: "sign", tell: "sign", bp: "pressure", hypertension: "pressure", hypotension: "low", fib: "afib", irregular: "uneven", rhythm: "uneven", regular: "uneven", arrhythmia: "uneven", arrhythmia_: "uneven",
  cure: "treat", treatment: "treat", therapy: "treat", fix: "treat", repair: "treat", treated: "treat", avoid: "prevent", protect: "prevent", reduc: "lower", decreas: "lower", bring: "lower", clogg: "block", clog: "block", narrow: "block", blockage: "block", blocked: "block", stuck: "block",
  weak: "failure", fail: "failure", rate: "pulse", bpm: "pulse", food: "diet", eat: "diet", echocardiogram: "echo", echocardiography: "echo", ultrasound: "echo", cigarett: "smok", cigarette: "smok", tobacco: "smok", nicotin: "smok", vap: "smok", babi: "birth", baby: "birth", born: "birth", congenital: "birth", chd: "birth",
  women: "woman", female: "woman", quick: "fast", rac: "fast", rapid: "fast", runn: "exercis", run: "exercis", walk: "exercis", climb: "exercis", workout: "exercis", diabetic: "diabet", bulg: "aneurysm", tension: "stress", tightnes: "pain", hurt: "pain", hurts: "pain", ache: "pain", thinner: "thin", swollen: "swell", swell: "swell", atria: "atrium",
};
/** Said around a question, not what it is about. */
const FILLER = new Set("someone someon somebody people peopl person simple simpl word words like liking give giv way ways thing really exactly exact happen happens know go goes going gett getting make making come much many teacher said say five im kid please want wat whats".split(" "));
/** A question about these words is about one lesson, whatever else it says. */
const topicWords = (text: string) => {
  const out = words(text).filter((w) => !FILLER.has(w)).map((w) => SAME[w] ?? w);
  return [...new Set(out)];
};

/** One letter wrong, missing, extra or swapped. */
export function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** How well a lesson must fit before it is used, and how far ahead of the next one. */
export const FITS = 0.5;
const AHEAD = 0.03;
/** How much a lesson's own words count, beside the closest question it is known to answer. */
const OWN_WORDS = 0.5;

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function makeTeacher(lessons: readonly Lesson[]) {
  const known = lessons.map((lesson) => {
    const asks = [...lesson.ask, lesson.title].map(topicWords);
    const said = new Map<string, number>();
    const add = (list: readonly string[], n: number) => list.forEach((w) => said.set(w, (said.get(w) ?? 0) + n));
    asks.forEach((a) => add(a, 1));
    lesson.steps.forEach((s) => add(topicWords(`${s.head} ${s.text}`), 0.5));
    return { lesson, asks, said };
  });
  const used = new Map<string, number>(); // in how many lessons a word is used
  for (const k of known) for (const w of k.said.keys()) used.set(w, (used.get(w) ?? 0) + 1);
  const weight = (w: string) => Math.log(1 + known.length / (used.get(w) ?? 0.5));
  const spelled = (w: string) => (used.has(w) || w.length < 5 ? w : ([...used.keys()].find((v) => v.length > 4 && near(w, v)) ?? w));
  const sum = (list: readonly string[]) => list.reduce((n, w) => n + weight(w), 0);

  const taught = new Map(lessons.flatMap((l) => l.ask.map((a): [string, Lesson] => [plain(a), l])));

  return (question: string): { lesson: Lesson; fit: number } | null => {
    const same = taught.get(plain(question));
    if (same) return { lesson: same, fit: 1 };
    const asked = [...new Set(topicWords(question).map(spelled))];
    const total = sum(asked);
    if (!total) return null;
    const ranked = known
      .map(({ lesson, asks, said }) => {
        const alike = Math.max(...asks.map((ask) => sum(asked.filter((w) => ask.includes(w))) / (total + 0.5 * sum(ask.filter((w) => !asked.includes(w))))));
        // A word said often in this lesson counts nearly in full, one said once much less.
        const own = asked.reduce((n, w) => n + weight(w) * (1 - 1 / (1 + (said.get(w) ?? 0))), 0) / total;
        return { lesson, fit: (1 - OWN_WORDS) * alike + OWN_WORDS * own };
      })
      .sort((a, b) => b.fit - a.fit);
    return ranked[0].fit >= FITS && ranked[0].fit - ranked[1].fit >= AHEAD ? ranked[0] : null;
  };
}
