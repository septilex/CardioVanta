"use client";

/**
 * The result of one assessment. Every number shown is read from the API response; nothing is rounded into a band
 * or category, and no validated threshold exists (see describeThreshold).
 *
 * Views: Result (the probability and how to read it), Why (SHAP-equivalent contributions), Technical audit
 * (signed log-odds of the linear explanation model) and Inputs (exactly what was sent, and where each value came
 * from). Tabs follow the WAI-ARIA tabs pattern: roving tab index, arrow keys, Home and End.
 */
import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";
import type { PredictResponse } from "../../types";
import { FEATURE_ORDER, type FeatureId } from "../../types/generated-features";
import { describeEstimate } from "../../lib/clinicalFormat";
import { Icon } from "../../components/ui/Icon";
import { SERVED_MODEL } from "../../domain/model";
import { FIELD_GUIDE, INPUT_STAGES } from "./fields";
import { displayValue, outsideDevelopmentRange, type AssessmentRun } from "./format";
import AIExplanation from "./AIExplanation";
import ExplanationFeedback from "./ExplanationFeedback";

export type ResultTab = "summary" | "why" | "audit" | "inputs";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/**
 * Human-readable threshold status. The API's class is disease-positive: class 1 = P(CAD present) >= threshold,
 * class 0 = below it. Unknown statuses fall back to the raw text.
 */
