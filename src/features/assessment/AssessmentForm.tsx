"use client";

/**
 * The guided assessment: four input steps and a review step, then the result.
 *
 * - The form starts empty. "Use synthetic sample" fills every input with SAMPLE_PROFILE and marks each value as
 *   sample data until the person changes it, so a result can always say how much of it came from real entries.
 * - Validation is the contract's (src/lib/assessmentValidation.ts). A step is left only when its own fields are valid;
 *   generating validates every step, opens the first step with a problem and focuses that field. Nothing is sent
 *   while a value is missing or invalid. The API's Pydantic model stays authoritative.
 * - Inactive steps are `hidden`, so they are out of the tab order and the accessibility tree.
 * - Nothing entered here is stored: values live in this component's state only (see /privacy).
 */
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { predict, ApiError, warmUpPredictionService } from "../../lib/api";
import { TimeoutError, withTimeout } from "../../lib/async";
import { UNAVAILABLE_CODE } from "../../lib/predictionAvailability";
import { firstInvalid, validateFields, type AssessmentField, type FieldErrors } from "../../lib/assessmentValidation";
import type { PredictRequest } from "../../types";
import { CATEGORICAL_OPTIONS, FEATURE_ORDER, type CategoricalFeatureId, type FeatureId } from "../../types/generated-features";
import { Icon } from "../../components/ui/Icon";
import {
  EMPTY_VALUES,
  FIELD_GUIDE,
  INPUT_STAGES,
  REVIEW_INDEX,
  SAMPLE_PROFILE,
  SOURCE_LABEL,
  SPECIALIST_FIELDS,
  SPECIALIST_SOURCES,
  STAGES,
  developmentRangeText,
  unitOf,
  type FormValues,
} from "./fields";
import { displayValue, isCategorical, outsideDevelopmentRange, type AssessmentRun, type Origin } from "./format";
import { ResultsView, type ResultTab } from "./ResultsView";

/** Show the "starting the model" notice after this long. */
const SLOW_NOTICE_MS = 5_000;
/** Give up on a prediction request after this long (a serverless cold start can be slow). */
const REQUEST_TIMEOUT_MS = 75_000;

/** An error shown in the form. "unavailable" is the API's containment response: retrying cannot help. */
interface FormError {
  message: string;
  kind: "unavailable" | "retryable";
}

// Categorical options come from the generated contract; codes the source data used for missing values (ca 4,
// thal 0) are valid API inputs but not clinical findings, so the form does not offer them.
const CLINICAL_ORDER: Partial<Record<CategoricalFeatureId, readonly number[]>> = {
  restecg: [1, 2, 0], // Normal, ST-T wave abnormality, LVH
  slope: [2, 1, 0], // Upsloping, Flat, Downsloping
  thal: [2, 1, 3], // Normal, Fixed defect, Reversible defect
};
const isNotRecorded = (meaning: string | null) => meaning != null && meaning.startsWith("missing in the source data");

export function renderOptions(feature: CategoricalFeatureId) {
  const options = CATEGORICAL_OPTIONS[feature].filter((o) => !isNotRecorded(o.clinical_meaning));
  const order = CLINICAL_ORDER[feature];
  const sorted = order ? [...options].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)) : options;
  return sorted.map((o) => (
    <option key={o.code} value={o.code}>
      {o.display_label}
    </option>
  ));
}

/** A cleared field holds NaN; show it as empty, never as "NaN". */
const shown = (value: number) => (Number.isNaN(value) ? "" : value);

/** Inline, announced error for one field. Rendered only when the field has a problem. */
export function FieldError({ field, errors }: { field: AssessmentField; errors: FieldErrors }) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p className="cv-field-error ax-field-error" id={`${field}-error`} role="alert">
      {message}
    </p>
  );
}

