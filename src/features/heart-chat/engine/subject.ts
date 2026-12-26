/**
 * Where on the heart a sentence belongs, so the 3D heart can show it while he says it. Fixed rules, and anatomy only:
 * a part is shown because the sentence names it, never because something is wrong there. The words returned are the
 * ones engine/scene.ts reads.
 */
import { partIn, type Named } from "./understand";

/** Sentences about the project are not about a place in the heart, whatever words they share with one. */
const PROJECT = /\b(models?|website|site|app|cardiovanta|accura\w+|estimates?|percentage|predict\w*|trained|databases?|browser)\b/;
const LAD = "left-anterior-descending-artery";
const TOPICS: [RegExp, string][] = [
  [/\bblood ?flows? (back|through)\b|\bcirculat\w+|\bchambers?\b|\b(pumps?|pumping)\b/, "open flow"],
  [/\b(ecg|ekg|electrocardiogram|electric\w*|rhythms?|arrhythmias?|palpitations?|fibrillation|signals?)\b/, "spark:sa-node"],
  [/\b(heart attacks?|coronary|angina|blocked|blockages?|narrow\w*|plaque|atherosclerosis|cad|stents?|bypass|cholesterol)\b/, `p:${LAD} cor`],
  [/\b(valves?|murmurs?)\b/, "valves:mitral-anterior-leaflet"],
  [/\bblood pressure\b|\bhypertension\b/, "p:ascending-aorta flow"],
  [/\b(heart|heartbeats?|blood|pulse|cardiac)\b/, "whole"],
];
const INSIDE = /ventricle|atrium|septum|papillary|trabeculae/;

/** Null when no part of the heart fits the sentence. */
export function placeOf(sentence: string, structures: readonly Named[]): string | null {
  const q = sentence.toLowerCase().replace(/[’‘]/g, "'").replace(/[?!.,;:]+/g, " ");
  if (PROJECT.test(q)) return null;
  const part = partIn(q, structures);
  if (part) return showing(part);
  return TOPICS.find(([pattern]) => pattern.test(q))?.[1] ?? null;
}

/** The view that shows one part best. */
export function showing(part: string): string {
  if (/node|bundle|purkinje|internodal/.test(part) && !part.includes("artery")) return `spark:${part}`;
  if (/leaflet|cusp/.test(part)) return `valves:${part}`;
  return INSIDE.test(part) ? `open:${part} flow` : `p:${part}`;
}
