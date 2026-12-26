/** Which words of an answer to set in bold: heart parts, health terms, measurements and what the question asked about. */

const TERMS = [
  "coronary artery disease", "oxygen-rich blood", "oxygen-poor blood", "oxygen-rich", "oxygen-poor", "heart attack", "heart muscle", "heart failure", "heart rate", "heart rhythm", "heart valves", "heart surgery", "blood pressure", "blood flow", "blood clot",
  "blood tests", "chest pain", "superior vena cava", "inferior vena cava", "superior and inferior vena cava", "right atrium", "left atrium", "right ventricle", "left ventricle", "pulmonary artery", "pulmonary veins", "pulmonary trunk", "ascending aorta",
  "coronary arteries", "coronary artery", "coronary veins", "atrial fibrillation", "electrical signals", "electrical system", "electrical pulses", "electrocardiogram", "irregular heartbeat", "emergency number", "ecg", "ekg", "ecg model", "aorta", "arteries",
  "artery", "veins", "valves", "atria", "ventricles", "tricuspid", "pulmonary", "mitral", "aortic", "lungs", "liver", "plaque", "angina", "stroke", "stent", "pacemaker", "arrhythmia", "arrhythmias", "cholesterol", "stethoscope", "diabetes", "smoking",
  "sinoatrial node", "septum", "pericardium", "doctor", "not a diagnosis", "can't diagnose",
];
const DULL = new Set("about after all and any are can cause causes could does down each explain find from give happen happens have heart help how into is it its know like make mean means more much need normal of on open or people please show shows some tell that the their them there these they this through to use very was website what when where which who why will with work works would you your".split(" "));
/** "60 to 100 beats", "72%", "2 to 3 inches" */
const MEASURE = /\b\d[\d.,]*(?:\s*(?:to|-|–)\s*\d[\d.,]*)?(?:%|\s+(?:beats(?: (?:per|a) minute)?|percent|minutes?|hours?|mm ?hg|inches|patients|sources)\b)/gi;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** For each word of `text` (split at spaces), whether it is bold. Each term is marked once, and at most `most` of them. */
export function boldWords(text: string, question = "", most = 6): boolean[] {
  const spans: [number, number][] = [];
  const free = (from: number, to: number) => spans.every(([a, b]) => to <= a || from >= b);
  const mark = (from: number, to: number) => free(from, to) && spans.push([from, to]);
  const asked = question.toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !DULL.has(w)) ?? [];
  for (const m of text.matchAll(MEASURE)) mark(m.index, m.index + m[0].length);
  // Longest first, so "right atrium" is not marked as "atrium" alone.
  for (const term of [...TERMS, ...asked].sort((a, b) => b.length - a.length)) {
    const m = new RegExp(`(?<![\\w-])${escape(term)}(?![\\w-])`, "i").exec(text);
    if (m) mark(m.index, m.index + m[0].length);
  }
  const kept = spans.sort((a, b) => a[0] - b[0]).slice(0, most);
  let at = 0;
  return text.split(" ").map((word) => {
    const from = at;
    at += word.length + 1;
    return kept.some(([a, b]) => from < b && from + word.length > a);
  });
}
