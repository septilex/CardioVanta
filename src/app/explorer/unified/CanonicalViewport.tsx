"use client";

import { Droplet, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createHeartViewer } from "../../../lib/explorer/engine/HeartViewerEngine";
import type { BeatState, AnchorState, CutPlane, HeartViewer, LabelAnchor, StructureLocation, ViewerLayer, ViewerOptions, ViewerState } from "../../../lib/explorer/types";
import type { HeartWall } from "../../../lib/explorer/lvWalls";
import { BEAT } from "../../../lib/explorer/engine/realism/beat";
import DRAWING from "../../../content/anatomy/heart-anatomy-v3.drawing.json";
import { BY_ID, MANIFEST, STRUCTURES, mainName, shortName } from "./content";
import { neighboursOf } from "./facts";
import { PHASES } from "./modes";

export interface CanonicalViewportProps {
  selectedId: string | null;
  inspectedId: string | null;
  cut: CutPlane | null;
  layers: Record<ViewerLayer, boolean>;
  reducedMotion: boolean;
  onSelect(id: string | null): void;
  onInspect(id: string): void;
  onState?(state: ViewerState): void;
  /** Move the camera to a structure, or (id null) back to the current view's standard position; a new `n` repeats it. */
  flight?: { id: string | null; n: number } | null;
  /** Walls of the left ventricle to light, and the one to turn to; a new object repeats the turn. */
  walls?: { lit: readonly HeartWall[]; face: HeartWall | null } | null;
  /** Beats a minute: the heart starts beating at this speed. When it is taken away, the heart rests. */
  bpm?: number | null;
  /** Whether the selected structure can be seen, reported once its anchor has settled with the view at rest. */
  onVisibility?(id: string, state: AnchorState): void;
  /** Filled with the running viewer, so the tool buttons outside this component can turn, zoom and reset it. */
  controlsRef?: RefObject<HeartViewer | null>;
  /** Shows only these structures; the rest of the heart is a faint shell around them. */
  group?: readonly string[] | null;
  /** Names pinned on the heart while it is at rest, whether or not one is selected. */
  pins?: readonly { id: string; label: string }[] | null;
  /** False when the page has its own heartbeat controls. */
  cycleBar?: boolean;
  cutInset?: ViewerOptions["cutInset"];
  onBeat?(beat: BeatState): void;
  /** Every frame while the heart beats (0 to 1): change the page directly here, not through React state. */
  onPulse?(phase: number): void;
}

function CycleBar({ viewer, beat, flow }: { viewer: RefObject<HeartViewer | null>; beat: BeatState; flow: boolean }) {
  const Icon = beat.playing ? Pause : Play;
  return (
    <div className="ux-cycle" role="group" aria-label="Cardiac cycle">
      <button type="button" className="ux-play" title={beat.playing ? "Pause" : "Play"}
        aria-label={beat.playing ? "Pause heartbeat" : "Play heartbeat"}
        onClick={() => viewer.current?.setBeat?.({ playing: !beat.playing })}>
        <Icon size={15} fill="currentColor" aria-hidden="true" />
      </button>
      <span className="ux-phase">{beat.phase ? PHASES[beat.phase] : "At rest"}</span>
      <div className="ux-speeds" role="group" aria-label="Playback speed">
        {[0.25, 0.5, 1].map(speed => (
          <button type="button" key={speed} aria-pressed={beat.speed === speed}
            onClick={() => viewer.current?.setBeat?.({ speed })}>{speed}×</button>
        ))}
      </div>
      <button type="button" className="ux-flow" aria-label="Blood flow" title="Blood flow" aria-pressed={flow}
        onClick={() => viewer.current?.setFlow?.("chambers", !flow)}>
        <Droplet size={15} fill={flow ? "currentColor" : "none"} aria-hidden="true" />
        <span>Blood flow</span>
      </button>
    </div>
  );
}

interface PlacedLabel {
  id: string;
  text: string;
  ax: number;
  ay: number;
  x: number;
  y: number;
  side: "left" | "right";
}

/**
 * Explorer models are cached for a year as immutable (next.config.ts), but this one keeps its file name when it is
 * rebuilt. Its content hash in the address makes a browser fetch the rebuilt model instead of reusing an older copy
 * that lacks the structures listed today.
 */
