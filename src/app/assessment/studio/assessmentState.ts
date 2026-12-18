/**
 * Where the current values came from, and which values a result belongs to.
 *
 * Origin is explicit state with two values, changed only by explicit actions:
 *   - "sample": the 13 synthetic demo values were loaded (Begin Guided, Research / Advanced, Run Demo Prediction);
 *   - "blank":  every value was cleared (Start Blank Assessment, Exit sample mode, Reset, New assessment).
 * Editing a value never changes the origin.
 *
 * The provenance shown to the person is DERIVED from the origin and the values, so a label can never disagree with
 * the fields:
 *   - SYNTHETIC_SAMPLE: origin "sample" and every value still equals the synthetic sample;
 *   - EDITED_SAMPLE:    origin "sample" and at least one value differs from it (cleared counts as changed);
 *   - BLANK_RESEARCH:   origin "blank".
 * Putting an edited value back to its sample value makes it a sample value again, because it is one.
 *
 * A result is stored with a copy of the exact values that were sent and the provenance of those values. It is the
 * current result only while the current values are identical to that copy.
 */
import type { PredictResponse } from "../../../types";
import { FEATURE_ORDER } from "../../../types/generated-features";
import { SYNTHETIC_SAMPLE, type FieldId, type FormValues } from "./fields";

export type Origin = "sample" | "blank";

/** `edited` lists the inputs that differ from the synthetic sample; it is empty except for EDITED_SAMPLE. */
export type Provenance = { kind: "SYNTHETIC_SAMPLE" | "EDITED_SAMPLE" | "BLANK_RESEARCH"; edited: FieldId[] };

/** Equal values for one input: the same number, or both still empty. */
export const sameValue = (a: number, b: number) => a === b || (Number.isNaN(a) && Number.isNaN(b));

/** The inputs whose values differ between two sets, in model order. */
export const changedFields = (a: FormValues, b: FormValues): FieldId[] => FEATURE_ORDER.filter((id) => !sameValue(a[id], b[id]));

export const sameValues = (a: FormValues, b: FormValues) => changedFields(a, b).length === 0;

export function provenanceOf(origin: Origin, values: FormValues): Provenance {
  if (origin === "blank") return { kind: "BLANK_RESEARCH", edited: [] };
  const edited = changedFields(SYNTHETIC_SAMPLE, values);
  return edited.length ? { kind: "EDITED_SAMPLE", edited } : { kind: "SYNTHETIC_SAMPLE", edited: [] };
}

/** Whether one input in a sample scenario still holds its synthetic value, or was changed. Null outside sample mode. */
export function sampleValueState(provenance: Provenance, id: FieldId): "sample" | "edited" | null {
  if (provenance.kind === "BLANK_RESEARCH") return null;
  return provenance.edited.includes(id) ? "edited" : "sample";
}

export interface ResultRecord {
  response: PredictResponse;
  /** A copy of exactly the values that were sent. */
  inputs: FormValues;
  /** Provenance of those values at the moment they were sent. */
  provenance: Provenance;
}

export function makeResult(response: PredictResponse, sent: FormValues, origin: Origin): ResultRecord {
  const inputs = { ...sent };
  return { response, inputs, provenance: provenanceOf(origin, inputs) };
}

/** The inputs that changed since the result was produced; empty when the result describes the current values. */
export const staleFields = (result: ResultRecord, current: FormValues) => changedFields(result.inputs, current);
