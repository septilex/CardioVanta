/** Shared assessment types and value formatting (used by the form, the review step and the result). */
import type { PredictResponse } from "../../types";
import { CATEGORICAL_LABELS, CATEGORICAL_OPTIONS, DEVELOPMENT_RANGES, type CategoricalFeatureId, type FeatureId } from "../../types/generated-features";
import { isContinuous, unitOf, type FormValues } from "./fields";

/** Which values came from the synthetic sample profile and have not been changed since. */
export type Origin = Partial<Record<FeatureId, "sample">>;

/** One completed prediction: the response and the exact inputs (with their origin) that produced it. */
export interface AssessmentRun {
  response: PredictResponse;
  inputs: FormValues;
  origin: Origin;
}

export const isCategorical = (id: FeatureId): id is CategoricalFeatureId => id in CATEGORICAL_OPTIONS;

/** The value as a person would read it: an option label, or a number with its unit. */
export function displayValue(id: FeatureId, value: number): string {
  if (Number.isNaN(value)) return "Not entered";
  if (isCategorical(id)) return CATEGORICAL_LABELS[id][value] ?? `Code ${value}`;
  const unit = unitOf(id);
  return unit ? `${value} ${unit}` : String(value);
}

/** True when a continuous value lies outside the range seen in the development data (the API flags the same). */
export function outsideDevelopmentRange(id: FeatureId, value: number): boolean {
  if (!isContinuous(id) || !Number.isFinite(value)) return false;
  const range = DEVELOPMENT_RANGES[id];
  return value < range.min || value > range.max;
}
