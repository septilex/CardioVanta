import type { FeatureId } from "../../types/generated-features";
import type { Cited } from "./types";

interface TopicCard {
  slug: string;
  kicker: string;
  title: string;
  body: Cited;
}

export const hubCards: readonly TopicCard[] = [
  {
    slug: "exercise-stress-test",
    kicker: "Explains 4 inputs",
    title: "The exercise stress test",
    body: {
      text: "Change the ST segment on a drawn trace and see what maximum heart rate, exercise angina, ST depression and ST slope describe.",
      sources: ["cv-field-help"],
    },
  },
  {
    slug: "thallium-stress-test",
    kicker: "Most used by the model",
    title: "Thallium stress test",
    body: {
      text: "Switch between stress and rest images to see what normal, fixed defect and reversible defect mean.",
      sources: ["cv-model-metadata", "eacvi-spect-2025"],
    },
  },
  {
    slug: "reading-your-result",
    kicker: "Every visitor sees this",
    title: "Reading your result",
    body: {
      text: "What the percentage means, why there is no risk label, and why “What moved this estimate” is not a list of causes.",
      sources: ["cv-result-screen"],
    },
  },
];

/** The 13 inputs as the hub lists them: a short name, and the topic that explains the input when there is one. */
export const hubInputs: Record<FeatureId, { label: string; href?: string }> = {
  age: { label: "Age" },
  sex: { label: "Sex" },
  trestbps: { label: "Resting blood pressure" },
  chol: { label: "Serum cholesterol" },
  fbs: { label: "Fasting blood sugar" },
  restecg: { label: "Resting ECG results" },
  thalach: { label: "Maximum heart rate", href: "/knowledge/exercise-stress-test#maximum-heart-rate" },
  exang: { label: "Exercise-induced angina", href: "/knowledge/exercise-stress-test#exercise-induced-angina" },
  oldpeak: { label: "ST depression", href: "/knowledge/exercise-stress-test#st-segment" },
  slope: { label: "ST slope", href: "/knowledge/exercise-stress-test#st-segment" },
  cp: { label: "Chest pain type" },
  ca: { label: "Number of major vessels" },
  thal: { label: "Thallium stress test", href: "/knowledge/thallium-stress-test" },
};
