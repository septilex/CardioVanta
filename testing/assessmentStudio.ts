/**
 * Test helpers for the Assessment Studio. Lives outside __tests__ so Jest does not collect it as a suite.
 *
 * TEST_PROFILE is synthetic test data used only by tests. The product never pre-fills these values.
 */
import { fireEvent, screen } from "@testing-library/react";
import type { PredictRequest, PredictResponse } from "../src/types";

export const TEST_PROFILE: PredictRequest = {
  age: 45, sex: 1, cp: 0, trestbps: 120, chol: 200, fbs: 0, restecg: 1,
  thalach: 150, exang: 0, oldpeak: 0, slope: 2, ca: 0, thal: 2,
};

/** Leave the Discover screen into an empty Guided Assessment (the assessment otherwise opens with demo values). */
export function begin() {
  fireEvent.click(screen.getByRole("button", { name: "Start Blank Assessment" }));
}

/** Leave the Discover screen into Guided Assessment with the synthetic demo values in the fields. */
export function beginDemo() {
  fireEvent.click(screen.getByRole("button", { name: /^Begin Guided Assessment/ }));
}

/** An empty Research / Advanced Assessment. */
export function beginAdvanced() {
  begin();
  fireEvent.click(screen.getByRole("button", { name: "Switch to Research / Advanced" }));
}

/** Research / Advanced Assessment with the synthetic demo values in the fields. */
export function beginAdvancedDemo() {
  fireEvent.click(screen.getByRole("button", { name: "Research / Advanced Assessment" }));
}

/** Send the preloaded demo values from the introduction screen. */
export function runDemo() {
  fireEvent.click(screen.getByRole("button", { name: /^Run Demo Prediction/ }));
}

/** The choice card (radio input) for one code of a coded field, or null when that code is not offered. */
export function choice(id: keyof PredictRequest, code: number | string) {
  return document.querySelector<HTMLInputElement>(`input[type="radio"][name="${id}"][value="${code}"]`);
}

/** Type a measurement, or pick a choice card, exactly as a person would. */
export function setField(id: keyof PredictRequest, value: number | string) {
  const element = document.getElementById(id);
  if (element?.getAttribute("role") === "radiogroup") {
    const card = choice(id, value);
    if (!card) throw new Error(`No choice card for ${id}=${value}`);
    fireEvent.click(card);
    return;
  }
  fireEvent.change(element as HTMLInputElement, { target: { value: String(value) } });
}

/** The code currently chosen in a choice group, or "" when nothing is chosen. */
export function chosen(id: keyof PredictRequest) {
  return document.querySelector<HTMLInputElement>(`input[type="radio"][name="${id}"]:checked`)?.value ?? "";
}

/** Enter every value of a profile (fields on other guided steps are in the DOM, only hidden). */
export function fillAll(profile: Partial<Record<keyof PredictRequest, number | string>> = TEST_PROFILE) {
  for (const [id, value] of Object.entries(profile)) setField(id as keyof PredictRequest, value as number);
}

export function openStep(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

/** Open the shared review from either mode. */
export const openReview = () => openStep(/^(Go to review|Continue to review)$/);

export function stepEyebrow() {
  return document.querySelector(".ax-card-step-eyebrow")?.textContent ?? "";
}

/** The final confirmation button on the review step. */
export function confirmButton() {
  return screen.getByRole("button", { name: /Confirm and analyze|Analyzing/i, hidden: true });
}

/** Begin, enter the whole profile, open the review: ready to confirm. */
export function prepareReview(profile = TEST_PROFILE) {
  begin();
  fillAll(profile);
  openReview();
}

export const contributions = {
  age: 0.12, sex: 0.3, cp: -0.45, trestbps: 0.05, chol: -0.02, fbs: 0.01, restecg: 0.04,
  thalach: -0.2, exang: 0.15, oldpeak: 0.22, slope: -0.08, ca: 0.33, thal: -0.1,
};

export const RESPONSE: PredictResponse = {
  prediction: { probability: 0.2984019984, threshold_applied: null, class: null, threshold_status: "no_validated_production_threshold_configured" },
  development_range_warning: { outside_development_range: false, features: [], note: null },
  explanation: { intercept: -0.5, contributions, decision_function_log_odds: -0.85, note: "Audit note for test" },
  shap_equivalent_explanation: { expected_value: -0.4, contributions, decision_function_log_odds: -0.85, note: "shap note" },
  metadata: { package_version: "1.1.1", model_type: "LogisticRegression", calibration_method: "sigmoid", outcome_mapping: "interim_legacy_inverted_target_mapping" },
};
