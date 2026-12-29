import { PredictRequest, PredictResponse } from "../types";
import { PREDICTION_AVAILABILITY, UNAVAILABLE_CODE } from "./predictionAvailability";
import { errorFromResponse, isPredictResponse, makeError, type NormalizedApiError } from "./apiErrors";

const getApiBaseUrl = () => {
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (envUrl && envUrl.trim() !== "") {
    return envUrl.trim();
  }
  if (process.env.NODE_ENV === "development") {
    return "http://127.0.0.1:8000";
  }
  return "";
};

export const API_BASE_URL = getApiBaseUrl();

export class ApiError extends Error {
  /** For prediction requests: the failure in the shape the assessment renders (see apiErrors.ts). */
  public normalized?: NormalizedApiError;

  constructor(public message: string, public status?: number, public code?: string, normalized?: NormalizedApiError) {
    super(message);
    this.name = "ApiError";
    this.normalized = normalized;
  }
}

function predictionError(normalized: NormalizedApiError, code?: string): ApiError {
  return new ApiError(normalized.message, normalized.status, code, normalized);
}

/**
 * Wakes the serverless prediction function without sending any clinical data.
 * The Python function can take tens of seconds to start after a quiet period (cold start);
 * calling the health endpoint as soon as the assessment page opens means the model is usually
 * loaded by the time the person submits. Failures are ignored: this is only an optimisation.
 */
let warmUpStarted = false;
export function warmUpPredictionService(): void {
  if (warmUpStarted || !PREDICTION_AVAILABILITY.enabled || typeof fetch !== "function") return;
  warmUpStarted = true;
  fetch(`${API_BASE_URL}/api/v1/health`, { method: "GET", cache: "no-store", keepalive: true }).catch(() => {
    warmUpStarted = false;
  });
}

/** Sends one prediction request. Every failure becomes an ApiError with a plain, vetted message. */
async function postPrediction(path: string, data: unknown, signal?: AbortSignal): Promise<{ body: unknown; response: Response }> {
  // Containment (Phase 10): never send a prediction request while predictions are unavailable.
  if (!PREDICTION_AVAILABILITY.enabled) {
    throw predictionError(makeError("unavailable", { message: PREDICTION_AVAILABILITY.notice, status: 503 }), UNAVAILABLE_CODE);
  }

  const url = `${API_BASE_URL}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
      signal,
    });
  } catch (err) {
    // An abort (reset, newer request, timeout) is not a failure to report; the caller decides what it means.
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw predictionError(makeError("network"));
  }

  // Every failure becomes the same predictable shape; nothing from the body is shown except vetted text.
  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    const normalized = errorFromResponse(response.status, body, UNAVAILABLE_CODE, PREDICTION_AVAILABILITY.notice);
    // The service's own error code (a short identifier, never shown) stays on the error for callers that branch on it.
    const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
    throw predictionError(normalized, typeof code === "string" ? code : undefined);
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw predictionError(makeError("malformed", { status: response.status }));
  }
  return { body: parsed, response };
}

export async function predict(data: PredictRequest, signal?: AbortSignal): Promise<PredictResponse> {
  const { body, response } = await postPrediction("/api/v1/predict", data, signal);
  if (!isPredictResponse(body)) throw predictionError(makeError("malformed", { status: response.status }));
  const result = body as PredictResponse;
  const token = response.headers.get("X-Explanation-Token");
  if (token) result.explanation_token = token;
  return result;
}

export interface BeforeScansResponse {
  probability: number;
  contributions: Record<string, number>;
  outside_development_range: string[];
  model: string;
}

/** The first estimate of a case, from the 9 everyday inputs only. */
export async function predictBeforeScans(
  data: Omit<PredictRequest, "chol" | "slope" | "ca" | "thal">,
  signal?: AbortSignal,
): Promise<BeforeScansResponse> {
  const { body, response } = await postPrediction("/api/v1/predict/before-scans", data, signal);
  const r = body as BeforeScansResponse | null;
  if (!r || typeof r.probability !== "number" || !(r.probability >= 0 && r.probability <= 1) || !r.contributions) {
    throw predictionError(makeError("malformed", { status: response.status }));
  }
  return r;
}

/** Finds the heartbeats of a 10-second, 12-lead ECG with HeartPy's code on the server; null when the leads do not agree. */
export async function countBeats(hz: number, leads: number[][], signal?: AbortSignal): Promise<{ rate: number; at: number[] } | null> {
  const response = await fetch(`${API_BASE_URL}/api/v1/ecg/beats`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hz, leads }),
    signal,
  });
  const body = response.ok ? ((await response.json()) as { rate?: unknown; at?: unknown }) : null;
  if (!body || !Array.isArray(body.at) || !(body.rate === null || typeof body.rate === "number")) throw new ApiError("The beats could not be counted.", response.status);
  return body.rate === null ? null : { rate: body.rate, at: body.at as number[] };
}

/** Works out the pulse from the forehead's colours with webcam-pulse-detector's code on the server. */
export async function workOutPulse(times: number[], colours: number[][], signal?: AbortSignal): Promise<number> {
  const response = await fetch(`${API_BASE_URL}/api/v1/pulse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ times, colours }),
    signal,
  });
  const bpm = response.ok ? ((await response.json()) as { bpm?: unknown }).bpm : null;
  if (typeof bpm !== "number" || !(bpm > 0)) throw new ApiError("The pulse could not be worked out.", response.status);
  return bpm;
}

