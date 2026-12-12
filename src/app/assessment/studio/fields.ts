/**
 * Assessment Studio: stage grouping and plain-language guidance for the 13 model inputs.
 *
 * Names, codes, units and development ranges come from the generated clinical contract
 * (contracts/feature_schema.v2.json → src/types/generated-features.ts). This file adds only presentation: which
 * stage a field belongs to, a short explanation, and which kind of test produces the value. It adds no clinical
 * cut-offs and no default values.
 */
import type { PredictRequest } from "../../../types";
import { DEVELOPMENT_RANGES, FEATURE_METADATA, FEATURE_ORDER } from "../../../types/generated-features";

export type FieldId = keyof PredictRequest;

/** Form values while the person is answering: one number per input, NaN while it is still empty. */
export type FormValues = Record<FieldId, number>;

/** The form starts with every measurement empty: nothing is guessed or pre-filled. */
export const EMPTY_VALUES: FormValues = Object.fromEntries(FEATURE_ORDER.map((id) => [id, Number.NaN])) as FormValues;

export interface StageConfig {
  id: string;
  num: string;
  title: string;
  desc: string;
  fieldKeys: FieldId[];
}

/** The four input stages, in order. Review follows as the fifth step. */
export const STAGES: StageConfig[] = [
  {
    id: "profile",
    num: "01",
    title: "Patient Profile",
    desc: "Two baseline characteristics recorded at intake.",
    fieldKeys: ["age", "sex"],
  },
  {
    id: "vitals",
    num: "02",
    title: "Vitals & Laboratory",
    desc: "Resting blood pressure, blood tests and a resting electrocardiogram.",
    fieldKeys: ["trestbps", "chol", "fbs", "restecg"],
  },
  {
    id: "exercise",
    num: "03",
    title: "Exercise Response",
    desc: "Four results from an exercise (stress) electrocardiogram.",
    fieldKeys: ["thalach", "exang", "oldpeak", "slope"],
  },
  {
    id: "diagnostic",
    num: "04",
    title: "Diagnostic Markers",
    desc: "Chest pain history, coronary fluoroscopy and a thallium perfusion scan.",
    fieldKeys: ["cp", "ca", "thal"],
  },
];

/** How the measurements are entered. Both modes edit the same values and send the same request. */
export type EntryMode = "guided" | "advanced";

export interface GuidedStep {
  id: string;
  /** Index into STAGES: the clinical category the step belongs to. */
  stage: number;
  title: string;
  lead: string;
  fieldKeys: FieldId[];
}

/** Guided Assessment: one measurement, or a small group of closely related ones, per step, in stage order. */
export const GUIDED_STEPS: GuidedStep[] = [
  { id: "person", stage: 0, title: "About the person", lead: "Two details from the patient record.", fieldKeys: ["age", "sex"] },
  { id: "pressure", stage: 1, title: "Resting blood pressure", lead: "From a blood pressure reading taken at rest.", fieldKeys: ["trestbps"] },
  { id: "blood", stage: 1, title: "Blood tests", lead: "Two results from blood tests.", fieldKeys: ["chol", "fbs"] },
  { id: "rest-ecg", stage: 1, title: "Resting ECG", lead: "The reported finding of a resting electrocardiogram.", fieldKeys: ["restecg"] },
  { id: "stress", stage: 2, title: "Exercise stress test", lead: "Two results recorded during an exercise (stress) test.", fieldKeys: ["thalach", "exang"] },
  { id: "st-segment", stage: 2, title: "Exercise ECG", lead: "How the ST segment of the electrocardiogram changed with exercise.", fieldKeys: ["oldpeak", "slope"] },
  { id: "chest-pain", stage: 3, title: "Chest pain", lead: "How a clinician classified the chest pain reported, if any.", fieldKeys: ["cp"] },
  { id: "fluoroscopy", stage: 3, title: "Coronary fluoroscopy", lead: "A count recorded from a coronary fluoroscopy.", fieldKeys: ["ca"] },
  { id: "thallium", stage: 3, title: "Thallium perfusion scan", lead: "The reported result of a thallium heart scan.", fieldKeys: ["thal"] },
];

/** The guided step that asks for a field. */
export const guidedStepOf = (id: FieldId) => GUIDED_STEPS.findIndex((s) => s.fieldKeys.includes(id));

