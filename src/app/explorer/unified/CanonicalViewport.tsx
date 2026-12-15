"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createHeartViewer } from "../../../lib/explorer/engine/HeartViewerEngine";
import type { AnchorState, CutPlane, HeartViewer, LabelAnchor, StructureLocation, ViewerLayer, ViewerState } from "../../../lib/explorer/types";
import { BY_ID, MANIFEST, OVERVIEW_LABELS, STRUCTURES, shortName } from "./content";

export interface CanonicalViewportProps {
  selectedId: string | null;
  inspectedId: string | null;
  cut: CutPlane | null;
  /** Only these structures solid, the rest faded (Internal View); null for everything. */
  group?: string[] | null;
  /** The structures named on the heart (default: the whole-heart labels). */
  names?: { id: string; label: string }[];
  /** Labels stay this far below the top edge (controls lie there in the Internal View). */
  top?: number;
  layers: Record<ViewerLayer, boolean>;
  reducedMotion: boolean;
  onSelect(id: string | null): void;
  onInspect(id: string): void;
  onState?(state: ViewerState): void;
  /** Ask the camera to turn toward a structure (search); a new `n` repeats the request for the same id. */
  focusRequest?: { id: string; n: number } | null;
  /** Whether the selected structure can be seen, reported once its anchor has settled with the view at rest. */
  onVisibility?(id: string, state: AnchorState): void;
  /** Filled with the running viewer, so the tool buttons outside this component can turn, zoom and reset it. */
  controlsRef?: RefObject<HeartViewer | null>;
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
const LABEL_GAP = 10;
/** A structure needs this much of the viewport (fraction of its pixels, capped at 900 px) to earn a label. */
const MIN_PIXEL_SHARE = 0.002;
const MAX_MIN_PIXELS = 900;
const EDGE = 10;
const minPixelsFor = (width: number, height: number) => Math.min(MAX_MIN_PIXELS, width * height * MIN_PIXEL_SHARE);

/** Lays the anatomical labels out in two columns beside the heart, keeping them apart vertically. */
function layout(found: StructureLocation[], names: { id: string; label: string }[], top: number, width: number, height: number): PlacedLabel[] {
  const text = new Map(names.map((l) => [l.id, l.label]));
  const minPixels = minPixelsFor(width, height);
  const shown = found.filter((f) => f.pixels >= minPixels).sort((a, b) => a.x - b.x);
  if (!shown.length) return [];
  // The leftmost half is named on the left and the rest on the right, so no label lies across the heart.
  const onLeft = new Set(shown.slice(0, Math.ceil(shown.length / 2)).map((f) => f.id));
  const minX = shown[0].x;
  const maxX = shown[shown.length - 1].x;
  const reach = Math.min(130, Math.max(50, width * 0.1));
  const placed = shown.map((f): PlacedLabel => {
    const side = onLeft.has(f.id) ? "left" : "right";
    const x = side === "left" ? minX - reach + (f.x - minX) * 0.2 : maxX + reach - (maxX - f.x) * 0.2;
    return { id: f.id, text: text.get(f.id) ?? f.id, ax: f.x, ay: f.y, x, y: f.y, side };
  });
  for (const side of ["left", "right"] as const) {
    const column = placed.filter((p) => p.side === side).sort((a, b) => a.y - b.y);
    for (let i = 1; i < column.length; i++) {
      column[i].y = Math.max(column[i].y, column[i - 1].y + LABEL_H + LABEL_GAP);
    }
    // Pushed past the bottom: shift the column back up.
    const over = column.length ? column[column.length - 1].y + LABEL_H / 2 - (height - 16) : 0;
    if (over > 0) for (const p of column) p.y -= over;
    for (const p of column) p.y = Math.max(LABEL_H / 2 + top, p.y);
  }
  // Keep every label wholly inside the viewport (a pill is ~7.4px a character plus padding).
  for (const p of placed) {
    const w = p.text.length * 7.4 + 34;
    if (p.side === "left") p.x = Math.min(Math.max(p.x, w + EDGE), Math.max(p.ax - 14, w + EDGE));
    else p.x = Math.max(Math.min(p.x, width - w - EDGE), Math.min(p.ax + 14, width - w - EDGE));
  }
  return placed;
}

export default function CanonicalViewport({ selectedId, inspectedId, cut, group = null, names = OVERVIEW_LABELS, top = 12, layers, reducedMotion, onSelect, onInspect, onState, focusRequest, onVisibility, controlsRef }: CanonicalViewportProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HeartViewer | null>(null);
  const selRef = useRef<HTMLButtonElement>(null);
  const selLineRef = useRef<SVGLineElement>(null);
  const selDotRef = useRef<SVGCircleElement>(null);
  const [state, setState] = useState<ViewerState>("loading");
  const [progress, setProgress] = useState(0);
  const [moving, setMoving] = useState(true);
  const [labels, setLabels] = useState<PlacedLabel[]>([]);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ onSelect, onInspect, onState, onVisibility, selectedId, inspectedId, cut, group, names, top, layers, reducedMotion });
  useEffect(() => {
    latest.current = { onSelect, onInspect, onState, onVisibility, selectedId, inspectedId, cut, group, names, top, layers, reducedMotion };
  });
  const reported = useRef("");

  /** The selected structure's own label, moved with the model every frame (no React render per frame). */
  const placeSelected = useCallback((anchor: LabelAnchor | null) => {
    const label = selRef.current;
    const line = selLineRef.current;
    const dot = selDotRef.current;
    const stage = stageRef.current;
    if (!label || !line || !dot || !stage) return;
    const id = latest.current.selectedId;
    if (anchor?.settled && id) {
      const key = `${id}:${anchor.state}`;
      if (reported.current !== key) {
        reported.current = key;
        latest.current.onVisibility?.(id, anchor.state);
      }
    }
    if (!anchor || !id) reported.current = "";
    const onOverview = !latest.current.inspectedId && latest.current.names.some((l) => l.id === id);
    if (!anchor || !id || (onOverview && anchor.state === "visible")) {
      label.hidden = true;
      line.style.display = dot.style.display = "none";
      return;
    }
    // Nothing to point at: the notice above the heart says so and offers a way to it.
    label.hidden = anchor.state === "occluded" || anchor.state === "unavailable";
    const pointable = anchor.state === "visible";
    line.style.display = dot.style.display = pointable ? "" : "none";
    label.dataset.state = anchor.state;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    // Never wider than the viewer: a long name or the hidden-structure note wraps instead of running off the edge.
    label.style.maxWidth = `${Math.max(120, w - 24)}px`;
    const bw = label.offsetWidth;
    const bh = label.offsetHeight;
    const right = anchor.x >= anchor.centreX;
    let left = right ? anchor.x + 70 : anchor.x - 70 - bw;
    if (left + bw > w - 12) left = anchor.x - 70 - bw;
    if (left < 12) left = Math.min(anchor.x + 70, w - bw - 12);
    left = Math.max(12, left);
    const y = Math.min(Math.max(anchor.y - bh / 2, latest.current.top), h - bh - 12);
    label.style.transform = `translate(${Math.round(left)}px, ${Math.round(y)}px)`;
    const ex = left > anchor.x ? left : left + bw;
    line.setAttribute("x1", anchor.x.toFixed(1));
    line.setAttribute("y1", anchor.y.toFixed(1));
    line.setAttribute("x2", ex.toFixed(1));
    line.setAttribute("y2", (y + bh / 2).toFixed(1));
    dot.setAttribute("cx", anchor.x.toFixed(1));
    dot.setAttribute("cy", anchor.y.toFixed(1));
  }, []);

  const relabel = useCallback(() => {
    const viewer = viewerRef.current;
    const stage = stageRef.current;
    if (!viewer?.locate || !stage || latest.current.inspectedId) {
      setLabels([]);
      return;
    }
    const { names, top } = latest.current;
    const found = viewer.locate(names.map((l) => l.id));
    setLabels(layout(found, names, top, stage.clientWidth, stage.clientHeight - (top > 12 ? 40 : 0)));
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const viewer = createHeartViewer(stage, {
      modelUrl: MODEL_URL,
      variant: "realism",
      animated: false,
      stage: "light",
      frame: MANIFEST.frame,
      structures: STRUCTURES,
      reducedMotion: latest.current.reducedMotion,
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
        onAnchor: placeSelected,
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
    viewer.setGroup?.(now.inspectedId ? null : now.group);
    return () => {
      delete (window as unknown as { __hxReview?: HeartViewer }).__hxReview;
      viewer.dispose();
      viewerRef.current = null;
      if (controlsRef) controlsRef.current = null;
    };
  }, [attempt, placeSelected, controlsRef]);

  useEffect(() => {
    viewerRef.current?.inspect(inspectedId);
  }, [inspectedId]);
  useEffect(() => {
    viewerRef.current?.select(selectedId);
  }, [selectedId]);
  useEffect(() => {
    viewerRef.current?.setCut?.(inspectedId ? null : cut);
  }, [cut, inspectedId]);
  useEffect(() => {
    viewerRef.current?.setGroup?.(inspectedId ? null : group);
  }, [group, inspectedId]);
  useEffect(() => {
    for (const [layer, shown] of Object.entries(layers)) viewerRef.current?.setLayer?.(layer as ViewerLayer, shown);
  }, [layers]);
  useEffect(() => {
    viewerRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);
  useEffect(() => {
    if (focusRequest) viewerRef.current?.focus?.(focusRequest.id);
  }, [focusRequest]);

  // Labels are measured when the view comes to rest, and again when what is shown changes.
  useEffect(() => {
    if (state !== "ready" || moving) return;
    const frame = requestAnimationFrame(relabel);
    return () => cancelAnimationFrame(frame);
  }, [state, moving, relabel, cut, group, names, layers, inspectedId, selectedId]);

  const selected = selectedId ? BY_ID.get(selectedId) : undefined;
  const ready = state === "ready";
  const showLabels = ready && !moving && !inspectedId;

  return (
    <div className="ux-viewport" data-viewer-state={state} data-moving={moving}>
      <div ref={stageRef} className="ux-stage" />
      <svg className="ux-leaders" aria-hidden="true">
        {showLabels &&
          labels.map((l) => (
            <g key={l.id} className={l.id === selectedId ? "is-selected" : undefined}>
              <line x1={l.ax} y1={l.ay} x2={l.side === "left" ? l.x + 4 : l.x - 4} y2={l.y} />
              <circle cx={l.ax} cy={l.ay} r={3.5} />
            </g>
          ))}
        <line ref={selLineRef} className="ux-sel-line" style={{ display: "none" }} />
        <circle ref={selDotRef} className="ux-sel-dot" r={4} style={{ display: "none" }} />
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
            onClick={() => onSelect(l.id === selectedId ? null : l.id)}
          >
            {l.text}
          </button>
        ))}
      <button ref={selRef} type="button" className="ux-tag is-selected ux-tag--sel" hidden tabIndex={-1} aria-hidden="true" data-testid="ux-selected-label">
        <span>{selected ? shortName(selected) : ""}</span>
      </button>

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
          <p>The 3D heart could not be shown. The Heart Anatomy list still works.</p>
          <button type="button" className="ux-btn" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {state === "unsupported" && (
        <div className="ux-overlay" role="status">
          <p>This browser cannot show the 3D heart (WebGL 2 is off or unavailable). The Heart Anatomy list still works.</p>
        </div>
      )}
    </div>
  );
}