export const MODEL_URL = `${MANIFEST.asset.url}?v=${MANIFEST.asset.sha256.slice(0, 10)}`;

const LABEL_H = 34;
const LABEL_GAP = 12;
const EDGE = 12;
/** Labels keep clear of the controls along the top and bottom of the viewport (which ends above them while opened). */
const clearTop = (width: number) => (width > 660 ? 72 : 108); // two rows of controls on a narrow one
const clearBottom = (cut: CutPlane | null) => (cut ? EDGE : 80);
/** A neighbour needs this much of the viewport (fraction of its pixels, capped) to earn a label. */
const minPixelsFor = (width: number, height: number) => Math.min(900, width * height * 0.002);
/** A pill is about 7.6 px a character plus padding, and never wider than half the viewport. */
const pillWidth = (text: string, width: number) => Math.min(text.length * 7.6 + 30, width / 2 - EDGE);

/**
 * The selected structure and its neighbours, named in two columns beside the heart. A column's labels share one inner
 * edge and keep the order of the points they name, so a leader runs only over the heart and never meets another label.
 */
function layout(found: StructureLocation[], selectedId: string | null, names: ReadonlyMap<string, string>, width: number, height: number, bottom: number): PlacedLabel[] {
  const min = minPixelsFor(width, height);
  const shown = found.filter((f) => f.id === selectedId || (f.pixels >= min && f.y > clearTop(width) - 4)).sort((a, b) => a.x - b.x);
  const onLeft = new Set(shown.slice(0, Math.ceil(shown.length / 2)).map((f) => f.id));
  const placed = shown.map((f): PlacedLabel => ({ id: f.id, text: names.get(f.id) ?? mainName(BY_ID.get(f.id)!), ax: f.x, ay: f.y, x: 0, y: f.y, side: onLeft.has(f.id) ? "left" : "right" }));
  for (const side of ["left", "right"] as const) {
    const column = placed.filter((p) => p.side === side).sort((a, b) => a.ay - b.ay);
    if (!column.length) continue;
    const widest = Math.max(...column.map((p) => pillWidth(p.text, width)));
    const reach = Math.min(height * 0.28, width / 2 - widest - EDGE);
    for (const p of column) {
      p.x = side === "left" ? width / 2 - reach : width / 2 + reach;
      // On a narrow window the pill can lie over its own point: lift it clear.
      const w = pillWidth(p.text, width);
      if (side === "left" ? p.ax < p.x + 12 && p.ax > p.x - w - 12 : p.ax > p.x - 12 && p.ax < p.x + w + 12) p.y -= LABEL_H + 8;
    }
    column[0].y = Math.max(clearTop(width) + LABEL_H / 2, column[0].y);
    for (let i = 1; i < column.length; i++) column[i].y = Math.max(column[i].y, column[i - 1].y + LABEL_H + LABEL_GAP);
    // Pushed past the bottom: shift the column back up, from its last label.
    for (let i = column.length - 1, limit = height - bottom - LABEL_H / 2; i >= 0; i--, limit -= LABEL_H + LABEL_GAP) column[i].y = Math.min(column[i].y, limit);
  }
  return placed;
}