export function AssessmentForm() {
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [origin, setOrigin] = useState<Origin>({});
  const [currentStage, setCurrentStage] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [run, setRun] = useState<AssessmentRun | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [resultTab, setResultTab] = useState<ResultTab>("summary");
  const abortControllerRef = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Start the serverless model as soon as the page opens (no clinical data is sent).
  useEffect(() => {
    warmUpPredictionService();
  }, []);

  // Focus a field once the step that holds it has rendered.
  const pendingFieldFocus = useRef<AssessmentField | null>(null);
  const focusField = useCallback((field: AssessmentField) => {
    pendingFieldFocus.current = field;
    requestAnimationFrame(() => {
      const element = document.getElementById(field);
      if (element && !element.closest("[hidden]")) {
        element.focus();
        pendingFieldFocus.current = null;
      }
    });
  }, []);
  useLayoutEffect(() => {
    const field = pendingFieldFocus.current;
    const element = field && document.getElementById(field);
    if (element && !element.closest("[hidden]")) {
      element.focus();
      pendingFieldFocus.current = null;
    }
  }, [currentStage, fieldErrors]);

  /** Move to a step and put the keyboard at its heading, as a page change would. */
  const showStage = useCallback((index: number, focusHeading = true) => {
    setCurrentStage(index);
    if (focusHeading) requestAnimationFrame(() => headingRef.current?.focus());
  }, []);

  /* ─── Values ─── */

  const handleChange = useCallback((event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = event.target;
    const field = name as FeatureId;
    const parsed = value === "" ? Number.NaN : event.target.tagName === "SELECT" ? parseInt(value, 10) : parseFloat(value);
    setValues((prev) => ({ ...prev, [field]: parsed }));
    setOrigin((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    // An edited field is re-checked when the person next continues or generates; drop its stale message now.
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const fillSample = useCallback(() => {
    setValues({ ...SAMPLE_PROFILE });
    setOrigin(Object.fromEntries(FEATURE_ORDER.map((id) => [id, "sample"])) as Origin);
    setFieldErrors({});
    setError(null);
  }, []);

  const handleReset = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setValues(EMPTY_VALUES);
    setOrigin({});
    setFieldErrors({});
    setRun(null);
    setError(null);
    setLoading(false);
    setSlow(false);
    setShowResults(false);
    showStage(0, false);
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      try {
        window.scrollTo({ top: 0 });
      } catch {
        // not available in some test environments
      }
    }
  }, [showStage]);

  /* ─── Steps ─── */

  const goNext = useCallback(() => {
    if (currentStage >= REVIEW_INDEX) return;
    // A step is only left once its own fields are valid.
    const fields = STAGES[currentStage].fieldKeys;
    const errors = validateFields(fields, values as PredictRequest);
    const first = fields.find((f) => errors[f]);
    if (first) {
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      focusField(first);
      return;
    }
    showStage(currentStage + 1);
  }, [currentStage, values, focusField, showStage]);

  const goPrev = useCallback(() => {
    if (currentStage > 0) showStage(currentStage - 1);
  }, [currentStage, showStage]);

  const goToStep = useCallback(
    (index: number) => {
      setShowResults(false);
      showStage(index);
    },
    [showStage],
  );

  /* ─── Prediction ─── */

  // Sends the current inputs. Shared by the form's submit and the error banner's "Try again".
  const runPrediction = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const sent = { inputs: values, origin };

    setLoading(true);
    setError(null);
    setSlow(false);
    // Callback: after a few seconds, show the "starting the model" notice. Nothing waits on it.
    const slowId = setTimeout(() => setSlow(true), SLOW_NOTICE_MS);

    try {
      // The request races a deadline; on timeout it is aborted. A serverless cold start can be slow.
      const response = await withTimeout(predict(values as PredictRequest, controller.signal), REQUEST_TIMEOUT_MS, controller);
      setRun({ response, ...sent });
      setResultTab("summary");
      setShowResults(true);
    } catch (err: unknown) {
      if (err instanceof TimeoutError) {
        setError({
          message: "The prediction service took too long to respond. It may still be starting up, so please try again.",
          kind: "retryable",
        });
        return;
      }
      // Aborted because the person cleared the form or sent a newer request: not an error to show.
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof ApiError) {
        setError({ message: err.message, kind: err.code === UNAVAILABLE_CODE ? "unavailable" : "retryable" });
      } else {
        setError({
          message: "An unexpected error occurred while contacting the prediction service. Please check your connection.",
          kind: "retryable",
        });
      }
    } finally {
      clearTimeout(slowId);
      if (abortControllerRef.current === controller) {
        setLoading(false);
        setSlow(false);
      }
    }
  }, [values, origin]);

  const handleSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      if (loading) return;
      // Enter on an input step moves on; only the review step sends.
      if (currentStage < REVIEW_INDEX) {
        goNext();
        return;
      }
      // Validate every step before sending anything; open the step with the first problem and focus that field.
      const problem = firstInvalid(INPUT_STAGES.map((s) => s.fieldKeys), values as PredictRequest);
      if (problem) {
        setFieldErrors(problem.errors);
        showStage(problem.step, false);
        focusField(problem.field);
        return;
      }
      setFieldErrors({});
      void runPrediction();
    },
    [loading, currentStage, goNext, values, showStage, focusField, runPrediction],
  );

  /* ─── Derived ─── */

  const entered = FEATURE_ORDER.filter((id) => !Number.isNaN(values[id]));
  const sampleCount = Object.keys(origin).length;
  const stageEntered = (keys: FeatureId[]) => keys.filter((id) => !Number.isNaN(values[id])).length;
  const outside = useMemo(() => FEATURE_ORDER.filter((id) => outsideDevelopmentRange(id, values[id])), [values]);
  const stage = STAGES[currentStage];
  const onReview = currentStage === REVIEW_INDEX;

  const statusText = loading
    ? slow
      ? "The prediction service is waking up after a quiet period. The first estimate can take up to a minute; later ones are almost instant."
      : "Waiting for the model…"
    : onReview
      ? entered.length === FEATURE_ORDER.length
        ? "All 13 inputs ready. Nothing is sent until you generate the estimate."
        : `${FEATURE_ORDER.length - entered.length} of 13 inputs still need a value.`
      : "";

  const invalidProps = (field: AssessmentField) =>
    fieldErrors[field]
      ? { "aria-invalid": true as const, "aria-describedby": `${field}-help ${field}-error` }
      : { "aria-invalid": false as const, "aria-describedby": `${field}-help` };

  /* ─── Render ─── */

  const renderField = (id: FeatureId) => {
    const guide = FIELD_GUIDE[id];
    const specialist = SPECIALIST_SOURCES.has(guide.source);
    const range = developmentRangeText(id);
    const unit = unitOf(id);
    return (
      <div className="ax-field" key={id}>
        <div className="ax-field-top">
          <label className="cv-label" htmlFor={id}>
            {guide.label}
          </label>
          {origin[id] && (
            <span className="cv-tag cv-tag--sample" title="Filled from the synthetic sample profile">
              Sample
            </span>
          )}
        </div>
        <p className="ax-field-source">
          <Icon name={specialist ? "flask" : "ruler"} width={14} height={14} />
          {SOURCE_LABEL[guide.source]}
          {specialist && <span className="ax-specialist">Specialist test</span>}
        </p>
        {isCategorical(id) ? (
          <select
            className="cv-select"
            id={id}
            name={id}
            value={shown(values[id])}
            onChange={handleChange}
            required
            {...invalidProps(id)}
          >
            <option value="" disabled>
              Select…
            </option>
            {renderOptions(id)}
          </select>
        ) : (
          <div className="cv-input-group">
            <input
              className="cv-input"
              type="number"
              inputMode="decimal"
              id={id}
              name={id}
              value={shown(values[id])}
              onChange={handleChange}
              required
              min={id === "age" ? 0 : undefined}
              step={guide.step}
              placeholder={guide.placeholder}
              {...invalidProps(id)}
            />
            {unit && <span className="cv-input-unit">{unit}</span>}
          </div>
        )}
        <FieldError field={id} errors={fieldErrors} />
        <p className="cv-help" id={`${id}-help`}>
          {guide.help}
          {range && <span className="ax-range"> {range}.</span>}
        </p>
        {outsideDevelopmentRange(id, values[id]) && (
          <p className="ax-field-note">Outside the development data: the estimate will be flagged as less certain.</p>
        )}
      </div>
    );
  };

  return (
    <div className="ax-layout">
      <aside className="ax-rail" aria-label="Assessment progress">
        <p className="ax-rail-count">
          <span className="cv-num">{entered.length}</span> of 13 inputs entered
        </p>
        <div className="ax-rail-bar" aria-hidden="true">
          <span style={{ width: `${(entered.length / 13) * 100}%` }} />
        </div>
        <nav aria-label="Assessment steps">
          <ol className="ax-steps">
            {STAGES.map((s, i) => {
              const done = s.fieldKeys.length > 0 && stageEntered(s.fieldKeys) === s.fieldKeys.length;
              const state = i === currentStage && !showResults ? "current" : done ? "done" : "todo";
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className="ax-step"
                    data-state={state}
                    aria-current={state === "current" ? "step" : undefined}
                    onClick={() => goToStep(i)}
                  >
                    <span className="ax-step-mark" aria-hidden="true">
                      {state === "done" ? <Icon name="check" width={14} height={14} /> : s.num}
                    </span>
                    <span className="ax-step-text">
                      <span className="ax-step-title">
                        <span className="sr-only">Step {s.num}: </span>
                        {s.title}
                      </span>
                      <span className="ax-step-sub">
                        {s.fieldKeys.length
                          ? `${stageEntered(s.fieldKeys)} of ${s.fieldKeys.length} entered`
                          : "Check and generate"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="ax-rail-note">
          <h2>Before you start</h2>
          <p>
            {SPECIALIST_FIELDS.length} of the 13 inputs come from specialist tests: an exercise ECG, coronary
            fluoroscopy and a thallium scan. Without them the model cannot run.
          </p>
          <p>
            <Link href="/learn#measurements">What each measurement is</Link>
          </p>
        </div>
      </aside>

      <div className="ax-workspace">
        {showResults && run ? (
          <ResultsView
            run={run}
            tab={resultTab}
            onTabChange={setResultTab}
            onEdit={() => setShowResults(false)}
            onNew={handleReset}
          />
        ) : (
          <>
            <div className="ax-toolbar" role="group" aria-label="Form tools">
              <button type="button" className="cv-btn cv-btn--secondary cv-btn--sm" onClick={fillSample} disabled={loading}>
                <Icon name="sample" width={16} height={16} />
                Use synthetic sample
              </button>
              <button type="button" className="cv-btn cv-btn--ghost cv-btn--sm" onClick={handleReset}>
                <Icon name="refresh" width={16} height={16} />
                Clear all
              </button>
              {run && !loading && (
                <button type="button" className="cv-btn cv-btn--ghost cv-btn--sm" onClick={() => setShowResults(true)}>
                  View last result
                </button>
              )}
            </div>
            {sampleCount > 0 && (
              <div className="ax-sample-banner" role="note">
                <Icon name="sample" width={18} height={18} />
                <p>
                  <strong>
                    {sampleCount === 13 ? "All 13 values are" : `${sampleCount} of 13 values are`} synthetic sample
                    data,
                  </strong>{" "}
                  not measurements from a person. Replace them with real values, or keep them to explore how the
                  model responds.
                </p>
              </div>
            )}

            <form className="ax-card" onSubmit={handleSubmit} noValidate aria-busy={loading} aria-labelledby="ax-step-title">
              <div className="ax-card-head">
                <p className="ax-step-eyebrow">
                  Step {stage.num} of {String(STAGES.length).padStart(2, "0")}
                </p>
                <h2 id="ax-step-title" ref={headingRef} tabIndex={-1}>
                  {stage.title}
                </h2>
                <p className="ax-card-desc">{stage.desc}</p>
              </div>

              {error && (
                <div className={error.kind === "unavailable" ? "ax-error is-paused" : "ax-error"} role="alert">
                  <Icon name="alert" width={20} height={20} />
                  <p>{error.message}</p>
                  {error.kind === "retryable" && (
                    <button type="button" className="cv-btn cv-btn--secondary cv-btn--sm" onClick={() => void runPrediction()} disabled={loading}>
                      Try again
                    </button>
                  )}
                </div>
              )}

              {INPUT_STAGES.map((s, i) => (
                <fieldset key={s.id} className="ax-fields" hidden={currentStage !== i} aria-labelledby="ax-step-title">
                  {s.fieldKeys.map(renderField)}
                </fieldset>
              ))}

              <section className="ax-review" hidden={!onReview} aria-label="Review your inputs">
                {sampleCount > 0 && (
                  <p className="ax-review-summary">
                    {sampleCount === 13
                      ? "Every value below is synthetic sample data. The result will say so."
                      : `${sampleCount} value${sampleCount === 1 ? " is" : "s are"} synthetic sample data. The result will say so.`}
                  </p>
                )}
                {outside.length > 0 && (
                  <p className="ax-review-summary is-caution">
                    {outside.length === 1 ? "One value lies" : `${outside.length} values lie`} outside the development
                    data. The estimate will be flagged as less certain.
                  </p>
                )}
                {INPUT_STAGES.map((s, i) => (
                  <div className="ax-review-group" key={s.id}>
                    <div className="ax-review-head">
                      <h3>{s.title}</h3>
                      <button type="button" className="cv-btn cv-btn--ghost cv-btn--sm" onClick={() => goToStep(i)}>
                        <Icon name="edit" width={16} height={16} />
                        Edit<span className="sr-only"> {s.title}</span>
                      </button>
                    </div>
                    <dl className="ax-review-list">
                      {s.fieldKeys.map((id) => (
                        <div key={id} data-missing={Number.isNaN(values[id]) || undefined}>
                          <dt>{FIELD_GUIDE[id].label}</dt>
                          <dd>
                            <span className="cv-num">{displayValue(id, values[id])}</span>
                            {origin[id] && <span className="cv-tag cv-tag--sample cv-tag--plain">Sample</span>}
                            {outsideDevelopmentRange(id, values[id]) && (
                              <span className="cv-tag cv-tag--caution cv-tag--plain">Outside development data</span>
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </section>

              <div className="ax-actions">
                {currentStage > 0 && (
                  <button type="button" className="cv-btn cv-btn--ghost" onClick={goPrev}>
                    <Icon name="arrowLeft" width={18} height={18} />
                    Previous
                  </button>
                )}
                <p className="ax-status" role="status">
                  {statusText}
                </p>
                {!onReview && (
                  <button type="button" className="cv-btn cv-btn--primary" onClick={goNext}>
                    Continue
                    <Icon name="arrowRight" width={18} height={18} />
                  </button>
                )}
                <div className="ax-submit" hidden={!onReview}>
                  <button type="submit" className="cv-btn cv-btn--primary" disabled={loading} aria-busy={loading}>
                    {loading && <span className="cv-spinner" aria-hidden="true" />}
                    {loading ? "Generating estimate…" : "Generate estimate"}
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
