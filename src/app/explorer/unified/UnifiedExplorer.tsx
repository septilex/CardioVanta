"use client";

import { Info, Minus, Plus, RotateCcw, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { assistant } from "../../../features/heart-assistant/bus";
import { heartStage } from "../../../lib/heartStage";
import type { AnchorState, BeatState, ChamberId, CutPlane, HeartViewer, ViewerState } from "../../../lib/explorer/types";
import type { CanonicalViewportProps } from "./CanonicalViewport";
import { StructureInfo } from "./InfoPanel";
import { PartFinder } from "./PartFinder";
import { BY_ID, LAYER_OF_CATEGORY, MANIFEST, isInner, mainName, shortName, viewOf } from "./content";
import { factsOf } from "./facts";
import { LAYERS, MODES, MOMENTS, OPENINGS, PHASES, PINS, SHOWN, type ModeId } from "./modes";

const Loading = () => (
  <div className="ux-viewport" data-viewer-state="loading">
    <div className="ux-overlay" role="status">
      <p>Loading the heart…</p>
    </div>
  </div>
);
const Viewport = dynamic<CanonicalViewportProps>(() => import("./CanonicalViewport"), { ssr: false, loading: Loading });

/** The heart's resting rate, at which the engine's beat runs at speed 1 (realism/beat.ts). */
const RESTING_BPM = 72;
const SLOW_MOTION = 0.25;
/** Beside an opened heart there is room for the words, except where they stand above it (five-buttons.css). */
const CUT_INSET = (width: number) => ({ top: 24, bottom: 16, side: width > 1000 ? Math.max(260, width * 0.22) + 60 : 20 });
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const q = window.matchMedia?.(REDUCED);
  q?.addEventListener("change", listener);
  return () => q?.removeEventListener("change", listener);
}

/** How wide a word is in the title's typeface, in ems (letter widths measured on Syne 800, rounded up). */
const emsOf = (word: string) => [...word].reduce((sum, c) => sum + (/[mw]/.test(c) ? 1.65 : /[ijl]/.test(c) ? 0.36 : /[rft]/.test(c) ? 0.65 : /[A-Z]/.test(c) ? 1.3 : 1.02), 0);

interface View {
  mode: ModeId;
  layer: number;
  opening: number;
  /** Find: the selected part, the view that opens onto it (null: the closed heart), and whether it is shown alone. */
  part: string | null;
  plane: CutPlane | null;
  alone: boolean;
}
const START: View = { mode: "beat", layer: 0, opening: 0, part: null, plane: null, alone: false };