export function describeThreshold(prediction: PredictResponse["prediction"] | undefined): string {
  if (!prediction || !prediction.threshold_status || prediction.threshold_status === "no_validated_production_threshold_configured") {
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

/** A feature as the form names it. */
const nameOf = (id: string) => FIELD_GUIDE[id as FeatureId]?.label ?? id;

/** Features sorted by contribution size, largest first. */
function ranked(contributions: Record<string, number>): [string, number][] {
  return (Object.entries(contributions) as [string, number][]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

function topFactors(result: PredictResponse, direction: 1 | -1, count = 3): string[] {
  const contributions = (result.shap_equivalent_explanation ?? result.explanation)?.contributions;
  if (!contributions) return [];
  return ranked(contributions)
    .filter(([, v]) => v * direction > 0)
    .slice(0, count)
    .map(([k]) => nameOf(k));
}

interface Props {
  run: AssessmentRun;
  tab: ResultTab;
  onTabChange: (tab: ResultTab) => void;
  onEdit: () => void;
  onNew: () => void;
}

export function ResultsView({ run, tab, onTabChange, onEdit, onNew }: Props) {
  const result = run.response;
  const tabs = (
    [
      ["summary", "Result", true],
      ["why", "Why", !!result.shap_equivalent_explanation],
      ["audit", "Technical audit", !!result.explanation],
      ["inputs", "Inputs", true],
    ] as const
  ).filter(([, , show]) => show);
  const sampleCount = Object.keys(run.origin).length;
  const feedbackSection = tab === "inputs" ? null : tab;

  return (
    <section id="result-section" className="ax-result" aria-label="Analysis results">
      <div className="ax-result-bar">
        <button type="button" className="cv-btn cv-btn--ghost cv-btn--sm" onClick={onEdit}>
          <Icon name="arrowLeft" width={16} height={16} />
          Edit inputs
        </button>
        <button type="button" className="cv-btn cv-btn--secondary cv-btn--sm" onClick={onNew}>
          New assessment
        </button>
      </div>

      <Headline result={result} />

      {sampleCount > 0 && (
        <div className="ax-sample-banner" role="note">
          <Icon name="sample" width={18} height={18} />
          <p>
            <strong>
              {sampleCount === 13 ? "This result is for the synthetic sample profile." : `${sampleCount} of the 13 inputs were synthetic sample values.`}
            </strong>{" "}
            It describes how the model responds to those values, not anyone&apos;s health.
          </p>
        </div>
      )}

      {result.development_range_warning?.outside_development_range && (
        <div className="cv-callout cv-callout--caution" role="note">
          <Icon name="alert" />
          <div>
            <strong>Treat this estimate with extra caution.</strong> Some inputs are outside the range the model learned
            from, so it is less certain for this profile.
            <p className="cv-fine">
              Development Range Guardrail: Features outside observed development-data range:{" "}
              {(result.development_range_warning.features || []).map(nameOf).join(", ")}.
            </p>
          </div>
        </div>
      )}

      <ResultTabs tabs={tabs.map(([id, label]) => [id, label] as const)} active={tab} onChange={onTabChange} />

      <div className="ax-panels">
        <SummaryPanel result={result} active={tab === "summary"} />
        {result.shap_equivalent_explanation && <WhyPanel result={result} active={tab === "why"} />}
        {result.explanation && <AuditPanel result={result} active={tab === "audit"} />}
        <InputsPanel run={run} active={tab === "inputs"} />
      </div>

      <div className="ax-result-extras">
        {result.metadata?.package_version && feedbackSection && (
          <ExplanationFeedback section={feedbackSection} modelVersion={result.metadata.package_version} />
        )}
        <AIExplanation result={result} />
      </div>
    </section>
  );
}

/* ─── Headline: the number, the scale, the threshold statement ───────────────────────── */

function Headline({ result }: { result: PredictResponse }) {
  const probability = result.prediction?.probability;
  const { percentText } = describeEstimate(probability);
  const position = probability != null && Number.isFinite(probability) ? Math.min(100, Math.max(0, probability * 100)) : null;
  const version = result.metadata?.package_version;

  return (
    <div className="ax-headline">
      <div className="ax-headline-main">
        <p className="ax-headline-kicker">
          Modelled probability of significant obstructive CAD
        </p>
        <p className="ax-headline-figure" aria-hidden="true">
          <span className="cv-num">{percentText}</span>
          <span className="ax-headline-unit">%</span>
        </p>
        <p className="ax-headline-sentence">
          The model estimates a <strong>{percentText}%</strong> probability that significant obstructive coronary artery
          disease is present for this input profile.
        </p>
      </div>
      {position !== null && (
        <div className="ax-scale" aria-hidden="true">
          <div className="ax-scale-track">
            <span className="ax-scale-marker" style={{ left: `${position}%` }} />
          </div>
          <div className="ax-scale-labels">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </div>
          <p className="ax-scale-note">A continuous scale. There are no bands and no validated cut-off.</p>
        </div>
      )}
      <dl className="ax-headline-meta">
        <div>
          <dt>Threshold</dt>
          <dd className="ax-result-threshold">{describeThreshold(result.prediction)}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>
            <span className="cv-mono">
              {SERVED_MODEL.id} {version ?? ""}
            </span>
            {result.metadata?.calibration_method && <>, {result.metadata.calibration_method} calibration</>}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ─── Tabs ───────────────────────────────────────────────────────────────────────────── */

function ResultTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: (readonly [ResultTab, string])[];
  active: ResultTab;
  onChange: (tab: ResultTab) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const ids = tabs.map(([id]) => id);
    const index = ids.indexOf(active);
    let next: ResultTab | undefined;
    if (event.key === "ArrowRight") next = ids[(index + 1) % ids.length];
    else if (event.key === "ArrowLeft") next = ids[(index - 1 + ids.length) % ids.length];
    else if (event.key === "Home") next = ids[0];
    else if (event.key === "End") next = ids[ids.length - 1];
    if (!next) return;
    event.preventDefault();
    onChange(next);
    listRef.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };

  return (
    <div className="cv-tabs ax-tabs" role="tablist" aria-label="Result views" ref={listRef} onKeyDown={onKeyDown}>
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
          className="cv-tab"
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Panel({ id, active, children }: { id: ResultTab; active: boolean; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={`ax-tabpanel-${id}`} aria-labelledby={`ax-tab-${id}`} hidden={!active} tabIndex={0} className="ax-panel">
      {children}
    </div>
  );
}

/* ─── Result ─────────────────────────────────────────────────────────────────────────── */

function SummaryPanel({ result, active }: { result: PredictResponse; active: boolean }) {
  const { percentText } = describeEstimate(result.prediction?.probability);
  const up = topFactors(result, 1);
  const down = topFactors(result, -1);
  return (
    <Panel id="summary" active={active}>
      <div className="ax-cards">
        <article className="cv-card">
          <h3>What this number means</h3>
          <p>
            <strong>Significant obstructive coronary artery disease</strong> means at least one of the main arteries that
            supply the heart muscle is narrowed by more than half. It is confirmed with coronary angiography.
          </p>
          <p className="ax-result-info">
            Based on the provided profile, the research model estimates a <strong>{percentText}%</strong> probability
            that significant obstructive coronary artery disease is currently present. This is a research and
            educational estimate, not a diagnosis or a prediction of future cardiovascular events. The model is not
            clinically validated.
          </p>
          <p className="cv-fine">
            Who the model learned from: 242 patients from a 1980s study at one US hospital, all referred for coronary
            angiography, usually because of symptoms. About 46 in 100 of them had the disease, far more than in the
            general population, so the estimate describes people like them rather than everyone.
          </p>
        </article>
        <article className="cv-card">
          <h3>What moved this estimate</h3>
          {up.length > 0 && (
            <div className="ax-factor-group">
              <span className="cv-tag cv-tag--up cv-tag--plain">
                <Icon name="arrowUp" width={14} height={14} /> Pushed it up
              </span>
              <ul>
                {up.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          )}
          {down.length > 0 && (
            <div className="ax-factor-group">
              <span className="cv-tag cv-tag--down cv-tag--plain">
                <Icon name="arrowDown" width={14} height={14} /> Pushed it down
              </span>
              <ul>
                {down.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="cv-fine">
            This shows how the model reacted to these numbers. It does not show what causes heart disease.
          </p>
        </article>
        <article className="cv-card ax-card-action">
          <h3>What to do with it</h3>
          <ul>
            <li>Use it to start a conversation with a doctor, not as an answer.</li>
            <li>It cannot confirm or rule out heart disease on its own.</li>
            <li>
              <strong>Chest pain, breathlessness or fainting right now?</strong> Call your local emergency number.
            </li>
          </ul>
          <p className="cv-fine">
            <Link href="/model">How the model works and where it stops</Link>
          </p>
        </article>
      </div>
    </Panel>
  );
}

/* ─── Why: diverging contribution chart ─────────────────────────────────────────────── */

function ContributionChart({
  contributions,
  digits,
  caption,
}: {
  contributions: Record<string, number>;
  digits: number;
  caption: string;
}) {
  const rows = ranked(contributions);
  const max = Math.max(...rows.map(([, v]) => Math.abs(v)), 1e-9);
  return (
    <figure className="ax-chart">
      <div className="ax-chart-legend" aria-hidden="true">
        <span className="is-down">
          <Icon name="arrowLeft" width={14} height={14} /> Towards CAD absent
        </span>
        <span className="is-up">
          Towards CAD present <Icon name="arrowRight" width={14} height={14} />
        </span>
      </div>
      <ol className="ax-chart-rows">
        {rows.map(([feature, value]) => {
          const width = (Math.abs(value) / max) * 50;
          const up = value > 0;
          const flat = value === 0;
          return (
            <li key={feature} className={cx("ax-chart-row", up && "is-up", !up && !flat && "is-down")}>
              <span className="ax-chart-label">{nameOf(feature)}</span>
              <span className="ax-chart-track" aria-hidden="true">
                <span className="ax-chart-axis" />
                {!flat && <span className="ax-chart-bar" style={{ width: `${width}%`, [up ? "left" : "right"]: "50%" }} />}
              </span>
              <span className="ax-chart-value cv-num">
                {up ? "+" : ""}
                {value.toFixed(digits)}
                <span className="sr-only">
                  {flat ? ", no effect" : up ? ", towards CAD present" : ", towards CAD absent"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className="cv-fine">{caption}</figcaption>
    </figure>
  );
}

function WhyPanel({ result, active }: { result: PredictResponse; active: boolean }) {
  const shap = result.shap_equivalent_explanation!;
  return (
    <Panel id="why" active={active}>
      <div className="ax-panel-head">
        <h3>Why the model responded this way</h3>
        <p>
          <strong>Factors pushing the model toward CAD present</strong> are shown in red, to the right; factors pushing it
          toward CAD absent in blue, to the left. These are model-attribution signals, not medical causes or a diagnosis.
          They show how the uncalibrated explanation model weighted each input relative to its baseline (log-odds); they
          do not exactly decompose the calibrated probability above.
        </p>
      </div>
      <ContributionChart
        contributions={shap.contributions}
        digits={3}
        caption={`SHAP-equivalent contributions (log-odds) relative to a baseline of ${shap.expected_value.toFixed(3)}. ${shap.note}`}
      />
    </Panel>
  );
}

/* ─── Technical audit ────────────────────────────────────────────────────────────────── */

function AuditPanel({ result, active }: { result: PredictResponse; active: boolean }) {
  const explanation = result.explanation;
  const rows = ranked(explanation.contributions);
  return (
    <Panel id="audit" active={active}>
      <div className="ax-panel-head">
        <h3>Technical audit (logistic regression)</h3>
        <p>{explanation.note || "Linear feature contributions moving the underlying decision function log-odds."}</p>
      </div>
      <div className="cv-table-wrap">
        <table className="cv-table">
          <caption>
            Intercept {explanation.intercept.toFixed(4)} plus the contributions gives the decision function{" "}
            {explanation.decision_function_log_odds.toFixed(4)} (log-odds of the explanation model). Positive values push
            towards CAD present.
          </caption>
          <thead>
            <tr>
              <th scope="col">Input</th>
              <th scope="col">Code</th>
              <th scope="col" className="num">
                Contribution
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([feature, value]) => (
              <tr key={feature}>
                <th scope="row">{nameOf(feature)}</th>
                <td>
                  <code>{feature}</code>
                </td>
                <td className={cx("num", value > 0 && "ax-up", value < 0 && "ax-down")}>
                  {value > 0 ? "+" : ""}
                  {value.toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* ─── Inputs ─────────────────────────────────────────────────────────────────────────── */

function InputsPanel({ run, active }: { run: AssessmentRun; active: boolean }) {
  const flagged = new Set(run.response.development_range_warning?.features ?? []);
  return (
    <Panel id="inputs" active={active}>
      <div className="ax-panel-head">
        <h3>Exactly what was sent</h3>
        <p>The 13 values behind this result, as the model received them. They were not stored.</p>
      </div>
      <div className="cv-table-wrap">
        <table className="cv-table">
          <thead>
            <tr>
              <th scope="col">Input</th>
              <th scope="col">Value</th>
              <th scope="col">Origin</th>
            </tr>
          </thead>
          <tbody>
            {INPUT_STAGES.flatMap((stage) => stage.fieldKeys).map((id) => (
              <tr key={id}>
                <th scope="row">{FIELD_GUIDE[id].label}</th>
                <td className="cv-num">
                  {displayValue(id, run.inputs[id])}
                  {(flagged.has(id) || outsideDevelopmentRange(id, run.inputs[id])) && (
                    <span className="range">Outside development data</span>
                  )}
                </td>
                <td>{run.origin[id] ? <span className="cv-tag cv-tag--sample cv-tag--plain">Synthetic sample</span> : "Entered"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="cv-fine ax-inputs-note">
        {FEATURE_ORDER.length} inputs, in the order defined by feature contract {SERVED_MODEL.contractVersion}.
      </p>
    </Panel>
  );
}
