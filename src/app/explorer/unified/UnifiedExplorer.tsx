"use client";

import {
  ArrowLeft,
  ArrowRight,
  Box,
  Expand,
  Eye,
  Droplet,
  HeartPulse,
  Info,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Shrink,
  X,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import localFont from "next/font/local";
import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { INITIAL_EXPLORER_STATE, explorerReducer } from "../../../lib/explorer/explorerState";
import type { AnchorState, ChamberId, HeartViewer, ViewerLayer, WholeHeartCut } from "../../../lib/explorer/types";
import { AnatomyBrowser } from "./AnatomyBrowser";
import type { CanonicalViewportProps } from "./CanonicalViewport";
import { HeartInfo, StructureInfo } from "./InfoPanel";
import {
  BY_ID,
  CUTS,
  DEFAULT_STRUCTURE,
  INTERIOR,
  LAYER_DEFS,
  LAYER_OF_CATEGORY,
  LEARN_CARDS,
  MANIFEST,
  MODES,
  SECTION_OF_CATEGORY,
  cardImageOf,
  shortName,
  type ModeId,
  type SectionId,
} from "./content";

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

const MODE_ICONS: Record<ModeId, LucideIcon> = { exterior: Box, internal: Eye, "cross-section": Scissors, "wall-layers": Layers, "blood-flow": Droplet };
const DEFAULT_LAYERS: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };
const START = { ...INITIAL_EXPLORER_STATE, selectedId: DEFAULT_STRUCTURE };
const TURN_DEGREES = 45;
const CHAMBERS_BY_ID = new Set<string>(INTERIOR.map((r) => r.id));

const noSubscribe = () => () => {};
const fullscreenAvailable = () => !!document.fullscreenEnabled;
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const q = window.matchMedia?.(REDUCED);
  q?.addEventListener("change", listener);
  return () => q?.removeEventListener("change", listener);
}

