"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import localFont from "next/font/local";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CASES, PART_OF } from "../../content/cases";
import { WALL_INFO } from "../../content/ecg";
import { warmUpPredictionService } from "../../lib/api";
import {
  ADDED_FIELDS,
  BEFORE_FIELDS,
  flaggedWalls,
  getCase,
  isCurrent,
  isEdited,
  openCase,
  runStage,
  selectPart,
  setCaseValue,
  setView,
  subscribeCase,
  type CaseRecord,
  type Stage,
  type StageResult,
} from "../../lib/caseRecord";
import { heartStage } from "../../lib/heartStage";
import type { HeartViewer, ViewerLayer } from "../../lib/explorer/types";
import { CATEGORICAL_LABELS, CATEGORICAL_OPTIONS, FEATURE_METADATA, type CategoricalFeatureId, type FeatureId } from "../../types/generated-features";
import type { CanonicalViewportProps } from "../explorer/unified/CanonicalViewport";
import { BY_ID, LAYER_OF_CATEGORY, shortName } from "../explorer/unified/content";
import { EcgPanel, EcgStrip, type EcgTest } from "./Ecg";

const headingSerif = localFont({
  src: [{ path: "../../../public/fonts/SourceSerif4-Bold.woff2", weight: "700", style: "normal" }],
  variable: "--ux-font-heading",
});

const Viewport = dynamic<CanonicalViewportProps>(() => import("../explorer/unified/CanonicalViewport"), {
  ssr: false,
  loading: () => (
    <div className="ux-viewport" data-viewer-state="loading">
      <div className="ux-overlay" role="status">
        <p>Loading the 3D viewer…</p>
      </div>
    </div>
  ),
});

const LAYERS: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const q = window.matchMedia?.(REDUCED);
  q?.addEventListener("change", listener);
  return () => q?.removeEventListener("change", listener);
}

/** Shorter names than the contract's, for narrow rows. */
const NAME: Record<FeatureId, string> = {
  age: "Age",
  sex: "Sex",
  cp: "Chest pain",
  trestbps: "Resting blood pressure",
  fbs: "Fasting sugar over 120",
  restecg: "Resting ECG",
  thalach: "Peak heart rate",
  exang: "Angina on exercise",
  oldpeak: "ST depression",
  chol: "Cholesterol",
  slope: "ST slope",
  ca: "Vessels on fluoroscopy",
  thal: "Thallium scan",
};
const STAGE_NAME: Record<Stage, string> = { before: "Before scans", after: "After scans" };
const percent = (p: number) => `${Math.round(p * 100)}%`;

/** The contract's label, except that its True / False reads as Yes / No here. */
const plain = (label: string) => (label === "True" ? "Yes" : label === "False" ? "No" : label);

function valueText(id: FeatureId, value: number) {
  if (id in CATEGORICAL_LABELS) return plain(CATEGORICAL_LABELS[id as CategoricalFeatureId][value] ?? String(value));
  const unit = FEATURE_METADATA[id].unit;
  return unit ? `${value} ${unit}` : String(value);
}

