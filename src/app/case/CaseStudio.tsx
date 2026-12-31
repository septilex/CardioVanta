"use client";

import { Activity, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, RotateCcw, ScanHeart, SlidersHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import localFont from "next/font/local";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CASES, PART_OF } from "../../content/cases";
import { WALL_INFO } from "../../content/ecg";
import { warmUpPredictionService } from "../../lib/api";
import {
  ADDED_FIELDS,
  BEFORE_FIELDS,
  closeCase,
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
/** The same measurements in everyday words, for the reasons. */
const EVERYDAY: Partial<Record<FeatureId, string>> = {
  cp: "Type of chest pain",
  fbs: "High blood sugar",
  restecg: "ECG at rest",
  thalach: "Fastest heart rate",
  exang: "Chest pain during exercise",
  oldpeak: "ECG change during exercise",
  slope: "ECG shape during exercise",
  ca: "Main arteries seen on X-ray",
  thal: "Blood-flow scan",
};
const everyday = (id: FeatureId) => EVERYDAY[id] ?? NAME[id];
const STAGE_NAME: Record<Stage, string> = { before: "Before scans", after: "With scans" };
/** What stands behind the number, in sight of it. */
const BASIS: Record<Stage, string> = {
  before: "From the model without scans, built on 736 patients of three hospitals in the 1980s. This patient is invented.",
  after: "From the model with scans, built on 242 patients of one hospital in the 1980s. This patient is invented.",
};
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

function Reasons({ result, focus, onFocus }: { result: StageResult; focus: FeatureId | null; onFocus(id: FeatureId): void }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="cs-reasons">
        {(all ? result.reasons : result.reasons.slice(0, 3)).map(({ id, push }) => (
          <li key={id}>
            <button type="button" aria-pressed={focus === id} onClick={() => onFocus(id)}>
              <span>
                <b>{everyday(id)}</b> {valueText(id, result.inputs[id])}
              </span>
              <span className="cs-push" data-up={push > 0}>
                {push > 0 ? <ArrowUp aria-hidden="true" size={15} /> : <ArrowDown aria-hidden="true" size={15} />}
                {push > 0 ? "raises it" : "lowers it"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="ux-link cs-more" onClick={() => setAll(!all)}>
        {all ? "Show the top three" : `Show all ${result.reasons.length}`}
      </button>
    </>
  );
}

/** Works out the case again: the scans need the step before them, so the two numbers can be compared. */
async function recalculate(withScans: boolean) {
  if (!isCurrent("before", getCase())) await runStage("before");
  if (withScans && isCurrent("before", getCase()) && !isCurrent("after", getCase())) await runStage("after");
}

function Result({ record, auc, focus, onFocus, onNumbers, onEcg }: { record: CaseRecord; auc: { hungary: number; longBeach: number }; focus: FeatureId | null; onFocus(id: FeatureId): void; onNumbers(): void; onEcg(): void }) {
  const { before, after, pending, error } = record;
  const [picked, setPicked] = useState<Stage | null>(null);
  const stage: Stage = picked && record[picked] ? picked : after ? "after" : "before";
  const result = record[stage];
  const current = isCurrent(stage, record);
  const both = isCurrent("before", record) && isCurrent("after", record);
  const invalid = Object.keys(record.fieldErrors).length > 0;

  return (
    <>
      <div aria-live="polite" className="cs-live">
        {result ? (
          <div className="cs-answer" data-stale={!current}>
            <strong>{percent(result.probability)}</strong>
            <span>chance of a narrowed heart artery</span>
            <span className="cs-bar" aria-hidden="true">
              <i style={{ width: `${result.probability * 100}%` }} />
            </span>
          </div>
        ) : (
          pending && <p className="cs-working">Working out the result…</p>
        )}
        {result && <p className="cs-basis">{BASIS[stage]}</p>}
        {both && (
          <p className="cs-change">
            Without the scans, the other model says {percent(before!.probability)}. The two models learned from different patients, so the difference is not the effect of the scans alone.
          </p>
        )}
        {result && !current && <p className="cs-note">You changed the numbers. This result is from the old ones.</p>}
      </div>
      {before && after && (
        <div className="cs-views" role="group" aria-label="Which result">
          {(["before", "after"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={stage === s} onClick={() => setPicked(s)}>
              {STAGE_NAME[s]} {percent(record[s]!.probability)}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="cs-error" role="alert">
          {error}
        </p>
      )}
      {!pending && (!result || !current) && (
        <button type="button" className="ux-btn ux-btn--primary cs-run" onClick={invalid ? onNumbers : () => void recalculate(!!after)}>
          {invalid ? "Fix the numbers" : result ? "Update the result" : error ? "Try again" : "Show the result"}
        </button>
      )}

      {result && (
        <section aria-labelledby="cs-why">
          <h3 id="cs-why">Why?</h3>
          <Reasons key={stage} result={result} focus={focus} onFocus={onFocus} />
          {result.outside.length > 0 && (
            <p className="cs-note">Outside the range the model was built on: {result.outside.map((id) => everyday(id).toLowerCase()).join(", ")}. Treat this result with extra care.</p>
          )}
        </section>
      )}

      <div className="cs-next">
        {result && !after && (
          <button type="button" className="ux-btn ux-btn--primary" disabled={!!pending} onClick={() => { setPicked(null); void recalculate(true); }}>
            <ScanHeart aria-hidden="true" size={18} />
            {pending ? "Adding the scans…" : "Add the scans"}
          </button>
        )}
        <button type="button" className="ux-btn" onClick={onEcg}>
          <Activity aria-hidden="true" size={18} />
          See an ECG
        </button>
        <button type="button" className="ux-btn" onClick={onNumbers}>
          <SlidersHorizontal aria-hidden="true" size={18} />
          Change the numbers
        </button>
      </div>

      <details className="ux-about cs-about">
        <summary>Can I trust this?</summary>
        <p>It is not a diagnosis. The number is the model&rsquo;s chance that a coronary artery is narrowed by more than half.</p>
        <p>
          <b>Before scans</b> uses 9 inputs and 736 patients. Tested on hospitals it had not seen, it scored {auc.hungary.toFixed(2)} in Hungary and{" "}
          {auc.longBeach.toFixed(2)} in Long Beach (ROC-AUC: 1 is perfect, 0.5 is guessing).
        </p>
        <p>
          <b>With scans</b> uses all 13 inputs and 242 patients from one hospital. It scored 0.91 in cross-validation there and has not been tested elsewhere.
        </p>
        <p>These are two separate models built from different patients. Comparing their results is not a test of what the scans add.</p>
      </details>
    </>
  );
}

function Numbers({ record, onDone }: { record: CaseRecord; onDone(): void }) {
  const save = async () => {
    // A changed scan value only counts in the model that reads the scans.
    const scans = !!record.after || ADDED_FIELDS.some((f) => record.values[f] !== CASES.find((c) => c.id === record.caseId)!.values[f]);
    await recalculate(scans);
    if (!Object.keys(getCase().fieldErrors).length) onDone();
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h3>Known before scans</h3>
      {BEFORE_FIELDS.map((id) => (
        <Field key={id} id={id} record={record} />
      ))}
      <h3>From the scans and blood test</h3>
      {ADDED_FIELDS.map((id) => (
        <Field key={id} id={id} record={record} />
      ))}
      <div className="cs-save">
        {record.error && (
          <p className="cs-error" role="alert">
            {record.error}
          </p>
        )}
        <button type="submit" className="ux-btn ux-btn--primary cs-run" disabled={!!record.pending}>
          {record.pending ? "Working it out…" : "Show the result"}
        </button>
      </div>
    </form>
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

  /** The visit whose numbers are being changed, so opening another case leaves the form. */
  const [editing, setEditing] = useState(0);
  const step = !record.visit ? "pick" : view === "ecg" ? "ecg" : editing === record.visit ? "numbers" : "result";
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);

  useEffect(warmUpPredictionService, []);
  // An opened case shows its first result by itself.
  useEffect(() => {
    const now = getCase();
    if (step === "result" && !now.before && !now.after && !now.pending && !now.error) void runStage("before");
  }, [step, record.visit]);
  // The panel's content is replaced at each step, so keyboard and screen-reader users are taken to its heading.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".cs-panel")?.scrollTo?.({ top: 0 });
  }, [step]);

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
  const whole = () => {
    setFocus(null);
    selectPart(null);
    fly(null);
  };
  const back = () => {
    if (step === "numbers") return setEditing(0);
    if (step === "ecg") setView("cad");
    else closeCase();
    setFocus(null);
    fly(null);
  };

  return (
    <div className={`ux cs ${headingSerif.variable}`}>
      <h1 className="sr-only">Case Studio</h1>

      <section className="cs-panel" aria-label="Case" data-step={step}>
        {step !== "pick" && (
          <button type="button" className="cs-back" onClick={back}>
            <ChevronLeft aria-hidden="true" size={18} />
            {step === "result" ? "All patients" : "Back to the result"}
          </button>
        )}
        <div>
          <h2 className="ux-title" ref={heading} tabIndex={-1}>
            {step === "pick" ? "Choose a patient" : step === "ecg" ? "Read an ECG" : step === "numbers" ? "Change the numbers" : current.title}
          </h2>
          {step === "pick" && <p className="ux-summary">See the chance that a heart artery is narrowed, and why.</p>}
          {step === "result" && <p className="ux-summary">{current.story}</p>}
          {step === "result" && isEdited(record) && <p className="cs-note">With numbers you changed.</p>}
        </div>
        {step === "pick" && (
          <>
            <ul className="cs-cards">
              {CASES.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => { openCase(c.id); setFocus(null); fly(null); }}>
                    <span>
                      <b>{c.title}</b>
                      <small>{c.story.split(/\.| with /)[0]}</small>
                    </span>
                    <ChevronRight aria-hidden="true" size={18} />
                  </button>
                </li>
              ))}
            </ul>
            <p className="cs-note">These patients are made up for teaching. They are not real people.</p>
          </>
        )}
        {step === "result" && (
          <Result key={record.visit} record={record} auc={auc} focus={focus} onFocus={showPart} onNumbers={() => { setEditing(record.visit); whole(); }} onEcg={() => { setView("ecg"); setFocus(null); fly(null); }} />
        )}
        {step === "numbers" && <Numbers record={record} onDone={() => setEditing(0)} />}
        {step === "ecg" && <EcgPanel record={record} test={ecgTest} />}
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
            bpm={view === "ecg" ? (ecg?.beats?.rate ?? null) : null}
            controlsRef={viewer}
          />
          {wall && !selectedId && (
            <p className="cs-caption" role="status">
              <b>{WALL_INFO[wall].name}.</b> {WALL_INFO[wall].where} <span>Usually fed by {WALL_INFO[wall].artery}; that is anatomy, not a finding.</span>
            </p>
          )}
          {focus && (
            <p className="cs-caption" role="status">
              <b>{everyday(focus)}.</b> {PART_OF[focus]?.text ?? "This describes the whole person, not one part of the heart."} <span>This is where it is measured, not where disease is.</span>
            </p>
          )}
          <div className="ux-bottom">
            <button type="button" className="ux-ctl" aria-label="Whole heart" title="Whole heart" onClick={whole}>
              <RotateCcw aria-hidden="true" size={18} />
            </button>
            <p className="ux-hint">
              {part && !focus ? shortName(part) : askedWall ? "Blue shows the wall you asked for. The model did not choose it." : wall ? "Blue shows the walls the model flagged. The edges are approximate." : ""}
            </p>
          </div>
        </section>
        {view === "ecg" && <EcgStrip record={record} />}
      </div>
    </div>
  );
}
