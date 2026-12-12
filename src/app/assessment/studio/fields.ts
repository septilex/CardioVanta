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

export const REVIEW_STEP = { id: "review", num: "05", title: "Review" } as const;
export const REVIEW_INDEX = STAGES.length;
export const TOTAL_STEPS = STAGES.length + 1;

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

/** "Seen in development data: 29–77 years", from the contract's development ranges; null for coded inputs. */
export function rangeNote(id: FieldId): string | null {
  if (!(id in DEVELOPMENT_RANGES)) return null;
  const range = DEVELOPMENT_RANGES[id as keyof typeof DEVELOPMENT_RANGES];
  const unit = unitOf(id);
  return `Seen in development data: ${range.min}–${range.max}${unit ? ` ${unit}` : ""}. Values outside are accepted and flagged.`;
}

/** How many of the given fields hold a value. */
export const answeredCount = (values: FormValues, ids: readonly FieldId[] = FEATURE_ORDER) =>
  ids.filter((id) => Number.isFinite(values[id])).length;

/** The contract's development-data span for a continuous field, or null for coded fields. */
export function developmentRange(id: FieldId): { min: number; max: number } | null {
  return id in DEVELOPMENT_RANGES ? DEVELOPMENT_RANGES[id as keyof typeof DEVELOPMENT_RANGES] : null;
}

/** Adjustment step for the +/- buttons and the slider. Typed values may be any finite number the contract accepts. */
export const STEP: Partial<Record<FieldId, number>> = { age: 1, trestbps: 1, chol: 1, thalach: 1, oldpeak: 0.1 };

/** Which stage holds a field. */
export const stageOf = (id: FieldId) => STAGES.findIndex((s) => s.fieldKeys.includes(id));

/**
 * Synthetic sample values for "Explore with Sample Data". They describe no real person and are used only in the
 * clearly labelled sample mode; the normal assessment always starts empty.
 */
export const SYNTHETIC_SAMPLE: FormValues = {
  age: 58, sex: 1, trestbps: 140, chol: 260, fbs: 0, restecg: 2,
  thalach: 132, exang: 1, oldpeak: 1.8, slope: 1, cp: 0, ca: 2, thal: 3,
};

/** The contract's clinical meaning without its UCI cross-reference ("flat; UCI slope 2" → "flat"). */
export const meaningText = (meaning: string | null) => (meaning ? meaning.split(";")[0].trim() : null);
