"use client";

import { plainProvenance } from "../../lib/explorer/provenanceText";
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
import {
  CATEGORY_LABELS,
  CATEGORY_SINGULAR,
  HEART_MANIFEST,
  MODEL_VARIANTS,
  listGroups,
  type ModelVariant,
} from "../../lib/explorer/manifest";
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
  /**
   * Offer the switch between the realism heart and the original HRA donor heart (the realism heart first; the HRA
   * heart is the rollback, also reachable with ?model=hra). Without it, `manifest` is shown on its own.
   */
  modelSwitch?: boolean;
}

export function HeartExplorer({ manifest: fixedManifest = HEART_MANIFEST, Viewport = DynamicViewport, modelSwitch = false }: HeartExplorerProps) {
  // Anatomy v3 first; the v2 realism heart (animated), realism v1 and the HRA donor heart stay selectable.
  const [variant, setVariant] = useState<ModelVariant>("anatomy-v3");
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("model");
    // Read after hydration on purpose: the page is prerendered, so the server cannot know the query string.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (modelSwitch && asked && asked in MODEL_VARIANTS) setVariant(asked as ModelVariant);
  }, [modelSwitch]);
  const manifest = modelSwitch ? MODEL_VARIANTS[variant].manifest : fixedManifest;
  /** Anatomy v3: realism-style tissue rendering, but static, every structure inspectable, grouped by layer. */
  const anatomy = manifest.variant === "anatomy";
  const realism = manifest.variant === "realism" || anatomy;
  const inspectableHere = useCallback(
    (id: string | null | undefined): id is string => (anatomy ? typeof id === "string" && manifest.structures.some((s) => s.id === id) : canInspect(id)),
    [anatomy, manifest]
  );
  // The single source of truth for what the explorer shows (explorerState.ts); the 3D engine mirrors it.
  const [view, dispatch] = useReducer(explorerReducer, INITIAL_EXPLORER_STATE);
  const switchModel = useCallback((next: ModelVariant) => {
    setVariant(next);
    // Structure ids differ between the models, so the selection starts afresh.
    dispatch({ type: "select", id: null });
  }, []);
  const { selectedId, inspectedId, sectionMm } = view;
  const mode = explorerMode(view);
  const [viewerState, setViewerState] = useState<ViewerState>("loading");
  const [announcement, setAnnouncement] = useState("");
  const reducedMotion = usePrefersReducedMotion();
  const { structures } = manifest;
  const selected = structures.find((s) => s.id === selectedId) ?? null;
  const corrections = selected ? manifest.displayCorrections.filter((c) => c.structureId === selected.id) : [];
  const groups = listGroups(manifest);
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
      if (!inspectableHere(id) || id === inspectedId) return;
      dispatch({ type: "inspect", id, any: anatomy });
      setAnnouncement(
        `Inspecting ${nameOf(id)} in place. The other structures are faded. Press Escape to return to the whole heart.`
      );
    },
    [inspectedId, nameOf, inspectableHere, anatomy]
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

  const inspectable = selected !== null && inspectableHere(selected.id);
  const sectionable = selected !== null && mode !== "selected" && canSection(selected.id);

  return (
    <div className="hx" data-selected-id={selectedId ?? ""} data-mode={mode}>
      <header className="hx-intro-row">
        <div className="hx-intro">
          <p className="hx-eyebrow">3D Heart Explorer</p>
          <h1>The adult heart</h1>
          <p>
            {anatomy
              ? "A teaching model of the adult heart's anatomy, inside and out, built on the BodyParts3D heart. Turn it, zoom in, select any structure in the model or the list, and Inspect it in place."
              : realism
              ? "A detailed educational model of an adult male heart, built on the Human Reference Atlas. Turn it, zoom in, and select a structure in the model or in the list to see its name."
              : "A reference model of one adult male heart. Turn it, zoom in, and select a structure in the model or in the list to see its name."}
          </p>
        </div>
        {modelSwitch && (
          <div className="hx-model-switch" role="radiogroup" aria-label="Heart model">
            {(Object.keys(MODEL_VARIANTS) as ModelVariant[]).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={variant === key}
                data-model={key}
                onClick={() => variant !== key && switchModel(key)}
              >
                {MODEL_VARIANTS[key].label}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="hx-layout">
        <Viewport
          modelUrl={manifest.asset.url}
          variant={realism ? "realism" : "hra"}
          animated={!anatomy}
          frame={manifest.frame}
          provenance={modelSwitch ? MODEL_VARIANTS[variant].provenance : realism ? MODEL_VARIANTS.realism.provenance : MODEL_VARIANTS.hra.provenance}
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
                    Shown in place, exactly where it sits in the {anatomy ? "model" : "donor heart"}; the other structures
                    are faded so you can see it whole. Rotate and zoom to examine it.
                  </p>
                )}
                {mode === "sectioning" && sectionMm !== null && (
                  <p className="hx-details-note" data-section-note="">
                    {realism ? (
                      <>
                        The whole heart is cut across the left ventricle&apos;s long axis,{" "}
                        {describeSectionPosition(sectionMm).toLowerCase()}, showing the constructed interior: muscles,
                        septa, valves and chordae. The cut faces are coloured by tissue (muscle, epicardial fat, coronary arteries
                        and veins, valves, chordae); the walls of the great vessels share the muscle colour. Move the
                        plane with the slider in the view.
                      </>
                    ) : (
                      <>
                        Cut across its long axis, {describeSectionPosition(sectionMm).toLowerCase()}. The cut face is
                        computed from the {anatomy ? "model's" : "donor"} surface and drawn in one flat colour: the model has a single surface for
                        the whole wall, so the cut does not show separate tissue layers such as myocardium, endocardium
                        or epicardium. Move the plane with the slider in the view.
                      </>
                    )}
                  </p>
                )}
                {selected.note && <p className="hx-details-note">{selected.note}</p>}
                {anatomy && (
                  <p className="hx-details-note" data-description={selected.description ? "sourced" : "pending"}>
                    {selected.description ? (
                      <>
                        {selected.description}{" "}
                        {selected.descriptionSource && (
                          <a className="hx-description-source" href={selected.descriptionSource.url} target="_blank" rel="noreferrer">
                            {selected.descriptionSource.title}
                          </a>
                        )}
                      </>
                    ) : (
                      "Description pending."
                    )}
                  </p>
                )}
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
                {selected.provenance ? (
                  <div className="hx-details-source" data-provenance={selected.provenance.kind}>
                    <p>{plainProvenance(selected)}</p>
                    <details className="hx-source-details">
                      <summary>Source details</summary>
                      <p>
                        {selected.provenance.kind === "constructed"
                          ? "Constructed"
                          : selected.source === "bodyparts3d"
                            ? selected.provenance.kind === "derived"
                              ? "Derived from BodyParts3D"
                              : "Sourced from BodyParts3D"
                            : "Derived from the HRA donor"}
                        :{" "}
                        {selected.provenance.basis}
                        {selected.provenance.sourceMeshes?.length ? (
                          <>
                            {" "}
                            (source {selected.provenance.sourceMeshes.length > 1 ? "meshes" : "mesh"}{" "}
                            {selected.provenance.sourceMeshes.map((mesh) => (
                              <code key={mesh}>{mesh}</code>
                            ))}
                            )
                          </>
                        ) : null}
                      </p>
                      {selected.provenance.references?.length ? (
                        <ul className="hx-source-refs" aria-label="References">
                          {selected.provenance.references.map((ref) => (
                            <li key={ref}>{ref}</li>
                          ))}
                        </ul>
                      ) : null}
                    </details>
                  </div>
                ) : (
                  <p className="hx-details-source">
                    Source {selected.meshes.length > 1 ? "meshes" : "mesh"}:{" "}
                    {selected.meshes.map((mesh) => (
                      <code key={mesh}>{mesh}</code>
                    ))}
                  </p>
                )}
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
            {groups.map(({ key, label, items }) => (
              <section key={key} aria-labelledby={`hx-group-${key}`}>
                <h3 id={`hx-group-${key}`}>{label}</h3>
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
        {anatomy ? (
          <>
            <p data-testid="hx-anatomy-credit">
              <strong>Educational composite model.</strong> Its shape comes from the BodyParts3D heart, used under CC BY 4.0.
              Structures that BodyParts3D does not contain were modelled in Blender from cited anatomy descriptions; each
              one is labelled as constructed. It is not a single-donor reconstruction, it is not your heart and it is not a
              diagnosis. Colours are illustrative. It has not been reviewed by an anatomy expert for CardioVanta. This model
              does not beat: the heartbeat, valve motion and blood flow are on the v2 realism model, which you can select
              above.
            </p>
            <p>
              {manifest.libraryCitation} (<a href={heart.metadata}>licence</a>,{" "}
              <a href={heart.url}>download</a>). Modified for CardioVanta. The Database Center for Life Science does not
              endorse CardioVanta.
            </p>
            <details>
              <summary>Model notes: what is sourced and what is constructed</summary>
              <ul>
                {manifest.limitations.map((entry) => (
                  <li key={entry.name}>
                    <strong>{entry.name}.</strong> {entry.text}
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : realism ? (
          <>
            <p data-testid="hx-realism-credit">
              <strong>Composite educational model</strong> based on the Human Reference Atlas male heart (CC BY 4.0)
              and textbook anatomy: not a single-donor reconstruction, not your heart and not a diagnosis. Chambers and
              great vessels are re-meshed from the HRA donor surfaces; structures the donor data does not contain
              (such as the epicardial fat) are constructed and labelled as constructed. Colours and surface detail are
              procedural, not scanned or histological tissue. Not reviewed by an anatomy expert for CardioVanta.
            </p>
            <p>
              Based on <a href={heart.doi}>{heart.title} {heart.version}</a> and{" "}
              <a href={vessels.doi}>{vessels.title} {vessels.version}</a> by {heart.creators.join(" and ")}, Human
              Reference Atlas (HuBMAP), licensed under <a href={heart.licenseUrl}>{heart.license}</a>; modified for
              CardioVanta. The Human Reference Atlas does not endorse CardioVanta. Switch to the HRA donor heart above to
              see the unmodified donor geometry.
            </p>
            <details>
              <summary>Model notes: what is sourced and what is constructed</summary>
              <ul>
                {manifest.limitations.map((entry) => (
                  <li key={entry.name}>
                    <strong>{entry.name}.</strong> {entry.text}
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <>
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
          </>
        )}
      </footer>
    </div>
  );
}
