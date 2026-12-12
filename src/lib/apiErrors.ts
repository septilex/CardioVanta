/**
 * Prediction-request failures as one predictable shape, so the assessment can always show a plain message, mark the
 * fields involved and keep the draft.
 *
 * Nothing here is rendered from a server object: every message is either fixed text below or a short, sanitised
 * string. FastAPI's 422 body (`{ detail: [{ loc, msg, type }, …] }`) is read only to find which of the 13 inputs
 * were rejected. Kept separate from api.ts (which tests replace with mocks) and free of React.
 */
import { FEATURE_METADATA, FEATURE_ORDER } from "../types/generated-features";
import type { PredictRequest } from "../types";
import { UNAVAILABLE_CODE } from "./predictionAvailability";

export type FieldId = keyof PredictRequest;

export type ApiErrorKind =
  | "validation" // 422: the service rejected one or more values
  | "bad_request" // 400
  | "unauthorized" // 401 / 403
  | "rate_limited" // 429
  | "unavailable" // 503 with the containment code: predictions are switched off
  | "server" // 5xx
  | "network" // the request never got a response
  | "timeout" // no response before the deadline
  | "malformed" // a response that is not the documented shape
  | "unknown";

export interface NormalizedApiError {
  kind: ApiErrorKind;
  /** Plain text for the form-level summary. Never contains a server object or stack trace. */
  message: string;
  /** Rejected inputs, with a plain message for each. Empty when no input can be identified. */
  fieldErrors: Partial<Record<FieldId, string>>;
  /** Whether sending the same values again could succeed. */
  retryable: boolean;
  status?: number;
}

const MESSAGES: Record<ApiErrorKind, string> = {
  validation: "The prediction service did not accept some of the values, so nothing was calculated. Correct the marked values and submit again.",
  bad_request: "The prediction service could not read this request, so nothing was calculated. Your values are kept; check them and submit again.",
  unauthorized: "The prediction service refused this request. Nothing was calculated. Your values are kept.",
  rate_limited: "Too many requests were sent in a short time. Nothing was calculated. Wait a moment, then try again; your values are kept.",
  unavailable: "Predictions are temporarily unavailable.",
  server: "The prediction service had a problem and could not calculate a result. Your values are kept; please try again.",
  network: "The prediction service could not be reached. Check your connection and try again; your values are kept.",
  timeout: "The prediction service took too long to respond. It may still be starting up, so please try again; your values are kept.",
  malformed: "The prediction service sent a response CardioVanta could not read, so no result is shown. Your values are kept; please try again.",
  unknown: "Something went wrong while sending the values. Nothing was calculated. Your values are kept; please try again.",
};

const RETRYABLE: Record<ApiErrorKind, boolean> = {
  validation: false,
  bad_request: false,
  unauthorized: false,
  rate_limited: true,
  unavailable: false,
  server: true,
  network: true,
  timeout: true,
  malformed: true,
  unknown: true,
};

export function messageFor(kind: ApiErrorKind): string {
  return MESSAGES[kind];
}

export function makeError(kind: ApiErrorKind, extra: Partial<NormalizedApiError> = {}): NormalizedApiError {
  return { kind, message: MESSAGES[kind], fieldErrors: {}, retryable: RETRYABLE[kind], ...extra };
}

const isField = (value: unknown): value is FieldId => typeof value === "string" && (FEATURE_ORDER as readonly string[]).includes(value);

