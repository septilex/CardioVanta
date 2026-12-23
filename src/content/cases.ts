/**
 * The six prepared teaching cases, and which part of the heart each measurement relates to.
 * Every value is invented for teaching. No case describes a real person or a row of the research data.
 */
import type { PredictRequest } from "../types";
import { SYNTHETIC_SAMPLE } from "../app/assessment/studio/fields";
import type { FeatureId } from "../types/generated-features";

export type CaseValues = PredictRequest;

export interface TeachingCase {
  id: string;
  title: string;
  story: string;
  values: CaseValues;
}

export const CASES: readonly TeachingCase[] = [
  {
    id: "exercise-pain",
    title: "Pain during the exercise test",
    story: "58-year-old man. Angina came on during exercise and the ECG changed with it.",
    values: SYNTHETIC_SAMPLE as CaseValues,
  },
  {
    id: "routine",
    title: "Unremarkable check",
    story: "41-year-old woman. Non-anginal chest pain, a good exercise test and a normal ECG.",
    values: { age: 41, sex: 0, cp: 2, trestbps: 118, chol: 204, fbs: 0, restecg: 1, thalach: 172, exang: 0, oldpeak: 0, slope: 2, ca: 0, thal: 2 },
  },
  {
    id: "scans-reassure",
    title: "Worrying test, clear scans",
    story: "60-year-old man. The exercise test looks suspicious, then the scans come back normal.",
    values: { age: 60, sex: 1, cp: 0, trestbps: 136, chol: 228, fbs: 0, restecg: 1, thalach: 142, exang: 1, oldpeak: 1.2, slope: 2, ca: 0, thal: 2 },
  },
  {
    id: "scans-warn",
    title: "Mild signs, abnormal scans",
    story: "56-year-old man. Little stands out at first, then both scans show a problem.",
    values: { age: 56, sex: 1, cp: 2, trestbps: 132, chol: 246, fbs: 0, restecg: 1, thalach: 150, exang: 0, oldpeak: 0.8, slope: 1, ca: 2, thal: 3 },
  },
  {
    id: "uncertain",
    title: "Neither clear nor worrying",
    story: "64-year-old woman. Thickened left ventricle on the ECG, no exercise pain, normal scans.",
    values: { age: 64, sex: 0, cp: 0, trestbps: 150, chol: 268, fbs: 0, restecg: 0, thalach: 148, exang: 0, oldpeak: 1, slope: 1, ca: 0, thal: 2 },
  },
  {
    id: "several-signs",
    title: "Several strong signs",
    story: "67-year-old man with raised blood sugar. Low peak heart rate and a large ECG change on exercise.",
    values: { age: 67, sex: 1, cp: 0, trestbps: 154, chol: 238, fbs: 1, restecg: 0, thalach: 112, exang: 1, oldpeak: 2.6, slope: 1, ca: 3, thal: 3 },
  },
];

/** Anatomy teaching only: where a measurement comes from, never where a person's disease is. */
export const PART_OF: Partial<Record<FeatureId, { id: string; text: string }>> = {
  cp: { id: "left-ventricle", text: "Angina is felt when heart muscle, mostly in the left ventricle, is short of blood." },
  trestbps: { id: "ascending-aorta", text: "Blood pressure is the force of the blood the left ventricle pushes into the aorta." },
  chol: { id: "left-anterior-descending-artery", text: "Cholesterol can build up in the walls of the coronary arteries, such as this one." },
  restecg: { id: "left-ventricle", text: "Most of the ECG's main spike comes from the thick wall of the left ventricle." },
  thalach: { id: "sa-node", text: "The sinoatrial node sets the heart rate, so it drives the peak rate in an exercise test." },
  exang: { id: "left-ventricle", text: "During exercise the left ventricle needs more blood. Narrowed arteries may not supply it." },
  oldpeak: { id: "left-ventricle", text: "ST depression on exercise can mean the inner wall of the left ventricle is short of blood." },
  slope: { id: "left-ventricle", text: "The ST slope describes how the ventricle's electrical recovery looks at peak exercise." },
  ca: { id: "left-anterior-descending-artery", text: "Fluoroscopy looks at the major coronary vessels. This is one of them. The count doesn't say which are affected." },
  thal: { id: "left-ventricle", text: "The thallium scan shows how well blood reaches the muscle of the left ventricle." },
};
