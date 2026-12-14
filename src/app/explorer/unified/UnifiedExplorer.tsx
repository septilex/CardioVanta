"use client";

import {
  Activity,
  ArrowLeft,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Droplets,
  Eye,
  HeartPulse,
  Layers,
  LayoutGrid,
  Link2,
  Maximize2,
  Minimize2,
  Network,
  Scissors,
  Search,
  Share2,
  Sparkles,
  Waypoints,
  Zap,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { INITIAL_EXPLORER_STATE, explorerReducer } from "../../../lib/explorer/explorerState";
import type { AnatomyStructure, AnchorState, CutPlane, ViewerLayer, ViewerState } from "../../../lib/explorer/types";
import type { CanonicalViewportProps } from "./CanonicalViewport";
import {
  BY_ID,
  CATEGORY_NAMES,
  CONTACT_METHOD,
  CUTS,
  INFO_TABS,
  LAYER_DEFS,
  LAYER_OF_CATEGORY,
  MANIFEST,
  MODEL_GEOMETRY_NOTE,
  MODEL_MEASUREMENTS,
  MODES,
  PROXIMITY_NOTE,
  SECTIONS,
  SECTION_OF_CATEGORY,
  STRUCTURES,
  contactsOf,
  cutThumbOf,
  sectionStructures,
  shortName,
  thumbOf,
  type InfoTab,
  type ModeId,
  type SectionId,
} from "./content";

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

const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  overview: LayoutGrid,
  chambers: HeartPulse,
  valves: CircleDot,
  vessels: Waypoints,
  interior: Eye,
  conduction: Zap,
  layers: Layers,
  "blood-flow": Droplets,
  relations: Network,
};
const MODE_ICONS: Record<ModeId, LucideIcon> = { "3d": Box, internal: Eye, "cross-section": Scissors, "blood-flow": Droplets, relations: Network };

const DEFAULT_LAYERS: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const q = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!q) return;
    const update = () => setReduce(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return reduce;
}

/** On equal text matches, the structures a learner most likely means come first. */
const CATEGORY_RANK: Record<string, number> = { chamber: 0, valve: 1, "great-vessel": 2, septum: 3, "coronary-artery": 4, internal: 5, conduction: 6, "cardiac-vein": 7, fibrous: 8, pericardium: 9, fat: 10 };

