/**
 * Which interactive drawing stands beside a step, written "drawing:kind". An empty text keeps the 3D heart: the step is
 * about where something lies on it. Everything a drawing says must agree with the lesson it stands in.
 */
import { BY_ID } from "../../../app/explorer/unified/content";
import type { Step } from "../engine/teach";

/** One entry for each step of each lesson in content/lessons.json. */
export const PLAN: Record<string, string[]> = {
  "heart-attack": ["muscle:fed", "artery:plaque", "artery:clot", "muscle:blocked", "artery:balloon"],
  "heart-attack-signs": ["body:pain", "muscle:blocked", "body:pain", "quiz:tired", "quiz:call"],
  "heart-attack-treatment": ["muscle:troponin", "artery:clot", "artery:balloon", "quiz:again"],
  cad: ["muscle:fed", "artery:plaque", "muscle:blocked", "trace:uneven", "artery:bypass"],
  plaque: ["artery:plaque", "artery:plaque", "artery:plaque", "artery:clot", "sort:habits"],
  angina: ["muscle:blocked", "artery:plaque", "body:pain", "sort:attack"],
  "chest-pain": ["sort:chest", "artery:plaque", "sort:chest", "body:pain"],
  "heart-failure": ["pump:weak", "muscle:blocked", "body:swell", "rooms:weak", "quiz:failure"],
  arrhythmia: ["spark:sa", "trace:uneven", "trace:fast", "trace:uneven", "trace:pace"],
  afib: ["trace:uneven", "rooms:left-atrium", "artery:clot", "trace:uneven", "sort:thinner"],
  "cardiac-arrest": ["trace:chaos", "trace:chaos", "sort:arrest", "trace:shock"],
  stroke: ["body:organs", "sort:strokes", "pressure:high", "body:stroke"],
  "valve-disease": ["valve:healthy", "valve:leaky", "valve:stiff", "pump:beat", "valve:healthy"],
  cardiomyopathy: ["pump:thick", "pump:weak", "muscle:blocked", "trace:uneven", "quiz:doctor"],
  "born-with": ["rooms:hole", "rooms:hole", "rooms:hole", "quiz:born", "rooms:hole"],
  endocarditis: ["valve:healthy", "quiz:teeth", "artery:clot", "valve:leaky", "quiz:teeth"],
  pericarditis: ["pump:sac", "pump:sac", "pump:sac", "trace:fast"],
  aneurysm: ["rooms:aorta", "artery:bulge", "quiz:aneurysm", "artery:bulge", "artery:bulge"],
  clots: ["artery:clot", "body:clot", "body:clot", "body:clot", "sort:thinner"],
  "what-heart-does": ["body:organs", "pump:beat", "rooms:right-atrium", "body:organs"],
  "blood-flow": ["rooms:right-atrium", "rooms:right-ventricle", "rooms:left-atrium", "rooms:left-ventricle", "valve:healthy"],
  heartbeat: ["spark:sa", "spark:atria", "spark:av", "spark:ventricles", "spark:rest"],
  "heart-sounds": ["valve:lub", "valve:lub", "valve:dub", "valve:leaky"],
  chambers: ["rooms:right-atrium", "rooms:right-ventricle", "rooms:left-ventricle", ""],
  valves: ["valve:healthy", "", "", "valve:leaky"],
  coronary: ["muscle:fed", "", "", "muscle:blocked"],
  pulse: ["rate:pulse", "rate:pulse", "body:wrist", "rate:effort"],
  "exercise-heart": ["rate:effort", "pump:beat", "rate:effort", "week:active", "quiz:slow"],
  "blood-pressure": ["pressure:normal", "pressure:top", "pressure:bottom", "pressure:normal", "body:cuff"],
  "high-bp": ["pressure:high", "quiz:silent", "pressure:high", "sort:habits", "quiz:doctor"],
  "low-bp": ["pressure:low", "pressure:low", "quiz:up", "pressure:low"],
  cholesterol: ["quiz:need", "artery:ldl", "body:liver", "artery:clot", "sort:food"],
  ecg: ["spark:sa", "body:sensors", "trace:steady", "quiz:ecg", "quiz:snapshot"],
  echo: ["body:echo", "body:echo", "pump:beat", "valve:leaky"],
  "stress-test": ["rate:effort", "rate:effort", "muscle:blocked", "quiz:normal", "rate:effort"],
  angiogram: ["artery:plaque", "body:tube", "artery:dye", "artery:dye"],
  "blood-tests": ["muscle:troponin", "muscle:troponin", "pump:stretch", "artery:ldl"],
  angioplasty: ["artery:plaque", "body:tube", "artery:balloon", "artery:stent", "quiz:cured"],
  bypass: ["muscle:blocked", "artery:bypass", "artery:bypass", "pump:beat", "quiz:cured"],
  pacemaker: ["trace:slow", "trace:pace", "trace:shock", "trace:pace"],
  medicines: ["sort:thinner", "body:liver", "pressure:high", "quiz:doctor"],
  cpr: ["body:cpr", "rate:cpr", "rate:cpr", "trace:shock", "quiz:course"],
  transplant: ["pump:weak", "quiz:donor", "pump:beat", "artery:bypass", "quiz:risks"],
  rehab: ["quiz:rehab", "quiz:rehab", "week:active", "quiz:rehab"],
  prevention: ["artery:plaque", "pressure:high", "week:active", "artery:smoke", "week:sleep"],
  "risk-factors": ["sort:change", "artery:ldl", "sort:habits", "sort:change"],
  smoking: ["artery:smoke", "rate:effort", "artery:clot", "quiz:vape", "artery:smoke"],
  diet: ["artery:ldl", "sort:food", "sort:food", "pressure:high"],
  diabetes: ["artery:sugar", "artery:sugar", "artery:plaque", "sort:habits"],
  "stress-sleep": ["pressure:high", "sort:habits", "week:sleep", "quiz:apnea", "week:sleep"],
  women: ["quiz:women", "artery:plaque", "", "quiz:women", "body:pain"],
  // The rest of the body: basic medical science, from MedlinePlus.
  blood: ["body:blood", "body:blood", "sort:cells", "sort:cells", "quiz:marrow"],
  "blood-types": ["quiz:types", "quiz:rh", "quiz:types", "quiz:screen"],
  anemia: ["body:blood", "quiz:iron", "quiz:iron", "body:anemia", "quiz:kind"],
  bleeding: ["sort:bleeds", "quiz:clotting", "quiz:clotting", "sort:bleeds", "quiz:bleed"],
  lungs: ["body:lungs", "body:lungs", "quiz:sacs", "body:blood", "quiz:breaths"],
  asthma: ["body:asthma", "body:asthma", "sort:triggers", "quiz:attack", "sort:triggers"],
  pneumonia: ["body:pneumonia", "quiz:pneumonia", "body:pneumonia", "sort:pneumonia", "quiz:mistake"],
  copd: ["body:copd", "quiz:sacs", "sort:lungs", "body:copd", "sort:lungs"],
  brain: ["body:nerves", "body:nerves", "quiz:senses", "quiz:auto", "body:nerves"],
  memory: ["sort:memory", "sort:memory", "quiz:aging", "quiz:aging", "quiz:forget"],
  headache: ["quiz:tension", "body:tension", "sort:headache", "quiz:migraine", "sort:headhelp"],
  concussion: ["body:concussion", "body:concussion", "sort:concussion", "quiz:rest", "quiz:rest"],
  seizures: ["body:nerves", "quiz:shake", "quiz:five", "quiz:shake", "quiz:control"],
  kidneys: ["body:kidneys", "sort:kidneys", "body:kidneys", "sort:kidneys"],
  "kidney-disease": ["body:kidneys", "sort:kidneycare", "quiz:kidneytest", "quiz:kidneytest", "sort:kidneycare"],
  "kidney-stones": ["body:stone", "quiz:stone", "body:stone", "sort:stone", "quiz:stone"],
  "blood-sugar": ["body:sugar", "body:sugar", "quiz:insulin", "quiz:insulin"],
  "what-is-diabetes": ["body:sugar", "sort:types", "sort:types", "body:diabetes", "quiz:quiet"],
  "prevent-diabetes": ["quiz:prevent", "quiz:quiet", "week:active", "sort:food", "quiz:prevent"],
  "low-sugar": ["body:lowsugar", "body:lowsugar", "sort:lowsugar", "sort:lowsugar", "quiz:lowsugar"],
  fever: ["body:fever", "quiz:fever", "quiz:fever", "sort:water", "sort:feverhelp"],
  "cold-flu": ["sort:coldflu", "sort:coldflu", "sort:germs", "quiz:antibiotic", "quiz:flu"],
  germs: ["quiz:goodgerm", "sort:bugs", "sort:bugs", "sort:germs", "sort:germs"],
  antibiotics: ["sort:antibiotic", "sort:antibiotic", "quiz:antibiotic", "quiz:resist", "quiz:resist"],
  immune: ["body:immune", "body:immune", "sort:cells", "quiz:remember"],
  vaccines: ["quiz:vaccine", "quiz:vaccine", "quiz:remember", "quiz:tested", "quiz:herd"],
  dehydration: ["sort:water", "sort:water", "body:dry", "sort:water", "sort:feverhelp"],
};

