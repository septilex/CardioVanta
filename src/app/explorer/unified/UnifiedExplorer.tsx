"use client";

import { ChevronUp, ListTree, Maximize, Minimize, Minus, Plus, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import localFont from "next/font/local";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { INITIAL_EXPLORER_STATE, explorerReducer } from "../../../lib/explorer/explorerState";
import { assistant } from "../../../features/heart-assistant/bus";
import { heartStage } from "../../../lib/heartStage";
import type { AnchorState, ChamberId, CutPlane, HeartViewer, ViewerLayer } from "../../../lib/explorer/types";
import { AnatomyBrowser } from "./AnatomyBrowser";
import type { CanonicalViewportProps } from "./CanonicalViewport";
import { HeartInfo, StructureInfo } from "./InfoPanel";
import { BY_ID, CUTS, INTERIOR, LAYER_OF_CATEGORY, MODES, SECTIONS, SECTION_OF_CATEGORY, isInner, modeOf, shortName, viewOf, type ModeId, type SectionId } from "./content";

// The same headline serif as Assessment Studio.
const headingSerif = localFont({
  src: [{ path: "../../../../public/fonts/SourceSerif4-Bold.woff2", weight: "700", style: "normal" }],
  variable: "--ux-font-heading",
});

const Viewport = dynamic<CanonicalViewportProps>(() => import("./CanonicalViewport"), {
  ssr: false,
  loading: () => (
    <div className="ux-viewport" data-viewer-state="loading">
      <div className="ux-overlay" role="status">
        <p>Loading the 3D viewer…</p>
      </div>
    </div>
  ),
});

const DEFAULT_LAYERS: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };

const noSubscribe = () => () => {};
const fullscreenAvailable = () => !!document.fullscreenEnabled;
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const q = window.matchMedia?.(REDUCED);
  q?.addEventListener("change", listener);
  return () => q?.removeEventListener("change", listener);
}

