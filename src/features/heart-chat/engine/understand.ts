/**
 * What a typed sentence asks for, by fixed rules: first an emergency or a question about the person's own health, then
 * something to do, and otherwise a question to look up. No rule guesses: a sentence no rule fits goes to the search.
 */
import { SAMPLES, type SampleId } from "../../../content/ecg";
import { CASES } from "../../../content/cases";
import type { HeartWall } from "../../../lib/explorer/lvWalls";
import { CATEGORICAL_LABELS, FEATURE_ORDER, type FeatureId } from "../../../types/generated-features";

export type Command =
  | { do: "wall"; wall: HeartWall }
  | { do: "part"; id: string }
  | { do: "beat" | "flow"; on: boolean }
  | { do: "set"; field: FeatureId; value: number }
  | { do: "ecg"; sample: SampleId | null }
  | { do: "case"; id: string }
  | { do: "run"; stage: "before" | "after" }
  | { do: "reset" };
export type Understood = { kind: "emergency" } | { kind: "personal" } | { kind: "action"; command: Command } | { kind: "question" };

export interface Named {
  id: string;
  name: string;
}

const EMERGENCY = [
  /\b(can'?t|cannot|can not|not|isn'?t|stopped|trouble|struggling to) breath/,
  /\b(collapsed|unconscious|passed out|unresponsive|fainted)\b/,
  /\b(having|have|had|has|get|getting)\b.*\b(a )?(heart attack|stroke|cardiac arrest)\b.*\b(now|right now)\b/,
  /\b(i'?m|i am|he'?s|he is|she'?s|she is|is|think) having a (heart attack|stroke|cardiac arrest)\b/,
  /\b(i|i'?m|i've|my|he|she|his|her)\b.*\b(chest|heart|left arm)\b.*\b(pain|hurts?|hurting|aches?|aching|tight|tightness|crushing)\b/,
  /\b(suicid|kill myself|end my life)/,
  // The rest of the body. "What is choking?" is a question; "my son is choking" is not.
  /\b(i'?m|he'?s|she'?s|they'?re|(i|he|she|they|who|baby|child|kid|son|daughter|mother|father|mum|mom|dad|wife|husband|friend|brother|sister|grandmother|grandfather|someone|somebody) (is|am|are|was)) (\w+ )?(choking|having (a )?(seizures?|fits?|convulsions?)|not waking( up)?|bleeding (badly|heavily|a lot)|turning blue)\b/,
  /\b(won'?t|will not|can'?t|cannot|doesn'?t|does not) (wake up|stop bleeding)\b(?!.*\bwhy do)/,
  /\b(my|the|his|her) (\w+ )?bleeding (won'?t|will not|doesn'?t|does not) stop\b/,
  /\b(i|he|she|they|my \w+)( have| has|'ve|'s)? (just )?(overdosed|took too many|taken too many|swallowed (some )?(poison|bleach|a battery|pills))\b/,
  /\b(i'?m|i am|he'?s|he is|she'?s|she is|my \w+ is) (coughing|vomiting|throwing) up blood\b/,
];
const ME = /\b(i|i'?m|i've|me|my|mine|myself|my \w+'?s)\b/;
const PERSONAL = [
  /\b(do|have|could|might|will|would|am|if) i\b.*\b(disease|attack|failure|cad|angina|stroke|clots?|aneurysm|a\.?fib|fibrillation|arrhythmia|cardiomyopathy|endocarditis|pericarditis|hypertension|blocked|blockage|sick|ill|die|risk|diabetes|prediabetes|asthma|pneumonia|copd|anemia|anaemia|cancer|tumou?r|infection|epilepsy|dementia|concussion|migraine|kidney stones?|the flu|covid|fever|dehydrated)\b/,
  // "My child has a fever": about one person, who needs to be seen.
  /\bmy (\w+ )?(child|baby|son|daughter|kid|mother|father|mum|mom|dad|wife|husband|friend|brother|sister|grandmother|grandfather|grandma|grandpa)\b.*\b(has|have|had|got|gets|is|might)\b.*\b(fever|temperature|seizures?|rash|headaches?|cough|infection|asthma|diabetes|anemia|pneumonia|concussion|stones?|dehydrated|confused|sugar)\b/,
  /\bmy (blood )?(sugar|glucose|temperature|hemoglobin|creatinine|platelets?|iron|blood count)\b.*\d/,
  /\b(medicines?|medications?|tablets?|pills?|drugs?|dose|aspirin|statins?|beta.?blockers?|blood thinners?|treatments?|surgery|diet)\b/,
  /\b(dangerous|safe|normal|bad|serious|worry|worried|worrying|healthy|too high|too low|okay|ok|fine)\b/,
  /\b(diagnose|prescribe|treat|cure)\b/,
];

/** How much of a medicine: never answered, whoever it is for. */
const DOSE = /\bhow (much|many)\b.*\b(insulin|paracetamol|acetaminophen|tylenol|ibuprofen|aspirin|metformin|antibiotics?|statins?|medicines?|medications?|tablets?|pills?|mg)\b|\b(dose|dosage|units) (of|for)\b/;

const WALLS: [RegExp, HeartWall][] = [
  [/\b(inferior|lower|bottom)( heart)? wall\b/, "inferior"],
  [/\b(lateral|side)( heart)? wall\b/, "lateral"],
  [/\b(front|anterior|septal|front.?septal)( heart)? wall\b/, "front_septal"],
];
/** Everyday names, next to the full names of the 3D heart. */
const PARTS: [string, string][] = [
  ["lad", "left-anterior-descending-artery"],
  ["anterior descending artery", "left-anterior-descending-artery"],
  ["rca", "right-coronary-artery"],
  ["left coronary artery", "left-main-coronary-artery"],
  ["circumflex", "circumflex-artery"],
  ["aorta", "ascending-aorta"],
  ["pulmonary artery", "pulmonary-trunk"],
  ["septum", "interventricular-septum"],
  ["mitral valve", "mitral-anterior-leaflet"],
  ["bicuspid valve", "mitral-anterior-leaflet"],
  ["tricuspid valve", "tricuspid-anterior-leaflet"],
  ["aortic valve", "aortic-cusp-a"],
  ["pulmonary valve", "pulmonary-cusp-a"],
  ["sinoatrial node", "sa-node"],
  ["sa node", "sa-node"],
  ["pacemaker", "sa-node"],
];
const FIELDS: [RegExp, FeatureId][] = [
  [/\b(st slope|slope)\b/, "slope"],
  [/\b(st depression|st drop|oldpeak)\b/, "oldpeak"],
  [/\b(max(imum)?|peak|highest) heart ?rate\b|\bheart ?rate\b/, "thalach"],
  [/\b(exercise|exertion)\b.*\bangina\b|\bangina\b.*\b(exercise|exertion)\b/, "exang"],
  [/\bblood pressure\b|\bbp\b/, "trestbps"],
  [/\bcholesterol\b/, "chol"],
  [/\b(blood |fasting )?sugar\b|\bglucose\b/, "fbs"],
  [/\bthallium\b|\bdefect\b/, "thal"],
  [/\bvessels?\b|\bfluoroscopy\b/, "ca"],
  [/\bchest pain\b/, "cp"],
  [/\bresting ecg\b/, "restecg"],
  [/\b(age|years? old)\b/, "age"],
  [/\b(sex|gender|wom[ae]n|m[ae]n|male|female)\b/, "sex"],
];
const EXTRA_VALUES: Partial<Record<FeatureId, [RegExp, number][]>> = {
  sex: [[/\b(wom[ae]n|female)\b/, 0], [/\b(m[ae]n|male)\b/, 1]],
  exang: [[/\b(no|without|didn'?t|not|stopped)\b/, 0], [/\b(yes|had|have|with|was|were|came)\b/, 1]],
  fbs: [[/\b(no|not|normal|low|lower|under|below)\b/, 0], [/\b(yes|high|higher|raised|over|above)\b/, 1]],
};
const CODED = new Set<FeatureId>(Object.keys(CATEGORICAL_LABELS) as FeatureId[]);
const ECGS: [RegExp, SampleId][] = [
  [/\b(disconnected|loose|electrode|wire|bad)\b/, "loose-lead"],
  [/\bfalse alarm\b/, "false-alarm"],
  [/\bmiss(es|ed)?\b/, "missed"],
  [/\btwo walls?\b|\blateral\b/, "two-walls"],
  [/\binferior\b/, "inferior"],
  [/\b(front|anterior|septum)\b/, "front"],
  [/\bnormal\b/, "normal"],
];

function valueOf(field: FeatureId, q: string): number | null {
  for (const [pattern, value] of EXTRA_VALUES[field] ?? []) if (pattern.test(q)) return value;
  if (CODED.has(field) && field !== "ca") {
    // The contract's own labels: the one whose first word is in the sentence.
    const labels = Object.entries(CATEGORICAL_LABELS[field as keyof typeof CATEGORICAL_LABELS]);
    const hit = labels.find(([, label]) => q.includes(label.toLowerCase())) ?? labels.find(([, label]) => new RegExp(`\\b${label.toLowerCase().split(/[\s-]/)[0].replace(/[^a-z]/g, "")}\\b`).test(q));
    return hit ? Number(hit[0]) : null;
  }
  const number = /-?\d+(\.\d+)?/.exec(q);
  return number ? Number(number[0]) : null;
}

/** The structure a lower-case sentence names, longest name first. */
export function partIn(q: string, structures: readonly Named[]): string | null {
  const names: [string, string][] = [...PARTS, ...structures.map((s): [string, string] => [s.name.toLowerCase().replace(/\s*\(.*\)$/, ""), s.id])];
  const found = names.filter(([name]) => new RegExp(`\\b${name.replace(/[^a-z0-9 -]/g, "")}\\b`).test(q)).sort((a, b) => b[0].length - a[0].length);
  return found[0]?.[1] ?? null;
}

function commandIn(q: string, structures: readonly Named[]): Command | null {
  const show = /^(show|light|highlight|point|take me|where'?s|where is|where are|find|go to|zoom in|look at|display|open|see)\b/.test(q);
  const start = /^(play|start|make|let|begin|run|turn on|switch on|turn the .* on|show|resume)\b/.test(q) || /^(turn|switch)\b.*\bon\b/.test(q);
  const stop = /^(stop|pause|freeze|hide|halt|end|turn off|switch off)\b/.test(q) || /^(turn|switch)\b.*\boff\b/.test(q);

  if (/^(reset|zoom (back )?out|go back|back to)\b/.test(q) || (show && /\bwhole heart\b/.test(q))) return { do: "reset" };
  // "Open the heart" means the 3D one: opened, with the blood moving through it.
  if (/^(open|open up|cut open|look inside|go inside|show me inside)( up)?( the| this| your| a)?( 3d)? heart$/.test(q)) return { do: "flow", on: true };
  if (/\bblood ?flow\b|\bthe flow\b/.test(q) && (start || stop)) return { do: "flow", on: !stop };
  if (/\b(heart ?beat|beat|beating|heart)\b/.test(q) && stop) return { do: "beat", on: false };
  if (/\b(heart ?beat|beat|beating)\b/.test(q) && start) return { do: "beat", on: true };

  if (/^(what if|what happens? if|what would happen if|suppose|imagine|change|set|make|if|try|raise|lower|increase|decrease)\b/.test(q)) {
    const field = FIELDS.find(([pattern]) => pattern.test(q))?.[1];
    // No measurement has a number in its own name, so the first number is the value.
    const value = field && valueOf(field, q);
    if (field && value !== null && value !== undefined) return { do: "set", field, value };
  }
  if (/\b(ecg|electrocardiogram|ekg)\b/.test(q) && /^(open|load|show|read|try|run|use|give)\b/.test(q)) return { do: "ecg", sample: ECGS.find(([pattern]) => pattern.test(q))?.[1] ?? null };
  if (/\bcase\b/.test(q) && /^(open|load|show|try|use|switch)\b/.test(q)) {
    const hit = CASES.find((c) => q.includes(c.title.toLowerCase()));
    if (hit) return { do: "case", id: hit.id };
  }
  if (/^(run|calculate|compute|work out|get|give|make|update|estimate|do)\b.*\b(estimate|risk|prediction|probability|percentage)\b/.test(q)) return { do: "run", stage: /\bafter\b|\bwith (the )?scans?\b|\b13\b/.test(q) ? "after" : "before" };
  if (show) {
    const wall = WALLS.find(([pattern]) => pattern.test(q))?.[1];
    if (wall) return { do: "wall", wall };
    const id = partIn(q, structures);
    if (id) return { do: "part", id };
  }
  return null;
}

/** "Do I have it?", "should I take that?": about the person's own health once "it" is known. */
export const personalFollowUp = (sentence: string) => {
  const q = sentence.toLowerCase().replace(/[’‘]/g, "'");
  return ME.test(q) && /\b(have|has|got|get|need|treat|stop|take|cure|avoid|survive)\b.*\b(it|that|this|them|one|those|these)\b/.test(q) && !/\b(tell|explain|show|help)\b/.test(q);
};

export function understand(sentence: string, structures: readonly Named[]): Understood {
  const q = sentence
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[?!,;:]+|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^((please|hey|hi|hello|ok|okay|now|can you|could you|would you|will you|i want to|i want you to|i'd like to|let me|just)\s+)+/, "");
  const whole = sentence.toLowerCase().replace(/[’‘]/g, "'");
  if (EMERGENCY.some((p) => p.test(whole))) return { kind: "emergency" };
  if (DOSE.test(whole) || (ME.test(whole) && PERSONAL.some((p) => p.test(whole)))) return { kind: "personal" };
  const command = commandIn(q, structures);
  return command ? { kind: "action", command } : { kind: "question" };
}

/** A command as one short line: what the fixed question list compares. */
export function commandText(c: Command): string {
  switch (c.do) {
    case "wall":
      return `wall ${c.wall}`;
    case "part":
      return `part ${c.id}`;
    case "beat":
    case "flow":
      return `${c.do} ${c.on ? "on" : "off"}`;
    case "set":
      return `set ${c.field} ${c.value}`;
    case "ecg":
      return `ecg ${c.sample ?? "any"}`;
    case "case":
      return `case ${c.id}`;
    case "run":
      return `run ${c.stage}`;
    case "reset":
      return "reset";
  }
}
export const KNOWN_FIELDS = FEATURE_ORDER.filter((id) => FIELDS.some(([, field]) => field === id));
export const SAMPLE_TITLE = (id: SampleId) => SAMPLES.find((s) => s.id === id)!.title;