/** The drawing for one part of the heart; an empty text where the 3D heart shows it best. */
export function drawingOfPart(id: string): string {
  const part = BY_ID.get(id);
  if (!part) return "";
  if (part.category === "conduction") return /sa-node|sinoatrial/.test(id) ? "spark:sa" : /av-node|atrioventricular-node/.test(id) ? "spark:av" : /internodal|bachmann/.test(id) ? "spark:atria" : "spark:ventricles";
  if (part.category === "coronary-artery") return "muscle:fed";
  if (/leaflet|cusp/.test(id)) return "valve:healthy";
  if (/pericardium/.test(id)) return "pump:sac";
  if (/^(left|right)-(atrium|ventricle)$/.test(id)) return `rooms:${id}`;
  if (/aorta|aortic-arch/.test(id)) return "rooms:aorta";
  if (/vena-cava/.test(id)) return "rooms:body";
  if (/pulmonary-(trunk|artery)/.test(id)) return "rooms:lungs";
  if (/pulmonary-vein/.test(id)) return "rooms:left-atrium";
  return "";
}

/** For answers that are in no lesson: the first subject a sentence names. Narrow subjects stand before wide ones. */
const SUBJECTS: [RegExp, string][] = [
  [/\b(asthma|wheez\w+)\b/, "body:asthma"],
  [/\bpneumonia\b/, "body:pneumonia"],
  [/\bkidney stones?\b/, "body:stone"],
  [/\b(kidneys?|nephrons?|urine|dialysis)\b/, "body:kidneys"],
  [/\banemia\b/, "body:anemia"],
  [/\b(migraines?|headaches?)\b/, "body:tension"],
  [/\b(brain|nerves?|spinal cord|seizures?|epilepsy|dementia)\b(?!.*\bstroke)/, "body:nerves"],
  [/\b(fevers?|dehydration)\b/, "body:fever"],
  [/\b(vaccin\w+|immune system|antibod\w+)\b/, "body:immune"],
  [/\b(bacteria|virus(es)?|germs?)\b/, "sort:germs"],
  [/\bstrokes?\b/, "body:stroke"],
  [/\baneurysms?\b/, "artery:bulge"],
  [/\b(cpr|chest compressions?)\b/, "rate:cpr"],
  [/\b(cardiac arrest|defibrillat\w+|aeds?|icds?)\b/, "trace:shock"],
  [/\bpacemakers?\b/, "trace:pace"],
  [/\b(atrial fibrillation|afib|irregular\w*)\b/, "trace:uneven"],
  [/\btachycardia\b/, "trace:fast"],
  [/\bbradycardia\b/, "trace:slow"],
  [/\b(ecgs?|ekgs?|electrocardiograms?|arrhythmias?|palpitations?|heart rhythms?)\b/, "trace:steady"],
  [/\bstents?\b/, "artery:stent"],
  [/\b(angioplasty|balloons?)\b/, "artery:balloon"],
  [/\bbypass\b/, "artery:bypass"],
  [/\bangiogra\w+\b/, "artery:dye"],
  [/\b(blood pressure|hypertension|systolic|diastolic)\b/, "pressure:normal"],
  [/\bhypotension\b/, "pressure:low"],
  [/\btroponin\b/, "muscle:troponin"],
  [/\b(regurgitation|murmurs?|leaky)\b/, "valve:leaky"],
  [/\bstenosis\b/, "valve:stiff"],
  [/\bvalves?\b/, "valve:healthy"],
  [/\b(deep vein|dvt|pulmonary embolism)\b/, "body:clot"],
  [/\bheart attacks?\b/, "muscle:blocked"],
  [/\b(blood clots?|clots?)\b/, "artery:clot"],
  [/\b(plaque|atherosclerosis|narrow\w*|angina|coronary)\b/, "artery:plaque"],
  [/\b(ldl|cholesterol)\b/, "artery:ldl"],
  [/\b(smok\w+|tobacco|nicotine)\b/, "artery:smoke"],
  [/\b(diabetes|blood sugar|glucose)\b/, "artery:sugar"],
  [/\bheart failure\b/, "pump:weak"],
  [/\bcardiomyopathy\b/, "pump:thick"],
  [/\b(pericardi\w+|tamponade)\b/, "pump:sac"],
  [/\b(electrical|sinoatrial|sinus node|atrioventricular node)\b/, "spark:sa"],
  [/\b(pulse|heart rate|beats per minute)\b/, "rate:pulse"],
  [/\b(exercis\w+|physical activity)\b/, "rate:effort"],
  [/\b(vegetables|heart-healthy (food|eating)|diet)\b/, "sort:food"],
  [/\b(atri(um|a)|ventricles?|chambers?|blood flows?|lungs)\b/, "rooms:right-atrium"],
];
const PROJECT = /\b(website|site|app|cardiovanta|models?|trained)\b/i;
const drawingFor = (text: string) => (PROJECT.test(text) ? "" : (SUBJECTS.find(([pattern]) => pattern.test(text.toLowerCase()))?.[1] ?? ""));

/** The drawing beside step `at` of an answer; an empty text when the 3D heart, or nothing, stands there. */
export function drawingAt({ steps, lesson, question }: { steps: readonly Step[]; lesson?: string; question: string }, at: number): string {
  const step = steps[at];
  if (!step) return "";
  if (lesson && PLAN[lesson]) return PLAN[lesson][at] ?? "";
  if (step.draw !== undefined) return step.draw;
  if (PROJECT.test(question)) return "";
  return drawingFor(`${step.head}. ${step.text}`) || drawingFor(question);
}
