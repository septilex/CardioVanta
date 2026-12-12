"use client";

/**
 * CardioVanta Assessment Studio.
 *
 * Discover → Guided Assessment (the default: one measurement or a small related group per step, in the four stages
 * Patient Profile, Vitals & Laboratory, Exercise Response, Diagnostic Markers) or Research / Advanced Assessment (all
 * 13 inputs on one compact page) → the same Review → result. Both modes edit the same values and send the same request. All 13 inputs keep the names, codes, units and validation of the generated clinical contract
 * (contracts/feature_schema.v2.json). The assessment opens with the 13 synthetic demo values (clearly labelled, with their
 * provenance tracked in studio/assessmentState.ts); Start Blank Assessment starts empty, and nothing is ever defaulted
 * or guessed. A request is sent to POST /api/v1/predict only from the review step and only when every value is valid.
 * Each result is stored with the exact values it was calculated from and is shown as current only while they match.
 *
 * The result panel stays in this file on purpose: backend/tests/test_r0_outcome_semantics.py checks the
 * disease-positive outcome and threshold wording in this page source, and the categorical choice-card markup.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "framer-motion";
import { predict, warmUpPredictionService } from "../../lib/api";
import { normalizeError, type ApiErrorKind } from "../../lib/apiErrors";
import type { PredictRequest, PredictResponse } from "../../types";
import { CATEGORICAL_LABELS, CATEGORICAL_OPTIONS, DEVELOPMENT_RANGES, FEATURE_ORDER, type CategoricalFeatureId } from "../../types/generated-features";
import AIExplanation from "./AIExplanation";
import ExplanationFeedback from "./ExplanationFeedback";
import PredictionsUnavailable from "./PredictionsUnavailable";
import { PREDICTION_AVAILABILITY } from "../../lib/predictionAvailability";
import { MotionProvider } from "../../components/motion/MotionProvider";
import { RouteTransition } from "../../components/motion/RouteTransition";
import { AppShell } from "../../components/shell/AppNav";
import { panelSwap } from "../../lib/motion";
import { describeEstimate } from "../../lib/clinicalFormat";
import { withTimeout } from "../../lib/async";
import { AGE_INPUT_LIMITS, firstInvalid, validateFields, type AssessmentField, type FieldErrors } from "../../lib/assessmentValidation";
import { DiscoverScreen } from "./studio/DiscoverScreen";
import { ReviewScreen } from "./studio/ReviewScreen";
import { ClinicalChoiceGroup, type ChoiceOption } from "./studio/components/ClinicalChoiceCard";
import { FieldDetails } from "./studio/components/FieldDetails";
import { NumberField } from "./studio/components/NumberField";
import {
  changedFields,
  makeResult,
  provenanceOf,
  sampleValueState,
  staleFields,
  type Origin,
  type Provenance,
  type ResultRecord,
} from "./studio/assessmentState";
import {
  EMPTY_VALUES,
  FIELD_GUIDE,
  GUIDED_STEPS,
  STAGES,
  SYNTHETIC_SAMPLE,
  answeredCount,
  firstGuidedStepOf,
  guidedStepOf,
  meaningText,
  unitOf,
  type EntryMode,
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
// not in clinical order, so a few choice groups list their options in the usual clinical order. Codes are unchanged.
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
 * An error shown in the form, always plain text (see src/lib/apiErrors.ts). "unavailable" is the API's structured
 * containment response (predictions switched off server-side): retrying cannot help, so no retry is offered.
 */
interface FormError {
  message: string;
  kind: ApiErrorKind;
  retryable: boolean;
  /** Inputs the prediction service rejected, in model order. */
  fields: FieldId[];
}

/* ═══════════════════════════════════════════════════════════════════════════
   RESULTS PANEL
   ═══════════════════════════════════════════════════════════════════════════ */

type ResultTab = "summary" | "why" | "audit";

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
  record: ResultRecord;
  /** The values in the form now; the result is current only while they equal the values it was calculated from. */
  current: FormValues;
  tab: ResultTab;
  onTabChange: (tab: ResultTab) => void;
  onEdit: () => void;
  onNew: () => void;
  onAnalyzeCurrent: () => void;
}

/** Where the values behind a result came from, stated on the result itself. Nothing for a blank research assessment. */
function ResultProvenance({ provenance }: { provenance: Provenance }) {
  if (provenance.kind === "SYNTHETIC_SAMPLE") {
    return (
      <p className="st-sample-banner" role="note">
        <strong>SYNTHETIC DEMO DATA.</strong> This is a demonstration result generated from synthetic sample values. It is
        not a real patient&apos;s prediction and describes no real person.
      </p>
    );
  }
  if (provenance.kind === "EDITED_SAMPLE") {
    const n = provenance.edited.length;
    return (
      <p className="st-sample-banner st-sample-banner--edited" role="note">
        <strong>Edited sample scenario.</strong> This result comes from the synthetic sample scenario with {n} modified{" "}
        {n === 1 ? "value" : "values"} ({provenance.edited.map((id) => LABELS[id]).join(", ")}); the other {13 - n} are
        still synthetic demo values. It is a demonstration of the research model, not an assessment of a real patient.
      </p>
    );
  }
  return null;
}