/** The Heart Explorer: the heart, and five buttons that each open only their own controls. */
export function UnifiedExplorer() {
  const [view, setView] = useState<View>(START);
  const { mode, part: selectedId } = view;
  const reducedMotion = useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);
  const [paused, setPaused] = useState<boolean | null>(null);
  const playing = !(paused ?? reducedMotion);
  const [bpm, setBpm] = useState(RESTING_BPM);
  const [slow, setSlow] = useState(true);
  const [phase, setPhase] = useState<BeatState["phase"]>(null);
  const [state, setState] = useState<ViewerState>("loading");
  const [panel, setPanel] = useState<"part" | "about" | null>(null);
  const [flight, setFlight] = useState<{ id: string | null; n: number } | null>(null);
  const [visibility, setVisibility] = useState<{ id: string; state: AnchorState } | null>(null);
  const viewer = useRef<HeartViewer | null>(null);
  const slider = useRef<HTMLInputElement>(null);
  const moving = mode === "beat" || mode === "blood";

  const onVisibility = useCallback((id: string, state: AnchorState) => setVisibility({ id, state }), []);
  const onBeat = useCallback((beat: BeatState) => setPhase(beat.phase), []);
  /** The slider follows the beat without a React render. */
  const onPulse = useCallback((at: number) => {
    const value = String(Math.round(at * 100));
    if (slider.current && slider.current.value !== value) slider.current.value = value;
  }, []);

  /** Changes what is shown and moves the camera: to a part, to the new view's standard position (null), or not here (false). */
  const go = useCallback((next: Partial<View>, to: string | null | false = null) => {
    setView((now) => ({ ...now, alone: false, ...next }));
    if (to !== false) setFlight((now) => ({ id: to, n: (now?.n ?? 0) + 1 }));
  }, []);

  /** Finds a part: turns to it, opening the heart only when the part lies inside. */
  const goTo = useCallback(
    (id: string, from?: ChamberId) => {
      const s = BY_ID.get(id);
      if (!s) return;
      const plane = from || isInner(s) ? viewOf(id, from) : null;
      go({ mode: "find", part: id, plane }, plane === `inside-${id}` ? null : id);
      assistant.emit({ type: "explorer-select", structureId: id });
    },
    [go]
  );

  const layer = LAYERS[view.layer];
  const choose = (id: ModeId) => {
    setPanel(null);
    go({ mode: id, part: null, plane: null }, id === "layers" && layer.group ? false : null);
    if (selectedId) assistant.emit({ type: "explorer-select", structureId: null });
  };

  /** A press on the heart itself: the part is named and lit. The flowing blood is not interrupted. */
  const press = useCallback(
    (id: string | null) => {
      // The viewer has already selected it: take that back before the next frame is drawn.
      if (mode === "blood") return viewer.current?.select(null);
      setView((now) => ({ ...now, mode: now.mode === "beat" && id ? "find" : now.mode, part: id, alone: id ? now.alone : false }));
      if (!id) setPanel(null);
      assistant.emit({ type: "explorer-select", structureId: id });
    },
    [mode]
  );
  const isolate = useCallback((id: string) => setView((now) => ({ ...now, mode: "find", part: id, plane: null, alone: true })), []);

  // The heartbeat follows the buttons. Anywhere but Beat and Blood the heart finishes its beat and rests.
  useEffect(() => {
    if (state !== "ready") return;
    const speed = (bpm / RESTING_BPM) * (mode === "blood" && slow ? SLOW_MOTION : 1);
    viewer.current?.setBeat?.(!moving ? { speed, settle: true } : { speed, playing });
  }, [state, mode, moving, playing, bpm, slow]);
  useEffect(() => {
    if (state === "ready") viewer.current?.setFlow?.("chambers", mode === "blood");
  }, [state, mode]);

  // The assistant works the heart through the same steps as the buttons here.
  useEffect(() => {
    heartStage.current = {
      cases: false,
      show: (id) => (id ? goTo(id) : choose("beat")),
      beat: (on) => {
        if (!moving) choose("beat");
        setPaused(!on);
      },
      flow: (on) => {
        choose(on ? "blood" : "beat");
        if (on) setPaused(false);
      },
      reveal: () => {},
    };
    return () => {
      heartStage.current = null;
    };
  });

  // Deep link: /explorer?s=<structure id> opens with that part found; the address follows the selection.
  const linked = useRef(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("s");
    const timer = window.setTimeout(() => {
      linked.current = true;
      if (id && BY_ID.has(id)) goTo(id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [goTo]);
  useEffect(() => {
    if (!linked.current) return;
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("s", selectedId);
    else url.searchParams.delete("s");
    window.history.replaceState(window.history.state, "", url);
  }, [selectedId]);

  // Escape steps back one level: the open panel first, then a part shown alone.
  const { alone } = view;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (panel) setPanel(null);
      else if (alone) setView((now) => ({ ...now, alone: false }));
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panel, alone]);

  const selected = selectedId ? BY_ID.get(selectedId) ?? null : null;
  const opening = OPENINGS[view.opening];
  const cut = mode === "blood" ? "four-chamber" : mode === "open" ? opening.plane : mode === "find" ? view.plane : null;
  const group = (mode === "layers" && layer.group) || null;
  // A structure on a hidden layer is shown while it is selected, so nothing invisible is ever selected.
  const ownLayer = selected ? LAYER_OF_CATEGORY[selected.category] : undefined;
  const layers = useMemo(() => ({ ...(mode === "layers" ? layer.layers : SHOWN), ...(ownLayer ? { [ownLayer]: true } : {}) }), [mode, layer, ownLayer]);

  const said = selected
    ? { title: mainName(selected), text: factsOf(selected)?.summary ?? selected.description ?? "No checked description covers this part yet." }
    : mode === "layers"
      ? layer
      : mode === "open"
        ? opening
        : mode === "find"
          ? { title: "Find a part", text: "Press a name on the heart, or type one below." }
          : phase
            ? { title: PHASES[phase], text: MOMENTS[phase] }
            : { title: "The heart at rest", text: "Press Play to start the heartbeat." };
  // The title is as large as its longest word allows; while the heart beats it keeps one size ("Ventricles").
  const word = moving && !selected ? emsOf("Ventricles") : Math.max(6, ...said.title.split(/[\s-]+/).map(emsOf));
  const seen = visibility && visibility.id === selectedId ? visibility.state : null;
  const unseen = !!selected && !alone && (seen === "occluded" || seen === "unavailable");
  const choices = mode === "layers" ? LAYERS : mode === "open" ? OPENINGS : null;

  return (
    <div className="fx" data-mode={mode} data-selected-id={selectedId ?? ""}>
      <h1 className="sr-only">Heart Explorer</h1>

      <section className="fx-stage" aria-label="3D heart">
        <Viewport
          selectedId={selectedId}
          inspectedId={alone ? selectedId : null}
          cut={cut}
          layers={layers}
          group={group}
          pins={mode === "find" && !cut && !alone ? PINS : null}
          reducedMotion={reducedMotion}
          onSelect={press}
          onInspect={isolate}
          onState={setState}
          onBeat={onBeat}
          onPulse={onPulse}
          flight={flight}
          onVisibility={onVisibility}
          controlsRef={viewer}
          cycleBar={false}
          cutInset={CUT_INSET}
        />
      </section>

      {/* While the heart beats its title changes several times a second: not something to read out. */}
      <div className="fx-says" aria-live={moving && playing && !selected ? "off" : "polite"}>
        <h2 style={{ "--fx-word": word } as CSSProperties}>{said.title}</h2>
        <p>{said.text}</p>
        {unseen && <p className="fx-unseen">It cannot be seen from here.</p>}
        {selected && (
          <div className="fx-acts">
            {unseen && (
              <button type="button" onClick={() => goTo(selected.id)}>
                Show it
              </button>
            )}
            {alone && (
              <button type="button" onClick={() => go({ alone: false })}>
                Whole heart
              </button>
            )}
            <button type="button" aria-expanded={panel === "part"} onClick={() => setPanel(panel === "part" ? null : "part")}>
              More
            </button>
          </div>
        )}
      </div>

      {mode === "beat" && (
        <p className="fx-rate">
          <b>{bpm}</b> beats a minute
        </p>
      )}
      {mode === "blood" && (
        <ul className="fx-key">
          <li data-blood="poor">
            <b>Blue: oxygen-poor</b> Goes to the lungs
          </li>
          <li data-blood="rich">
            <b>Red: oxygen-rich</b> Goes to the body
          </li>
        </ul>
      )}

      <div className="fx-foot">
        <div className="fx-panel" role="group" aria-label={`${MODES.find((m) => m.id === mode)!.label} controls`}>
          {moving && (
            <>
              <button type="button" className="fx-play" onClick={() => setPaused(playing)}>
                {playing ? "Freeze" : "Play"}
              </button>
              <label>
                One heartbeat
                <input
                  ref={slider}
                  type="range"
                  min={0}
                  max={100}
                  defaultValue={82}
                  aria-valuetext={said.title}
                  onChange={(e) => {
                    setPaused(true);
                    viewer.current?.setBeat?.({ phase: Number(e.target.value) / 100 });
                  }}
                />
              </label>
            </>
          )}
          {mode === "beat" && (
            <label>
              Heart rate
              <input type="range" min={40} max={180} value={bpm} aria-valuetext={`${bpm} beats a minute`} onChange={(e) => setBpm(Number(e.target.value))} />
            </label>
          )}
          {mode === "blood" && (
            <button type="button" className="fx-slow" aria-pressed={slow} onClick={() => setSlow(!slow)}>
              Slow motion
            </button>
          )}
          {choices?.map((c, i) => (
            <button
              key={c.label}
              type="button"
              className="fx-choice"
              aria-pressed={i === (mode === "layers" ? view.layer : view.opening)}
              onClick={() => {
                setPanel(null);
                // Shown alone, the thin arteries and wiring get the closer view that comes with them.
                go({ [mode === "layers" ? "layer" : "opening"]: i, part: null }, mode === "layers" && LAYERS[i].group ? false : null);
              }}
            >
              {c.label}
            </button>
          ))}
          {mode === "find" && <PartFinder selectedId={selectedId} onPick={goTo} />}
        </div>
        <nav className="fx-bar" aria-label="What to look at">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === mode} data-mode={m.id} onClick={() => choose(m.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={m.icon} />
              </svg>
              {m.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="fx-tools" role="group" aria-label="View">
        <button type="button" aria-label="Smaller" title="Smaller" onClick={() => viewer.current?.zoom(-1)}>
          <Minus aria-hidden="true" size={20} />
        </button>
        <button type="button" aria-label="Bigger" title="Bigger" onClick={() => viewer.current?.zoom(1)}>
          <Plus aria-hidden="true" size={20} />
        </button>
        <button type="button" aria-label="Back to the start position" title="Back to the start position" onClick={() => viewer.current?.resetView()}>
          <RotateCcw aria-hidden="true" size={18} />
        </button>
        <button type="button" aria-label="About this heart" title="About this heart" aria-expanded={panel === "about"} onClick={() => setPanel(panel === "about" ? null : "about")}>
          <Info aria-hidden="true" size={18} />
        </button>
      </div>

      {panel && (panel === "about" || selected) && (
        <aside className="fx-more" aria-label={panel === "about" ? "About this heart" : `About the ${shortName(selected!)}`}>
          <button type="button" className="fx-close" aria-label="Close" onClick={() => setPanel(null)}>
            <X aria-hidden="true" size={20} />
          </button>
          {panel === "about" ? (
            <>
              <h2 className="ux-title">About this heart</h2>
              <p>One teaching model of an adult heart. It is not your heart and not a diagnosis. No doctor has reviewed it.</p>
              <p>
                Its shape comes from BodyParts3D (
                <a href={MANIFEST.sources[0].licenseUrl ?? MANIFEST.sources[0].metadata} target="_blank" rel="noreferrer">
                  CC BY 4.0
                </a>
                ). Some parts were built from cited descriptions. The heartbeat and the blood are simplified drawings, not a simulation.
              </p>
            </>
          ) : (
            <StructureInfo
              key={selected!.id}
              s={selected!}
              isolated={alone}
              onShowInside={viewOf(selected!.id) ? () => go({ mode: "find", plane: viewOf(selected!.id) }, viewOf(selected!.id) === `inside-${selected!.id}` ? null : selected!.id) : undefined}
              onIsolate={() => (alone ? go({ alone: false }) : isolate(selected!.id))}
              onGo={goTo}
            />
          )}
        </aside>
      )}
    </div>
  );
}