/** The first guided step of a stage. */
export const firstGuidedStepOf = (stage: number) => GUIDED_STEPS.findIndex((s) => s.stage === stage);

export interface FieldGuide {
  /** Where the value usually comes from. Specialist tests are marked so people know what they need. */
  source: string;
  specialist?: boolean;
  /** One or two sentences in plain language. */
  help: string;
}

export const FIELD_GUIDE: Record<FieldId, FieldGuide> = {
  age: { source: "Patient record", help: "Age in years when the measurements were taken." },
  sex: { source: "Patient record", help: "Sex as recorded at baseline. The training data records it as female or male." },
  trestbps: {
    source: "Blood pressure cuff",
    help: "The upper (systolic) number of a blood pressure reading taken at rest, in mm Hg.",
  },
  chol: {
    source: "Blood test",
    help: "Total serum cholesterol in mg/dl. To convert from mmol/L, multiply by 38.67.",
  },
  fbs: {
    source: "Fasting blood test",
    help: "Whether fasting blood glucose was above 120 mg/dl (about 6.7 mmol/L).",
  },
  restecg: { source: "Resting ECG", help: "The finding of a resting 12-lead electrocardiogram, as read by a clinician." },
  thalach: {
    source: "Exercise stress test",
    specialist: true,
    help: "The highest heart rate reached during the exercise test, in beats per minute.",
  },
  exang: {
    source: "Exercise stress test",
    specialist: true,
    help: "Whether chest pain (angina) was brought on during the exercise test.",
  },
  oldpeak: {
    source: "Exercise ECG",
    specialist: true,
    help: "How far the ST segment fell during exercise compared with rest, in millimetres. 0 means no depression.",
  },
  slope: {
    source: "Exercise ECG",
    specialist: true,
    help: "The shape of the ST segment at peak exercise: upsloping, flat or downsloping.",
  },
  cp: {
    source: "Clinical history",
    help: "The type of chest pain reported, as classified by a clinician. Asymptomatic means no chest pain.",
  },
  ca: {
    source: "Coronary fluoroscopy",
    specialist: true,
    help: "How many of the major coronary vessels (0 to 3) were coloured by fluoroscopy.",
  },
  thal: {
    source: "Thallium perfusion scan",
    specialist: true,
    help: "The result of a thallium myocardial perfusion scan: normal, a fixed defect or a reversible defect.",
  },
};

export const SPECIALIST_COUNT = FEATURE_ORDER.filter((id) => FIELD_GUIDE[id].specialist).length;

/** The unit the contract declares for a field, or null. */
export const unitOf = (id: FieldId) => FEATURE_METADATA[id].unit;

/** "Seen in development data: 29–77 years. …", from the contract's development ranges; null for coded inputs. */
export function rangeNote(id: FieldId): string | null {
  if (!(id in DEVELOPMENT_RANGES)) return null;
  const range = DEVELOPMENT_RANGES[id as keyof typeof DEVELOPMENT_RANGES];
  const unit = unitOf(id);
  return `Seen in development data: ${range.min}–${range.max}${unit ? ` ${unit}` : ""}. Values outside are accepted and flagged.`;
}

/** How many of the given fields hold a value. */
export const answeredCount = (values: FormValues, ids: readonly FieldId[] = FEATURE_ORDER) =>
  ids.filter((id) => Number.isFinite(values[id])).length;

/** Which stage holds a field. */
export const stageOf = (id: FieldId) => STAGES.findIndex((s) => s.fieldKeys.includes(id));

/**
 * Synthetic sample values. They describe no real person. The assessment opens with them in all 13 fields, clearly
 * labelled as synthetic (or as an edited sample scenario once any is changed; see assessmentState.ts). Start Blank
 * Assessment, Exit sample mode and Reset clear them.
 */
export const SYNTHETIC_SAMPLE: FormValues = {
  age: 58, sex: 1, trestbps: 140, chol: 260, fbs: 0, restecg: 2,
  thalach: 132, exang: 1, oldpeak: 1.8, slope: 1, cp: 0, ca: 2, thal: 3,
};

/** The contract's clinical meaning without its UCI cross-reference ("flat; UCI slope 2" → "flat"). */
export const meaningText = (meaning: string | null) => (meaning ? meaning.split(";")[0].trim() : null);
