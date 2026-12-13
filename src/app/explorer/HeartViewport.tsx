"use client";

import { ArrowLeft, ChevronDown, Ellipsis, Pause, Play, RotateCcw, Square, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createHeartViewer } from "../../lib/explorer/engine/HeartViewerEngine";
import { LV_SECTION, describeSectionPosition, describeSectionShape } from "../../lib/explorer/lvSection";
import { BEAT, BEAT_PHASE_LABELS } from "../../lib/explorer/engine/realism/beat";

type FlowGroup = "chambers" | "coronary";
const FLOW_GROUPS: FlowGroup[] = ["chambers", "coronary"];
const FLOW_LABELS: Record<FlowGroup, string> = { chambers: "Chambers", coronary: "Coronary" };
const FLOW_TITLES: Record<FlowGroup, string> = {
  chambers: "Blood through the chambers and great vessels",
  coronary: "Blood through the coronary arteries and cardiac veins",
};
type Layer = ViewerLayer;
const LAYERS: Layer[] = ["fat", "coronary", "conduction", "pericardium"];
const LAYER_LABELS: Record<Layer, string> = {
  fat: "Epicardial fat",
  coronary: "Coronary vessels",
  conduction: "Conduction (schematic)",
  pericardium: "Pericardium",
};
/** The structure categories each layer holds; a layer is offered only when the model has some of them. */
const LAYER_HOLDS: Record<Layer, string[]> = {
  fat: ["fat"],
  coronary: ["coronary-artery", "cardiac-vein"],
  conduction: ["conduction"],
  pericardium: ["pericardium"],
};
import type {
  AnatomyStructure,
  BeatState,
  CutPlane,
  HeartViewer,
  HeartViewerFactory,
  LabelAnchor,
  ModelFrame,
  SectionShape,
  ViewerLayer,
  ViewerState,
} from "../../lib/explorer/types";

export interface HeartViewportProps {
  modelUrl: string;
  /** Which model is shown (the realism heart gets tissue materials, layers and animation). */
  variant?: "hra" | "realism";
  /** False for a static realism-style model (anatomy v3): no beat or flow controls. Default true. */
  animated?: boolean;
  /** The model's own long axis and cut planes (anatomy v3). */
  frame?: ModelFrame;
  /** Provenance chip text; defaults to the donor-geometry wording. */
  provenance?: string;
  structures: AnatomyStructure[];
  selectedId: string | null;
  onSelect(id: string | null): void;
  onStateChange?(state: ViewerState): void;
  reducedMotion: boolean;
  /** The structure inspected in place (Inspect mode), or null. */
  inspectedId?: string | null;
  /** The user asked to inspect a structure from the 3D view (Enter or double-click). */
  onInspect?(id: string): void;
  /** Leave the inspection (the breadcrumb's "Heart"). */
  onExitInspect?(): void;
  /** The inspected structure's group name for the breadcrumb, for example "Chambers". */
  inspectedGroupLabel?: string;
  /** The section plane in millimetres from the apex while a section is shown, otherwise null. */
  sectionMm?: number | null;
  /** The user moved the section plane (slider). */
  onSectionMove?(mm: number): void;
  /** Put the section plane back at its default position. */
  onSectionReset?(): void;
  /** Remove the section and keep inspecting (the breadcrumb's structure name). */
  onExitSection?(): void;
  /** Replaces the three.js engine; used by tests. */
  createViewer?: HeartViewerFactory;
}

/** Provenance of everything the 3D view shows: the donor's own geometry, nothing generated or borrowed. */
export const PROVENANCE_DONOR = "Donor geometry · HRA/VHM";

const LABEL_GAP = 64;
const EDGE = 12;

