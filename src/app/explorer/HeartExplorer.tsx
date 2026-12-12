"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useReducer, useState, type ComponentType } from "react";
import { structureColour } from "../../lib/explorer/engine/palette";
import {
  INITIAL_EXPLORER_STATE,
  canInspect,
  canSection,
  explorerMode,
  explorerReducer,
} from "../../lib/explorer/explorerState";
import { LV_SECTION, describeSectionPosition } from "../../lib/explorer/lvSection";
import { CATEGORY_LABELS, CATEGORY_SINGULAR, HEART_MANIFEST, groupByCategory } from "../../lib/explorer/manifest";
import type { AnatomyManifest, ViewerState } from "../../lib/explorer/types";
import type { HeartViewportProps } from "./HeartViewport";

const DynamicViewport = dynamic(() => import("./HeartViewport"), {
  ssr: false,
  loading: () => (
    <div className="hx-viewport" data-viewer-state="loading">
      <div className="hx-overlay" role="status">
        <p>Loading the 3D viewer…</p>
      </div>
    </div>
  ),
});

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => setReduce(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduce;
}

export interface HeartExplorerProps {
  manifest?: AnatomyManifest;
  /** Replaces the WebGL viewport; used by tests. */
  Viewport?: ComponentType<HeartViewportProps>;
}