/** A short, printable reason from a server message, or null. Strips Pydantic's "Value error, " prefix. */
function reasonFrom(msg: unknown): string | null {
  if (typeof msg !== "string") return null;
  const text = msg.replace(/^Value error,\s*/i, "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 160) return null;
  return text;
}

/** Which input a 422 entry refers to: its `loc` path, or a message that starts with the input's name. */
function fieldOf(entry: Record<string, unknown>): FieldId | null {
  if (Array.isArray(entry.loc)) {
    for (let i = entry.loc.length - 1; i >= 0; i--) if (isField(entry.loc[i])) return entry.loc[i] as FieldId;
  }
  const reason = reasonFrom(entry.msg);
  const lead = reason?.match(/^([a-z]+)\b/)?.[1];
  return isField(lead) ? lead : null;
}

function fieldMessage(field: FieldId, entry: Record<string, unknown>): string {
  const label = FEATURE_METADATA[field].label;
  const reason = reasonFrom(entry.msg)?.replace(new RegExp(`^${field}\\b`), label);
  return reason ? `Not accepted by the prediction service: ${reason}.` : `${label} was not accepted by the prediction service. Check the value.`;
}

/** Field errors from a FastAPI/Pydantic 422 `detail`, ignoring anything that is not the documented shape. */
export function fieldErrorsFrom(detail: unknown): Partial<Record<FieldId, string>> {
  const errors: Partial<Record<FieldId, string>> = {};
  if (!Array.isArray(detail)) return errors;
  for (const raw of detail) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const field = fieldOf(entry);
    if (field && !errors[field]) errors[field] = fieldMessage(field, entry);
  }
  return errors;
}

/**
 * The normalised error for a non-2xx prediction response. `body` is the parsed JSON (or undefined when the body was
 * not JSON). `unavailableCode` identifies the containment response, whose notice is shown as is when it is text.
 */
export function errorFromResponse(status: number, body: unknown, unavailableCode: string, unavailableNotice: string): NormalizedApiError {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (record.code === unavailableCode) {
    const notice = typeof record.detail === "string" && record.detail.trim() ? record.detail.trim() : unavailableNotice;
    return makeError("unavailable", { message: notice, status });
  }
  if (status === 422) {
    const fieldErrors = fieldErrorsFrom(record.detail);
    return makeError("validation", { fieldErrors, status });
  }
  if (status === 400) return makeError("bad_request", { status });
  if (status === 401 || status === 403) return makeError("unauthorized", { status });
  if (status === 429) return makeError("rate_limited", { status });
  if (status >= 500) return makeError("server", { status });
  return makeError("unknown", { status });
}

/** Whether a successful response has the fields the result screen depends on. */
export function isPredictResponse(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const prediction = (body as { prediction?: { probability?: unknown } }).prediction;
  const p = prediction?.probability;
  return typeof p === "number" && Number.isFinite(p) && p >= 0 && p <= 1;
}

/** A server-written message that is safe to show as is: plain, single-line-ish text of reasonable length. */
function plainMessage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || text.length > 300 || text.startsWith("[object") || /[{}<>]/.test(text)) return null;
  return text;
}

/**
 * Any thrown value as a NormalizedApiError. Recognises errors by shape, not by class, so it works with the real
 * ApiError (which carries `normalized`), an ApiError without it (other callers, test doubles), TimeoutError and
 * fetch's TypeError alike.
 */
export function normalizeError(err: unknown): NormalizedApiError {
  if (err && typeof err === "object") {
    const candidate = (err as { normalized?: unknown }).normalized;
    if (candidate && typeof candidate === "object" && typeof (candidate as NormalizedApiError).kind === "string") {
      const n = candidate as NormalizedApiError;
      return { ...makeError(n.kind), ...n, message: plainMessage(n.message) ?? messageFor(n.kind) };
    }
    const { name, status, code, message } = err as { name?: unknown; status?: unknown; code?: unknown; message?: unknown };
    if (name === "TimeoutError") return makeError("timeout");
    if (name === "TypeError") return makeError("network");
    // An ApiError-shaped value: classify by status and code; keep its message only when it is plain text.
    if (typeof status === "number") {
      const base = errorFromResponse(status, { code }, UNAVAILABLE_CODE, messageFor("unavailable"));
      return { ...base, message: plainMessage(message) ?? base.message };
    }
    // An ApiError without a status: CardioVanta's own client wrote its message, so show it when it is plain text.
    const ctor = (err as { constructor?: { name?: unknown } }).constructor?.name;
    if (name === "ApiError" || ctor === "ApiError") {
      const base = makeError("unknown");
      return { ...base, message: plainMessage(message) ?? base.message };
    }
  }
  return makeError("unknown");
}
