/**
 * Facts about the served model, read from the registered artifact rather than retyped.
 *
 * The API serves the model named in backend/app/core/config.py (MODEL_ID / MODEL_VERSION). The web app imports the
 * same registry entry's metadata.json at build time, and __tests__/model-facts.test.ts fails if the two disagree, so
 * the site can never describe a different model from the one the API serves.
 */
import metadata from "../../artifacts/models/cardiovanta-lr13/1.1.1/metadata.json";
import { CONTRACT_VERSION, FEATURE_ORDER, OUTCOME } from "../types/generated-features";

const REPOSITORY = "https://github.com/septilex/CardioVanta";

/** Link to a tracked file on the main branch of the public repository. */
export function sourceUrl(path: string): string {
  return `${REPOSITORY}/blob/main/${path}`;
}

export const REPOSITORY_URL = REPOSITORY;

export const SERVED_MODEL = {
  id: metadata.model_id,
  version: metadata.model_version,
  /** The evaluated model whose fitted parameters this version serves. */
  exportedFrom: metadata.provenance.exported_from,
  contractVersion: metadata.feature_contract.version,
  calibrationMethod: metadata.calibration.method,
  calibratedMembers: metadata.calibration.n_calibrated_members,
  serialization: metadata.runtime.serialization,
  developmentRows: metadata.provenance.development_sample_count,
  lockedRows: metadata.provenance.locked_test_sample_count_provenance_only,
  outcome: metadata.outcome_semantics.outcome,
  modelCard: sourceUrl("artifacts/models/cardiovanta-lr13/1.1.1/model_card.md"),
  evaluatedModelCard: sourceUrl("artifacts/models/cardiovanta-lr13/1.1.0/model_card.md"),
} as const;

/** Plain statements of what the number is. Shared by the home, model and result views. */
export const ESTIMATE_DEFINITION = {
  outcomeLabel: OUTCOME.label,
  clinicalDefinition: OUTCOME.clinical_definition,
  inputs: FEATURE_ORDER.length,
  contractVersion: CONTRACT_VERSION,
} as const;

/**
 * What the estimate is and is not. Wording follows the corrected scientific language of the P1 fixes:
 * existing disease, not future events; no validated threshold; contributions are not causes.
 */
export const ESTIMATE_IS = [
  "A calibrated probability that significant obstructive coronary artery disease is present now",
  "Learned from 242 historical patients who were all referred for coronary angiography",
  "Explained input by input, with the direction each input pushed the model",
  "Flagged when an input lies outside the range the model learned from",
] as const;

export const ESTIMATE_IS_NOT = [
  "A diagnosis, or a way to rule disease in or out",
  "A prediction of a future heart attack or any other future event",
  "A general heart-health score or a screening test",
  "Clinically validated, or tied to a validated decision threshold",
] as const;