export function HeartExplorer({ manifest = HEART_MANIFEST, Viewport = DynamicViewport }: HeartExplorerProps) {
  // The single source of truth for what the explorer shows (explorerState.ts); the 3D engine mirrors it.
  const [view, dispatch] = useReducer(explorerReducer, INITIAL_EXPLORER_STATE);
  const { selectedId, inspectedId, sectionMm } = view;
  const mode = explorerMode(view);
  const [viewerState, setViewerState] = useState<ViewerState>("loading");
  const [announcement, setAnnouncement] = useState("");
  const reducedMotion = usePrefersReducedMotion();
  const { structures } = manifest;
  const selected = structures.find((s) => s.id === selectedId) ?? null;
  const corrections = selected ? manifest.displayCorrections.filter((c) => c.structureId === selected.id) : [];
  const groups = groupByCategory(structures);
  const [heart, vessels] = manifest.sources;
  const colours = manifest.limitations.find((entry) => entry.name === "Illustrative colours");
  const nameOf = useCallback((id: string | null) => structures.find((s) => s.id === id)?.name, [structures]);

  const select = useCallback(
    (id: string | null) => {
      // Selecting the structure being inspected again (a click on it in the model) changes nothing.
      if (inspectedId && id === inspectedId) return;
      dispatch({ type: "select", id });
      const name = nameOf(id);
      setAnnouncement(name ? `Selected: ${name}` : "Selection cleared");
    },
    [inspectedId, nameOf]
  );

  const inspect = useCallback(
    (id: string | null) => {
      if (!canInspect(id) || id === inspectedId) return;
      dispatch({ type: "inspect", id });
      setAnnouncement(
        `Inspecting ${nameOf(id)} in place. The other structures are faded. Press Escape to return to the whole heart.`
      );
    },
    [inspectedId, nameOf]
  );

  const exitInspect = useCallback(() => {
    if (!inspectedId) return;
    dispatch({ type: "exitInspect" });
    setAnnouncement(`Returned to the whole heart. ${nameOf(inspectedId)} is still selected.`);
  }, [inspectedId, nameOf]);

  const showSection = useCallback(() => {
    if (!canSection(inspectedId) || sectionMm !== null) return;
    dispatch({ type: "section", on: true });
    setAnnouncement(
      `Section shown: ${nameOf(inspectedId)} cut across its long axis, ${describeSectionPosition(LV_SECTION.defaultMm)}. ` +
        "Move the plane with the section position slider. Press Escape to remove the section."
    );
  }, [inspectedId, sectionMm, nameOf]);

  const exitSection = useCallback(() => {
    if (sectionMm === null) return;
    dispatch({ type: "section", on: false });
    setAnnouncement(`Section removed. Still inspecting ${nameOf(inspectedId)}.`);
  }, [inspectedId, sectionMm, nameOf]);

  const moveSection = useCallback((mm: number) => dispatch({ type: "moveSection", mm }), []);

  const resetSection = useCallback(() => {
    if (sectionMm === null) return;
    dispatch({ type: "resetSection" });
    setAnnouncement(`Section plane back at ${describeSectionPosition(LV_SECTION.defaultMm)}.`);
  }, [sectionMm]);

  // Escape anywhere on the page steps back one level: out of the section, then out of Inspect (the canvas lets it
  // through while inspecting).
  useEffect(() => {
    if (!inspectedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (sectionMm !== null) exitSection();
      else exitInspect();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inspectedId, sectionMm, exitInspect, exitSection]);

  const inspectable = selected !== null && canInspect(selected.id);
  const sectionable = selected !== null && mode !== "selected" && canSection(selected.id);

  return (
    <div className="hx" data-selected-id={selectedId ?? ""} data-mode={mode}>
      <header className="hx-intro">
        <p className="hx-eyebrow">3D Heart Explorer</p>
        <h1>The adult heart</h1>
        <p>
          A reference model of one adult male heart. Turn it, zoom in, and select a structure in the model or in the
          list to see its name.
        </p>
      </header>

      <div className="hx-layout">
        <Viewport
          modelUrl={manifest.asset.url}
          structures={structures}
          selectedId={selectedId}
          onSelect={select}
          onStateChange={setViewerState}
          reducedMotion={reducedMotion}
          inspectedId={inspectedId}
          onInspect={inspect}
          onExitInspect={exitInspect}
          inspectedGroupLabel={selected && inspectedId ? CATEGORY_LABELS[selected.category] : undefined}
          sectionMm={sectionMm}
          onSectionMove={moveSection}
          onSectionReset={resetSection}
          onExitSection={exitSection}
        />

        <aside className="hx-panel" aria-label="Structures">
          <section className="hx-details" aria-labelledby="hx-details-title">
            {selected ? (
              <>
                <p className="hx-details-kind">
                  {mode === "sectioning"
                    ? `Section · ${CATEGORY_SINGULAR[selected.category]}`
                    : mode === "inspecting"
                      ? `Inspecting · ${CATEGORY_SINGULAR[selected.category]}`
                      : CATEGORY_SINGULAR[selected.category]}
                </p>
                <h2 id="hx-details-title">{selected.name}</h2>
                {mode === "inspecting" && (
                  <p className="hx-details-note" data-inspect-note="">
                    Shown in place, exactly where it sits in the donor heart; the other structures are faded so you can
                    see it whole. Rotate and zoom to examine it.
                  </p>
                )}
                {mode === "sectioning" && sectionMm !== null && (
                  <p className="hx-details-note" data-section-note="">
                    Cut across its long axis, {describeSectionPosition(sectionMm).toLowerCase()}. The cut face is
                    computed from the donor surface and drawn in one flat colour: the model has a single surface for
                    the whole wall, so the cut does not show separate tissue layers such as myocardium, endocardium or
                    epicardium. Move the plane with the slider in the view.
                  </p>
                )}
                {selected.note && <p className="hx-details-note">{selected.note}</p>}
                {(inspectable || sectionable) && (
                  <div className="hx-actions">
                    {sectionable && (
                      <button
                        type="button"
                        className={mode === "sectioning" ? "hx-action hx-action--back" : "hx-action"}
                        onClick={() => (mode === "sectioning" ? exitSection() : showSection())}
                        aria-keyshortcuts={mode === "sectioning" ? "Escape" : undefined}
                      >
                        {mode === "sectioning" ? "Remove section" : "Section"}
                      </button>
                    )}
                    {inspectable && (
                      <button
                        type="button"
                        className={mode === "selected" ? "hx-action" : "hx-action hx-action--back"}
                        onClick={() => (mode === "selected" ? inspect(selected.id) : exitInspect())}
                        aria-keyshortcuts={mode === "inspecting" ? "Escape" : undefined}
                      >
                        {mode === "selected" ? "Inspect" : "Back to whole heart"}
                      </button>
                    )}
                  </div>
                )}
                <p className="hx-details-source">
                  Source {selected.meshes.length > 1 ? "meshes" : "mesh"}:{" "}
                  {selected.meshes.map((mesh) => (
                    <code key={mesh}>{mesh}</code>
                  ))}
                </p>
                {corrections.length > 0 && (
                  <p className="hx-details-source" data-source-label="">
                    Source label{corrections.length > 1 ? "s" : ""}:{" "}
                    {corrections.map((c) => (
                      <span key={c.mesh}>
                        “{c.label}” ({c.ontologyId}), shown here as “{c.displayName}”.{" "}
                      </span>
                    ))}
                  </p>
                )}
                <button type="button" className="hx-clear" onClick={() => select(null)}>
                  Clear selection
                </button>
              </>
            ) : (
              <>
                <h2 id="hx-details-title">No structure selected</h2>
                <p className="hx-details-note">
                  {viewerState === "ready" || viewerState === "loading"
                    ? "Select a structure in the model or in the list below."
                    : "The 3D view is not available, but you can still read about each structure from the list below."}
                </p>
              </>
            )}
          </section>

          <nav className="hx-list" aria-label="Heart structures">
            {colours && <p className="hx-list-note">{colours.text}</p>}
            {groups.map(({ category, items }) => (
              <section key={category} aria-labelledby={`hx-group-${category}`}>
                <h3 id={`hx-group-${category}`}>{CATEGORY_LABELS[category]}</h3>
                <ul>
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={item.id === selectedId}
                        data-structure-id={item.id}
                        onClick={() => select(item.id === selectedId ? null : item.id)}
                      >
                        <span
                          className="hx-swatch"
                          data-colour={structureColour(item)}
                          style={{ background: structureColour(item) }}
                          aria-hidden="true"
                        />
                        {item.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
        </aside>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      <footer className="hx-credit">
        <p>
          <strong>Illustrative reference anatomy</strong> from one adult male donor (the Visible Human Male). It is not
          your heart and not a diagnosis. Selected chambers and great vessels move slightly outward so they are easier
          to see; the aortic root and the surface vessels stay in place. Inspect shows the left ventricle in its original
          position with the other structures faded. Section hides the part of the left ventricle on one side of a
          movable plane and fills the cut with one flat colour exactly where the plane crosses the donor surface; the
          geometry itself is not changed, and nothing is added to or reshaped in it.
          The names and mesh mapping used here have not been reviewed by an anatomy expert for CardioVanta.
        </p>
        <p>
          Model: <a href={heart.doi}>{heart.title} {heart.version}</a> and{" "}
          <a href={vessels.doi}>{vessels.title} {vessels.version}</a> by {heart.creators.join(" and ")}, Human
          Reference Atlas (HuBMAP), licensed under <a href={heart.licenseUrl}>{heart.license}</a>. Modified for
          CardioVanta: structures extracted, recentred and cleaned, the source&apos;s &ldquo;aortic valve&rdquo; mesh
          shown unchanged as the aortic root, two display names corrected, and colours added. The Human Reference
          Atlas does not endorse CardioVanta.
        </p>
        <details>
          <summary>Model limitations: what this model does not show</summary>
          <ul>
            {manifest.excluded.map((entry) => (
              <li key={entry.name}>
                <strong>{entry.name}.</strong> {entry.reason}
              </li>
            ))}
            {manifest.limitations.map((entry) => (
              <li key={entry.name}>
                <strong>{entry.name}.</strong> {entry.text}
              </li>
            ))}
          </ul>
        </details>
      </footer>
    </div>
  );
}