function matches(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  return STRUCTURES.map((s) => {
    const hay = `${s.name} ${s.id.replace(/-/g, " ")} ${CATEGORY_NAMES[s.category]}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return null;
    const score = s.name.toLowerCase().startsWith(q) ? 0 : s.name.toLowerCase().includes(q) ? 1 : 2;
    return { s, score };
  })
    .filter((m): m is { s: (typeof STRUCTURES)[number]; score: number } => m !== null)
    .sort((a, b) => a.score - b.score || (CATEGORY_RANK[a.s.category] ?? 11) - (CATEGORY_RANK[b.s.category] ?? 11) || a.s.name.length - b.s.name.length)
    .slice(0, 8)
    .map((m) => m.s);
}

const noSubscribe = () => () => {};
const fullscreenAvailable = () => !!document.fullscreenEnabled;

export function UnifiedExplorer() {
  const [view, dispatch] = useReducer(explorerReducer, INITIAL_EXPLORER_STATE);
  const { selectedId, inspectedId } = view;
  const [section, setSection] = useState<SectionId>("overview");
  const [mode, setMode] = useState<ModeId>("3d");
  const [cut, setCut] = useState<CutPlane | null>(null);
  const [info, setInfo] = useState<InfoTab>("overview");
  const [layers, setLayers] = useState<Record<ViewerLayer, boolean>>(DEFAULT_LAYERS);
  const [viewerState, setViewerState] = useState<ViewerState>("loading");
  const [announcement, setAnnouncement] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [soonNote, setSoonNote] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);
  const [visibility, setVisibility] = useState<{ id: string; state: AnchorState } | null>(null);
  const onVisibility = useCallback((id: string, state: AnchorState) => setVisibility({ id, state }), []);
  const reducedMotion = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const sectionsRef = useRef<HTMLUListElement>(null);

  // Rows that scroll sideways fade (and on a phone show arrows) at any edge with more to see.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const rows = [...root.querySelectorAll<HTMLElement>("[data-scroll-hint]")];
    const update = () => {
      for (const row of rows) {
        const more = row.scrollWidth - row.clientWidth > 2;
        row.toggleAttribute("data-more-start", more && row.scrollLeft > 2);
        row.toggleAttribute("data-more-end", more && row.scrollLeft < row.scrollWidth - row.clientWidth - 2);
      }
    };
    update();
    const resize = new ResizeObserver(update);
    for (const row of rows) {
      row.addEventListener("scroll", update, { passive: true });
      resize.observe(row);
      for (const child of row.children) resize.observe(child);
    }
    return () => {
      resize.disconnect();
      for (const row of rows) row.removeEventListener("scroll", update);
    };
  });

  /** On a phone the panel sits below the model: after Inspect or a cut, bring the model back into view. */
  const showModel = useCallback(() => {
    if (!window.matchMedia?.("(max-width: 860px)").matches) return;
    const box = stageWrapRef.current?.getBoundingClientRect();
    if (box && box.top >= 0 && box.bottom <= window.innerHeight) return;
    stageWrapRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }, [reducedMotion]);

  const selected = selectedId ? BY_ID.get(selectedId) ?? null : null;
  const sectionDef = SECTIONS.find((s) => s.id === section)!;
  const strip = useMemo(() => sectionStructures(sectionDef), [sectionDef]);

  const flash = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((now) => (now === text ? null : now)), 2200);
  }, []);

  const select = useCallback(
    (id: string | null) => {
      if (inspectedId && id === inspectedId) return;
      dispatch({ type: "select", id });
      const s = id ? BY_ID.get(id) : undefined;
      if (s) {
        // A structure on a hidden layer is shown, so selecting it never selects something invisible.
        const layer = LAYER_OF_CATEGORY[s.category];
        if (layer) setLayers((now) => (now[layer] ? now : { ...now, [layer]: true }));
      }
      setAnnouncement(s ? `Selected: ${s.name}` : "Selection cleared");
    },
    [inspectedId]
  );

  const inspect = useCallback(
    (id: string | null) => {
      if (!id || id === inspectedId || !BY_ID.has(id)) return;
      dispatch({ type: "inspect", id, any: true });
      showModel();
      setAnnouncement(`Inspecting ${BY_ID.get(id)!.name}. The other structures are faded. Press Escape to return to the whole heart.`);
    },
    [inspectedId, showModel]
  );

  const exitInspect = useCallback(() => {
    if (!inspectedId) return;
    dispatch({ type: "exitInspect" });
    setAnnouncement("Returned to the whole heart.");
  }, [inspectedId]);

  // Deep link: /explorer?s=<structure id> opens with that structure selected; the address follows the selection.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current) return;
    linked.current = true;
    const id = new URLSearchParams(window.location.search).get("s");
    if (!id || !BY_ID.has(id)) return;
    const timer = window.setTimeout(() => {
      select(id);
      setSection(SECTION_OF_CATEGORY[BY_ID.get(id)!.category]);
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

  // Escape steps back: out of Inspect, then out of the cut.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input")) return;
      if (inspectedId) {
        e.preventDefault();
        exitInspect();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inspectedId, exitInspect]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const chooseSection = (id: SectionId) => {
    const def = SECTIONS.find((s) => s.id === id)!;
    if (def.soon) {
      setSoonNote(`${def.label} is coming soon: ${def.soon}`);
      return;
    }
    setSoonNote(null);
    setSection(id);
    if (def.showLayers) setLayers((now) => ({ ...now, ...Object.fromEntries(def.showLayers!.map((l) => [l, true])) }));
    stripRef.current?.scrollTo({ left: 0 });
  };

  const chooseMode = (id: ModeId) => {
    const def = MODES.find((m) => m.id === id)!;
    if (def.soon) {
      setSoonNote(`${def.label} is coming soon: ${def.soon}`);
      return;
    }
    setSoonNote(null);
    setMode(id);
    if (id === "3d") setCut(null);
    if (id === "cross-section") {
      if (inspectedId) dispatch({ type: "exitInspect" });
      setCut((now) => now ?? "four-chamber");
      showModel();
    }
  };

  const share = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      flash("Link copied");
    } catch {
      flash("Copy the address bar to share this view");
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rootRef.current?.requestFullscreen();
    } catch {
      flash("Full screen is not available here");
    }
  };

  /** A search result is selected, then the camera turns toward it; if it still cannot be seen, the notice offers a way in. */
  const pickFromSearch = (id: string) => {
    select(id);
    setSection(SECTION_OF_CATEGORY[BY_ID.get(id)!.category]);
    setFocusRequest((now) => ({ id, n: (now?.n ?? 0) + 1 }));
    showModel();
  };

  const showInWholeHeart = (id: string) => {
    chooseMode("3d");
    setFocusRequest((now) => ({ id, n: (now?.n ?? 0) + 1 }));
  };

  const inCut = mode === "cross-section" && !!cut && !inspectedId;
  const selVisibility = visibility && visibility.id === selectedId && !inspectedId ? visibility.state : null;
  const unseen = selVisibility === "occluded" || selVisibility === "unavailable";

  const crumbSection = selected ? SECTIONS.find((s) => s.id === SECTION_OF_CATEGORY[selected.category])! : sectionDef;
  // Known only in the browser; the server renders without the control, so hydration matches.
  const fullscreenSupported = useSyncExternalStore(noSubscribe, fullscreenAvailable, () => false);

  return (
    <div className="ux" ref={rootRef} data-inspecting={!!inspectedId} data-selected-id={selectedId ?? ""}>
      <TopBar onPick={pickFromSearch} onSoon={setSoonNote} />

      <div className="ux-body">
        <aside className="ux-side" aria-label="Heart Explorer navigation">
          <h1 className="ux-side-title">Heart Explorer</h1>
          <nav aria-label="Anatomy">
            <ul className="ux-sections" data-scroll-hint ref={sectionsRef}>
              {SECTIONS.map((s) => {
                const Icon = SECTION_ICONS[s.id];
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-current={section === s.id && !s.soon ? "true" : undefined}
                      aria-disabled={s.soon ? true : undefined}
                      data-section={s.id}
                      onClick={() => chooseSection(s.id)}
                    >
                      <Icon aria-hidden="true" size={17} strokeWidth={1.75} />
                      <span>{s.label}</span>
                      {s.soon && <em className="ux-soon">Soon</em>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="ux-row-arrow ux-row-arrow--start" aria-label="Scroll sections left" onClick={() => sectionsRef.current?.scrollBy({ left: -200, behavior: "smooth" })}>
              <ChevronLeft aria-hidden="true" size={16} />
            </button>
            <button type="button" className="ux-row-arrow ux-row-arrow--end" aria-label="Scroll sections right" onClick={() => sectionsRef.current?.scrollBy({ left: 200, behavior: "smooth" })}>
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          </nav>
          {section === "layers" && (
            <div className="ux-layer-box" role="group" aria-label="Layers">
              {LAYER_DEFS.map((l) => (
                <label key={l.id} className="ux-switch" title={l.note}>
                  <input
                    type="checkbox"
                    checked={layers[l.id]}
                    data-testid={`ux-layer-${l.id}`}
                    onChange={(e) => setLayers((now) => ({ ...now, [l.id]: e.target.checked }))}
                  />
                  <span className="ux-switch-track" aria-hidden="true" />
                  <span>{l.label}</span>
                </label>
              ))}
            </div>
          )}
          <div className="ux-controls-help" aria-label="View controls">
            <h2>View Controls</h2>
            <dl>
              <div><dt>Drag</dt><dd>Rotate</dd></div>
              <div><dt>Right-drag</dt><dd>Pan</dd></div>
              <div><dt>Scroll</dt><dd>Zoom</dd></div>
              <div><dt>Click</dt><dd>Select part</dd></div>
              <div><dt>Double-click</dt><dd>Inspect</dd></div>
              <div><dt>Esc</dt><dd>Return to heart</dd></div>
            </dl>
          </div>
        </aside>

        <section className="ux-centre" aria-label="3D heart">
          <div className="ux-stage-wrap" ref={stageWrapRef}>
            <Viewport
              selectedId={selectedId}
              inspectedId={inspectedId}
              cut={mode === "cross-section" ? cut : null}
              layers={layers}
              reducedMotion={reducedMotion}
              onSelect={select}
              onInspect={inspect}
              onState={setViewerState}
              focusRequest={focusRequest}
              onVisibility={onVisibility}
            />
            {selected && unseen && (
              <div className="ux-notice" role="status" data-testid="ux-unseen">
                <p>
                  <strong>{shortName(selected)}</strong>{" "}
                  {inCut
                    ? "is not visible on this cut."
                    : selVisibility === "unavailable"
                      ? "is outside the current view."
                      : "is hidden behind other structures from this angle."}
                </p>
                <div>
                  <button type="button" className="ux-btn ux-btn--primary" onClick={() => inspect(selected.id)}>
                    <Eye aria-hidden="true" size={15} /> Inspect it
                  </button>
                  {inCut ? (
                    <button type="button" className="ux-btn" onClick={() => showInWholeHeart(selected.id)}>Show in whole heart</button>
                  ) : (
                    <button type="button" className="ux-btn" onClick={() => setFocusRequest((now) => ({ id: selected.id, n: (now?.n ?? 0) + 1 }))}>Turn to it</button>
                  )}
                </div>
              </div>
            )}
            {inspectedId && selected && (
              <button type="button" className="ux-back" onClick={exitInspect} title="Return to the whole heart (Escape)">
                <ArrowLeft aria-hidden="true" size={15} strokeWidth={2} />
                Whole heart
              </button>
            )}
            {mode === "cross-section" && cut && !inspectedId && (
              <p className="ux-stage-chip">Cross-section · {CUTS.find((c) => c.id === cut)!.label}</p>
            )}
            <p className="ux-provenance">BodyParts3D heart (CC BY 4.0) · constructed parts marked</p>
            <p className="ux-touch-help">Drag to turn · pinch to zoom · tap a part to select it</p>
          </div>

          <div className="ux-strip" aria-label={`${sectionDef.label} structures`}>
            <button type="button" className="ux-strip-arrow" aria-label="Scroll left" onClick={() => stripRef.current?.scrollBy({ left: -320, behavior: "smooth" })}>
              <ChevronLeft aria-hidden="true" size={18} />
            </button>
            <div className="ux-strip-track" ref={stripRef} data-scroll-hint>
              {strip.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="ux-thumb"
                  aria-pressed={s.id === selectedId}
                  data-structure-id={s.id}
                  onClick={() => select(s.id === selectedId ? null : s.id)}
                  title={s.name}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- small static renders of this model */}
                  <img src={thumbOf(s.id)} alt="" width={64} height={64} loading="lazy" />
                  <span>{shortName(s)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="ux-strip-arrow" aria-label="Scroll right" onClick={() => stripRef.current?.scrollBy({ left: 320, behavior: "smooth" })}>
              <ChevronRight aria-hidden="true" size={18} />
            </button>
          </div>
        </section>

        <section className="ux-panel" aria-label="Structure information">
          <header className="ux-panel-head">
            <div className="ux-panel-icon" aria-hidden="true">
              {selected ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbOf(selected.id)} alt="" width={64} height={64} />
              ) : (
                <HeartPulse size={30} strokeWidth={1.5} />
              )}
            </div>
            <div className="ux-panel-title">
              <nav aria-label="Breadcrumb" className="ux-crumbs">
                <ol>
                  <li>
                    <button type="button" onClick={() => { exitInspect(); select(null); }}>Heart</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => chooseSection(crumbSection.id)}>{crumbSection.label}</button>
                  </li>
                  {selected && <li aria-current="page">{shortName(selected)}</li>}
                </ol>
              </nav>
              <h2>{selected ? selected.name : "The adult heart"}</h2>
              <p className="ux-lede">
                {selected
                  ? selected.description ?? "Description pending: no reference cleared for CardioVanta covers this structure yet."
                  : "One teaching model of the adult heart, inside and out. Select any structure in the model, the strip or search, then Inspect it in place."}
              </p>
              {selected?.description && <DescriptionSources s={selected} compact />}
            </div>
            <div className="ux-panel-actions">
              <button type="button" onClick={share} aria-label="Copy a link to this view" title="Copy a link to this view">
                <Share2 aria-hidden="true" size={17} strokeWidth={1.75} />
              </button>
              {fullscreenSupported && (
                <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} title={fullscreen ? "Exit full screen" : "Full screen"}>
                  {fullscreen ? <Minimize2 aria-hidden="true" size={17} strokeWidth={1.75} /> : <Maximize2 aria-hidden="true" size={17} strokeWidth={1.75} />}
                </button>
              )}
            </div>
          </header>

          <div className="ux-modes" role="tablist" aria-label="View mode" data-scroll-hint>
            {MODES.map((m) => {
              const Icon = MODE_ICONS[m.id];
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  aria-disabled={m.soon ? true : undefined}
                  data-mode={m.id}
                  onClick={() => chooseMode(m.id)}
                  title={m.soon ? `Coming soon: ${m.soon}` : undefined}
                >
                  <Icon aria-hidden="true" size={17} strokeWidth={1.75} />
                  <span>{m.label}</span>
                  {m.soon && <em className="ux-soon">Soon</em>}
                </button>
              );
            })}
          </div>

          {soonNote && (
            <p className="ux-soon-note" role="status">
              <Sparkles aria-hidden="true" size={15} strokeWidth={1.75} /> {soonNote}
              <button type="button" onClick={() => setSoonNote(null)} aria-label="Dismiss">×</button>
            </p>
          )}

          <div className="ux-panel-grid">
            <div className="ux-panel-main">
              {mode === "3d" && (
                <div className="ux-card ux-stagecard">
                  {selected ? (
                    <>
                      <figure className="ux-figure">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbOf(selected.id)} alt={`${selected.name}, rendered from this model in Inspect view`} />
                        <figcaption>Rendered from this model · Inspect to turn it in 3D</figcaption>
                      </figure>
                      <div className="ux-stage-actions">
                        {inspectedId ? (
                          <button type="button" className="ux-btn" onClick={exitInspect}>
                            <ArrowLeft aria-hidden="true" size={16} /> Return to whole heart
                          </button>
                        ) : (
                          <button type="button" className="ux-btn ux-btn--primary" onClick={() => inspect(selected.id)} data-testid="ux-inspect">
                            <Eye aria-hidden="true" size={16} /> Inspect · isolate
                          </button>
                        )}
                        <button type="button" className="ux-btn ux-btn--ghost" onClick={() => select(null)}>
                          Clear selection
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="ux-empty">
                      <Activity aria-hidden="true" size={22} strokeWidth={1.5} />
                      <p>Select a structure: click it in the 3D heart, choose a label or a card in the strip, or search above.</p>
                    </div>
                  )}
                </div>
              )}
              {mode === "cross-section" && (
                <div className="ux-card">
                  <h3 className="ux-card-title">Cross-section of the whole heart</h3>
                  <div className="ux-cuts" role="radiogroup" aria-label="Cut">
                    {CUTS.map((c) => (
                      <button key={c.id} type="button" role="radio" aria-checked={cut === c.id} data-cut={c.id} onClick={() => { if (inspectedId) dispatch({ type: "exitInspect" }); setCut(c.id); showModel(); }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={cutThumbOf(c.id)} alt="" width={120} height={120} />
                        <strong>{c.label}</strong>
                        <span>{c.text}</span>
                      </button>
                    ))}
                  </div>
                  <p className="ux-fine">Cut faces are coloured by tissue: muscle, fat, arteries (pink), veins (violet), valves and chordae (ivory). Select any structure on the cut to read about it.</p>
                </div>
              )}

              <div className="ux-card ux-info">
                <div className="ux-info-tabs" role="tablist" aria-label="Information" data-scroll-hint>
                  {INFO_TABS.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={info === t.id} data-info={t.id} onClick={() => setInfo(t.id)} title={t.short ? t.label : undefined} aria-label={t.short ? t.label : undefined}>
                      {t.short ? (
                        <>
                          <span className="ux-tab-long">{t.label}</span>
                          <span className="ux-tab-short" aria-hidden="true">{t.short}</span>
                        </>
                      ) : (
                        t.label
                      )}
                    </button>
                  ))}
                </div>
                <div className="ux-info-body" role="tabpanel">
                  <InfoBody tab={info} id={selectedId} onPick={select} />
                </div>
              </div>
            </div>

            <div className="ux-panel-side" aria-label="Coming next">
              <SoonCard icon={Layers} title="Wall layers" text="Epicardium, myocardium and endocardium as separate layers on cut faces." />
              <SoonCard icon={Droplets} title="Blood flow context" text="Where blood enters and leaves the selected structure." />
              <SoonCard icon={HeartPulse} title="Cardiac motion" text="The pumping cycle of this same heart." />
            </div>
          </div>
        </section>
      </div>

      <footer className="ux-credit">
        <p>
          <strong>Educational composite model</strong>, not your heart and not a diagnosis. Shape from BodyParts3D, © The Database Center for Life Science,{" "}
          <a href={MANIFEST.sources[0].licenseUrl ?? MANIFEST.sources[0].metadata} target="_blank" rel="noreferrer">CC BY 4.0</a>; modified for CardioVanta. Parts BodyParts3D does not contain were modelled from cited descriptions and are marked constructed. Not reviewed by an anatomy expert.
        </p>
      </footer>

      {toast && (
        <p className="ux-toast" role="status">
          <Check aria-hidden="true" size={15} /> {toast}
        </p>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      {viewerState === "error" && <p className="sr-only">The 3D view failed to load.</p>}
    </div>
  );
}

function TopBar({ onPick, onSoon }: { onPick(id: string): void; onSoon(note: string): void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => matches(query), [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement)?.closest("input, textarea")) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const pick = (id: string) => {
    onPick(id);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      pick(results[active].id);
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const soon = (label: string) => onSoon(`${label} is coming soon.`);

  return (
    <header className="ux-top">
      <Link href="/" className="ux-brand" aria-label="CardioVanta home">
        <HeartPulse aria-hidden="true" size={22} strokeWidth={2} />
        <span>CardioVanta</span>
      </Link>
      <nav className="ux-topnav" aria-label="Sections" data-scroll-hint>
        <span className="ux-topnav-item is-active" aria-current="page">
          <Box aria-hidden="true" size={15} /> Explore
        </span>
        {["Learn", "Cases", "AI Assistant"].map((label) => (
          <button key={label} type="button" className="ux-topnav-item" aria-disabled="true" onClick={() => soon(label)} title={`${label}: coming soon`}>
            {label} <em className="ux-soon">Soon</em>
          </button>
        ))}
      </nav>
      <div className="ux-search">
        <Search aria-hidden="true" size={16} strokeWidth={1.75} />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open && query.trim().length > 0}
          placeholder="Search anatomy: chambers, valves, vessels…"
          aria-label="Search heart structures"
          aria-autocomplete="list"
          aria-controls="ux-search-results"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          data-testid="ux-search"
        />
        <kbd aria-hidden="true">/</kbd>
        {open && query.trim() && (
          <ul id="ux-search-results" role="listbox" className="ux-search-results">
            {results.length === 0 && <li className="ux-search-none">No structure matches “{query.trim()}”.</li>}
            {results.map((s, i) => (
              <li key={s.id} role="option" aria-selected={i === active}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s.id)} onMouseEnter={() => setActive(i)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbOf(s.id)} alt="" width={34} height={34} />
                  <span>
                    <strong>{s.name}</strong>
                    <small>{CATEGORY_NAMES[s.category]}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link href="/assessment" className="ux-top-cta" aria-label="Assessment">
        <Link2 aria-hidden="true" size={15} /> <span>Assessment</span>
      </Link>
    </header>
  );
}

function SoonCard({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="ux-card ux-soon-card" aria-disabled="true">
      <div className="ux-soon-card-head">
        <Icon aria-hidden="true" size={16} strokeWidth={1.75} />
        <h3>{title}</h3>
        <em className="ux-soon">Coming soon</em>
      </div>
      <p>{text}</p>
    </div>
  );
}

const sourceTitle = (title: string) => title.replace(/\s*\(CC BY 4\.0\)$/, "");

/** Where a description comes from: a quoted excerpt, or CardioVanta's own wording of facts checked on each page listed. */
function DescriptionSources({ s, compact = false }: { s: AnatomyStructure; compact?: boolean }) {
  if (!s.description) return null;
  const sources = s.descriptionSources ?? (s.descriptionSource ? [s.descriptionSource] : []);
  if (!sources.length) return null;
  const own = s.descriptionWording === "cardiovanta";
  if (compact && !own)
    return (
      <a className="ux-cite" href={sources[0].url} target="_blank" rel="noreferrer">
        {sourceTitle(sources[0].title)}
      </a>
    );
  return (
    <p className={compact ? "ux-cite" : "ux-fine"}>
      {own ? "CardioVanta summary; facts checked on " : "Quoted from "}
      {sources.map((src, i) => (
        <span key={src.url}>
          {i > 0 && (i === sources.length - 1 ? " and " : ", ")}
          <a href={src.url} target="_blank" rel="noreferrer">{sourceTitle(src.title).replace(/\s*\(facts checked; no text copied\)$/, "")}</a>
        </span>
      ))}
      .
    </p>
  );
}

function InfoBody({ tab, id, onPick }: { tab: InfoTab; id: string | null; onPick(id: string): void }) {
  const s = id ? BY_ID.get(id) : undefined;
  if (!s) {
    if (tab === "overview")
      return (
        <div className="ux-info-text">
          <p>
            This heart has {STRUCTURES.length} selectable structures: the four chambers, septa, valves, great vessels, coronary arteries and veins,
            the interior of each chamber, the fibrous skeleton, a schematic conduction system and the pericardium.
          </p>
          <ul className="ux-facts">
            <li><span>Structures</span><strong>{STRUCTURES.length}</strong></li>
            <li><span>From BodyParts3D</span><strong>{STRUCTURES.filter((x) => x.source === "bodyparts3d").length}</strong></li>
            <li><span>Constructed</span><strong>{STRUCTURES.filter((x) => x.source === "constructed").length}</strong></li>
            <li><span>Cuts</span><strong>{CUTS.length}</strong></li>
          </ul>
        </div>
      );
    return <p className="ux-info-text ux-muted">Select a structure to see its {INFO_TABS.find((t) => t.id === tab)!.label.toLowerCase()}.</p>;
  }
  const measures = MODEL_MEASUREMENTS[s.id] ?? [];
  if (tab === "overview")
    return (
      <div className="ux-info-text">
        <p>{s.description ?? "Description pending: no reference cleared for CardioVanta covers this structure yet."}</p>
        <DescriptionSources s={s} />
        <ul className="ux-facts" aria-label="Structure">
          <li><span>Type</span><strong>{CATEGORY_NAMES[s.category]}</strong></li>
          <li><span>Shape</span><strong>{s.source === "constructed" ? "Constructed" : "BodyParts3D"}</strong></li>
        </ul>
        <section className="ux-geometry" aria-label="Model geometry">
          <h4>Model geometry</h4>
          <ul className="ux-facts ux-facts--model">
            {measures.map((m) => (
              <li key={m.label}><span>{m.label}</span><strong>{m.value}</strong></li>
            ))}
            <li><span>Mesh neighbours within 0.5 mm</span><strong>{contactsOf(s.id).length}</strong></li>
          </ul>
          <p className="ux-fine">{MODEL_GEOMETRY_NOTE}</p>
        </section>
      </div>
    );
  if (tab === "anatomy") {
    const corrections = MANIFEST.displayCorrections.filter((c) => c.structureId === s.id);
    return (
      <div className="ux-info-text">
        <p>{s.provenance?.basis ?? "Pending."}</p>
        {corrections.map((c) => (
          <p key={c.mesh} className="ux-muted">
            Source label “{c.label}” ({c.ontologyId}), shown here as “{c.displayName}”. {c.reason}
          </p>
        ))}
        {s.provenance?.references?.length ? (
          <ul className="ux-refs">
            {s.provenance.references.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  if (tab === "relations") {
    const near = contactsOf(s.id);
    return (
      <div className="ux-info-text">
        {near.length ? (
          <>
            <p>Mesh surfaces within 0.5 mm of the {shortName(s).toLowerCase()} in this model:</p>
            <ul className="ux-chips">
              {near.slice(0, 14).map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => onPick(n.id)}>{shortName(n)}</button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No other mesh comes within 0.5 mm of it in this model.</p>
        )}
        <p className="ux-proximity-note">{PROXIMITY_NOTE}</p>
        <p className="ux-fine">{CONTACT_METHOD}</p>
      </div>
    );
  }
  const what = tab === "blood-supply" ? "Blood supply" : "Clinical relevance";
  return (
    <div className="ux-info-text ux-pending">
      <p><strong>{what}: pending.</strong></p>
      <p className="ux-muted">
        This needs a reference CardioVanta can use under its licence policy (public domain, CC0 or CC BY). It is left empty rather than filled from
        unverified text.
      </p>
    </div>
  );
}
