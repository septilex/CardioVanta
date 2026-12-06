"use client";

/**
 * CardioVanta Assessment Studio (Phase 1).
 *
 * Discover → four guided stages (Patient Profile, Vitals & Laboratory, Exercise Response, Diagnostic Markers) →
 * Review → result. All 13 inputs keep the names, codes, units and validation of the generated clinical contract
 * (contracts/feature_schema.v2.json). The form starts empty: no measurement is defaulted or guessed. One request is
 * sent to POST /api/v1/predict, only from the review step and only when every value is valid.
 *
 * The result panel stays in this file on purpose: backend/tests/test_r0_outcome_semantics.py checks the
 * disease-positive outcome and threshold wording in this page source, and the categorical choice-card markup.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "framer-motion";
import { predict, ApiError, warmUpPredictionService } from "../../lib/api";
import type { PredictRequest, PredictResponse } from "../../types";
import { CATEGORICAL_LABELS, CATEGORICAL_OPTIONS, DEVELOPMENT_RANGES, type CategoricalFeatureId } from "../../types/generated-features";
import AIExplanation from "./AIExplanation";
import ExplanationFeedback from "./ExplanationFeedback";
import PredictionsUnavailable from "./PredictionsUnavailable";
import { PREDICTION_AVAILABILITY, UNAVAILABLE_CODE } from "../../lib/predictionAvailability";
import { MotionProvider } from "../../components/motion/MotionProvider";
import { AnimatedNumber } from "../../components/motion/AnimatedNumber";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { NAV_ITEMS } from "../../components/shell/AppNav";
import { panelSwap } from "../../lib/motion";
import { describeEstimate } from "../../lib/clinicalFormat";
import { TimeoutError, withTimeout } from "../../lib/async";
import { AGE_INPUT_LIMITS, firstInvalid, validateFields, type AssessmentField, type FieldErrors } from "../../lib/assessmentValidation";
import { DiscoverScreen } from "./studio/DiscoverScreen";
import { ReviewScreen } from "./studio/ReviewScreen";
import { AssessmentJourney } from "./studio/components/AssessmentJourney";
import { ClinicalChoiceGroup, type ChoiceOption } from "./studio/components/ClinicalChoiceCard";
import { ContextualFieldGuide } from "./studio/components/ContextualFieldGuide";
import { MeasurementCard } from "./studio/components/MeasurementCard";
import { MeasurementSummary } from "./studio/components/MeasurementSummary";
import { NumericMeasurementControl } from "./studio/components/NumericMeasurementControl";
import { StageHeader } from "./studio/components/StageHeader";
import { StSegmentDiagram } from "./studio/components/StSegmentDiagram";
import {
  EMPTY_VALUES,
  FIELD_GUIDE,
  REVIEW_INDEX,
  STAGES,
  STEP,
  SYNTHETIC_SAMPLE,
  TOTAL_STEPS,
  answeredCount,
  developmentRange,
  meaningText,
  stageOf,
  unitOf,
  type FieldId,
  type FormValues,
} from "./studio/fields";
import "./studio/studio.css";

/** Show the "starting the model" notice after this long. */
const SLOW_NOTICE_MS = 5_000;
/** Give up on a prediction request after this long (a serverless cold start can be slow). */
const REQUEST_TIMEOUT_MS = 75_000;

/** Field labels, shown on each control and in the review. */
const LABELS: Record<FieldId, string> = {
  age: "Age",
  sex: "Sex",
  trestbps: "Resting Blood Pressure",
  chol: "Serum Cholesterol",
  fbs: "Fasting Blood Sugar > 120 mg/dl",
  restecg: "Resting ECG Results",
  thalach: "Maximum Heart Rate Achieved",
  exang: "Exercise Induced Angina",
  oldpeak: "ST Depression Induced by Exercise",
  slope: "Slope of Peak Exercise ST Segment",
  cp: "Chest Pain Type",
  ca: "Number of Major Vessels",
  thal: "Thallium Stress Test",
};

/* ═══════════════════════════════════════════════════════════════════════════
   CATEGORICAL OPTIONS (from the generated contract; never hand-copied)
   ═══════════════════════════════════════════════════════════════════════════ */

// The contract records each code's verification status. Contract 2.1.0 (patient-matched): the training codes are
// not in clinical order, so a few selects list their options in the usual clinical order. Codes are unchanged.
const CLINICAL_ORDER: Partial<Record<CategoricalFeatureId, readonly number[]>> = {
  restecg: [1, 2, 0], // Normal, ST-T wave abnormality, LVH
  slope: [2, 1, 0], // Upsloping, Flat, Downsloping
  thal: [2, 1, 3], // Normal, Fixed defect, Reversible defect
};

