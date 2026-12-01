/**
 * Client-side form validation for the assessment, built from the generated clinical contract.
 *
 * The rules are the contract's, not a second set: every continuous input must be a finite number within the contract's
 * accepted bounds (currently unbounded: values outside the development range are accepted and flagged by the API), and
 * every categorical input must be one of the contract's codes. The only extra rule is the form's long-standing age entry
 * limit (AGE_INPUT_LIMITS), which the age input's min/max attributes also use, so it cannot drift.
 *
 * The backend's Pydantic model stays authoritative; this gives the person immediate, specific feedback before a request.
 */
import type { PredictRequest } from "../types";
import {
  CATEGORICAL_OPTIONS,
  INPUT_CONSTRAINTS,
  type CategoricalFeatureId,
  type ContinuousFeatureId,
} from "../types/generated-features";

export type AssessmentField = keyof PredictRequest;
export type FieldErrors = Partial<Record<AssessmentField, string>>;

/** The form's age entry limit (years). Also rendered as the age input's min/max. */
export const AGE_INPUT_LIMITS = { min: 1, max: 110 } as const;

const isContinuous = (field: AssessmentField): field is ContinuousFeatureId => field in INPUT_CONSTRAINTS;
const isCategorical = (field: AssessmentField): field is CategoricalFeatureId => field in CATEGORICAL_OPTIONS;

/** The problem with one field's value, or null when it is valid. */
export function validateField(field: AssessmentField, value: unknown): string | null {
  if (isContinuous(field)) {
    if (value === null || value === undefined || value === "" || (typeof value === "number" && Number.isNaN(value))) {
      return "Enter a value.";
    }
    if (typeof value !== "number" || !Number.isFinite(value)) return "Enter a number.";
    if (field === "age" && (value < AGE_INPUT_LIMITS.min || value > AGE_INPUT_LIMITS.max)) {
      return `Enter an age from ${AGE_INPUT_LIMITS.min} to ${AGE_INPUT_LIMITS.max} years.`;
    }
    const { min, max } = INPUT_CONSTRAINTS[field];
    if (min !== null && value < min) return `Enter ${min} or more.`;
    if (max !== null && value > max) return `Enter ${max} or less.`;
    return null;
  }
  if (isCategorical(field)) {
    const allowed = CATEGORICAL_OPTIONS[field].some((option) => option.code === value);
    return allowed ? null : "Choose one of the listed options.";
  }
  return "Unknown field.";
}

/** Errors for the given fields only (for example, the fields of one form step). */
export function validateFields(fields: readonly AssessmentField[], data: PredictRequest): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of fields) {
    const problem = validateField(field, data[field]);
    if (problem) errors[field] = problem;
  }
  return errors;
}

/** The first invalid field in step order, with its step index, or null when every step is valid. */
export function firstInvalid(
  steps: readonly (readonly AssessmentField[])[],
  data: PredictRequest,
): { step: number; field: AssessmentField; errors: FieldErrors } | null {
  const errors = validateFields(steps.flat(), data);
  for (let step = 0; step < steps.length; step++) {
    const field = steps[step].find((f) => errors[f]);
    if (field) return { step, field, errors };
  }
  return null;
}
