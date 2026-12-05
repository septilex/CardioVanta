/**
 * Shared helpers for the assessment tests (not a test file: jest only collects *.test.*).
 */
import { fireEvent, screen } from "@testing-library/react";
import type { PredictResponse } from "../src/types";

export const contributions = {
  age: 0.12, sex: 0.3, cp: -0.45, trestbps: 0.05, chol: -0.02, fbs: 0.01, restecg: 0.04,
  thalach: -0.2, exang: 0.15, oldpeak: 0.22, slope: -0.08, ca: 0.33, thal: -0.1,
};

export const RESPONSE: PredictResponse = {
  prediction: { probability: 0.2984019984, threshold_applied: null, class: null, threshold_status: "no_validated_production_threshold_configured" },
  development_range_warning: { outside_development_range: false, features: [], note: null },
  explanation: { intercept: -0.5, contributions, decision_function_log_odds: -0.85, note: "Audit note for test" },
  shap_equivalent_explanation: { expected_value: -0.4, contributions, decision_function_log_odds: -0.85, note: "shap note" },
  metadata: { package_version: "1.1.1", model_type: "LogisticRegression", calibration_method: "sigmoid" },
};

/** Fill every input from the synthetic sample profile, as a person exploring the instrument would. */
export function fillSyntheticSample() {
  fireEvent.click(screen.getByRole("button", { name: /Use synthetic sample/i }));
}

export function openStep(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

export function openReview() {
  openStep(/Step 05: Review/);
}

export function stepEyebrow() {
  return document.querySelector(".ax-step-eyebrow")?.textContent ?? "";
}

export function generateButton() {
  return screen.getByRole("button", { name: /Generate estimate|Generating estimate/i, hidden: true });
}