// Codes that patient matching identified as missing values in the source data (ca 4, thal 0).
// They are valid API inputs, but they are not clinical findings, so the form does not offer them.
const isNotRecorded = (meaning: string | null) => meaning != null && meaning.startsWith("missing in the source data");

/**
 * The contract's options for a coded input, as choice cards: missing-value codes dropped, clinical order applied,
 * nothing pre-selected. Labels and meanings come from CATEGORICAL_OPTIONS[feature]; none is hand-written here.
 */
function choiceOptions(feature: CategoricalFeatureId): ChoiceOption[] {
  const options = CATEGORICAL_OPTIONS[feature].filter((o) => !isNotRecorded(o.clinical_meaning));
  const order = CLINICAL_ORDER[feature];
  const sorted = order ? [...options].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)) : options;
  return sorted.map((o) => ({ code: o.code, label: o.display_label, meaning: meaningText(o.clinical_meaning) }));
}

/** A value as a person reads it: the contract's option label for coded inputs, or the number with its unit. */
function formatValue(id: FieldId, value: number): string {
  if (!Number.isFinite(value)) return "Not entered";
  if (id in CATEGORICAL_LABELS) return CATEGORICAL_LABELS[id as CategoricalFeatureId][value] ?? `Code ${value}`;
  const unit = unitOf(id);
  return unit ? `${value} ${unit}` : String(value);
}

/** True when a continuous value lies outside the range seen in the development data (the API flags the same). */
function outsideRange(id: FieldId, value: number): boolean {
  if (!(id in DEVELOPMENT_RANGES) || !Number.isFinite(value)) return false;
  const range = DEVELOPMENT_RANGES[id as keyof typeof DEVELOPMENT_RANGES];
  return value < range.min || value > range.max;
}

/**
 * An error shown in the form. "unavailable" is the API's structured containment response (predictions switched
 * off server-side): retrying cannot help, so no retry is offered.
 */
interface FormError {
  message: string;
  kind: "unavailable" | "retryable";
}

/* ═══════════════════════════════════════════════════════════════════════════
   RESULTS PANEL
   ═══════════════════════════════════════════════════════════════════════════ */

type ResultTab = "summary" | "why" | "audit";

const COUNT_DELAY = 0.25;
const formatPercentFrame = (n: number) => n.toFixed(1);

// Human-readable threshold status. The API's class is disease-positive:
// class 1 = P(CAD present) >= threshold, class 0 = below it. Unknown statuses fall back to the raw text.
function describeThreshold(prediction: PredictResponse["prediction"] | undefined): string {
  if (!prediction || !prediction.threshold_status) {
    return "No validated decision threshold is configured. Probability only.";
  }
  if (prediction.threshold_status === "no_validated_production_threshold_configured") {
    return "No validated decision threshold is configured. Probability only.";
  }
  if (prediction.threshold_status === "mathematical_model_operating_point" && prediction.threshold_applied != null) {
    const pct = (prediction.threshold_applied * 100).toFixed(0);
    return prediction.class === 1
      ? `At or above the ${pct}% operating point: classified as CAD present (mathematical operating point, not a diagnosis).`
      : `Below the ${pct}% operating point: classified as CAD absent (mathematical operating point, not a diagnosis).`;
  }
  return prediction.threshold_status;
}

/** How the model's disease-present label was established, in plain words (metadata.outcome_mapping). */
function describeOutcomeMapping(mapping: string | undefined): string | null {
  if (mapping === "interim_legacy_inverted_target_mapping") {
    return (
      "Outcome mapping: interim. The model was trained on a dataset whose target column is inverted relative to the " +
      "original UCI definition, so CardioVanta maps it back explicitly. One-to-one patient matching against the UCI " +
      "Cleveland records supports this mapping; one count discrepancy (164 vs 165 patients without disease) is unresolved."
    );
  }
  if (mapping === "explicit_package_metadata") return "Outcome mapping: declared explicitly in the model package metadata.";
  return null;
}

const nameOf = (feature: string) => LABELS[feature as FieldId] ?? feature;

interface ResultsPanelProps {
  result: PredictResponse;
  tab: ResultTab;
  onTabChange: (tab: ResultTab) => void;
  onEdit: () => void;
  onNew: () => void;
  sample: boolean;
}