/** The 3D view: mounts the engine, owns the selection label and the camera buttons. */
/** The view's own panels and captions, as rectangles relative to the stage (labels are kept clear of them). */
function overlayRects(stage: HTMLElement): { left: number; top: number; right: number; bottom: number }[] {
  const root = stage.parentElement;
  if (!root) return [];
  const origin = stage.getBoundingClientRect();
  return [...root.querySelectorAll<HTMLElement>(".hx-toolbar, .hx-drawer, .hx-section, .hx-controls, .hx-status, .hx-provenance, .hx-crumbs, .hx-hint")]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top }));
}

export default function HeartViewport({
  modelUrl,
  variant = "hra",
  animated = true,
  frame,
  provenance = PROVENANCE_DONOR,
  structures,
  selectedId,
  onSelect,
  onStateChange,
  reducedMotion,
  inspectedId = null,
  onInspect,
  onExitInspect,
  inspectedGroupLabel,
  sectionMm = null,
  onSectionMove,
  onSectionReset,
  onExitSection,
  createViewer = createHeartViewer,
}: HeartViewportProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const viewerRef = useRef<HeartViewer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ViewerState>("loading");
  const [detail, setDetail] = useState<string>();
  const [progress, setProgress] = useState<number | null>(0);
  /** The cut as measured by the engine when the plane last came to rest. */
  const [shape, setShape] = useState<SectionShape | null>(null);
  /** The realism heart's beat, as last reported by the engine (null for the HRA heart). */
  const [beat, setBeat] = useState<BeatState | null>(null);
  /** Which groups of blood-flow particles the realism heart shows. */
  const [flow, setFlow] = useState<Record<FlowGroup, boolean>>({ chambers: false, coronary: false });
  /** The realism heart's optional layers (shown by default). */
  // The pericardium and the schematic conduction system (anatomy v3) start hidden so the heart itself is seen first.
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ fat: true, coronary: true, conduction: false, pericardium: false });
  const offeredLayers = LAYERS.filter((layer) => structures.some((s) => LAYER_HOLDS[layer].includes(s.category)));
  /** The realism heart's whole-heart cut (whole-heart view only; it comes back after an inspection). */
  const [cutPlane, setCutPlane] = useState<CutPlane | null>(null);
  const fourChamber = cutPlane !== null;
  const cutShown = fourChamber && !inspectedId;
  const toggleCut = (plane: CutPlane) => setCutPlane((now) => (now === plane ? null : plane));
  /** The toolbar's overflow drawer (layers, cut), and whether the section panel shows its full description. */
  const [moreOpen, setMoreOpen] = useState(false);
  const [sectionDetails, setSectionDetails] = useState(false);

  // Latest values for the engine callbacks, which are created once per engine instance.
  const latest = useRef({ onSelect, onStateChange, onInspect, reducedMotion, selectedId, inspectedId, sectionMm, flow, layers });
  useEffect(() => {
    latest.current = { onSelect, onStateChange, onInspect, reducedMotion, selectedId, inspectedId, sectionMm, flow, layers };
  });

  const placeLabel = useCallback((anchor: LabelAnchor | null) => {
    const stage = stageRef.current;
    const label = labelRef.current;
    const line = lineRef.current;
    const dot = dotRef.current;
    if (!stage || !label || !line || !dot) return;
    if (!anchor) {
      label.hidden = true;
      line.style.display = dot.style.display = "none";
      return;
    }
    label.hidden = false;
    // No marker or leader line unless there is something to point at: an unavailable anchor is outside the view, and an
    // unclear one is a sliver thinner than the marker, which would look as if it marked whatever surrounds it. (An
    // occluded anchor keeps its dashed line to where the structure is hidden.)
    const pointable = anchor.state === "visible" || anchor.state === "occluded";
    line.style.display = dot.style.display = pointable ? "" : "none";
    label.classList.toggle("is-occluded", anchor.state === "occluded");
    label.classList.toggle("is-unclear", anchor.state === "unclear");
    label.classList.toggle("is-unavailable", anchor.state === "unavailable");
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    let dx = anchor.x - anchor.centreX;
    let dy = anchor.y - anchor.centreY;
    const length = Math.hypot(dx, dy);
    if (length < 8) {
      dx = 0.92;
      dy = -0.4;
    } else {
      dx /= length;
      dy /= length;
    }
    const boxW = label.offsetWidth;
    const boxH = label.offsetHeight;
    const endX = anchor.x + dx * LABEL_GAP;
    const endY = anchor.y + dy * LABEL_GAP;
    const clampX = (x: number) => Math.min(Math.max(x, EDGE), width - boxW - EDGE);
    const clampY = (y: number) => Math.min(Math.max(y, EDGE), height - boxH - EDGE);
    let left = clampX(dx >= 0 ? endX : endX - boxW);
    let top = clampY(endY - boxH / 2);
    let lineX = dx >= 0 ? left : left + boxW;
    let lineY = Math.min(Math.max(endY, top + 6), top + boxH - 6);
    const covers = (l: number, t: number) =>
      anchor.x > l - 8 && anchor.x < l + boxW + 8 && anchor.y > t - 8 && anchor.y < t + boxH + 8;
    if (covers(left, top)) {
      // Not enough room beside the anchor (narrow screens): put the label above or below it instead.
      const below = clampY(anchor.y + LABEL_GAP * 0.6);
      const above = clampY(anchor.y - LABEL_GAP * 0.6 - boxH);
      left = clampX(anchor.x - boxW / 2);
      top = dy >= 0 && !covers(left, below) ? below : covers(left, above) ? below : above;
      lineX = Math.min(Math.max(anchor.x, left + 6), left + boxW - 6);
      lineY = top > anchor.y ? top : top + boxH;
    }
    // Never under the view's own panels (toolbar, drawer, section panel, buttons, captions): try the other sides of
    // the anchor, then just above the panel it would sit under.
    const obstacles = overlayRects(stage);
    const blocked = (l: number, t: number) =>
      obstacles.some((r) => l < r.right + 6 && l + boxW > r.left - 6 && t < r.bottom + 6 && t + boxH > r.top - 6);
    if (blocked(left, top)) {
      const candidates: [number, number][] = [
        [anchor.x + LABEL_GAP, anchor.y - boxH / 2],
        [anchor.x - LABEL_GAP - boxW, anchor.y - boxH / 2],
        [anchor.x - boxW / 2, anchor.y - LABEL_GAP * 0.6 - boxH],
        [anchor.x - boxW / 2, anchor.y + LABEL_GAP * 0.6],
        ...obstacles.map((r): [number, number] => [left, r.top - boxH - 8]),
      ];
      const free = candidates.map(([l, t]) => [clampX(l), clampY(t)]).find(([l, t]) => !blocked(l, t) && !covers(l, t));
      if (free) {
        [left, top] = free;
        lineX = Math.min(Math.max(anchor.x, left), left + boxW);
        lineY = Math.min(Math.max(anchor.y, top), top + boxH);
      }
    }
    label.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    line.setAttribute("x1", anchor.x.toFixed(1));
    line.setAttribute("y1", anchor.y.toFixed(1));
    line.setAttribute("x2", lineX.toFixed(1));
    line.setAttribute("y2", lineY.toFixed(1));
    dot.setAttribute("cx", anchor.x.toFixed(1));
    dot.setAttribute("cy", anchor.y.toFixed(1));
    // Full precision for tools that need to hit the anchor exactly; the drawing above is rounded for display only.
    label.dataset.anchorX = String(anchor.x);
    label.dataset.anchorY = String(anchor.y);
    label.dataset.anchorState = anchor.state;
    label.dataset.anchorMargin = String(anchor.marginPx);
    label.dataset.anchorSettled = String(anchor.settled);
    // At rest only: where a click selects this structure from an empty selection (it is not lifted then).
    if (anchor.home) {
      label.dataset.homeX = String(anchor.home.x);
      label.dataset.homeY = String(anchor.home.y);
      label.dataset.homeMargin = String(anchor.home.marginPx);
    } else {
      delete label.dataset.homeX;
      delete label.dataset.homeY;
      delete label.dataset.homeMargin;
    }
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    setState("loading");
    setProgress(0);
    const viewer = createViewer(stage, {
      modelUrl,
      variant,
      animated,
      frame,
      structures,
      reducedMotion: latest.current.reducedMotion,
      callbacks: {
        onState(next, message) {
          setState(next);
          setDetail(message);
          latest.current.onStateChange?.(next);
        },
        onProgress(fraction) {
          setProgress(fraction === null ? null : Math.round(fraction * 100) / 100);
        },
        onSelect(id) {
          latest.current.onSelect(id);
        },
        onAnchor: placeLabel,
        onInspect(id) {
          latest.current.onInspect?.(id);
        },
        onSection: setShape,
        onBeat: setBeat,
      },
    });
    viewerRef.current = viewer;
    // Review tooling (tools/heart-realism/review): ?review exposes the viewer so fixed camera presets can be applied.
    const review = new URLSearchParams(window.location.search).has("review");
    if (review) (window as unknown as { __hxReview?: HeartViewer }).__hxReview = viewer;
    viewer.select(latest.current.selectedId);
    viewer.inspect(latest.current.inspectedId);
    viewer.section(latest.current.sectionMm);
    for (const group of FLOW_GROUPS) viewer.setFlow?.(group, latest.current.flow[group]);
    for (const layer of LAYERS) viewer.setLayer?.(layer, latest.current.layers[layer]);
    return () => {
      if (review) delete (window as unknown as { __hxReview?: HeartViewer }).__hxReview;
      viewer.dispose();
      viewerRef.current = null;
    };
  }, [attempt, createViewer, modelUrl, variant, animated, frame, structures, placeLabel]);

  // Inspection before selection: leaving an inspection for another structure must end the inspection first, so the
  // newly selected structure is never shown as a ghost for a frame.
  useEffect(() => {
    viewerRef.current?.inspect(inspectedId);
  }, [inspectedId]);

  // After the inspection (a section belongs to it).
  useEffect(() => {
    viewerRef.current?.section(sectionMm);
  }, [sectionMm]);

  useEffect(() => {
    viewerRef.current?.select(selectedId);
  }, [selectedId]);

  useEffect(() => {
    viewerRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    for (const group of FLOW_GROUPS) viewerRef.current?.setFlow?.(group, flow[group]);
  }, [flow]);

  useEffect(() => {
    for (const layer of LAYERS) viewerRef.current?.setLayer?.(layer, layers[layer]);
  }, [layers]);

  useEffect(() => {
    viewerRef.current?.setCut?.(cutShown ? cutPlane : null);
  }, [cutShown, cutPlane]);

  const selected = structures.find((s) => s.id === selectedId);
  const inspected = structures.find((s) => s.id === inspectedId);
  const ready = state === "ready";
  const sectioning = inspected !== undefined && sectionMm !== null;
  // The measured shape only describes the plane where it now rests.
  const currentShape = sectioning && shape && Math.abs(shape.mm - sectionMm) < 0.01 ? shape : null;
  const mode = sectioning ? "sectioning" : inspected ? "inspecting" : "overview";

  return (
    <div className="hx-viewport" data-viewer-state={state} data-mode={mode}>
      <div ref={stageRef} className="hx-stage">
        <svg className="hx-leader" aria-hidden="true">
          <line ref={lineRef} style={{ display: "none" }} />
          <circle ref={dotRef} r="3.5" style={{ display: "none" }} />
        </svg>
        <div ref={labelRef} className="hx-label" hidden aria-hidden="true" data-testid="hx-label">
          <span className="hx-label-name">{selected?.name}</span>
          <span className="hx-label-hint hx-label-hint--occluded">Hidden behind other structures from this angle</span>
          <span className="hx-label-hint hx-label-hint--unclear">
            Not clearly visible from this angle. Rotate the heart to locate it.
          </span>
          <span className="hx-label-hint hx-label-hint--unavailable">Outside the current view</span>
        </div>
      </div>

      {ready && (
        <>
          {inspected ? (
            <nav className="hx-crumbs" aria-label="Inspect location">
              <ol>
                <li>
                  <button type="button" onClick={onExitInspect} title="Back to the whole heart (Escape)">
                    <ArrowLeft aria-hidden="true" size={14} strokeWidth={2} />
                    Heart
                  </button>
                </li>
                {inspectedGroupLabel && <li>{inspectedGroupLabel}</li>}
                {sectioning ? (
                  <>
                    <li>
                      <button type="button" className="hx-crumb-link" onClick={onExitSection} title="Remove the section (Escape)">
                        {inspected.name}
                      </button>
                    </li>
                    <li aria-current="page">Section</li>
                  </>
                ) : (
                  <li aria-current="page">{inspected.name}</li>
                )}
              </ol>
            </nav>
          ) : (
            <p className="hx-hint" aria-hidden="true">
              <span className="hx-hint-pointer">Drag to rotate · Scroll to zoom · Right-drag to pan</span>
              <span className="hx-hint-touch">Drag to rotate · Pinch to zoom · Two fingers to pan</span>
            </p>
          )}
          <p className="hx-provenance" data-testid="hx-provenance">
            {provenance}
          </p>
          {sectioning && (
            <div className="hx-section" role="group" aria-labelledby="hx-section-title" data-testid="hx-section" data-open={sectionDetails}>
              <div className="hx-section-head">
                <button
                  type="button"
                  className="hx-section-toggle"
                  aria-expanded={sectionDetails}
                  aria-controls="hx-section-more"
                  onClick={() => setSectionDetails((open) => !open)}
                  title={sectionDetails ? "Hide the description" : "Show the description"}
                >
                  <span id="hx-section-title">Section plane</span>
                  <ChevronDown aria-hidden="true" size={14} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={onSectionReset}
                  disabled={sectionMm === LV_SECTION.defaultMm}
                  title="Back to the middle of the long axis"
                >
                  Reset section
                </button>
              </div>
              <div className="hx-section-track">
                <span aria-hidden="true">Apex</span>
                <input
                  type="range"
                  min={LV_SECTION.minMm}
                  max={LV_SECTION.maxMm}
                  step={LV_SECTION.stepMm}
                  value={sectionMm}
                  aria-label="Section position along the long axis"
                  aria-valuetext={describeSectionPosition(sectionMm)}
                  onChange={(event) => onSectionMove?.(Number(event.currentTarget.value))}
                />
                <span aria-hidden="true">Base</span>
              </div>
              <p className="hx-section-readout" data-testid="hx-section-readout">
                <span>{describeSectionPosition(sectionMm)}</span>
                <span className="hx-section-shape" hidden={!sectionDetails}>
                  {currentShape ? describeSectionShape(currentShape) : "\u00a0"}
                </span>
              </p>
              <p className="hx-section-source" id="hx-section-more" hidden={!sectionDetails}>
                {variant === "realism"
                  ? "Whole heart cut; cut faces coloured by tissue: muscle, fat, arteries (pink), veins (violet), valves and chordae (ivory). Interior anatomy is constructed."
                  : "Cut face computed from the donor surface; one flat colour, no tissue layers."}
              </p>
            </div>
          )}
          {variant === "realism" && beat && !sectioning && (
            <p className="hx-status hx-beat-phase" aria-live="off" data-testid="hx-status">
              <span>
                {beat.phase ? BEAT_PHASE_LABELS[beat.phase] : beat.status === "rest" ? "Resting pose" : "Paused"} · {BEAT.bpm} bpm ·
                simplified educational animation
                {!inspectedId && (flow.chambers || flow.coronary) && ", not a haemodynamic simulation"}
              </span>
              {!inspectedId && (flow.chambers || flow.coronary) && (
                <span className="hx-flow-key">
                  <span className="hx-flow-dot hx-flow-dot--red" aria-hidden="true" />
                  oxygenated <span className="hx-flow-dot hx-flow-dot--blue" aria-hidden="true" />
                  deoxygenated
                </span>
              )}
            </p>
          )}
          {variant === "realism" && beat && !sectioning && (
            <div className="hx-toolbar" role="toolbar" aria-label="Heartbeat and blood flow" data-testid="hx-beat" data-beat={beat.status}>
              <button
                type="button"
                className="hx-beat-play"
                onClick={() => viewerRef.current?.setBeat?.({ playing: !beat.playing })}
                aria-pressed={beat.playing}
                title={beat.playing ? "Pause the heartbeat" : "Play the heartbeat"}
              >
                {beat.playing ? <Pause aria-hidden="true" size={15} strokeWidth={2} /> : <Play aria-hidden="true" size={15} strokeWidth={2} />}
                <span>{beat.playing ? "Pause" : "Play"}</span>
              </button>
              <div className="hx-beat-speeds" role="radiogroup" aria-label="Speed">
                {BEAT.speeds.map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    role="radio"
                    aria-checked={beat.speed === speed}
                    onClick={() => viewerRef.current?.setBeat?.({ speed })}
                  >
                    {speed}×
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="hx-beat-rest"
                onClick={() => viewerRef.current?.setBeat?.({ rest: true })}
                disabled={beat.status === "rest"}
                title="Stop at the resting pose"
              >
                <Square aria-hidden="true" size={12} strokeWidth={2.25} />
                <span>Rest</span>
              </button>
              {!inspectedId && (
                <div className="hx-flow" role="group" aria-label="Blood flow">
                  <span className="hx-flow-title">Flow</span>
                  {FLOW_GROUPS.map((group) => (
                    <button
                      key={group}
                      type="button"
                      aria-pressed={flow[group]}
                      data-testid={`hx-flow-${group}`}
                      title={FLOW_TITLES[group]}
                      onClick={() => setFlow((now) => ({ ...now, [group]: !now[group] }))}
                    >
                      {FLOW_LABELS[group]}
                    </button>
                  ))}
                </div>
              )}
              {!inspectedId && (
                <button
                  type="button"
                  className="hx-tool-more"
                  aria-expanded={moreOpen}
                  aria-controls="hx-drawer"
                  data-testid="hx-more"
                  onClick={() => setMoreOpen((open) => !open)}
                  title="Layers and cuts"
                >
                  <Ellipsis aria-hidden="true" size={16} strokeWidth={2} />
                  <span>More</span>
                </button>
              )}
              {!inspectedId && moreOpen && (
                <div className="hx-drawer" id="hx-drawer" role="group" aria-label="Layers and cuts">
                  <div className="hx-flow" role="group" aria-label="Layers">
                    <span className="hx-flow-title">Layers</span>
                    {offeredLayers.map((layer) => (
                      <button
                        key={layer}
                        type="button"
                        aria-pressed={layers[layer]}
                        data-testid={`hx-layer-${layer}`}
                      title={layer === "conduction" ? "Conduction system: schematic placement from references" : undefined}
                        onClick={() => setLayers((now) => ({ ...now, [layer]: !now[layer] }))}
                      >
                        {LAYER_LABELS[layer]}
                      </button>
                    ))}
                  </div>
                  <div className="hx-flow" role="group" aria-label="Cut">
                    <span className="hx-flow-title">Cut</span>
                    <button
                      type="button"
                      aria-pressed={cutPlane === "four-chamber"}
                      data-testid="hx-cut-four-chamber"
                      onClick={() => toggleCut("four-chamber")}
                      title="Cut the heart along its long axis through all four chambers"
                    >
                      Four-chamber
                    </button>
                  </div>
                  {fourChamber && (
                    <p className="hx-drawer-note">
                      Cut faces by tissue: muscle, fat, arteries (pink), veins (violet), valves and chordae (ivory).
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          {variant === "realism" && !animated && !sectioning && !inspectedId && (
            <div className="hx-toolbar hx-toolbar--static" role="toolbar" aria-label="Layers and cuts" data-testid="hx-static-tools">
              <span className="hx-static-note">Animation is on the v2 model</span>
              {offeredLayers.length > 0 && (
                <div className="hx-flow" role="group" aria-label="Layers">
                  <span className="hx-flow-title">Layers</span>
                  {offeredLayers.map((layer) => (
                    <button
                      key={layer}
                      type="button"
                      aria-pressed={layers[layer]}
                      data-testid={`hx-layer-${layer}`}
                      title={layer === "conduction" ? "Conduction system: schematic placement from references" : undefined}
                      onClick={() => setLayers((now) => ({ ...now, [layer]: !now[layer] }))}
                    >
                      {LAYER_LABELS[layer]}
                    </button>
                  ))}
                </div>
              )}
              <div className="hx-flow" role="group" aria-label="Cut">
                <span className="hx-flow-title">Cut</span>
                <button
                  type="button"
                  aria-pressed={cutPlane === "four-chamber"}
                  data-testid="hx-cut-four-chamber"
                  onClick={() => toggleCut("four-chamber")}
                  title="Cut the heart along its long axis through all four chambers"
                >
                  Four-chamber
                </button>
                {frame?.shortAxis && (
                  <button
                    type="button"
                    aria-pressed={cutPlane === "short-axis"}
                    data-testid="hx-cut-short-axis"
                    onClick={() => toggleCut("short-axis")}
                    title="Cut across both ventricles at the papillary muscles, seen from the base"
                  >
                    Short-axis
                  </button>
                )}
                {frame?.valvePlane && (
                  <button
                    type="button"
                    aria-pressed={cutPlane === "valve-plane"}
                    data-testid="hx-cut-valve-plane"
                    onClick={() => toggleCut("valve-plane")}
                    title="Remove the atria and the arterial roots to show the four valves from above"
                  >
                    Valve plane
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="hx-controls" role="group" aria-label="View controls">
            <button type="button" onClick={() => viewerRef.current?.resetView()} aria-label="Reset view" title="Reset view">
              <RotateCcw aria-hidden="true" size={18} strokeWidth={1.75} />
            </button>
            <button type="button" onClick={() => viewerRef.current?.zoom(1)} aria-label="Zoom in" title="Zoom in">
              <ZoomIn aria-hidden="true" size={18} strokeWidth={1.75} />
            </button>
            <button type="button" onClick={() => viewerRef.current?.zoom(-1)} aria-label="Zoom out" title="Zoom out">
              <ZoomOut aria-hidden="true" size={18} strokeWidth={1.75} />
            </button>
          </div>
        </>
      )}

      {state === "loading" && (
        <div className="hx-overlay" role="status">
          <p>Loading the heart model{progress !== null && progress > 0 ? ` (${Math.round(progress * 100)}%)` : ""}…</p>
          <div className="hx-progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${progress ?? 0.3})` }} />
          </div>
        </div>
      )}
      {state === "error" && (
        <div className="hx-overlay" role="alert">
          <p className="hx-overlay-title">The 3D model could not be shown.</p>
          {detail && <p>{detail}</p>}
          <p>The list of structures still works.</p>
          <button type="button" className="cv-btn cv-btn--secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {state === "unsupported" && (
        <div className="hx-overlay" role="status">
          <p className="hx-overlay-title">This browser cannot show the 3D view.</p>
          <p>It needs WebGL 2, which is turned off or not available here. You can still browse the structures in the list.</p>
        </div>
      )}
    </div>
  );
}