export function UnifiedExplorer() {
  const [view, dispatch] = useReducer(explorerReducer, INITIAL_EXPLORER_STATE);
  const { selectedId, inspectedId } = view;
  const [openSection, setOpenSection] = useState<SectionId | null>("chambers");
  // What is opened: a chamber (Inside), a flat cut (Cut), or nothing (Outside).
  const [plane, setPlane] = useState<CutPlane | null>(null);
  const [treeOpen, setTreeOpen] = useState(false); // the structure tree as a drawer, on narrower windows
  const [sheetOpen, setSheetOpen] = useState(false); // the knowledge panel as a bottom sheet, on phones
  const [announcement, setAnnouncement] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [flight, setFlight] = useState<{ id: string | null; n: number } | null>(null);
  const [visibility, setVisibility] = useState<{ id: string; state: AnchorState } | null>(null);
  const onVisibility = useCallback((id: string, state: AnchorState) => setVisibility({ id, state }), []);
  const reducedMotion = useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);
  const fullscreenSupported = useSyncExternalStore(noSubscribe, fullscreenAvailable, () => false);
  const viewer = useRef<HeartViewer | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const treeButton = useRef<HTMLButtonElement>(null);

  const mode = modeOf(plane);
  const room = mode === "inside" ? (plane!.slice("inside-".length) as ChamberId) : null;
  const selected = selectedId ? BY_ID.get(selectedId) ?? null : null;
  const section = selected ? SECTIONS.find((s) => s.id === SECTION_OF_CATEGORY[selected.category])! : null;

  // A structure on a hidden layer is shown while it is selected, so nothing invisible is ever selected.
  const ownLayer = selected ? LAYER_OF_CATEGORY[selected.category] : undefined;
  const layers = useMemo(() => (ownLayer ? { ...DEFAULT_LAYERS, [ownLayer]: true } : DEFAULT_LAYERS), [ownLayer]);

  /** Move the camera to a structure in the current view, or (null) to that view's standard position. */
  const fly = useCallback((id: string | null) => setFlight((now) => ({ id, n: (now?.n ?? 0) + 1 })), []);

  const select = useCallback((id: string | null) => {
    dispatch({ type: "select", id });
    assistant.emit({ type: "explorer-select", structureId: id });
    const s = id ? BY_ID.get(id) : undefined;
    if (s) setOpenSection(SECTION_OF_CATEGORY[s.category]);
    setAnnouncement(s ? `Selected: ${s.name}` : "Selection cleared");
  }, []);

  const closeTree = useCallback(() => {
    setTreeOpen(false);
    treeButton.current?.focus();
  }, []);

  const pick = (id: string) => {
    select(id);
    if (treeOpen) closeTree();
  };

  const exitIsolate = useCallback(() => {
    if (!inspectedId) return;
    dispatch({ type: "exitInspect" });
    setAnnouncement("Returned to the whole heart.");
  }, [inspectedId]);

  const isolate = useCallback((id: string) => {
    if (!BY_ID.has(id)) return;
    setPlane(null);
    dispatch({ type: "inspect", id, any: true });
    setAnnouncement(`${BY_ID.get(id)!.name} isolated. The other structures are faded. Press Escape to return to the whole heart.`);
  }, []);

  const open = (next: CutPlane | null) => {
    if (inspectedId) dispatch({ type: "exitInspect" });
    setPlane(next);
    const chamber = INTERIOR.find((r) => next === `inside-${r.id}`);
    const cut = CUTS.find((c) => c.id === next);
    setAnnouncement(chamber ? `Inside the ${chamber.label.toLowerCase()}. ${chamber.text}` : cut ? `${cut.label} cut. ${cut.text}` : "The whole heart from outside.");
  };

  /** Opens the Inside or Cut view that shows a structure and flies to it; a chamber is simply opened. */
  const showInside = (id: string) => {
    const next = viewOf(id, room ?? undefined);
    if (!next) return;
    open(next);
    fly(next === `inside-${id}` ? null : id);
  };

  /** Follows a link: select the structure and fly to it, opening the heart only when it lies inside. */
  const goTo = (id: string, from?: ChamberId) => {
    const s = BY_ID.get(id);
    if (!s) return;
    select(id);
    setSheetOpen(false);
    const chamber = s.category === "chamber" && mode === "inside";
    open(chamber ? `inside-${id as ChamberId}` : isInner(s) ? viewOf(id, from ?? room ?? undefined) : null);
    fly(chamber ? null : id);
  };

  const wholeHeart = () => {
    select(null);
    open(null);
    fly(null);
    setSheetOpen(false);
  };

  const chooseMode = (id: ModeId) => {
    if (id === mode && !inspectedId) return;
    if (id === "outside") {
      open(null);
      return fly(null);
    }
    if (id === "cut") return open("four-chamber");
    // Keep the selection when one of the opened chambers shows it; otherwise start in the left ventricle.
    const shown = selectedId ? viewOf(selectedId) : null;
    if (shown && modeOf(shown) === "inside") return open(shown);
    select("left-ventricle");
    open("inside-left-ventricle");
  };

  // The assistant works the heart through the same steps as the links and buttons here.
  useEffect(() => {
    heartStage.current = {
      cases: false,
      show: (id) => (id ? goTo(id) : wholeHeart()),
      beat: (on) => {
        // An opened heart stands still, so close it first.
        if (on && plane) open(null);
        viewer.current?.setBeat?.({ playing: on });
      },
      flow: (on) => viewer.current?.setFlow?.("chambers", on),
      reveal: () => {},
    };
    return () => {
      heartStage.current = null;
    };
  });

  // Deep link: /explorer?s=<structure id> opens with that structure selected; the address follows the selection.
  const linked = useRef(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("s");
    const timer = window.setTimeout(() => {
      linked.current = true;
      if (id && BY_ID.has(id)) select(id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [select]);
  useEffect(() => {
    if (!linked.current) return;
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("s", selectedId);
    else url.searchParams.delete("s");
    window.history.replaceState(window.history.state, "", url);
  }, [selectedId]);

  // Escape steps back one level: the open drawer or sheet first, then the isolated structure.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (treeOpen) closeTree();
      else if (sheetOpen) setSheetOpen(false);
      else if (inspectedId) exitIsolate();
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [treeOpen, closeTree, sheetOpen, inspectedId, exitIsolate]);

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement && document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      setAnnouncement("Full screen is not available here.");
    }
  };

  const state = visibility && visibility.id === selectedId && !inspectedId ? visibility.state : null;
  const unseen = state === "occluded" || state === "unavailable";
  // A structure that lies inside can only be shown by a view that opens onto it; the rest can always be turned to.
  const better = selected && isInner(selected) ? viewOf(selected.id, room ?? undefined) : null;
  const reachable = !!selected && (!isInner(selected) || (!!better && better !== plane));

  return (
    <div className={`ux ${headingSerif.variable}`} data-inspecting={!!inspectedId} data-selected-id={selectedId ?? ""}>
      <h1 className="sr-only">Heart Explorer</h1>
      <AnatomyBrowser open={openSection} onOpen={setOpenSection} selectedId={selectedId} onPick={pick} drawerOpen={treeOpen} onClose={closeTree} />
      {treeOpen && <div className="ux-scrim" aria-hidden="true" onClick={closeTree} />}

      <section className="ux-stage-card ux-stage-wrap" aria-label="3D heart" ref={stageRef} data-mode={mode}>
        <Viewport
          selectedId={selectedId}
          inspectedId={inspectedId}
          cut={plane}
          layers={layers}
          reducedMotion={reducedMotion}
          onSelect={select}
          onInspect={isolate}
          flight={flight}
          onVisibility={onVisibility}
          controlsRef={viewer}
        />

        <div className="ux-top">
          <button ref={treeButton} type="button" className="ux-ctl ux-tree-btn" aria-label="Structures" aria-expanded={treeOpen} aria-controls="ux-tree" onClick={() => setTreeOpen(true)}>
            <ListTree aria-hidden="true" size={18} /> <span>Structures</span>
          </button>
          {selected && section && (
            <nav className="ux-crumbs" aria-label="Position in the heart">
              <button type="button" className="ux-ctl" onClick={wholeHeart}>
                Whole heart
              </button>
              <span className="ux-crumb-group">
                <i aria-hidden="true">/</i> {section.label}
              </span>
              <strong aria-current="true">
                <i aria-hidden="true">/</i> {shortName(selected)}
              </strong>
            </nav>
          )}
          <p className="ux-badge">Composite model · BodyParts3D + constructed</p>
        </div>

        <div className="ux-bottom">
          {selected && unseen && (
            <div className="ux-notice" role="status" data-testid="ux-unseen">
              <p>
                <strong>{shortName(selected)}</strong>{" "}
                {state === "unavailable" ? "is outside this view." : plane ? "is not visible in this view." : "is hidden from this angle."}
              </p>
              {reachable && (
                <button type="button" className="ux-ctl" onClick={() => goTo(selected.id)}>
                  Show it
                </button>
              )}
              <button type="button" className="ux-ctl" onClick={() => isolate(selected.id)}>
                Isolate it
              </button>
            </div>
          )}
          {mode === "inside" && (
            <div className="ux-planes" role="group" aria-label="Chamber">
              {INTERIOR.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={r.id === room}
                  data-room={r.id}
                  onClick={() => {
                    select(r.id);
                    open(`inside-${r.id}`);
                    fly(null);
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
          {mode === "cut" && (
            <div className="ux-planes" role="group" aria-label="Cut">
              {CUTS.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.id === plane} data-cut={c.id} title={c.text} onClick={() => open(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
          <p className="ux-hint">
            Drag to turn · <span className="ux-mouse">scroll</span>
            <span className="ux-touch">pinch</span> to zoom
          </p>
          <div className="ux-modes" role="group" aria-label="View">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} data-mode={m.id} onClick={() => chooseMode(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
          <div className="ux-zoom" role="group" aria-label="Camera">
            <button type="button" className="ux-ctl" onClick={() => viewer.current?.zoom(1)} aria-label="Zoom in" title="Zoom in">
              <Plus aria-hidden="true" size={18} />
            </button>
            <button type="button" className="ux-ctl" onClick={() => viewer.current?.zoom(-1)} aria-label="Zoom out" title="Zoom out">
              <Minus aria-hidden="true" size={18} />
            </button>
            <button type="button" className="ux-ctl" onClick={() => viewer.current?.resetView()} aria-label="Reset view" title="Reset view">
              <RotateCcw aria-hidden="true" size={18} />
            </button>
            {fullscreenSupported && (
              <button
                type="button"
                className="ux-ctl"
                onClick={toggleFullscreen}
                aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                title={fullscreen ? "Exit full screen" : "Full screen"}
              >
                {fullscreen ? <Minimize aria-hidden="true" size={18} /> : <Maximize aria-hidden="true" size={18} />}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="ux-info" aria-label="Structure information" data-open={sheetOpen}>
        <button type="button" className="ux-sheet-btn" aria-expanded={sheetOpen} onClick={() => setSheetOpen((now) => !now)}>
          {sheetOpen ? "Show the heart" : "Show details"} <ChevronUp aria-hidden="true" size={18} />
        </button>
        {selected ? (
          <StructureInfo
            key={selected.id}
            s={selected}
            isolated={inspectedId === selected.id}
            onShowInside={
              viewOf(selected.id)
                ? () => {
                    showInside(selected.id);
                    setSheetOpen(false);
                  }
                : undefined
            }
            onIsolate={() => {
              if (inspectedId) exitIsolate();
              else isolate(selected.id);
              setSheetOpen(false);
            }}
            onGo={goTo}
          />
        ) : (
          <HeartInfo />
        )}
      </section>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