function ResultsPanel({ result, tab, onTabChange, onEdit, onNew, sample }: ResultsPanelProps) {
  // When the result replaces the form, move keyboard focus (and the view) to its heading.
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);
  const tabs = (
    [
      ["summary", "Result", true],
      ["why", "Why", !!result.shap_equivalent_explanation],
      ["audit", "Technical audit", !!result.explanation],
    ] as const
  ).filter(([, , show]) => show);

  return (
    <m.section id="result-section" className="st-results" aria-label="Analysis results" variants={panelSwap} initial="initial" animate="animate" exit="exit">
      <div className="st-results-bar">
        <h1 className="st-results-title" ref={titleRef} tabIndex={-1}>
          Your result
        </h1>
        <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={onEdit}>
          <span aria-hidden="true">←</span> Edit inputs
        </button>
        <button type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={onNew}>
          New assessment
        </button>
      </div>
      {sample && (
        <p className="st-sample-banner" role="note">
          <strong>Sample data.</strong> This result was generated from synthetic sample values. It describes no real person.
        </p>
      )}
      <ResultTabs tabs={tabs.map(([id, label]) => [id, label] as const)} active={tab} onChange={onTabChange} />
      <div className="st-results-body">
        <SummaryPanel result={result} active={tab === "summary"} />
        {result.shap_equivalent_explanation && <WhyPanel shap={result.shap_equivalent_explanation} active={tab === "why"} />}
        {result.explanation && <AuditPanel explanation={result.explanation} active={tab === "audit"} />}
      </div>
      <div className="st-results-extras">
        {result.metadata?.package_version && <ExplanationFeedback section={tab} modelVersion={result.metadata.package_version} />}
        <div className="st-ai">
          <AIExplanation result={result} />
        </div>
      </div>
    </m.section>
  );
}

/* Tabs: roving tab index, arrow keys, Home and End (WAI-ARIA tabs pattern). */
function ResultTabs({ tabs, active, onChange }: { tabs: (readonly [ResultTab, string])[]; active: ResultTab; onChange: (tab: ResultTab) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const ids = tabs.map(([id]) => id);
    const index = ids.indexOf(active);
    let next: ResultTab | undefined;
    if (e.key === "ArrowRight") next = ids[(index + 1) % ids.length];
    else if (e.key === "ArrowLeft") next = ids[(index - 1 + ids.length) % ids.length];
    else if (e.key === "Home") next = ids[0];
    else if (e.key === "End") next = ids[ids.length - 1];
    if (!next) return;
    e.preventDefault();
    onChange(next);
    listRef.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };
  return (
    <div className="st-tabs" role="tablist" aria-label="Result views" ref={listRef} onKeyDown={onKeyDown}>
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`ax-tab-${id}`}
          data-tab={id}
          aria-selected={active === id}
          aria-controls={`ax-tabpanel-${id}`}
          tabIndex={active === id ? 0 : -1}
          className="st-tab"
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Top features by contribution in one direction, named the way the form names them. */
function topFactors(result: PredictResponse, direction: 1 | -1, count = 3): string[] {
  const contributions = (result.shap_equivalent_explanation ?? result.explanation)?.contributions;
  if (!contributions) return [];
  return (Object.entries(contributions) as [string, number][])
    .filter(([, v]) => v * direction > 0)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, count)
    .map(([k]) => nameOf(k));
}

