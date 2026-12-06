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

/** Leave the Discover screen. */
export function begin() {
  fireEvent.click(screen.getByRole("button", { name: "Begin Assessment" }));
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

/** Enter every value of a profile (fields on inactive stages are in the DOM, only hidden). */
export function fillAll(profile: Partial<Record<keyof PredictRequest, number | string>> = TEST_PROFILE) {
  for (const [id, value] of Object.entries(profile)) setField(id as keyof PredictRequest, value as number);
}

export function openStep(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

export const openReview = () => openStep(/^05 Review$/);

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