/* ─── Research evaluations (PostgreSQL, research metadata only) ─── */

export interface ResearchEvaluationRow {
  version: string;
  serialization: string;
  cohort: string;
  cohort_name: string;
  cohort_role: string;
  n_patients: number;
  method: string;
  evaluated_on: string;
  source: string;
  metric: string;
  value: number;
}

export interface ResearchEvaluations {
  evaluations: ResearchEvaluationRow[];
  version_coverage: { version: string; serialization: string; calibration: string; evaluation_count: number; cohorts: string[] }[];
  unevaluated_cohorts: { code: string; name: string; country: string; n_patients: number; role: string }[];
}

/** GET /api/v1/research/evaluations. Rejects with ApiError (status 503 + code) when the database is unavailable. */
export async function fetchResearchEvaluations(signal?: AbortSignal): Promise<ResearchEvaluations> {
  const response = await fetch(`${API_BASE_URL}/api/v1/research/evaluations`, { signal });
  if (!response.ok) {
    let message = "Research data could not be loaded.";
    let code: string | undefined;
    try {
      const body = await response.json();
      message = typeof body.detail === "string" ? body.detail : message;
      code = typeof body.code === "string" ? body.code : undefined;
    } catch {
      // keep the generic message
    }
    throw new ApiError(message, response.status, code);
  }
  return response.json();
}

/* ─── Anonymous explanation feedback (MongoDB CRUD; no personal or clinical data) ─── */

export type FeedbackSection = "summary" | "why" | "audit";

export interface Feedback {
  id: string;
  helpful: boolean;
  section: FeedbackSection;
  model_version: string;
  created_at: string;
  updated_at: string;
}

/** Returned once, at creation: the token is what lets this browser change or withdraw the feedback. */
export interface CreatedFeedback extends Feedback {
  edit_token: string;
}

async function feedbackRequest<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/api/v1/feedback${path}`, init);
  if (!response.ok) {
    let message = "Feedback could not be saved.";
    let code: string | undefined;
    try {
      const body = await response.json();
      message = typeof body.detail === "string" ? body.detail : message;
      code = typeof body.code === "string" ? body.code : undefined;
    } catch {
      // keep the generic message
    }
    throw new ApiError(message, response.status, code);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Create: POST /api/v1/feedback (201). */
export function createFeedback(helpful: boolean, section: FeedbackSection, modelVersion: string): Promise<CreatedFeedback> {
  return feedbackRequest("", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ helpful, section, model_version: modelVersion }),
  });
}

/** Update: PATCH /api/v1/feedback/{id} with the edit token (200). */
export function updateFeedback(id: string, token: string, helpful: boolean): Promise<Feedback> {
  return feedbackRequest(`/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-Edit-Token": token },
    body: JSON.stringify({ helpful }),
  });
}

/** Delete: DELETE /api/v1/feedback/{id} with the edit token (204). */
export function deleteFeedback(id: string, token: string): Promise<void> {
  return feedbackRequest(`/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "X-Edit-Token": token } });
}
