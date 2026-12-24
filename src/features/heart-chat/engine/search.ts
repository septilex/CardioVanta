import type { Passage } from "./passages";

/** Words that carry no topic of their own. */
const STOP = new Set(
  "a an the is are was were be been do does did can could would should will shall may might of in on at to for from by with and or but if so as it its this that these those there here i you we they he she my your our their me us them what which who whom when where why how tell explain describe please about mean means meaning have has had not no don't doesn't isn't aren't can't get got just only any some also than then s t".split(" ")
);
/** One spelling for words that mean the same here. */
const SAME: Record<string, string> = {
  color: "colour", electrocardiogram: "ecg", ekg: "ecg", infarct: "attack", infarction: "attack", sugar: "sugar", glucose: "sugar", accuracy: "accurate", percent: "percentage", probability: "percentage",
  blockage: "narrow", blocked: "narrow", narrowed: "narrow", narrowing: "narrow", stored: "store", saved: "store", keep: "store", treadmill: "exercise", scans: "scan", data: "data",
};
const stem = (word: string) => {
  const w = SAME[word] ?? word;
  if (w.length > 5 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  for (const end of ["ing", "ed", "es", "s", "e"]) if (w.length - end.length >= 4 && w.endsWith(end) && !w.endsWith("ss")) return w.slice(0, -end.length);
  return w;
};
export const words = (text: string) =>
  text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9.' ]+/g, " ").split(/\s+/).map((w) => w.replace(/^[.']+|[.']+$/g, "")).filter((w) => w && !STOP.has(w)).map(stem);

const TITLE = 3;
const ALSO = 1.5;
const K = 1.2;
const B = 0.5;
/** A question that names a passage by its whole title is most likely about it. */
const NAMED = 1.5;
/** An input that has a topic of its own is better explained there. */
const SHORT_NOTE = 0.75;
/** The best passage must cover this share of the question's weight, rare and unknown words counting most. */
export const ENOUGH = 0.6;

export interface Hit {
  passage: Passage;
  score: number;
  cover: number;
}

/** Word search (BM25) over the passages. Says nothing when no passage covers the question. */
export function makeSearch(passages: readonly Passage[]) {
  const docs = passages.map((passage) => {
    const counts = new Map<string, number>();
    const add = (text: string, weight: number) => words(text).forEach((w) => counts.set(w, (counts.get(w) ?? 0) + weight));
    add(passage.title, TITLE);
    add(passage.also ?? "", ALSO);
    add(passage.text, 1);
    return { passage, counts, title: words(passage.title), length: [...counts.values()].reduce((a, b) => a + b, 0) };
  });
  const average = docs.reduce((sum, d) => sum + d.length, 0) / docs.length;
  const weight = (word: string) => {
    const n = docs.filter((d) => d.counts.has(word)).length;
    return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
  };
  return (question: string): Hit[] => {
    const asked = [...new Set(words(question))].map((word) => ({ word, idf: weight(word) }));
    const total = asked.reduce((sum, a) => sum + a.idf, 0);
    if (!total) return [];
    return docs
      .map(({ passage, counts, title, length }) => {
        let score = 0;
        let covered = 0;
        for (const { word, idf } of asked) {
          const tf = counts.get(word);
          if (!tf) continue;
          covered += idf;
          score += (idf * tf * (K + 1)) / (tf + K * (1 - B + (B * length) / average));
        }
        if (title.length && title.every((w) => asked.some((a) => a.word === w))) score *= NAMED;
        if (passage.id.startsWith("input:") && passage.href?.startsWith("/knowledge/")) score *= SHORT_NOTE;
        return { passage, score, cover: covered / total };
      })
      .filter((hit) => hit.cover >= ENOUGH)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  };
}