function SummaryPanel({ result, active }: { result: PredictResponse; active: boolean }) {
  const probability = result.prediction?.probability;
  const { percentText } = describeEstimate(probability);
  const position = probability != null && Number.isFinite(probability) ? Math.min(100, Math.max(0, probability * 100)) : null;
  const up = topFactors(result, 1);
  const down = topFactors(result, -1);
  const outside = result.development_range_warning?.outside_development_range;
  const outsideList = (result.development_range_warning?.features || []).map(nameOf).join(", ");
  const mapping = describeOutcomeMapping(result.metadata?.outcome_mapping);

  return (
    <div role="tabpanel" id="ax-tabpanel-summary" aria-labelledby="ax-tab-summary" hidden={!active} className="st-panel">
      <section className="st-res-hero" aria-labelledby="st-res-label">
        <p id="st-res-label" className="st-res-label">
          Modelled probability of significant obstructive CAD
        </p>
        <p className="st-res-figure">
          {probability != null ? (
            <>
              <AnimatedNumber className="st-res-number" value={probability * 100} format={formatPercentFrame} delay={COUNT_DELAY} />
              <span className="st-res-unit" aria-hidden="true">%</span>
              <span className="sr-only">{percentText}%</span>
            </>
          ) : (
            <>--%</>
          )}
        </p>
        <p className="st-res-sentence">
          The model estimates a <strong>{percentText}%</strong> probability of existing significant obstructive coronary
          artery disease for this input profile.
        </p>
        {position !== null && (
          <div className="st-scale" aria-hidden="true">
            <div className="st-scale-track">
              <span className="st-scale-marker" style={{ left: `${position}%` }} />
            </div>
            <div className="st-scale-labels">
              <span>0%</span>
              <span>50%</span>
              <span>100%</span>
            </div>
          </div>
        )}
        <p className="st-res-threshold ax-result-threshold">{describeThreshold(result.prediction)}</p>
      </section>

      {outside && (
        <div className="st-callout st-callout--caution" role="note">
          <strong>Treat this estimate with extra caution.</strong> Some values are outside the range the model learned from,
          so it is less certain for this profile.
          <span className="st-fine">Development Range Guardrail: Features outside observed development-data range: {outsideList}.</span>
        </div>
      )}

      <div className="st-res-cards">
        <article className="st-card">
          <h3>What this number means</h3>
          <p>
            <strong>Significant obstructive coronary artery disease</strong> means at least one major coronary artery is
            narrowed by more than half, as confirmed by angiography in the data the model learned from.
          </p>
          <p>
            Based on the provided profile, the research model estimates a <strong>{percentText}%</strong> probability that
            significant obstructive coronary artery disease is currently present. This is a research and educational
            estimate, not a diagnosis or a prediction of future cardiovascular events. The model is not clinically validated.
          </p>
          <p className="st-fine">
            Who the model learned from: 242 patients from a 1980s study at one US hospital, all referred for coronary
            angiography, usually because of symptoms. About 46 in 100 of them had the disease, far more than in the general
            population.
          </p>
        </article>
        <article className="st-card">
          <h3>What moved this estimate</h3>
          {up.length > 0 && (
            <div className="st-factors">
              <span className="st-chip st-chip--up">Pushed it up</span>
              <ul>{up.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
          {down.length > 0 && (
            <div className="st-factors">
              <span className="st-chip st-chip--down">Pushed it down</span>
              <ul>{down.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
          <p className="st-fine">This shows how the model reacted to these numbers. It does not show what causes heart disease.</p>
        </article>
        <article className="st-card st-card--action">
          <h3>What to do with it</h3>
          <ul>
            <li>Use it to start a conversation with a doctor, not as an answer.</li>
            <li>It cannot confirm or rule out heart disease on its own.</li>
            <li>
              <strong>Chest pain, breathlessness or fainting right now?</strong> Call your local emergency number.
            </li>
          </ul>
        </article>
      </div>

      <dl className="st-model-meta">
        <div>
          <dt>Model</dt>
          <dd>
            {result.metadata?.model_type ?? "Unknown"} · package {result.metadata?.package_version ?? "unknown"} ·{" "}
            {result.metadata?.calibration_method ?? "unknown"} calibration
          </dd>
        </div>
        {mapping && (
          <div>
            <dt>Outcome orientation</dt>
            <dd>{mapping}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function ContributionRows({ entries, max, digits }: { entries: [string, number][]; max: number; digits: number }) {
  return (
    <ol className="st-bars">
      {entries.map(([feature, value]) => {
        const up = value > 0;
        const width = Math.min(100, Math.round((Math.abs(value) / max) * 100));
        return (
          <li key={feature} className={up ? "is-up" : "is-down"}>
            <span className="st-bar-label">{nameOf(feature)}</span>
            <span className="st-bar-track" aria-hidden="true">
              <span className="st-bar-fill" style={{ width: `${width}%` }} />
            </span>
            <span className="st-bar-value st-num">
              {up ? "+" : ""}
              {value.toFixed(digits)}
              <span className="sr-only">{up ? ", toward CAD present" : value < 0 ? ", toward CAD absent" : ", no effect"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function WhyPanel({ shap, active }: { shap: NonNullable<PredictResponse["shap_equivalent_explanation"]>; active: boolean }) {
  const entries = Object.entries(shap.contributions) as [string, number][];
  const increasing = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const decreasing = entries.filter(([, v]) => v <= 0).sort((a, b) => a[1] - b[1]);
  const max = Math.max(...entries.map(([, v]) => Math.abs(v)), 1e-9);
  return (
    <div role="tabpanel" id="ax-tabpanel-why" aria-labelledby="ax-tab-why" hidden={!active} className="st-panel">
      <div className="st-panel-head">
        <h2>Why the model responded this way</h2>
        <p>
          <strong>Important notice:</strong> these are model-attribution signals, not medical causes or a diagnosis. They
          show how the uncalibrated explanation model weighted each input toward or away from CAD presence, relative to its
          baseline (log-odds). They do not exactly decompose the calibrated probability above.
        </p>
      </div>
      <div className="st-why-grid">
        <section className="st-card" aria-labelledby="st-why-up">
          <h3 id="st-why-up" className="st-why-title is-up">
            <span aria-hidden="true">↑</span> Factors pushing the model toward CAD present
          </h3>
          {increasing.length ? <ContributionRows entries={increasing} max={max} digits={3} /> : <p className="st-fine">No increasing factors</p>}
        </section>
        <section className="st-card" aria-labelledby="st-why-down">
          <h3 id="st-why-down" className="st-why-title is-down">
            <span aria-hidden="true">↓</span> Factors pushing the model toward CAD absent
          </h3>
          {decreasing.length ? <ContributionRows entries={decreasing} max={max} digits={3} /> : <p className="st-fine">No decreasing factors</p>}
        </section>
      </div>
    </div>
  );
}

function AuditPanel({ explanation, active }: { explanation: PredictResponse["explanation"]; active: boolean }) {
  const entries = (Object.entries(explanation.contributions) as [string, number][]).sort(([, a], [, b]) => Math.abs(b) - Math.abs(a));
  const max = Math.max(...entries.map(([, v]) => Math.abs(v)), 1e-9);
  return (
    <div role="tabpanel" id="ax-tabpanel-audit" aria-labelledby="ax-tab-audit" hidden={!active} className="st-panel">
      <div className="st-panel-head">
        <h2>Technical Audit (Logistic Regression)</h2>
        <p>{explanation.note || "Linear feature contributions moving the underlying decision function log-odds."}</p>
      </div>
      <section className="st-card">
        <ContributionRows entries={entries} max={max} digits={4} />
        <p className="st-fine">
          Intercept {explanation.intercept.toFixed(4)} · decision function {explanation.decision_function_log_odds.toFixed(4)} log-odds.
        </p>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   PAGE
   ═══════════════════════════════════════════════════════════════════════════ */

/* Containment (Phase 10): while configs/prediction_service.json disables predictions, the page renders only the
   notice. The form, its state and its submit handler are never mounted. */
export default function Page() {
  return (
    <RouteTransition>
      {PREDICTION_AVAILABILITY.enabled ? <AssessmentForm /> : <PredictionsUnavailable notice={PREDICTION_AVAILABILITY.notice} />}
    </RouteTransition>
  );
}

/** Inline, announced error for one field. Rendered only when the field has a problem. */
function FieldError({ field, errors }: { field: AssessmentField; errors: FieldErrors }) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p className="st-field-error ax-field-error" id={`${field}-error`} role="alert">
      {message}
    </p>
  );
}

const isCoded = (id: FieldId) => id in CATEGORICAL_OPTIONS;

/** The element to focus for a field: the input itself, or the chosen (else first) card of a choice group. */
function focusTarget(field: AssessmentField): HTMLElement | null {
  const element = document.getElementById(field);
  if (!element || element.closest("[hidden]")) return null;
  if (element.getAttribute("role") === "radiogroup") {
    return element.querySelector<HTMLInputElement>("input:checked") ?? element.querySelector<HTMLInputElement>("input");
  }
  return element;
}

/** Decorative glyph for a slope choice: the line shape the contract label names. */
function SlopeGlyph({ code }: { code: number }) {
  const y2 = code === 2 ? 6 : code === 0 ? 26 : 16;
  return (
    <svg viewBox="0 0 40 32" width="40" height="32">
      <path d={`M 2 16 L 10 16 L 30 ${y2} L 38 ${y2}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Decorative count pips for a "number of major vessels" choice. A count, not a drawing of anyone's arteries. */
function CountPips({ count }: { count: number }) {
  return (
    <span className="st-pips">
      {[0, 1, 2].map((i) => (
        <span key={i} data-on={i < count || undefined} />
      ))}
    </span>
  );
}

function AssessmentForm() {
  const [phase, setPhase] = useState<"discover" | "assess">("discover");
  // "sample" is the clearly labelled synthetic exploration mode; "real" always starts empty.
  const [mode, setMode] = useState<"real" | "sample">("real");
  const [formData, setFormData] = useState<FormValues>(EMPTY_VALUES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [currentStage, setCurrentStage] = useState(0);
  const [activeField, setActiveField] = useState<FieldId>("age");
  const [showResults, setShowResults] = useState(false);
  const [resultTab, setResultTab] = useState<ResultTab>("summary");
  const abortControllerRef = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // True once a request has been pending long enough that the service is probably cold-starting.
  const [slow, setSlow] = useState(false);
  // Client-side validation messages, keyed by field (the API's Pydantic model stays authoritative).
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const sample = mode === "sample";

  // Accessibility wiring for one control: its explanation, and its error when there is one.
  const controlProps = (field: AssessmentField) =>
    fieldErrors[field]
      ? { "aria-invalid": true as const, "aria-describedby": `${field}-error ${field}-help` }
      : { "aria-invalid": false as const, "aria-describedby": `${field}-help` };

  // Focus a field once the stage that holds it has rendered.
  const pendingFieldFocus = useRef<AssessmentField | null>(null);
  const focusField = useCallback((field: AssessmentField) => {
    pendingFieldFocus.current = field;
    setActiveField(field);
    requestAnimationFrame(() => {
      const target = focusTarget(field);
      if (target) {
        target.focus();
        pendingFieldFocus.current = null;
      }
    });
  }, []);
  useLayoutEffect(() => {
    const field = pendingFieldFocus.current;
    const target = field && focusTarget(field);
    if (target) {
      target.focus();
      pendingFieldFocus.current = null;
    }
  }, [currentStage, fieldErrors]);

  // Start the serverless model as soon as the page opens (no clinical data is sent).
  useEffect(() => {
    warmUpPredictionService();
  }, []);

  /** Open a step and move keyboard focus to its heading, as a page change would. */
  const showStage = useCallback((index: number, focusHeading = true) => {
    setCurrentStage(index);
    if (index < REVIEW_INDEX) setActiveField(STAGES[index].fieldKeys[0]);
    if (focusHeading) requestAnimationFrame(() => headingRef.current?.focus());
  }, []);

  /* ─── Values ─── */

  const setValue = useCallback((field: FieldId, value: number) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setActiveField(field);
    // An edited field is re-checked when the person next continues or submits; drop its stale message now.
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  // Sends the current inputs. Shared by the form's submit and the error banner's "Try again".
  const runPrediction = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    setSlow(false);
    // Callback: after a few seconds, show the "starting the model" notice. Nothing waits on it.
    const slowId = setTimeout(() => setSlow(true), SLOW_NOTICE_MS);

    try {
      // The request races a deadline; on timeout it is aborted. A serverless cold start can be slow.
      const response = await withTimeout(predict(formData as PredictRequest, controller.signal), REQUEST_TIMEOUT_MS, controller);
      setResult(response);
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
      // Aborted because the person reset the form or sent a newer request: not an error to show.
      if (err instanceof Error && err.name === "AbortError") return;
      if (err instanceof ApiError) {
        setError({ message: err.message, kind: err.code === UNAVAILABLE_CODE ? "unavailable" : "retryable" });
      } else {
        setError({
          message: "An unexpected error occurred while communicating with the backend. Please check your connection.",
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
  }, [formData]);

  const goNext = useCallback(() => {
    if (currentStage >= REVIEW_INDEX) return;
    // A stage is only left once its own fields are valid.
    const fields = STAGES[currentStage].fieldKeys;
    const errors = validateFields(fields, formData as PredictRequest);
    const first = fields.find((f) => errors[f]);
    if (first) {
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      focusField(first);
      return;
    }
    showStage(currentStage + 1);
  }, [currentStage, formData, focusField, showStage]);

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

  /** Open the stage that holds a field and focus that field (from the summary). */
  const openField = useCallback(
    (field: FieldId) => {
      setShowResults(false);
      showStage(stageOf(field), false);
      focusField(field);
    },
    [showStage, focusField],
  );

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (loading) return;
      // Enter inside a stage moves on; only the review step sends anything.
      if (currentStage < REVIEW_INDEX) {
        goNext();
        return;
      }
      // Validate every stage before sending; open the stage with the first problem and focus that field.
      const problem = firstInvalid(STAGES.map((s) => s.fieldKeys), formData as PredictRequest);
      if (problem) {
        setFieldErrors(problem.errors);
        showStage(problem.step, false);
        focusField(problem.field);
        return;
      }
      setFieldErrors({});
      void runPrediction();
    },
    [loading, currentStage, goNext, formData, showStage, focusField, runPrediction],
  );

  const handleReset = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setFormData(EMPTY_VALUES);
    setFieldErrors({});
    setResult(null);
    setError(null);
    setLoading(false);
    setSlow(false);
    setShowResults(false);
    setMode("real");
    // Focusing the first stage's heading also brings it into view.
    showStage(0);
  }, [showStage]);

  const begin = useCallback(() => {
    setMode("real");
    setFormData(EMPTY_VALUES);
    setPhase("assess");
    requestAnimationFrame(() => headingRef.current?.focus());
  }, []);

  const exploreSample = useCallback(() => {
    setMode("sample");
    setFormData({ ...SYNTHETIC_SAMPLE });
    setFieldErrors({});
    setPhase("assess");
    showStage(0);
  }, [showStage]);

  /* ─── Derived ─── */

  const onReview = currentStage === REVIEW_INDEX;
  const missing = 13 - answeredCount(formData);
  const statusText = loading
    ? slow
      ? "The prediction service is waking up after a quiet period. The first result can take up to a minute; later ones are almost instant."
      : "Waiting for the model…"
    : onReview
      ? missing === 0
        ? "All 13 inputs ready. Nothing is sent until you confirm."
        : `${missing} of 13 inputs still need a value.`
      : "";

  /* ─── Measurement building blocks ─── */

  const card = (id: FieldId, control: ReactNode, options: { wide?: boolean; extra?: ReactNode } = {}) => (
    <MeasurementCard
      key={id}
      id={id}
      label={LABELS[id]}
      readout={Number.isFinite(formData[id]) ? formatValue(id, formData[id]) : null}
      active={activeField === id}
      invalid={Boolean(fieldErrors[id])}
      labelMode={isCoded(id) ? "heading" : "for"}
      error={<FieldError field={id} errors={fieldErrors} />}
      help={FIELD_GUIDE[id].help}
      wide={options.wide}
    >
      {control}
      {options.extra}
    </MeasurementCard>
  );

  const numeric = (id: FieldId, size: "hero" | "standard" = "standard") => (
    <NumericMeasurementControl
      id={id}
      label={LABELS[id]}
      value={formData[id]}
      unit={unitOf(id)}
      step={STEP[id] ?? 1}
      min={id === "oldpeak" ? undefined : AGE_INPUT_LIMITS.min}
      range={developmentRange(id)}
      onValue={(value) => setValue(id, value)}
      onFocus={() => setActiveField(id)}
      ariaProps={controlProps(id)}
      size={size}
    />
  );

  const choices = (id: CategoricalFeatureId, layout: "pair" | "row" | "grid", visualFor?: (code: number) => ReactNode) => (
    <ClinicalChoiceGroup
      id={id}
      labelId={`${id}-label`}
      options={choiceOptions(id)}
      value={formData[id]}
      onChoose={(code) => setValue(id, code)}
      onFocus={() => setActiveField(id)}
      layout={layout}
      ariaProps={controlProps(id)}
      visualFor={visualFor}
    />
  );

  const label = (id: FieldId) => (Number.isFinite(formData[id]) ? formatValue(id, formData[id]) : null);

  /* ═══════════════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════════════ */

  return (
    <MotionProvider>
      <div className="studio">
        <header className="st-header">
          <Link href="/" className="st-brand" aria-label="CardioVanta home">
            Cardio<span>Vanta</span>
            <span className="st-brand-tag">Assessment Studio</span>
          </Link>
          {sample && phase === "assess" && <span className="st-mode-chip">Sample data</span>}
          <nav className="st-nav" aria-label="Sections">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} aria-current={item.href === "/assessment" ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>
        </header>

        <main className="st-main">
          {phase === "discover" ? (
            <DiscoverScreen onBegin={begin} onExploreSample={exploreSample} />
          ) : (
            <div className={showResults && result ? "st-workspace is-results" : "st-workspace"} data-stage={onReview ? "review" : STAGES[currentStage].id}>
              <div className="st-area-journey">
                <AssessmentJourney current={showResults ? REVIEW_INDEX : currentStage} values={formData} onSelect={goToStep} />
              </div>

              <div className="st-area-main">
                <p className="st-guardrail">
                  Research prototype · not a diagnosis · do not enter real patient information
                </p>
                {sample && (
                  <div className="st-sample-banner" role="note">
                    <p>
                      <strong>Sample data.</strong> Every value here is synthetic and describes no real person. Change them
                      freely to see how the model responds.
                    </p>
                    <button type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={handleReset}>
                      Exit sample mode
                    </button>
                  </div>
                )}

                <AnimatePresence mode="wait" initial={false}>
                  {showResults && result ? (
                    <ResultsPanel
                      key="results"
                      result={result}
                      tab={resultTab}
                      onTabChange={setResultTab}
                      onEdit={() => setShowResults(false)}
                      onNew={handleReset}
                      sample={sample}
                    />
                  ) : (
                    <m.form
                      key="form"
                      onSubmit={handleSubmit}
                      noValidate
                      className="st-form"
                      aria-labelledby="st-stage-title"
                      aria-busy={loading}
                      variants={panelSwap}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                    >
                      <StageHeader
                        step={currentStage + 1}
                        total={TOTAL_STEPS}
                        title={onReview ? "Review your answers" : STAGES[currentStage].title}
                        desc={onReview ? "Check every value, grouped by stage, then confirm." : STAGES[currentStage].desc}
                        answered={onReview ? undefined : { done: answeredCount(formData, STAGES[currentStage].fieldKeys), total: STAGES[currentStage].fieldKeys.length }}
                        headingRef={headingRef}
                      />

                      {error && (
                        <div className={error.kind === "unavailable" ? "st-alert st-alert--paused" : "st-alert"} role="alert">
                          <p>{error.message}</p>
                          {error.kind === "retryable" && (
                            <button type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={() => void runPrediction()} disabled={loading}>
                              Try again
                            </button>
                          )}
                        </div>
                      )}

                      {/* STAGE 01: PATIENT PROFILE */}
                      <div className="st-stage st-stage--profile ax-fields-grid" hidden={currentStage !== 0}>
                        {card("age", numeric("age", "hero"), { wide: true })}
                        {card("sex", choices("sex", "pair"))}
                        <section className="st-profile" aria-label="Profile so far">
                          <p className="st-profile-kicker">Profile so far</p>
                          <p className="st-profile-line">
                            <span data-empty={!label("age") || undefined}>{label("age") ?? "Age not entered"}</span>
                            <span aria-hidden="true">·</span>
                            <span data-empty={!label("sex") || undefined}>{label("sex") ?? "Sex not chosen"}</span>
                          </p>
                        </section>
                      </div>

                      {/* STAGE 02: VITALS & LABORATORY */}
                      <div className="st-stage st-stage--vitals ax-fields-grid" hidden={currentStage !== 1}>
                        {card("trestbps", numeric("trestbps"))}
                        {card("chol", numeric("chol"), {
                          extra: Number.isFinite(formData.chol) && formData.chol > 0 && (
                            <p className="st-conversion">≈ {(formData.chol / 38.67).toFixed(2)} mmol/L (unit conversion only)</p>
                          ),
                        })}
                        {card("fbs", choices("fbs", "pair"))}
                        {card("restecg", choices("restecg", "grid"))}
                      </div>

                      {/* STAGE 03: EXERCISE RESPONSE */}
                      <div className="st-stage st-stage--exercise ax-fields-grid" hidden={currentStage !== 2}>
                        {card("thalach", numeric("thalach", "hero"))}
                        {card("exang", choices("exang", "pair"))}
                        {card("oldpeak", numeric("oldpeak"))}
                        {card("slope", choices("slope", "row", (code) => <SlopeGlyph code={code} />))}
                        <section className="st-ecg-panel" aria-label="ST segment diagram">
                          <StSegmentDiagram oldpeak={formData.oldpeak} slope={formData.slope} slopeLabel={label("slope")} />
                        </section>
                      </div>

                      {/* STAGE 04: DIAGNOSTIC MARKERS */}
                      <div className="st-stage st-stage--diagnostic ax-fields-grid" hidden={currentStage !== 3}>
                        <p className="st-specialist-note">
                          Two of these results come from specialist investigations: coronary fluoroscopy and a thallium
                          perfusion scan. Enter them only if you have the recorded results.
                        </p>
                        {card("cp", choices("cp", "grid"), { wide: true })}
                        {card("ca", choices("ca", "row", (code) => <CountPips count={code} />))}
                        {card("thal", choices("thal", "row"))}
                      </div>

                      {/* STEP 05: REVIEW */}
                      <div className="st-stage" hidden={!onReview}>
                        <ReviewScreen values={formData} labels={LABELS} format={formatValue} outsideRange={(id) => outsideRange(id, formData[id])} onEdit={goToStep} />
                      </div>

                      <div className="st-actions">
                        {currentStage > 0 && (
                          <button type="button" className="st-btn st-btn--ghost" onClick={goPrev}>
                            <span aria-hidden="true">←</span> Previous
                          </button>
                        )}
                        <p className="st-status" role="status">
                          {statusText}
                        </p>
                        {!onReview && (
                          <button type="button" className="st-btn st-btn--primary" onClick={goNext}>
                            {currentStage === REVIEW_INDEX - 1 ? "Review answers" : "Continue"} <span aria-hidden="true">→</span>
                          </button>
                        )}
                        {result && !loading && !onReview && (
                          <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={() => setShowResults(true)}>
                            View last result
                          </button>
                        )}
                        <div className="st-final ax-final-btn-group" hidden={!onReview}>
                          <button type="button" className="st-btn st-btn--ghost" onClick={handleReset}>
                            Reset
                          </button>
                          {result && !loading && (
                            <button type="button" className="st-btn st-btn--ghost" onClick={() => setShowResults(true)}>
                              View last result
                            </button>
                          )}
                          <button type="submit" className="st-btn st-btn--primary" disabled={loading} aria-busy={loading}>
                            {loading && <span className="st-spinner" aria-hidden="true" />}
                            {loading ? "Analyzing profile…" : "Confirm and analyze"}
                          </button>
                        </div>
                      </div>
                    </m.form>
                  )}
                </AnimatePresence>
              </div>

              <div className="st-area-guide">
                <ContextualFieldGuide field={activeField} label={LABELS[activeField]} />
              </div>

              <div className="st-area-summary">
                <MeasurementSummary values={formData} labels={LABELS} format={formatValue} sample={sample} onOpen={openField} />
              </div>
            </div>
          )}
        </main>

        <footer className="st-footer">
          <p>
            CardioVanta is an educational and research prototype. It is not clinically validated and must not be used for
            diagnosis, treatment decisions or emergency medical decisions.
          </p>
          <p>
            <Link href="/research">Research &amp; evidence</Link> · <Link href="/about">About</Link>
          </p>
        </footer>
      </div>
    </MotionProvider>
  );
}