function Field({ id, record }: { id: FeatureId; record: CaseRecord }) {
  const value = record.values[id];
  const error = record.fieldErrors[id];
  const aria = { "aria-invalid": !!error, "aria-describedby": error ? `case-${id}-error` : undefined };
  const options = id in CATEGORICAL_OPTIONS ? CATEGORICAL_OPTIONS[id as CategoricalFeatureId] : null;
  return (
    <div className="cs-field">
      <label htmlFor={`case-${id}`}>{NAME[id]}</label>
      {options ? (
        <select id={`case-${id}`} value={value} onChange={(e) => setCaseValue(id, Number(e.target.value))} {...aria}>
          {options
            .filter((o) => !o.clinical_meaning?.startsWith("missing in the source data"))
            .map((o) => (
              <option key={o.code} value={o.code}>
                {plain(o.display_label)}
              </option>
            ))}
        </select>
      ) : (
        <span className="cs-number">
          <input
            id={`case-${id}`}
            type="number"
            step="any"
            inputMode="decimal"
            value={Number.isFinite(value) ? value : ""}
            onChange={(e) => setCaseValue(id, e.target.value === "" ? Number.NaN : Number(e.target.value))}
            {...aria}
          />
          <span>{FEATURE_METADATA[id].unit}</span>
        </span>
      )}
      {error && (
        <p className="cs-error" id={`case-${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

function Estimate({ stage, result, current }: { stage: Stage; result: StageResult; current: boolean }) {
  return (
    <div className="cs-estimate" data-stage={stage} data-stale={!current}>
      <span>{STAGE_NAME[stage]}</span>
      <strong>{percent(result.probability)}</strong>
      <span className="cs-bar" aria-hidden="true">
        <i style={{ width: `${result.probability * 100}%` }} />
      </span>
    </div>
  );
}

function Reasons({ result, focus, onFocus }: { result: StageResult; focus: FeatureId | null; onFocus(id: FeatureId): void }) {
  const [all, setAll] = useState(false);
  const shown = all ? result.reasons : result.reasons.slice(0, 5);
  const most = Math.max(...result.reasons.map((r) => Math.abs(r.push)), 0.01);
  return (
    <>
      <ul className="cs-reasons">
        {shown.map(({ id, push }) => (
          <li key={id}>
            <button type="button" aria-pressed={focus === id} onClick={() => onFocus(id)}>
              <span>
                <b>{NAME[id]}</b> {valueText(id, result.inputs[id])}
              </span>
              <span className="cs-push" data-up={push > 0}>
                <i style={{ width: `${(Math.abs(push) / most) * 44}px` }} aria-hidden="true" />
                {push > 0 ? "raises" : "lowers"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="ux-link cs-more" onClick={() => setAll(!all)}>
        {all ? "Show the top five" : `Show all ${result.reasons.length}`}
      </button>
    </>
  );
}

function Results({ record, auc, focus, onFocus }: { record: CaseRecord; auc: { hungary: number; longBeach: number }; focus: FeatureId | null; onFocus(id: FeatureId): void }) {
  const beforeOk = isCurrent("before", record);
  const afterOk = isCurrent("after", record);
  const { before, after, pending } = record;
  const [picked, setPicked] = useState<Stage | null>(null);
  const shown: Stage | null = picked && record[picked] ? picked : after ? "after" : before ? "before" : null;
  const result = shown ? record[shown] : null;
  // The step just run is the one explained below; the switch can bring back the other.
  const next: Stage | null = !beforeOk ? "before" : !afterOk ? "after" : null;
  const label = next === "before" ? (before ? "Run again with these values" : "Estimate before scans") : after ? "Update with these values" : "Add the scan results";
  const diff = before && after ? Math.round(after.probability * 100) - Math.round(before.probability * 100) : 0;

  return (
    <>
      <div aria-live="polite" className="cs-live">
        {!before && !after && (
          <p className="ux-summary">
            Start with what is known before any scan. Then add the scans and see how much the estimate changes.
          </p>
        )}
        {(before || after) && (
          <div className="cs-estimates">
            {before && <Estimate stage="before" result={before} current={beforeOk} />}
            {after && <Estimate stage="after" result={after} current={afterOk} />}
          </div>
        )}
        {beforeOk && afterOk && (
          <p className="cs-change">
            {diff === 0 ? "Adding the scans left the estimate about the same." : `Adding the scans ${diff > 0 ? "raised" : "lowered"} the estimate by ${Math.abs(diff)} points.`}
          </p>
        )}
        {((before && !beforeOk) || (after && !afterOk)) && <p className="cs-note">You changed the values. Faded results are from the earlier ones.</p>}
      </div>

      {record.error && (
        <p className="cs-error" role="alert">
          {record.error}
        </p>
      )}
      {next && (
        <button type="button" className="ux-btn ux-btn--primary cs-run" disabled={!!pending} onClick={() => { setPicked(next); void runStage(next); }}>
          {pending ? "Calculating…" : label}
        </button>
      )}

      {result && shown && (
        <section aria-labelledby="cs-why">
          <div className="cs-why-head">
            <h3 id="cs-why">What moved the estimate</h3>
            {before && after && (
              <div className="cs-switch" role="group" aria-label="Which estimate">
                {(["before", "after"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={shown === s} onClick={() => setPicked(s)}>
                    {STAGE_NAME[s]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Reasons key={shown} result={result} focus={focus} onFocus={onFocus} />
          {result.outside.length > 0 && (
            <p className="cs-note">
              Outside the range the model was built on: {result.outside.map((id) => NAME[id].toLowerCase()).join(", ")}. Treat this estimate with extra care.
            </p>
          )}
        </section>
      )}

      <details className="ux-about cs-about">
        <summary>How far to trust this</summary>
        <p>The estimate is the chance of a coronary artery narrowed by more than half. It is not a diagnosis.</p>
        <p>
          <b>Before scans</b> uses 9 inputs and 736 patients. Tested on hospitals it had not seen, it scored {auc.hungary.toFixed(2)} in Hungary and{" "}
          {auc.longBeach.toFixed(2)} in Long Beach (ROC-AUC: 1 is perfect, 0.5 is guessing).
        </p>
        <p>
          <b>After scans</b> uses all 13 inputs and 242 patients from one hospital. It scored 0.91 in cross-validation there and has not been tested elsewhere.
        </p>
        <p>These are two separate models, so part of the change comes from switching models, not only from the scans.</p>
      </details>
    </>
  );
}

export function CaseStudio({ auc, ecgTest }: { auc: { hungary: number; longBeach: number }; ecgTest: EcgTest }) {
  const record = useSyncExternalStore(subscribeCase, getCase, getCase);
  const reducedMotion = useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);
  const viewer = useRef<HeartViewer | null>(null);
  const [focus, setFocus] = useState<FeatureId | null>(null);
  const [flight, setFlight] = useState<{ id: string | null; n: number } | null>(null);
  const { view, askedWall } = record;
  const wall = askedWall ?? (view === "ecg" ? record.wall : null);
  // A new object turns the heart again, so it is rebuilt only when the reading, the wall or the view changes.
  const { ecg } = record;
  const walls = useMemo(() => (askedWall ? { lit: [askedWall], face: askedWall } : wall ? { lit: flaggedWalls({ ...getCase(), ecg }), face: wall } : null), [ecg, wall, askedWall]);
  const current = CASES.find((c) => c.id === record.caseId)!;
  const { selectedId } = record;
  const part = selectedId ? BY_ID.get(selectedId) : undefined;
  const ownLayer = part ? LAYER_OF_CATEGORY[part.category] : undefined;
  const layers = useMemo(() => (ownLayer ? { ...LAYERS, [ownLayer]: true } : LAYERS), [ownLayer]);

  useEffect(warmUpPredictionService, []);

  const fly = (id: string | null) => setFlight((now) => ({ id, n: (now?.n ?? 0) + 1 }));
  // The assistant works the heart through the same steps as the buttons here.
  useEffect(() => {
    heartStage.current = {
      cases: true,
      show(id) {
        setFocus(null);
        selectPart(id);
        fly(id);
      },
      beat: (on) => viewer.current?.setBeat?.({ playing: on }),
      flow: (on) => viewer.current?.setFlow?.("chambers", on),
      reveal: () => {
        if (window.matchMedia("(max-width: 767.98px)").matches) document.querySelector(".cs-stage")?.scrollIntoView({ block: "start" });
      },
    };
    return () => {
      heartStage.current = null;
    };
  }, []);
  const showPart = (id: FeatureId) => {
    setFocus(id);
    const target = PART_OF[id]?.id ?? null;
    selectPart(target);
    fly(target);
  };
  const show = (next: "cad" | "ecg") => {
    setView(next);
    setFocus(null);
    if (next === "cad" && wall) fly(null);
  };
  const choose = (id: string) => {
    openCase(id);
    setFocus(null);
    fly(null);
  };

  return (
    <div className={`ux cs ${headingSerif.variable}`}>
      <h1 className="sr-only">Case Studio</h1>

      <section className="cs-panel cs-inputs" aria-label="Case and measurements">
        <h2 id="cs-cases">Teaching cases</h2>
        <ul className="cs-cases" aria-labelledby="cs-cases">
          {CASES.map((c) => (
            <li key={c.id}>
              <button type="button" aria-current={c.id === record.caseId || undefined} onClick={() => choose(c.id)}>
                {c.title}
              </button>
            </li>
          ))}
        </ul>
        <h2>Known before scans</h2>
        {BEFORE_FIELDS.map((id) => (
          <Field key={id} id={id} record={record} />
        ))}
        <h2>Added with the scans</h2>
        {ADDED_FIELDS.map((id) => (
          <Field key={id} id={id} record={record} />
        ))}
      </section>

      <div className="cs-middle">
      <section className="ux-stage-card ux-stage-wrap cs-stage" aria-label="3D heart" data-mode="outside">
        <Viewport
          selectedId={selectedId}
          inspectedId={null}
          cut={null}
          layers={layers}
          reducedMotion={reducedMotion}
          onSelect={(id) => {
            selectPart(id);
            setFocus(null);
          }}
          onInspect={() => {}}
          flight={flight}
          walls={walls}
          controlsRef={viewer}
        />
        {wall && !selectedId && (
          <p className="cs-caption" role="status">
            <b>{WALL_INFO[wall].name}.</b> {WALL_INFO[wall].where} <span>Usually fed by {WALL_INFO[wall].artery}; that is anatomy, not a finding.</span>
          </p>
        )}
        {focus && (
          <p className="cs-caption" role="status">
            <b>{NAME[focus]}.</b> {PART_OF[focus]?.text ?? "This describes the whole person, not one part of the heart."}
          </p>
        )}
        <div className="ux-bottom">
          <p className="ux-hint">
            {part && !focus ? shortName(part) : askedWall ? "Blue shows the wall you asked for. The model did not choose it." : wall ? "Blue shows the walls the model flagged. The edges are approximate." : view === "ecg" ? "A wall lights up when the model finds signs of a heart attack there." : "Select a reason to see where it is measured. This is anatomy, not where disease is."}
          </p>
          <span />
          <div className="ux-zoom" role="group" aria-label="Camera">
            <button type="button" className="ux-ctl" onClick={() => viewer.current?.zoom(1)} aria-label="Zoom in" title="Zoom in">
              <Plus aria-hidden="true" size={18} />
            </button>
            <button type="button" className="ux-ctl" onClick={() => viewer.current?.zoom(-1)} aria-label="Zoom out" title="Zoom out">
              <Minus aria-hidden="true" size={18} />
            </button>
            <button type="button" className="ux-ctl" aria-label="Whole heart" title="Whole heart" onClick={() => { setFocus(null); selectPart(null); fly(null); }}>
              <RotateCcw aria-hidden="true" size={18} />
            </button>
          </div>
        </div>
      </section>
      {view === "ecg" && <EcgStrip record={record} />}
      </div>

      <section className="cs-panel cs-results" aria-label="Case results">
        <div className="cs-views" role="group" aria-label="Which model">
          <button type="button" aria-pressed={view === "cad"} onClick={() => show("cad")}>
            CAD estimate
          </button>
          <button type="button" aria-pressed={view === "ecg"} onClick={() => show("ecg")}>
            ECG
          </button>
        </div>
        {view === "cad" ? (
          <>
            <div>
              <h2 className="ux-title">{current.title}</h2>
              <p className="ux-summary">{current.story}</p>
              <p className="cs-kind">{isEdited(record) ? "Teaching case with values you changed" : "Teaching case with invented values, not a real patient"}</p>
            </div>
            <Results key={record.caseId} record={record} auc={auc} focus={focus} onFocus={showPart} />
          </>
        ) : (
          <EcgPanel record={record} test={ecgTest} />
        )}
      </section>
    </div>
  );
}