export default function CanonicalViewport({ selectedId, inspectedId, cut, layers, reducedMotion, onSelect, onInspect, onState, flight, walls, bpm, onVisibility, controlsRef, group = null, pins = null, cycleBar = true, cutInset, onBeat, onPulse }: CanonicalViewportProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HeartViewer | null>(null);
  const hoverRef = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<ViewerState>("loading");
  // Cuts and flights asked for while the model was loading (a link to a part) are carried out once it is there.
  const loaded = state === "ready";
  const [progress, setProgress] = useState(0);
  const [beat, setBeat] = useState<BeatState>({ playing: false, speed: 1, phase: null, status: "rest" });
  const [flow, setFlow] = useState(false);
  const [moving, setMoving] = useState(true);
  const [labels, setLabels] = useState<PlacedLabel[]>([]);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ onSelect, onInspect, onState, onVisibility, onBeat, onPulse, selectedId, inspectedId, cut, layers, reducedMotion, pins, cutInset });
  useEffect(() => {
    latest.current = { onSelect, onInspect, onState, onVisibility, onBeat, onPulse, selectedId, inspectedId, cut, layers, reducedMotion, pins, cutInset };
  });
  const reported = useRef("");

  /** Reports, once the view has settled, whether the selected structure can be seen. */
  const report = useCallback((anchor: LabelAnchor | null) => {
    const id = latest.current.selectedId;
    if (!anchor || !id) reported.current = "";
    else if (anchor.settled && reported.current !== `${id}:${anchor.state}`) {
      reported.current = `${id}:${anchor.state}`;
      latest.current.onVisibility?.(id, anchor.state);
    }
  }, []);

  const relabel = useCallback(() => {
    const viewer = viewerRef.current;
    const stage = stageRef.current;
    const { selectedId, inspectedId, cut, pins } = latest.current;
    const selected = selectedId ? BY_ID.get(selectedId) : undefined;
    if (!viewer?.locate || !stage || !(selected || pins)) return setLabels([]);
    const around = inspectedId ? [] : pins ? pins.map((p) => p.id) : neighboursOf(selected!);
    const found = viewer.locate([...new Set([...(selected ? [selected.id] : []), ...around])]);
    setLabels(layout(found, selectedId, new Map(pins?.map((p) => [p.id, p.label])), stage.clientWidth, stage.clientHeight, clearBottom(cut)));
  }, []);

  /** One label for the part under the pointer, moved without a React render. */
  const placeHover = useCallback((id: string | null, x: number, y: number) => {
    const tag = hoverRef.current;
    const stage = stageRef.current;
    const s = id ? BY_ID.get(id) : undefined;
    if (!tag || !stage) return;
    tag.hidden = !s || id === latest.current.selectedId;
    if (!s || tag.hidden) return;
    tag.textContent = shortName(s);
    const left = Math.max(EDGE, Math.min(x - tag.offsetWidth / 2, stage.clientWidth - tag.offsetWidth - EDGE));
    const top = y - LABEL_H - 14 < EDGE ? y + 22 : y - LABEL_H - 14;
    tag.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const viewer = createHeartViewer(stage, {
      modelUrl: MODEL_URL,
      variant: "realism",
      animated: true,
      stage: "light",
      frame: MANIFEST.frame,
      drawing: DRAWING,
      structures: STRUCTURES,
      reducedMotion: latest.current.reducedMotion,
      cutInset: latest.current.cutInset,
      callbacks: {
        onState(next) {
          setState(next);
          latest.current.onState?.(next);
        },
        onProgress(fraction) {
          setProgress(fraction ?? 0.3);
        },
        onSelect(id) {
          latest.current.onSelect(id);
        },
        onAnchor: report,
        onBeat(next) {
          setBeat(next);
          latest.current.onBeat?.(next);
        },
        onPulse: (phase) => latest.current.onPulse?.(phase),
        onFlow: setFlow,
        onHover: placeHover,
        onInspect(id) {
          latest.current.onInspect(id);
        },
        onView(isMoving) {
          setMoving(isMoving);
        },
      },
    });
    viewerRef.current = viewer;
    if (controlsRef) controlsRef.current = viewer;
    if (new URLSearchParams(window.location.search).has("review")) (window as unknown as { __hxReview?: HeartViewer }).__hxReview = viewer;
    const now = latest.current;
    for (const [layer, shown] of Object.entries(now.layers)) viewer.setLayer?.(layer as ViewerLayer, shown);
    viewer.select(now.selectedId);
    viewer.inspect(now.inspectedId);
    viewer.setCut?.(now.inspectedId ? null : now.cut);
    return () => {
      delete (window as unknown as { __hxReview?: HeartViewer }).__hxReview;
      viewer.dispose();
      viewerRef.current = null;
      if (controlsRef) controlsRef.current = null;
    };
  }, [attempt, report, placeHover, controlsRef]);

  useEffect(() => {
    viewerRef.current?.inspect(inspectedId);
  }, [inspectedId]);
  // The viewer drops a selection whose layer is hidden: show layers before selecting on them, and hide them after.
  useEffect(() => {
    const viewer = viewerRef.current;
    const entries = Object.entries(layers) as [ViewerLayer, boolean][];
    for (const [layer, shown] of entries) if (shown) viewer?.setLayer?.(layer, true);
    viewer?.select(selectedId);
    for (const [layer, shown] of entries) if (!shown) viewer?.setLayer?.(layer, false);
  }, [selectedId, layers]);
  // After the layers, so a group's own layer is shown; before the flight, which has the last word on the camera.
  const grouped = useRef(false);
  useEffect(() => {
    if (!group && !grouped.current) return;
    grouped.current = !!group;
    viewerRef.current?.setGroup?.(group ? [...group] : null, "front");
  }, [group]);
  useEffect(() => {
    viewerRef.current?.setCut?.(inspectedId ? null : cut);
  }, [cut, inspectedId, loaded]);
  useEffect(() => {
    viewerRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);
  useEffect(() => {
    if (!flight) return;
    if (flight.id) viewerRef.current?.focus?.(flight.id);
    else viewerRef.current?.resetView();
  }, [flight, loaded]);

  useEffect(() => {
    if (state === "ready" && walls !== undefined) viewerRef.current?.setWalls?.(walls?.lit ?? [], walls?.face);
  }, [walls, state]);

  // A given heart rate starts the heartbeat at that speed; without one it rests again. Pages that give none are left alone.
  const paced = useRef(false);
  useEffect(() => {
    if (state !== "ready" || (!bpm && !paced.current)) return;
    paced.current = !!bpm;
    viewerRef.current?.setBeat?.(bpm ? { speed: bpm / BEAT.bpm, playing: !latest.current.reducedMotion } : { speed: 1, rest: true });
  }, [bpm, state]);

  // Labels are measured when the view comes to rest, and again when what is shown changes. Measuring reads pixels back,
  // so it waits a frame: most changes start a movement, which cancels it here and is measured once it is over.
  useEffect(() => {
    if (state !== "ready" || moving) return;
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(relabel)));
    return () => cancelAnimationFrame(frame);
  }, [state, moving, relabel, cut, layers, inspectedId, selectedId, pins]);

  const showLabels = state === "ready" && !moving && !!(selectedId || pins);

  return (
    <div className="ux-viewport" data-viewer-state={state} data-moving={moving}>
      <div ref={stageRef} className="ux-stage" />
      <svg className="ux-leaders" aria-hidden="true">
        {showLabels &&
          labels.map((l) => (
            <g key={l.id} className={l.id === selectedId ? "is-selected" : undefined}>
              <line x1={l.ax} y1={l.ay} x2={l.x} y2={l.y} />
              <circle cx={l.ax} cy={l.ay} r={l.id === selectedId ? 6 : 4.5} />
            </g>
          ))}
      </svg>
      {showLabels &&
        labels.map((l) => (
          <button
            key={l.id}
            type="button"
            className={l.id === selectedId ? "ux-tag is-selected" : "ux-tag"}
            data-side={l.side}
            data-structure-id={l.id}
            style={{ transform: `translate(${Math.round(l.x)}px, ${Math.round(l.y - LABEL_H / 2)}px) translateX(${l.side === "left" ? "-100%" : "0"})` }}
            onClick={() => onSelect(l.id)}
          >
            {l.text}
          </button>
        ))}
      <span ref={hoverRef} className="ux-tag ux-tag--hover" aria-hidden="true" hidden />

      {cycleBar && state === "ready" && <CycleBar viewer={viewerRef} beat={beat} flow={flow} />}
      {state === "loading" && (
        <div className="ux-overlay" role="status">
          <p>Loading the heart{progress > 0 ? ` · ${Math.round(progress * 100)}%` : "…"}</p>
          <div className="ux-progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${progress || 0.2})` }} />
          </div>
        </div>
      )}
      {state === "error" && (
        <div className="ux-overlay" role="alert">
          <p>The 3D heart could not be shown. The structure list still works.</p>
          <button type="button" className="ux-ctl" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {state === "unsupported" && (
        <div className="ux-overlay" role="status">
          <p>This browser cannot show the 3D heart (WebGL 2 is off or unavailable). The structure list still works.</p>
        </div>
      )}
    </div>
  );
}
