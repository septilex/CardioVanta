/**
 * Client-side form validation for the assessment, built from the generated clinical contract.
 *
 * The rules are the contract's, not a second set: every continuous input must be a finite number within the contract's
 * accepted bounds, the separate physical-input policy, and categorical codes. Development-range
 * warnings remain separate from hard physical errors.
 *
 * The backend's Pydantic model stays authoritative; this gives the person immediate, specific feedback before a request.
 */
import type { PredictRequest } from "../types";
import physicalPolicy from "../../cardiovanta_ml/contracts/physical_input_policy.json";
import {
  CATEGORICAL_OPTIONS,
  INPUT_CONSTRAINTS,
  type CategoricalFeatureId,
  type ContinuousFeatureId,
} from "../types/generated-features";

export type AssessmentField = keyof PredictRequest;
export type FieldErrors = Partial<Record<AssessmentField, string>>;

/** What a living person's measurement can be at all (physical_input_policy.json, also checked by the server). */
export const PHYSICAL_LIMITS = physicalPolicy.continuous;

const isContinuous = (field: AssessmentField): field is ContinuousFeatureId => field in INPUT_CONSTRAINTS;
const isCategorical = (field: AssessmentField): field is CategoricalFeatureId => field in CATEGORICAL_OPTIONS;

/** The problem with one field's value, or null when it is valid. */
export function validateField(field: AssessmentField, value: unknown): string | null {
  if (isContinuous(field)) {
    if (value === null || value === undefined || value === "" || (typeof value === "number" && Number.isNaN(value))) {
      return "Enter a value.";
    }
    if (typeof value !== "number" || !Number.isFinite(value)) return "Enter a number.";
    const physical = PHYSICAL_LIMITS[field];
    if (physical.integer && !Number.isInteger(value)) return "Enter a whole number of years.";
    if (value <= physical.min_exclusive) return `This is too low to be a real measurement. Enter a value greater than ${physical.min_exclusive} ${physical.unit}.`;
    if (value > physical.max) return `This is too high to be a real measurement. Enter ${physical.max} ${physical.unit} or less.`;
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
