/**
 * The assessment's steps and field guidance.
 *
 * Codes, labels, units and development ranges come from the generated clinical contract
 * (contracts/feature_schema.v2.json → src/types/generated-features.ts). This file only adds presentation: the order
 * of steps, plain-language help, and where each measurement comes from. It never adds clinical cut-offs.
 */
import type { PredictRequest } from "../../types";
import { DEVELOPMENT_RANGES, FEATURE_METADATA, type ContinuousFeatureId, type FeatureId } from "../../types/generated-features";

/**
 * A synthetic sample profile for exploring the instrument. It is not a real patient and not a typical one; it
 * describes a normal resting ECG, upsloping ST segment and normal thallium scan. The form starts empty, and every
 * value taken from this profile is marked as sample data until the person changes it.
 */
export const SAMPLE_PROFILE: PredictRequest = {
  age: 45,
  sex: 1,
  cp: 0,
  trestbps: 120,
  chol: 200,
  fbs: 0,
  restecg: 1,
  thalach: 150,
  exang: 0,
  oldpeak: 0.0,
  slope: 2,
  ca: 0,
  thal: 2,
};

/** Form values: a number per input, NaN while the field is empty. */
export type FormValues = Record<FeatureId, number>;

export const EMPTY_VALUES = Object.fromEntries(Object.keys(SAMPLE_PROFILE).map((k) => [k, Number.NaN])) as FormValues;

export type Source =
  | "history"
  | "clinic"
  | "blood"
  | "ecg"
  | "exercise"
  | "fluoroscopy"
  | "perfusion";

export const SOURCE_LABEL: Record<Source, string> = {
  history: "Clinical history",
  clinic: "Clinic measurement",
  blood: "Blood test",
  ecg: "Resting ECG",
  exercise: "Exercise stress test",
  fluoroscopy: "Coronary fluoroscopy",
  perfusion: "Thallium perfusion scan",
};

/** Sources that need a specialist test, not a standard clinic visit. */
export const SPECIALIST_SOURCES: ReadonlySet<Source> = new Set(["exercise", "fluoroscopy", "perfusion"]);

export interface FieldGuide {
  id: FeatureId;
  /** Visible label (also the accessible name of the control). */
  label: string;
  help: string;
  source: Source;
  /** HTML step for number inputs. */
  step?: string;
  placeholder?: string;
}

export const FIELD_GUIDE: Record<FeatureId, FieldGuide> = {
  age: { id: "age", label: "Age", help: "Age in years when the measurements were taken.", source: "history", step: "1", placeholder: "e.g. 54" },
  sex: { id: "sex", label: "Sex", help: "Sex as recorded in the clinical record. The training data records it as female or male.", source: "history" },
  cp: {
    id: "cp",
    label: "Chest pain type",
    help: "The kind of chest pain reported, as classified by a clinician: typical angina, atypical angina, non-anginal pain, or none (asymptomatic).",
    source: "history",
  },
  trestbps: {
    id: "trestbps",
    label: "Resting blood pressure",
    help: "The upper (systolic) number of a blood pressure reading taken at rest.",
    source: "clinic",
    step: "any",
    placeholder: "e.g. 130",
  },
  chol: {
    id: "chol",
    label: "Serum cholesterol",
    help: "Total cholesterol from a blood test, in mg/dl. To convert from mmol/L, multiply by 38.67.",
    source: "blood",
    step: "any",
    placeholder: "e.g. 240",
  },
  fbs: {
    id: "fbs",
    label: "Fasting blood sugar above 120 mg/dl",
    help: "Whether fasting blood glucose was above 120 mg/dl (about 6.7 mmol/L).",
    source: "blood",
  },
  restecg: {
    id: "restecg",
    label: "Resting ECG result",
    help: "The finding of a resting 12-lead electrocardiogram, as read by a clinician.",
    source: "ecg",
  },
  thalach: {
    id: "thalach",
    label: "Maximum heart rate achieved",
    help: "The highest heart rate reached during an exercise stress test, in beats per minute.",
    source: "exercise",
    step: "any",
    placeholder: "e.g. 150",
  },
  exang: {
    id: "exang",
    label: "Exercise-induced angina",
    help: "Whether chest pain was brought on during the exercise test.",
    source: "exercise",
  },
  oldpeak: {
    id: "oldpeak",
    label: "ST depression induced by exercise",
    help: "How far the ST segment of the ECG fell during exercise compared with rest, in millimetres. 0 means no depression.",
    source: "exercise",
    step: "0.1",
    placeholder: "e.g. 1.0",
  },
  slope: {
    id: "slope",
    label: "Slope of the peak exercise ST segment",
    help: "The shape of the ST segment at peak exercise: upsloping, flat or downsloping.",
    source: "exercise",
  },
  ca: {
    id: "ca",
    label: "Major vessels coloured by fluoroscopy",
    help: "How many of the major coronary vessels (0 to 3) were coloured by fluoroscopy.",
    source: "fluoroscopy",
  },
  thal: {
    id: "thal",
    label: "Thallium stress test result",
    help: "The result of a thallium myocardial perfusion scan: normal, a fixed defect or a reversible defect.",
    source: "perfusion",
  },
};

export interface Stage {
  id: string;
  num: string;
  title: string;
  desc: string;
  fieldKeys: FeatureId[];
}

export const INPUT_STAGES: Stage[] = [
  {
    id: "profile",
    num: "01",
    title: "Profile and symptoms",
    desc: "Age, sex and the type of chest pain reported.",
    fieldKeys: ["age", "sex", "cp"],
  },
  {
    id: "resting",
    num: "02",
    title: "Resting tests",
    desc: "Blood pressure, blood tests and a resting ECG.",
    fieldKeys: ["trestbps", "chol", "fbs", "restecg"],
  },
  {
    id: "exercise",
    num: "03",
    title: "Exercise test",
    desc: "Four results from an exercise ECG stress test.",
    fieldKeys: ["thalach", "exang", "oldpeak", "slope"],
  },
  {
    id: "imaging",
    num: "04",
    title: "Imaging",
    desc: "Coronary fluoroscopy and a thallium perfusion scan.",
    fieldKeys: ["ca", "thal"],
  },
];

export const REVIEW_STAGE: Stage = {
  id: "review",
  num: "05",
  title: "Review",
  desc: "Check every value and where it came from, then generate the estimate.",
  fieldKeys: [],
};

export const STAGES: Stage[] = [...INPUT_STAGES, REVIEW_STAGE];
export const REVIEW_INDEX = STAGES.length - 1;

export const SPECIALIST_FIELDS = (Object.values(FIELD_GUIDE) as FieldGuide[])
  .filter((f) => SPECIALIST_SOURCES.has(f.source))
  .map((f) => f.id);

export const isContinuous = (id: FeatureId): id is ContinuousFeatureId => id in DEVELOPMENT_RANGES;

/** "Development data: 29–77 years" for continuous inputs; null for categorical ones. */
export function developmentRangeText(id: FeatureId): string | null {
  if (!isContinuous(id)) return null;
  const range = DEVELOPMENT_RANGES[id];
  const unit = FEATURE_METADATA[id].unit;
  return `Development data: ${range.min}–${range.max}${unit ? ` ${unit}` : ""}`;
}

export const unitOf = (id: FeatureId) => FEATURE_METADATA[id].unit;
