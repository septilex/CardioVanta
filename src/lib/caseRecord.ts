/**
 * The shared case record: one case, its 13 values, both CAD results, the ECG on show and the selected heart part.
 *
 * It lives outside React so every panel reads the same record, and so it survives moving to another page and back.
 * Each result keeps the exact values it was calculated from; it is current only while those values are unchanged.
 */
import { countBeats, predict, predictBeforeScans, ApiError } from "./api";
import { validateFields, type FieldErrors } from "./assessmentValidation";
import { CASES, type CaseValues } from "../content/cases";
import type { SampleId } from "../content/ecg";
import type { FeatureId } from "../types/generated-features";
import META from "../../public/models/ecg/1.0.0/metadata.json";
import type { Beats } from "./ecg/beats";
import { HZ, LEADS, loadModel, runModel, SAMPLES } from "./ecg/model";
import { unreadable } from "./ecg/quality";
import type { HeartWall } from "./explorer/lvWalls";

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

export type EcgOutput = "any" | HeartWall;
export const ECG_CUTOFFS: Record<EcgOutput, number> = META.cutoffs;

/** A sample ECG and the model's answer. It belongs to another person than the case, so it never changes the estimates. */
export interface EcgReading {
  sampleId: SampleId;
  pending: boolean;
  signal: Int16Array | null;
  probabilities: Record<EcgOutput, number> | null;
  /** The heartbeats, found by HeartPy's code on the server; null when they could not be counted, or the recording was refused. */
  beats: Beats | null;
  /** Whether the server is still counting them, or did not answer. */
  counting: "busy" | "failed" | null;
  /** Why the recording was not given to the model. */
  refused: string | null;
  error: string | null;
}

export interface CaseRecord {
  caseId: string;
  /** Counts each time a case is opened; 0 while the visitor is still choosing one. */
  visit: number;
  values: CaseValues;
  before: StageResult | null;
  after: StageResult | null;
  selectedId: string | null;
  ecg: EcgReading | null;
  /** The flagged wall the heart is turned to. */
  wall: HeartWall | null;
  /** A wall shown because someone asked where it is, not because the model flagged it. */
  askedWall: HeartWall | null;
  view: "cad" | "ecg";
  pending: Stage | null;
  error: string | null;
  fieldErrors: FieldErrors;
}

const REQUEST_TIMEOUT_MS = 75_000;

const fresh = (caseId: string): CaseRecord => ({
  caseId,
  visit: 0,
  values: { ...CASES.find((c) => c.id === caseId)!.values },
  before: null,
  after: null,
  selectedId: null,
  ecg: null,
  wall: null,
  askedWall: null,
  view: "cad",
  pending: null,
  error: null,
  fieldErrors: {},
});

let record = fresh(CASES[0].id);
let request = 0; // answers to an older request, or to a case that was closed, are dropped
let ecgRequest = 0;
let visits = 0;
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
  ecgRequest++;
  update({ ...fresh(id), visit: ++visits });
}
/** Back to the list of cases. */
export function closeCase() {
  request++;
  ecgRequest++;
  update(fresh(record.caseId));
}
/** Working on the case opens it: the assistant can do that before the visitor has chosen one. */
const opened = () => ({ visit: record.visit || ++visits });

export function setCaseValue(id: FeatureId, value: number) {
  request++;
  const fieldErrors = { ...record.fieldErrors };
  delete fieldErrors[id];
  update({ ...opened(), values: { ...record.values, [id]: value } as CaseValues, fieldErrors, pending: null, error: null });
}

export const selectPart = (selectedId: string | null) => update({ selectedId, askedWall: null });
export const setView = (view: CaseRecord["view"]) => update({ ...opened(), view, selectedId: null, askedWall: null });
export const askWall = (askedWall: HeartWall) => update({ askedWall, selectedId: null });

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
  update({ ...opened(), pending: stage, error: null, fieldErrors: {} });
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

/** The walls the model flagged, most certain first. */
export function flaggedWalls(r: CaseRecord): HeartWall[] {
  const p = r.ecg?.probabilities;
  if (!p) return [];
  return (META.shown_on_heart as HeartWall[]).filter((w) => p[w] >= ECG_CUTOFFS[w]).sort((a, b) => p[b] - p[a]);
}

export const faceWall = (wall: HeartWall) => update({ wall, askedWall: null, selectedId: null });

/** Adds the heartbeats when the server has found them, so the model's answer does not wait for them. */
async function addBeats(mine: number, signal: Int16Array) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  let found: Pick<EcgReading, "beats" | "counting">;
  try {
    found = { beats: await countBeats(HZ, LEADS.map((_, i) => Array.from(signal.subarray(i * SAMPLES, (i + 1) * SAMPLES))), abort.signal), counting: null };
  } catch {
    found = { beats: null, counting: "failed" };
  }
  clearTimeout(timer);
  if (mine === ecgRequest && record.ecg) update({ ecg: { ...record.ecg, ...found } });
}

/** Opens a sample ECG, refuses it if it cannot be read, and otherwise runs the model here in the browser. */
export async function openEcg(sampleId: SampleId) {
  const mine = ++ecgRequest;
  const blank: EcgReading = { sampleId, pending: true, signal: null, probabilities: null, beats: null, counting: null, refused: null, error: null };
  update({ ...opened(), ecg: blank, wall: null, askedWall: null, selectedId: null, view: "ecg" });
  try {
    const res = await fetch(`/ecg/${sampleId}.bin`);
    if (!res.ok) throw new Error("The sample ECG could not be downloaded. Please try again.");
    const signal = new Int16Array(await res.arrayBuffer());
    const refused = unreadable(signal);
    let probabilities: EcgReading["probabilities"] = null;
    if (!refused) {
      const answer = runModel(await loadModel(), signal);
      probabilities = Object.fromEntries(META.outputs.map((o, i) => [o, answer[i]])) as Record<EcgOutput, number>;
    }
    if (mine !== ecgRequest) return;
    const ecg: EcgReading = { ...blank, pending: false, signal, refused, probabilities, counting: refused ? null : "busy" };
    update({ ecg, wall: flaggedWalls({ ...record, ecg })[0] ?? null });
    if (!refused) void addBeats(mine, signal);
  } catch (err) {
    if (mine === ecgRequest) update({ ecg: { ...blank, pending: false, error: err instanceof Error ? err.message : "The ECG could not be read." } });
  }
}