export function UnifiedExplorer() {
  const [view, dispatch] = useReducer(explorerReducer, START);
  const { selectedId, inspectedId } = view;
  const [openSection, setOpenSection] = useState<SectionId | null>("chambers");
  const [cut, setCut] = useState<WholeHeartCut | null>(null);
  // Internal View: the opened chamber, and which of its parts is shown on its own (null: the opened chamber itself).
  const [inside, setInside] = useState<{ chamber: ChamberId; part: string | null } | null>(null);
  const [layers, setLayers] = useState<Record<ViewerLayer, boolean>>(DEFAULT_LAYERS);
  const [popover, setPopover] = useState<"cut" | "layers" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);
  const [visibility, setVisibility] = useState<{ id: string; state: AnchorState } | null>(null);
  const onVisibility = useCallback((id: string, state: AnchorState) => setVisibility({ id, state }), []);
  const reducedMotion = useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);
  const fullscreenSupported = useSyncExternalStore(noSubscribe, fullscreenAvailable, () => false);
  const viewer = useRef<HeartViewer | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const noteTimer = useRef<number>(undefined);

  const mode: ModeId = inside ? "internal" : cut ? "cross-section" : "exterior";
  const room = inside ? INTERIOR.find((r) => r.id === inside.chamber)! : null;
  const roomPart = room?.parts.find((p) => p.id === inside?.part) ?? null;
  const selected = selectedId ? BY_ID.get(selectedId) ?? null : null;

  const say = useCallback((text: string) => {
    window.clearTimeout(noteTimer.current);
    setNote(text);
    noteTimer.current = window.setTimeout(() => setNote(null), 6000);
  }, []);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  /** The list, panel and cards can sit below the model (phones, short windows): bring the model back into view. */
  const showModel = useCallback(() => {
    const box = stageRef.current?.getBoundingClientRect();
    if (!box || (box.top >= 0 && box.top < window.innerHeight * 0.4)) return;
    stageRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }, [reducedMotion]);

  const select = useCallback(
    (id: string | null) => {
      if (inspectedId && id === inspectedId) return;
      dispatch({ type: "select", id });
      const s = id ? BY_ID.get(id) : undefined;
      if (s) {
        // A structure on a hidden layer is shown, so selecting it never selects something invisible.
        const layer = LAYER_OF_CATEGORY[s.category];
        if (layer) setLayers((now) => (now[layer] ? now : { ...now, [layer]: true }));
        setOpenSection(SECTION_OF_CATEGORY[s.category]);
      }
      setAnnouncement(s ? `Selected: ${s.name}` : "Selection cleared");
    },
    [inspectedId]
  );

  const turnTo = useCallback((id: string) => setFocusRequest((now) => ({ id, n: (now?.n ?? 0) + 1 })), []);

  /** Chosen by name (list, search or panel): select it and bring the model into view. */
  const pick = (id: string) => {
    select(id);
    showModel();
  };

  const isolate = useCallback(
    (id: string | null) => {
      if (!id || id === inspectedId || !BY_ID.has(id)) return;
      setCut(null);
      dispatch({ type: "inspect", id, any: true });
      setAnnouncement(`${BY_ID.get(id)!.name} isolated. The other structures are faded. Press Escape to return to the whole heart.`);
    },
    [inspectedId]
  );

  const exitIsolate = useCallback(() => {
    if (!inspectedId) return;
    dispatch({ type: "exitInspect" });
    setAnnouncement("Returned to the whole heart.");
  }, [inspectedId]);

  const openChamber = (chamber: ChamberId, part: string | null = null) => {
    const def = INTERIOR.find((r) => r.id === chamber)!;
    if (inspectedId) dispatch({ type: "exitInspect" });
    setCut(null);
    setInside({ chamber, part });
    const shown = def.parts.find((p) => p.id === part);
    // The chamber (or the part's first structure) becomes the selection, so the panel explains what is on screen.
    select(shown ? shown.structures[0] : chamber);
    setAnnouncement(shown ? `${shown.label} of the ${def.label.toLowerCase()} on its own; the rest of the heart is faded.` : `Inside the ${def.label.toLowerCase()}. ${def.text}`);
  };
  const leaveInside = () => {
    setInside(null);
    if (inspectedId) dispatch({ type: "exitInspect" });
    viewer.current?.setGroup?.(null);
    viewer.current?.setCut?.(null);
    viewer.current?.resetView();
    setAnnouncement("Returned to the whole heart.");
  };

  const showCut = (plane: WholeHeartCut | null) => {
    if (plane && inspectedId) dispatch({ type: "exitInspect" });
    setInside(null);
    setCut(plane);
    const def = CUTS.find((c) => c.id === plane);
    setAnnouncement(def ? `${def.label} cross-section. ${def.text}` : "Cross-section removed.");
    // Leaving a cut: back to the standard view rather than staying square-on to a cut face that is gone.
    if (!plane && cut) viewer.current?.resetView();
  };

  const reset = () => {
    setPopover(null);
    setCut(null);
    setInside(null);
    setLayers(DEFAULT_LAYERS);
    if (inspectedId) dispatch({ type: "exitInspect" });
    viewer.current?.inspect(null);
    viewer.current?.resetView();
    setAnnouncement("View reset.");
  };

  const chooseMode = (id: ModeId) => {
    const def = MODES.find((m) => m.id === id)!;
    if (def.soon) return say(`${def.label} is coming soon. ${def.soon}`);
    if (id === "internal") {
      if (inside && !inspectedId) return;
      const here = CHAMBERS_BY_ID.has(selectedId ?? "") ? (selectedId as ChamberId) : "left-ventricle";
      return openChamber(inside?.chamber ?? here, inside?.part ?? null);
    }
    if (id === "cross-section") return showCut(cut ?? "four-chamber");
    if (inside) return leaveInside();
    exitIsolate();
    if (cut) showCut(null);
  };

  const openCard = (card: (typeof LEARN_CARDS)[number]) => {
    if (card.soon) return say(`${card.title} is coming soon. ${card.soon}`);
    openChamber("left-ventricle");
    showModel();
  };

  // Deep link: /explorer?s=<structure id> opens with that structure selected; the address follows the selection.
  const linked = useRef(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("s");
    const timer = window.setTimeout(() => {
      linked.current = true;
      if (id && BY_ID.has(id)) select(id);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the address the page was opened with
  }, []);
  useEffect(() => {
    if (!linked.current) return;
    const url = new URL(window.location.href);
    if (selectedId && selectedId !== DEFAULT_STRUCTURE) url.searchParams.set("s", selectedId);
    else url.searchParams.delete("s");
    window.history.replaceState(window.history.state, "", url);
  }, [selectedId]);

  // Escape steps back one level: an open menu first, then the isolated structure.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || (e.target as HTMLElement | null)?.closest("input[type=search]")) return;
      if (popover) setPopover(null);
      else if (inspectedId) exitIsolate();
      else if (inside?.part) setInside({ ...inside, part: null });
      else return;
      e.preventDefault();
    };
    const onPointer = (e: PointerEvent) => {
      if (popover && !toolsRef.current?.contains(e.target as Node)) setPopover(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [popover, inspectedId, exitIsolate, inside]);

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
      say("Full screen is not available here.");
    }
  };

  const share = async () => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("s", selectedId);
    try {
      await navigator.clipboard.writeText(url.href);
      say("Link copied.");
    } catch {
      say("Copy the address bar to share this view.");
    }
  };

  const selVisibility = visibility && visibility.id === selectedId && !inspectedId ? visibility.state : null;
  const unseen = selVisibility === "occluded" || selVisibility === "unavailable";

  return (
    <div className={`ux ${headingSerif.variable}`} data-inspecting={!!inspectedId} data-selected-id={selectedId ?? ""}>
      <header className="ux-hero">
        <div>
          <p className="ux-eyebrow">CardioVanta</p>
          <h1>
            3D Heart <em>Explorer</em>
          </h1>
          <p className="ux-hero-text">Explore the human heart in 3D. Rotate it, select structures and look inside.</p>
        </div>
        <div className="ux-live">
          <button type="button" className="ux-live-toggle" aria-disabled="true" onClick={() => say("Live Heart is coming soon. This heart does not beat yet.")}>
            <HeartPulse aria-hidden="true" size={26} strokeWidth={1.5} />
            <span>
              Live Heart <small>Coming soon</small>
            </span>
            <i aria-hidden="true" />
          </button>
          <div className="ux-rate">
            <span>
              Heart Rate <strong>– bpm</strong>
            </span>
            <small>Needs Live Heart</small>
          </div>
        </div>
      </header>

      <div className="ux-work">
        <AnatomyBrowser open={openSection} onOpen={setOpenSection} selectedId={selectedId} onPick={pick} />

        <section className="ux-stage-card" aria-label="3D heart" ref={stageRef}>
          <div className="ux-stage-wrap">
            <Viewport
              selectedId={selectedId}
              inspectedId={inspectedId}
              cut={room ? (roomPart ? null : `inside-${room.id}`) : cut}
              group={roomPart?.structures ?? null}
              names={room?.labels}
              top={room ? 58 : undefined}
              layers={layers}
              reducedMotion={reducedMotion}
              onSelect={select}
              onInspect={isolate}
              focusRequest={focusRequest}
              onVisibility={onVisibility}
              controlsRef={viewer}
            />
            {selected && unseen && (
              <div className="ux-notice" role="status" data-testid="ux-unseen">
                <p>
                  <strong>{shortName(selected)}</strong>{" "}
                  {cut || inside ? "is not visible in this view." : selVisibility === "unavailable" ? "is outside the current view." : "is hidden from this angle."}
                </p>
                <button type="button" className="ux-btn ux-btn--primary" onClick={() => isolate(selected.id)}>
                  Isolate it
                </button>
                {cut || inside ? (
                  <button type="button" className="ux-btn" onClick={() => (inside ? leaveInside() : showCut(null))}>
                    Whole heart
                  </button>
                ) : (
                  <button type="button" className="ux-btn" onClick={() => turnTo(selected.id)}>
                    Turn to it
                  </button>
                )}
              </div>
            )}
            {inspectedId && (
              <button type="button" className="ux-back" onClick={exitIsolate} title="Return to the whole heart (Escape)">
                <ArrowLeft aria-hidden="true" size={15} strokeWidth={2} /> {room ? `Back to ${room.label.toLowerCase()}` : "Whole heart"}
              </button>
            )}
            {room && !inspectedId && (
              <>
                <div className="ux-inside ux-inside--rooms" role="group" aria-label="Chamber">
                  {INTERIOR.map((r) => (
                    <button key={r.id} type="button" aria-pressed={r.id === room.id} data-room={r.id} onClick={() => openChamber(r.id)}>
                      {r.label}
                    </button>
                  ))}
                  <button type="button" onClick={leaveInside} aria-label="Back to the whole heart" title="Back to the whole heart">
                    <X aria-hidden="true" size={14} />
                  </button>
                </div>
                <div className="ux-inside ux-inside--parts" role="group" aria-label="Show">
                  <button type="button" aria-pressed={!roomPart} data-part="all" onClick={() => openChamber(room.id)}>
                    Everything
                  </button>
                  {room.parts.map((p) => (
                    <button key={p.id} type="button" aria-pressed={roomPart?.id === p.id} data-part={p.id} onClick={() => openChamber(room.id, p.id)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </>
            )}
            {cut && !inspectedId && !unseen && <p className="ux-stage-chip">{CUTS.find((c) => c.id === cut)!.label} cut</p>}
            {fullscreenSupported && (
              <button
                type="button"
                className="ux-full"
                onClick={toggleFullscreen}
                aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                title={fullscreen ? "Exit full screen" : "Full screen"}
              >
                {fullscreen ? <Shrink aria-hidden="true" size={16} /> : <Expand aria-hidden="true" size={16} />}
              </button>
            )}
          </div>

          <div className="ux-tools" ref={toolsRef} role="group" aria-label="View tools">
            <button type="button" onClick={() => viewer.current?.turn?.(TURN_DEGREES)} title="Turn the heart. You can also drag it.">
              <RotateCw aria-hidden="true" /> <span>Rotate</span>
            </button>
            <div className="ux-zoom" role="group" aria-label="Zoom">
              <button type="button" onClick={() => viewer.current?.zoom(1)} aria-label="Zoom in" title="Zoom in">
                <Plus aria-hidden="true" />
              </button>
              <button type="button" onClick={() => viewer.current?.zoom(-1)} aria-label="Zoom out" title="Zoom out">
                <Minus aria-hidden="true" />
              </button>
              <span aria-hidden="true">Zoom</span>
            </div>
            <button
              type="button"
              aria-pressed={!!inspectedId}
              disabled={!selectedId}
              onClick={() => (inspectedId ? exitIsolate() : isolate(selectedId))}
              title={selected ? `Isolate: ${shortName(selected)}` : "Select a structure first"}
              data-testid="ux-isolate"
            >
              <Box aria-hidden="true" /> <span>Isolate</span>
            </button>
            <div className="ux-tool">
              <button type="button" aria-expanded={popover === "cut"} data-on={!!cut} onClick={() => setPopover(popover === "cut" ? null : "cut")}>
                <Scissors aria-hidden="true" /> <span>Cut</span>
              </button>
              {popover === "cut" && (
                <div className="ux-pop" role="group" aria-label="Cross-section">
                  <h2>Cross-section</h2>
                  {CUTS.map((c) => (
                    <button key={c.id} type="button" aria-pressed={cut === c.id} data-cut={c.id} onClick={() => showCut(cut === c.id ? null : c.id)}>
                      <strong>{c.label}</strong>
                      <small>{c.text}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="ux-tool">
              <button type="button" aria-expanded={popover === "layers"} onClick={() => setPopover(popover === "layers" ? null : "layers")}>
                <Layers aria-hidden="true" /> <span>Layers</span>
              </button>
              {popover === "layers" && (
                <div className="ux-pop" role="group" aria-label="Layers">
                  <h2>Show on the heart</h2>
                  {LAYER_DEFS.map((l) => (
                    <label key={l.id}>
                      <input
                        type="checkbox"
                        checked={layers[l.id]}
                        data-testid={`ux-layer-${l.id}`}
                        onChange={(e) => setLayers((now) => ({ ...now, [l.id]: e.target.checked }))}
                      />
                      <span>
                        {l.label}
                        {l.note && <small>{l.note}</small>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <button type="button" onClick={reset}>
              <RotateCcw aria-hidden="true" /> <span>Reset</span>
            </button>
          </div>

          <div className="ux-modes" role="group" aria-label="View mode">
            {MODES.map((m) => {
              const Icon = MODE_ICONS[m.id];
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={m.soon ? undefined : mode === m.id}
                  aria-disabled={m.soon ? true : undefined}
                  data-mode={m.id}
                  onClick={() => chooseMode(m.id)}
                >
                  <Icon aria-hidden="true" size={19} strokeWidth={1.6} />
                  <span>
                    {m.label}
                    {m.soon && <small>Coming soon</small>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="ux-info" aria-label="Structure information">
          {selected ? <StructureInfo key={selected.id} s={selected} onPick={pick} onShare={share} /> : <HeartInfo />}
        </section>
      </div>

      <section className="ux-cards" aria-label="Learn more">
        {LEARN_CARDS.map((c) => (
          <button key={c.id} type="button" className="ux-learn" aria-disabled={c.soon ? true : undefined} data-card={c.id} onClick={() => openCard(c)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- small static renders of this model */}
            <img src={cardImageOf(c.id)} alt="" width={116} height={100} />
            <span>
              <strong>{c.title}</strong>
              <span>{c.text}</span>
              {c.soon && <em>Coming soon</em>}
            </span>
            {!c.soon && (
              <i aria-hidden="true">
                <ArrowRight size={16} />
              </i>
            )}
          </button>
        ))}
      </section>

      <footer className="ux-credit">
        <p>
          <strong>Educational composite model</strong>, not your heart and not a diagnosis. Shape from BodyParts3D, © The Database Center for Life Science,{" "}
          <a href={MANIFEST.sources[0].licenseUrl ?? MANIFEST.sources[0].metadata} target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          ; modified for CardioVanta. Parts BodyParts3D does not contain were modelled from cited descriptions and are marked constructed. Surface
          texture from{" "}
          <a href="https://github.com/thebuggeddev/anatomy" target="_blank" rel="noreferrer">
            Anatomy Atelier by thebuggeddev
          </a>
          , used with permission. Not reviewed by an anatomy expert.
        </p>
      </footer>

      {note && (
        <p className="ux-toast" role="status">
          <Info aria-hidden="true" size={16} /> {note}
          <button type="button" onClick={() => setNote(null)} aria-label="Dismiss">
            <X aria-hidden="true" size={14} />
          </button>
        </p>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
