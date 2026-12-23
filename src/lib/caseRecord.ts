/**
 * The shared case record: one case, its 13 values, both CAD results and the selected heart part.
 *
 * It lives outside React so every panel reads the same record, and so it survives moving to another page and back.
 * Each result keeps the exact values it was calculated from; it is current only while those values are unchanged.
 */
import { predict, predictBeforeScans, ApiError } from "./api";
import { validateFields, type FieldErrors } from "./assessmentValidation";
import { CASES, type CaseValues } from "../content/cases";
import type { FeatureId } from "../types/generated-features";

export type Stage = "before" | "after";

/** The 9 everyday inputs of the before-scans model, in its order. */
export const BEFORE_FIELDS = ["age", "sex", "cp", "trestbps", "fbs", "restecg", "thalach", "exang", "oldpeak"] as const satisfies readonly FeatureId[];
/** What the 13-input model adds. */
export const ADDED_FIELDS = ["chol", "slope", "ca", "thal"] as const satisfies readonly FeatureId[];
export const FIELDS_OF: Record<Stage, readonly FeatureId[]> = { before: BEFORE_FIELDS, after: [...BEFORE_FIELDS, ...ADDED_FIELDS] };

export interface StageResult {
  probability: number;
  /** Log-odds push of each input, largest effects first. */
  reasons: { id: FeatureId; push: number }[];
  /** Inputs outside the range the model was built on. */
  outside: FeatureId[];
  inputs: CaseValues;
}

export interface CaseRecord {
  caseId: string;
  values: CaseValues;
  before: StageResult | null;
  after: StageResult | null;
  selectedId: string | null;
  pending: Stage | null;
  error: string | null;
  fieldErrors: FieldErrors;
}

const REQUEST_TIMEOUT_MS = 75_000;

const fresh = (caseId: string): CaseRecord => ({
  caseId,
  values: { ...CASES.find((c) => c.id === caseId)!.values },
  before: null,
  after: null,
  selectedId: null,
  pending: null,
  error: null,
  fieldErrors: {},
});

let record = fresh(CASES[0].id);
let request = 0; // answers to an older request, or to a case that was closed, are dropped
const listeners = new Set<() => void>();

function update(next: Partial<CaseRecord>) {
  record = { ...record, ...next };
  listeners.forEach((l) => l());
}

export const getCase = () => record;
export function subscribeCase(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function openCase(id: string) {
  request++;
  update(fresh(id));
}

export function setCaseValue(id: FeatureId, value: number) {
  request++;
  const fieldErrors = { ...record.fieldErrors };
  delete fieldErrors[id];
  update({ values: { ...record.values, [id]: value } as CaseValues, fieldErrors, pending: null, error: null });
}

export const selectPart = (selectedId: string | null) => update({ selectedId });

/** Whether a result still describes the values shown now. */
export const isCurrent = (stage: Stage, r: CaseRecord) => !!r[stage] && FIELDS_OF[stage].every((f) => r[stage]!.inputs[f] === r.values[f]);

/** Whether any value was changed from the prepared case. */
export const isEdited = (r: CaseRecord) => {
  const prepared = CASES.find((c) => c.id === r.caseId)!.values;
  return FIELDS_OF.after.some((f) => prepared[f] !== r.values[f]);
};

const ranked = (pushes: Record<string, number>, fields: readonly FeatureId[]) =>
  fields.map((id) => ({ id, push: pushes[id] })).sort((a, b) => Math.abs(b.push) - Math.abs(a.push));

export async function runStage(stage: Stage) {
  const fields = FIELDS_OF[stage];
  const inputs = { ...record.values };
  const fieldErrors = validateFields(fields, inputs);
  if (Object.keys(fieldErrors).length) return update({ fieldErrors, error: "Some values need correcting before this can run." });

  const mine = ++request;
  update({ pending: stage, error: null, fieldErrors: {} });
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    let result: StageResult;
    if (stage === "before") {
      const body = Object.fromEntries(BEFORE_FIELDS.map((f) => [f, inputs[f]])) as Pick<CaseValues, (typeof BEFORE_FIELDS)[number]>;
      const r = await predictBeforeScans(body, abort.signal);
      result = { probability: r.probability, reasons: ranked(r.contributions, fields), outside: r.outside_development_range as FeatureId[], inputs };
    } else {
      const r = await predict(inputs, abort.signal);
      const why = r.shap_equivalent_explanation ?? r.explanation;
      result = {
        probability: r.prediction.probability,
        reasons: ranked({ ...why.contributions }, fields),
        outside: r.development_range_warning.features as FeatureId[],
        inputs,
      };
    }
    if (mine === request) update({ pending: null, [stage]: result });
  } catch (err) {
    if (mine !== request) return;
    const error = abort.signal.aborted
      ? "The prediction service took too long to respond. It may still be starting up, so please try again."
      : err instanceof ApiError
        ? err.message
        : "Something went wrong and nothing was calculated. Please try again.";
    update({ pending: null, error, fieldErrors: (err instanceof ApiError && err.normalized?.fieldErrors) || {} });
  } finally {
    clearTimeout(timer);
  }
}