/** Shown when a result is opened after the values have changed: it must never pass for the current result. */
function StaleResultNotice({ record, current, changed, onAnalyzeCurrent }: { record: ResultRecord; current: FormValues; changed: FieldId[]; onAnalyzeCurrent: () => void }) {
  return (
    <div className="st-callout st-callout--stale" role="note">
      <p>
        <strong>Result from previous inputs — the current assessment has changed.</strong> This result was calculated for
        the earlier values below, not for the values now in the form.
      </p>
      <table className="st-compare">
        <caption className="sr-only">Inputs that changed since this result was calculated</caption>
        <thead>
          <tr>
            <th scope="col">Input</th>
            <th scope="col">Used for this result</th>
            <th scope="col">Now in the form</th>
          </tr>
        </thead>
        <tbody>
          {changed.map((id) => (
            <tr key={id}>
              <th scope="row">{LABELS[id]}</th>
              <td className="st-num">{formatValue(id, record.inputs[id])}</td>
              <td className="st-num">{formatValue(id, current[id])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="st-btn st-btn--primary st-btn--sm" onClick={onAnalyzeCurrent}>
        Review and analyze the current values
      </button>
    </div>
  );
}

function ResultsPanel({ record, current, tab, onTabChange, onEdit, onNew, onAnalyzeCurrent }: ResultsPanelProps) {
  const result = record.response;
  const changed = staleFields(record, current);
  const stale = changed.length > 0;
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
          {stale ? "Previous result" : "Your result"}
        </h1>
        <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={onEdit}>
          <span aria-hidden="true">←</span> Edit inputs
        </button>
        <button type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={onNew}>
          New assessment
        </button>
      </div>
      {stale && <StaleResultNotice record={record} current={current} changed={changed} onAnalyzeCurrent={onAnalyzeCurrent} />}
      <ResultProvenance provenance={record.provenance} />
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
          {position !== null ? (
            <>
              {/* A stable number, readable at once: no count-up. */}
              <span className="st-res-number st-num" aria-hidden="true">
                {percentText}
              </span>
              <span className="st-res-unit" aria-hidden="true">%</span>
              <span className="sr-only">{percentText}%</span>
            </>
          ) : (
            <>--%</>
          )}
        </p>
        <p className="st-res-sentence">
          This is the research model&apos;s output for these 13 values: an estimated <strong>{percentText}%</strong>{" "}
          probability of existing significant obstructive coronary artery disease among patients like those the model was
          developed on.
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
        {/* What the number is and what is (and is not) known about it. Only statements backed by the model card and
            the project's evaluation reports; no interval, threshold or validation figure is invented. */}
        <dl className="st-evidence" aria-label="How to read this number">
          <div>
            <dt>Model output</dt>
            <dd>
              A probability calculated by the research model{result.metadata?.package_version ? ` (package ${result.metadata.package_version})` : ""}{" "}
              from these 13 values. It is not a personal risk assessment.
            </dd>
          </div>
          <div>
            <dt>Calibration evidence</dt>
            <dd>
              Checked only within the model&apos;s development data (242 patients, internal cross-validation). How well it is
              calibrated at very high or very low values has not been established.
            </dd>
          </div>
          <div>
            <dt>External validation</dt>
            <dd>
              Not established for this 13-input model. Results reported for other hospitals concern different 9- and
              11-input models.
            </dd>
          </div>
          <div>
            <dt>Clinical validity</dt>
            <dd>Not clinically validated. Not a diagnosis, and not for treatment or emergency decisions.</dd>
          </div>
        </dl>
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
              <span className="st-chip st-chip--up">Toward a higher estimate</span>
              <ul>{up.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
          {down.length > 0 && (
            <div className="st-factors">
              <span className="st-chip st-chip--down">Toward a lower estimate</span>
              <ul>{down.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
          <p className="st-fine">
            Compared with an average patient in the model&apos;s development data. These are model attributions: they show how
            the model&apos;s calculation responded to these values, not what causes heart disease.
          </p>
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

/**
 * One bar per input. `directional` rows (Why tab: relative to the development average) are read as "toward CAD
 * present / absent"; linear terms (Technical audit: relative to the intercept) are only positive or negative terms.
 */
function ContributionRows({ entries, max, digits, directional = true }: { entries: [string, number][]; max: number; digits: number; directional?: boolean }) {
  const spoken = (value: number) =>
    directional
      ? value > 0 ? ", toward CAD present" : value < 0 ? ", toward CAD absent" : ", no effect"
      : value > 0 ? ", positive term" : value < 0 ? ", negative term" : ", zero term";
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
              <span className="sr-only">{spoken(value)}</span>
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
  // A zero contribution moves nothing, so it is listed under neither direction.
  const decreasing = entries.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
  const max = Math.max(...entries.map(([, v]) => Math.abs(v)), 1e-9);
  return (
    <div role="tabpanel" id="ax-tabpanel-why" aria-labelledby="ax-tab-why" hidden={!active} className="st-panel">
      <div className="st-panel-head">
        <h2>Why the model responded this way</h2>
        <p>
          <strong>Important notice:</strong> these are model attributions, not medical causes or a diagnosis. Each value
          shows how far one input moved the model&apos;s log-odds, before calibration, compared with the average patient in
          the development data (SHAP-equivalent attribution). With that baseline they add up exactly to those log-odds;
          they do not exactly decompose the calibrated probability above, and percentages cannot be added up from them.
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
        <p className="st-fine">
          Each row is the coefficient multiplied by the encoded input. These terms are measured from the model intercept
          (an all-zero encoded input: the development mean for measurements and no category for coded inputs), not from an
          average patient, so their signs are not directions relative to typical patients. The Why tab gives those.
        </p>
      </div>
      <section className="st-card">
        <ContributionRows entries={entries} max={max} digits={4} directional={false} />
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
      {PREDICTION_AVAILABILITY.enabled ? (
        <AssessmentForm />
      ) : (
        <AppShell>
          <PredictionsUnavailable notice={PREDICTION_AVAILABILITY.notice} />
        </AppShell>
      )}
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

/** Guided choice layout: two short options side by side, longer lists one per row with their meanings. */
const guidedLayout = (id: CategoricalFeatureId) => (choiceOptions(id).length === 2 ? "pair" : "list");

const MODE_NAME: Record<EntryMode, string> = {
  guided: "Guided Assessment",
  advanced: "Research / Advanced Assessment",
};

type View = "entry" | "review";

function AssessmentForm() {
  const [phase, setPhase] = useState<"discover" | "assess">("discover");
  // How values are entered. Both modes edit the same formData, so switching never loses a value.
  const [entry, setEntry] = useState<EntryMode>("guided");
  const [view, setView] = useState<View>("entry");
  const [guidedStep, setGuidedStep] = useState(0);
  // True after "Edit" on the review, so the person can go straight back to it.
  const [fromReview, setFromReview] = useState(false);
  // The assessment opens with the existing synthetic demo profile already in all 13 fields, clearly labelled. It is only
  // ever replaced by an explicit action (Start Blank Assessment, Exit sample mode or Reset), never by navigation.
  // `origin` records which of those explicit actions came last; the label shown (synthetic sample, edited sample or
  // blank research assessment) is derived from it and the values, so the two can never disagree.
  const [origin, setOrigin] = useState<Origin>("sample");
  const [formData, setFormData] = useState<FormValues>(() => ({ ...SYNTHETIC_SAMPLE }));
  const [confirmExit, setConfirmExit] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  // The last result, with a copy of the exact values it was calculated from (see studio/assessmentState.ts).
  const [result, setResult] = useState<ResultRecord | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [resultTab, setResultTab] = useState<ResultTab>("summary");
  const [notice, setNotice] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // True once a request has been pending long enough that the service is probably cold-starting.
  const [slow, setSlow] = useState(false);
  // Client-side validation messages, keyed by field (the API's Pydantic model stays authoritative), plus any value the
  // prediction service rejected.
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const provenance = provenanceOf(origin, formData);
  // The values in the form now, for a response that arrives after the person has edited something.
  const latestValues = useRef(formData);
  useEffect(() => {
    latestValues.current = formData;
  }, [formData]);
  const exitConfirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmExit) exitConfirmRef.current?.focus();
  }, [confirmExit]);

  // Accessibility wiring for one control: its unit, and its error when there is one.
  const controlProps = (field: FieldId) => {
    const describedBy = [fieldErrors[field] && `${field}-error`, unitOf(field) && `${field}-unit`].filter(Boolean).join(" ");
    return { "aria-invalid": Boolean(fieldErrors[field]), ...(describedBy ? { "aria-describedby": describedBy } : {}) };
  };

  const focusHeading = useCallback(() => {
    requestAnimationFrame(() => headingRef.current?.focus());
  }, []);

  // Focus a field once the step that holds it has rendered.
  const pendingFieldFocus = useRef<AssessmentField | null>(null);
  const focusField = useCallback((field: AssessmentField) => {
    pendingFieldFocus.current = field;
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
  }, [view, entry, guidedStep, fieldErrors]);

  // Start the serverless model as soon as the page opens (no clinical data is sent).
  useEffect(() => {
    warmUpPredictionService();
  }, []);

  /* ─── Navigation ─── */

  const showGuided = useCallback(
    (index: number) => {
      setGuidedStep(index);
      setView("entry");
      focusHeading();
    },
    [focusHeading],
  );

  const openReview = useCallback(() => {
    setShowResults(false);
    setView("review");
    setFromReview(false);
    setNotice("");
    focusHeading();
  }, [focusHeading]);

  /** Open the place where a field is entered, in the current mode, and focus it. */
  const openField = useCallback(
    (field: FieldId) => {
      setShowResults(false);
      setView("entry");
      if (entry === "guided") setGuidedStep(guidedStepOf(field));
      focusField(field);
    },
    [entry, focusField],
  );

  /** "Edit" on a review group: back into that group, in the current mode. */
  const editStage = useCallback(
    (stage: number) => {
      setFromReview(true);
      setNotice("");
      if (entry === "guided") {
        showGuided(firstGuidedStepOf(stage));
        return;
      }
      setView("entry");
      requestAnimationFrame(() => document.getElementById(`as-group-${STAGES[stage].id}`)?.focus());
    },
    [entry, showGuided],
  );

  /** Change between Guided and Research / Advanced entry. Values, errors and any result are kept. */
  const switchEntry = useCallback(
    (next: EntryMode) => {
      const entered = answeredCount(formData);
      setEntry(next);
      setView("entry");
      setFromReview(false);
      if (next === "guided") {
        const firstOpen = GUIDED_STEPS.findIndex((s) => s.fieldKeys.some((id) => !Number.isFinite(formData[id])));
        setGuidedStep(firstOpen === -1 ? 0 : firstOpen);
      }
      setNotice(`Switched to ${MODE_NAME[next]}. ${entered === 1 ? "Your 1 entered value is" : `Your ${entered} entered values are`} kept.`);
      focusHeading();
    },
    [formData, focusHeading],
  );

  /* ─── Values ─── */

  const setValue = useCallback((field: FieldId, value: number) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // An edited field is re-checked when the person next continues or submits; drop its stale message now.
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  // Sends the given inputs (by default the current ones). Shared by the form's submit and the error banner's "Try again".
  // `from` is the origin of those values when they are sent, so the result keeps the right provenance.
  const runPrediction = useCallback(async (values: FormValues = formData, from: Origin = origin) => {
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
      const response = await withTimeout(predict(values as PredictRequest, controller.signal), REQUEST_TIMEOUT_MS, controller);
      const record = makeResult(response, values, from);
      setResult(record);
      setResultTab("summary");
      // Open it only if it still describes the values in the form; if they were edited while waiting, it is kept as a
      // previous result and never shown as the current one.
      setShowResults(changedFields(record.inputs, latestValues.current).length === 0);
    } catch (err: unknown) {
      // Aborted because the person reset the form or sent a newer request: not an error to show.
      if (err instanceof Error && err.name === "AbortError") return;
      // Every failure is plain text plus the rejected inputs; the draft is never touched.
      const problem = normalizeError(err);
      const fields = FEATURE_ORDER.filter((id) => problem.fieldErrors[id]);
      setError({ message: problem.message, kind: problem.kind, retryable: problem.retryable, fields });
      if (fields.length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...problem.fieldErrors }));
        // Take the person to the first rejected value, focused, with its message beside it.
        openField(fields[0]);
      }
    } finally {
      clearTimeout(slowId);
      if (abortControllerRef.current === controller) {
        setLoading(false);
        setSlow(false);
      }
    }
  }, [formData, origin, openField]);

  /** Guided Assessment: leave a step only once its own fields are valid. */
  const goNext = useCallback(() => {
    const fields = GUIDED_STEPS[guidedStep].fieldKeys;
    const errors = validateFields(fields, formData as PredictRequest);
    const first = fields.find((f) => errors[f]);
    if (first) {
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      focusField(first);
      return;
    }
    if (guidedStep === GUIDED_STEPS.length - 1) openReview();
    else showGuided(guidedStep + 1);
  }, [guidedStep, formData, focusField, openReview, showGuided]);

  const goPrev = useCallback(() => {
    if (guidedStep > 0) showGuided(guidedStep - 1);
  }, [guidedStep, showGuided]);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (loading) return;
      // Enter while entering values moves on; only the review sends anything.
      if (view === "entry") {
        if (entry === "guided") goNext();
        else openReview();
        return;
      }
      // Validate all 13 values before sending; open the first problem in the current mode and focus it.
      const problem = firstInvalid(STAGES.map((s) => s.fieldKeys), formData as PredictRequest);
      if (problem) {
        setFieldErrors(problem.errors);
        openField(problem.field);
        return;
      }
      setFieldErrors({});
      void runPrediction();
    },
    [loading, view, entry, goNext, openReview, formData, openField, runPrediction],
  );

  const handleReset = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    // Blank research assessment: every value cleared, and any result (which belonged to the cleared values) dropped.
    setOrigin("blank");
    setFormData(EMPTY_VALUES);
    setConfirmExit(false);
    setFieldErrors({});
    setResult(null);
    setError(null);
    setLoading(false);
    setSlow(false);
    setShowResults(false);
    setFromReview(false);
    setNotice("");
    setGuidedStep(0);
    setView("entry");
    focusHeading();
  }, [focusHeading]);

  /** Exit sample mode. Clearing edited values asks first; untouched synthetic values are cleared at once. */
  const requestExitSample = useCallback(() => {
    if (provenance.kind === "EDITED_SAMPLE") setConfirmExit(true);
    else handleReset();
  }, [provenance.kind, handleReset]);

  const begin = useCallback(
    (mode: EntryMode) => {
      setOrigin("blank");
      setFormData(EMPTY_VALUES);
      setResult(null);
      setError(null);
      setShowResults(false);
      setFieldErrors({});
      setEntry(mode);
      setGuidedStep(0);
      setView("entry");
      setPhase("assess");
      focusHeading();
    },
    [focusHeading],
  );

  /** Open an assessment mode with the demo values already in the fields, ready to inspect and edit. */
  const beginDemo = useCallback(
    (mode: EntryMode) => {
      setOrigin("sample");
      setFormData({ ...SYNTHETIC_SAMPLE });
      setResult(null);
      setError(null);
      setShowResults(false);
      setFieldErrors({});
      setEntry(mode);
      setGuidedStep(0);
      setView("entry");
      setPhase("assess");
      focusHeading();
    },
    [focusHeading],
  );

  /** Send the preloaded demo values through the normal prediction flow and show the result. */
  const runDemo = useCallback(() => {
    const demo: FormValues = { ...SYNTHETIC_SAMPLE };
    setOrigin("sample");
    setFormData(demo);
    setError(null);
    setFieldErrors({});
    setEntry("guided");
    setGuidedStep(0);
    setResult(null);
    setShowResults(false);
    setNotice("");
    setPhase("assess");
    const problem = firstInvalid(STAGES.map((s) => s.fieldKeys), demo as PredictRequest);
    if (problem) {
      // Never expected: the demo profile is contract-valid. If it ever is not, show the problem instead of sending.
      setFieldErrors(problem.errors);
      setView("entry");
      return;
    }
    // The review is where a failure and "Try again" appear, so the person is never left without feedback.
    setView("review");
    void runPrediction(demo, "sample");
  }, [runPrediction]);

  /* ─── Derived ─── */

  const onReview = view === "review";
  const answered = answeredCount(formData);
  const missing = FEATURE_ORDER.length - answered;
  // Values the prediction service rejected and the person has not changed since.
  const rejected = error ? error.fields.filter((id) => fieldErrors[id]) : [];
  const clientProblems = onReview ? validateFields(FEATURE_ORDER, formData as PredictRequest) : {};
  const problems: FieldErrors = onReview ? { ...Object.fromEntries(rejected.map((id) => [id, fieldErrors[id]])), ...clientProblems } : {};
  const invalidCount = Object.keys(clientProblems).length;
  // The last result is current only while the form holds exactly the values it was calculated from.
  const resultIsCurrent = result !== null && changedFields(result.inputs, formData).length === 0;
  const viewResultLabel = resultIsCurrent ? "View last result" : "View previous result (inputs changed)";
  const step = GUIDED_STEPS[guidedStep];
  const statusText = loading
    ? slow
      ? "The prediction service is waking up after a quiet period. The first result can take up to a minute; later ones are almost instant."
      : "Waiting for the model…"
    : onReview
      ? missing > 0
        ? `${missing} of 13 inputs still need a value.`
        : invalidCount > 0
          ? `${invalidCount} of 13 inputs need correcting before anything is sent.`
          : rejected.length > 0
            ? `${rejected.length} of 13 values ${rejected.length === 1 ? "was" : "were"} not accepted by the prediction service. Correct ${rejected.length === 1 ? "it" : "them"}, then confirm again.`
            : "All 13 inputs ready. Nothing is sent until you confirm."
      : notice;

  /* ─── Measurement building blocks ─── */

  const numeric = (id: FieldId) => (
    <NumberField
      id={id}
      value={formData[id]}
      unit={unitOf(id)}
      min={id === "oldpeak" ? undefined : AGE_INPUT_LIMITS.min}
      onValue={(value) => setValue(id, value)}
      ariaProps={controlProps(id)}
    />
  );

  const choices = (id: CategoricalFeatureId, layout: "pair" | "list" | "compact") => (
    <ClinicalChoiceGroup
      id={id}
      labelId={`${id}-label`}
      options={choiceOptions(id)}
      value={formData[id]}
      onChoose={(code) => setValue(id, code)}
      layout={layout}
      ariaProps={controlProps(id)}
    />
  );

  /** The control for one input. Coded inputs are listed explicitly so each choice group's source is easy to audit. */
  const control = (id: FieldId, density: "guided" | "compact"): ReactNode => {
    const layout = (coded: CategoricalFeatureId) => (density === "compact" ? "compact" : guidedLayout(coded));
    switch (id) {
      case "sex":
        return choices("sex", layout("sex"));
      case "fbs":
        return choices("fbs", layout("fbs"));
      case "restecg":
        return choices("restecg", layout("restecg"));
      case "exang":
        return choices("exang", layout("exang"));
      case "slope":
        return choices("slope", layout("slope"));
      case "cp":
        return choices("cp", layout("cp"));
      case "ca":
        return choices("ca", layout("ca"));
      case "thal":
        return choices("thal", layout("thal"));
      default:
        return numeric(id);
    }
  };

  const field = (id: FieldId, density: "guided" | "compact") => (
    <div key={id} className={`as-field as-field--${density}`} data-invalid={fieldErrors[id] ? true : undefined}>
      <div className="as-field-head">
        {isCoded(id) ? (
          <p className="as-field-label" id={`${id}-label`}>
            {LABELS[id]}
          </p>
        ) : (
          <label className="as-field-label" id={`${id}-label`} htmlFor={id}>
            {LABELS[id]}
          </label>
        )}
        {density === "compact" && FIELD_GUIDE[id].specialist && <span className="as-tag">Specialist test</span>}
      </div>
      {control(id, density)}
      <FieldError field={id} errors={fieldErrors} />
      <FieldDetails
        id={id}
        variant={density === "guided" ? "why" : "technical"}
        options={isCoded(id) ? choiceOptions(id as CategoricalFeatureId) : undefined}
      />
    </div>
  );

  const specialistSource = step.fieldKeys.map((id) => FIELD_GUIDE[id]).find((g) => g.specialist)?.source;

  /* ═══════════════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════════════ */

  const heading = onReview
    ? { eyebrow: "Review", title: "Review your answers", lead: "Check each group, edit anything that needs it, then confirm." }
    : entry === "guided"
      ? { eyebrow: `Question ${guidedStep + 1} of ${GUIDED_STEPS.length} · ${STAGES[step.stage].title}`, title: step.title, lead: step.lead }
      : {
          eyebrow: MODE_NAME.advanced,
          title: "Enter all 13 measurements",
          lead:
            provenance.kind === "SYNTHETIC_SAMPLE"
              ? "These fields hold synthetic demo values. Inspect or edit any of them. Every field is required."
              : provenance.kind === "EDITED_SAMPLE"
                ? "These fields hold the synthetic demo values with your edits. Every field is required."
                : "For documented results you already have. Every field is required, and nothing is filled in for you.",
        };

  return (
    <MotionProvider>
      <AppShell
        actions={
          phase === "assess" && provenance.kind !== "BLANK_RESEARCH" ? (
            <span className="cv-chip">{provenance.kind === "SYNTHETIC_SAMPLE" ? "SYNTHETIC DEMO DATA" : "EDITED SAMPLE SCENARIO"}</span>
          ) : undefined
        }
      >
        <div className="studio">
          <main className="st-main">
            {phase === "discover" ? (
              <DiscoverScreen
                onRunDemo={runDemo}
                onBegin={() => beginDemo("guided")}
                onAdvanced={() => beginDemo("advanced")}
                onBlank={() => begin("guided")}
              />
            ) : (
              <div className="as-shell" data-view={showResults && result ? "results" : onReview ? "review" : entry}>
                <p className="st-guardrail">Research prototype · not a diagnosis · do not enter real patient information</p>
                {provenance.kind !== "BLANK_RESEARCH" && (
                  // aria-live: a change of state (synthetic → edited sample) is announced without moving focus.
                  <div
                    className={provenance.kind === "EDITED_SAMPLE" ? "st-sample-banner st-sample-banner--edited" : "st-sample-banner"}
                    role="note"
                    aria-live="polite"
                  >
                    {provenance.kind === "SYNTHETIC_SAMPLE" ? (
                      <p>
                        <strong>SYNTHETIC DEMO DATA.</strong> Every value here is synthetic and describes no real person.
                        Inspect or change them freely to see how the model responds.
                      </p>
                    ) : (
                      <p>
                        <strong>Edited sample scenario — this assessment includes modified values.</strong>{" "}
                        {provenance.edited.length} of 13 values differ from the synthetic sample (
                        {provenance.edited.map((id) => LABELS[id]).join(", ")}); the other {13 - provenance.edited.length} are
                        still synthetic demo values. Treat it as a demonstration scenario and do not enter real patient
                        information.
                      </p>
                    )}
                    {confirmExit ? (
                      <div className="st-exit-confirm" role="group" aria-labelledby="st-exit-question">
                        <p id="st-exit-question">
                          Exit sample mode? This clears all 13 values, including your {provenance.edited.length} edited{" "}
                          {provenance.edited.length === 1 ? "value" : "values"}, and any result calculated from them.
                        </p>
                        <button ref={exitConfirmRef} type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={handleReset}>
                          Clear all values
                        </button>
                        <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={() => setConfirmExit(false)}>
                          Keep editing
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={requestExitSample}>
                        Exit sample mode
                      </button>
                    )}
                  </div>
                )}

                <AnimatePresence mode="wait" initial={false}>
                  {showResults && result ? (
                    <ResultsPanel
                      key="results"
                      record={result}
                      current={formData}
                      tab={resultTab}
                      onTabChange={setResultTab}
                      onEdit={openReview}
                      onNew={handleReset}
                      onAnalyzeCurrent={openReview}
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
                      {!onReview && (
                        <div className="as-toolbar">
                          <p className="as-toolbar-mode">{MODE_NAME[entry]}</p>
                          {entry === "guided" && (
                            <button type="button" className="st-link-btn" onClick={openReview}>
                              Go to review
                            </button>
                          )}
                          <button type="button" className="st-link-btn" onClick={() => switchEntry(entry === "guided" ? "advanced" : "guided")}>
                            {entry === "guided" ? "Switch to Research / Advanced" : "Switch to Guided Assessment"}
                          </button>
                        </div>
                      )}

                      {!onReview && entry === "guided" && (
                        <div className="as-progress">
                          <ol className="as-progress-bar" aria-label="Progress by stage">
                            {STAGES.map((stage, index) => {
                              const done = answeredCount(formData, stage.fieldKeys);
                              const fill = { "--fill": `${(done / stage.fieldKeys.length) * 100}%` } as React.CSSProperties;
                              return (
                                <li key={stage.id} data-current={index === step.stage || undefined} aria-current={index === step.stage ? "step" : undefined}>
                                  <span className="as-progress-track" style={fill} aria-hidden="true" />
                                  <span className="as-progress-label">
                                    {stage.title}
                                    <span className="sr-only">
                                      : {done} of {stage.fieldKeys.length} entered
                                    </span>
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                          <p className="as-progress-count">
                            <span className="st-num">{answered}</span> / 13 entered
                          </p>
                        </div>
                      )}

                      <header className="as-head">
                        <p className="as-eyebrow ax-card-step-eyebrow">{heading.eyebrow}</p>
                        <h1 id="st-stage-title" ref={headingRef} tabIndex={-1} className="as-title">
                          {heading.title}
                        </h1>
                        <p className="as-lead">{heading.lead}</p>
                        {!onReview && entry === "advanced" && (
                          <p className="as-progress-count">
                            <span className="st-num">{answered}</span> / 13 entered
                          </p>
                        )}
                      </header>

                      {error && (
                        <div className={error.kind === "unavailable" ? "st-alert st-alert--paused" : "st-alert"} role="alert">
                          <p>{error.message}</p>
                          {error.fields.length > 0 && (
                            <ul className="st-alert-fields" aria-label="Values not accepted">
                              {error.fields.map((id) => (
                                <li key={id}>
                                  <button type="button" className="st-link-btn" onClick={() => openField(id)}>
                                    {LABELS[id]}
                                  </button>
                                  {fieldErrors[id] ? `: ${fieldErrors[id]}` : ": changed since; confirm again from the review."}
                                </li>
                              ))}
                            </ul>
                          )}
                          {error.retryable && (
                            <button type="button" className="st-btn st-btn--secondary st-btn--sm" onClick={() => void runPrediction()} disabled={loading}>
                              Try again
                            </button>
                          )}
                        </div>
                      )}

                      {/* GUIDED ASSESSMENT: one step at a time; the other steps stay in the page, hidden. */}
                      {entry === "guided" &&
                        GUIDED_STEPS.map((guided, index) => (
                          <div key={guided.id} className="as-step" data-step={guided.id} hidden={onReview || index !== guidedStep}>
                            {index === guidedStep && specialistSource && (
                              <div className="as-specialist" role="note">
                                <p>
                                  <strong>Specialist investigation: {specialistSource}.</strong> Enter only a documented result.
                                  Please do not guess or estimate it.
                                </p>
                                <details className="as-details">
                                  <summary>Don&apos;t have this result?</summary>
                                  <div className="as-details-body">
                                    <p>
                                      The current research model uses all 13 values together and cannot produce an estimate without
                                      this result. CardioVanta never fills in, averages or estimates a missing result, and nothing is
                                      sent until every value is valid. Your other answers are kept, and you can still go to the review
                                      to see them.
                                    </p>
                                    <p>
                                      A result that was recorded as normal or negative (for example no angina, 0 vessels, 0 mm of ST
                                      depression or a normal scan) is a valid result and can be entered. A test that was not done, or
                                      a result you do not have, is different: do not choose an option to stand in for it.
                                    </p>
                                    {provenance.kind !== "BLANK_RESEARCH" && (
                                      <p>In sample mode this field holds a synthetic demo value, not a result for any person.</p>
                                    )}
                                  </div>
                                </details>
                              </div>
                            )}
                            {guided.fieldKeys.map((id) => field(id, "guided"))}
                          </div>
                        ))}

                      {/* RESEARCH / ADVANCED ASSESSMENT: all 13 inputs in their four groups. */}
                      {entry === "advanced" && (
                        <div className="as-advanced" hidden={onReview}>
                          <p className="as-specialist">
                            Inputs marked <span className="as-tag">Specialist test</span> come from an exercise stress test, an
                            exercise ECG, coronary fluoroscopy or a thallium perfusion scan. Enter only documented results and do
                            not guess: without all 13 values no estimate can be produced. A recorded normal or negative result is
                            a valid value; a test that was not done is not, so do not choose an option to stand in for it.
                          </p>
                          {STAGES.map((stage) => (
                            <section key={stage.id} className="as-group" aria-labelledby={`as-group-${stage.id}`}>
                              <h2 id={`as-group-${stage.id}`} className="as-group-title" tabIndex={-1}>
                                <span className="st-review-num" aria-hidden="true">
                                  {stage.num}
                                </span>
                                {stage.title}
                                <span className="as-group-count">
                                  {answeredCount(formData, stage.fieldKeys)} / {stage.fieldKeys.length}
                                </span>
                              </h2>
                              <div className="as-group-fields">{stage.fieldKeys.map((id) => field(id, "compact"))}</div>
                            </section>
                          ))}
                        </div>
                      )}

                      {/* REVIEW: shared by both modes. */}
                      {onReview && (
                        <ReviewScreen
                          values={formData}
                          labels={LABELS}
                          format={formatValue}
                          valueState={provenance.kind === "EDITED_SAMPLE" ? (id) => sampleValueState(provenance, id) : undefined}
                          problems={problems}
                          outsideRange={(id) => outsideRange(id, formData[id])}
                          onEdit={editStage}
                        />
                      )}

                      <div className="st-actions">
                        {!onReview && entry === "guided" && guidedStep > 0 && (
                          <button type="button" className="st-btn st-btn--ghost" onClick={goPrev}>
                            <span aria-hidden="true">←</span> Previous
                          </button>
                        )}
                        {onReview && (
                          <button type="button" className="st-btn st-btn--ghost" onClick={() => (entry === "guided" ? showGuided(guidedStep) : setView("entry"))}>
                            <span aria-hidden="true">←</span> Back
                          </button>
                        )}
                        <p className="st-status" role="status">
                          {statusText}
                        </p>
                        {!onReview && fromReview && (
                          <button type="button" className="st-btn st-btn--secondary" onClick={openReview}>
                            Back to review
                          </button>
                        )}
                        {!onReview && entry === "guided" && (
                          <button type="button" className="st-btn st-btn--primary" onClick={goNext}>
                            {guidedStep === GUIDED_STEPS.length - 1 ? "Review answers" : "Continue"} <span aria-hidden="true">→</span>
                          </button>
                        )}
                        {!onReview && entry === "advanced" && (
                          <button type="button" className="st-btn st-btn--primary" onClick={openReview}>
                            Continue to review <span aria-hidden="true">→</span>
                          </button>
                        )}
                        {result && !loading && !onReview && (
                          <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={() => setShowResults(true)}>
                            {viewResultLabel}
                          </button>
                        )}
                        <div className="st-final ax-final-btn-group" hidden={!onReview}>
                          <button type="button" className="st-btn st-btn--ghost" onClick={handleReset}>
                            Reset
                          </button>
                          {result && !loading && (
                            <button type="button" className="st-btn st-btn--ghost" onClick={() => setShowResults(true)}>
                              {viewResultLabel}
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
      </AppShell>
    </MotionProvider>
  );
}
