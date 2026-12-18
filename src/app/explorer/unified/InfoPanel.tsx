"use client";

import { ChevronDown } from "lucide-react";
import type { AnatomyStructure, ChamberId } from "../../../lib/explorer/types";
import { CATEGORY_NAMES, CONTACT_METHOD, INTERIOR, MANIFEST, MODEL_GEOMETRY_NOTE, MODEL_MEASUREMENTS, PROXIMITY_NOTE, contactsOf, shortName } from "./content";
import { FACT_LABELS, factsOf, partsOf, type FactSource } from "./facts";

export function StructureInfo({
  s,
  isolated,
  onShowInside,
  onIsolate,
  onGo,
}: {
  s: AnatomyStructure;
  isolated: boolean;
  /** Absent when no Inside or Cut view shows the structure. */
  onShowInside?: () => void;
  onIsolate(): void;
  /** Select another structure and fly to it; `from` is the chamber whose opening should show it. */
  onGo(id: string, from?: ChamberId): void;
}) {
  const facts = factsOf(s);
  const inside = INTERIOR.find((r) => r.id === s.id);
  return (
    <>
      <header>
        <p className="ux-kind">{CATEGORY_NAMES[s.category]}</p>
        <h2 className="ux-title">{shortName(s)}</h2>
        <p className="ux-summary">{facts?.summary ?? s.description ?? "Description pending: no reference cleared for CardioVanta covers this structure yet."}</p>
      </header>
      <div className="ux-actions">
        {onShowInside && (
          <button type="button" className="ux-btn ux-btn--primary" onClick={onShowInside}>
            Show inside
          </button>
        )}
        <button type="button" className="ux-btn" onClick={onIsolate} data-testid="ux-isolate">
          {isolated ? "Show all" : "Isolate"}
        </button>
      </div>
      {!!facts?.rows.length && (
        <dl className="ux-facts">
          {facts.rows.map(([kind, value]) => (
            <div key={kind}>
              <dt>{FACT_LABELS[kind]}</dt>
              <dd>
                {partsOf(value).map((p, i) =>
                  p.id ? (
                    <button key={i} type="button" className="ux-link" data-link={p.id} onClick={() => onGo(p.id!)}>
                      {p.text}
                    </button>
                  ) : (
                    p.text
                  )
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {inside && (
        <div>
          <h3>Inside it</h3>
          <ul className="ux-chips">
            {inside.parts.map((p) => (
              <li key={p.id}>
                <button type="button" data-chip={p.id} onClick={() => onGo(p.id, inside.id)}>
                  {p.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {facts?.key && (
        <p className="ux-key">
          <strong>Key point.</strong> {facts.key}
        </p>
      )}
      <Sources s={s} facts={facts?.sources} />
      <About s={s} onGo={onGo} />
    </>
  );
}

/** The pages the facts were checked on, or the page a description is quoted from. */
function Sources({ s, facts }: { s: AnatomyStructure; facts?: FactSource[] }) {
  const quoted = !facts && s.descriptionWording !== "cardiovanta";
  const list = facts ?? (s.description ? s.descriptionSources ?? (s.descriptionSource ? [s.descriptionSource] : []) : []);
  if (!list.length) return null;
  return (
    <p className="ux-sources">
      {quoted ? "Quoted from: " : "Sources: "}
      {list.map((src, i) => (
        <span key={src.url}>
          {i > 0 && " · "}
          <a href={src.url} target="_blank" rel="noreferrer">
            {src.title.replace(/\s*\((?:CC BY 4\.0|facts checked; no text copied)\)$/, "")}
          </a>
        </span>
      ))}
    </p>
  );
}

/** Where this part of the model comes from: BodyParts3D, or constructed from cited descriptions. */
function About({ s, onGo }: { s: AnatomyStructure; onGo(id: string): void }) {
  const corrections = MANIFEST.displayCorrections.filter((c) => c.structureId === s.id);
  const near = contactsOf(s.id);
  const measures = MODEL_MEASUREMENTS[s.id] ?? [];
  return (
    <details className="ux-about">
      <summary>
        About this part of the model <ChevronDown aria-hidden="true" size={16} />
      </summary>
      <p>
        <strong>{s.source === "constructed" ? "Constructed. " : "From BodyParts3D. "}</strong>
        {s.provenance?.basis}
      </p>
      {corrections.map((c) => (
        <p key={c.mesh}>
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
      {measures.length > 0 && (
        <>
          <h3>Model geometry</h3>
          {measures.map((m) => (
            <p key={m.label}>
              {m.label}: <strong>{m.value}</strong>
            </p>
          ))}
          <p className="ux-fine">{MODEL_GEOMETRY_NOTE}</p>
        </>
      )}
      {near.length > 0 && (
        <>
          <h3>Mesh proximity</h3>
          <ul className="ux-chips">
            {near.slice(0, 12).map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => onGo(n.id)}>
                  {shortName(n)}
                </button>
              </li>
            ))}
          </ul>
          <p className="ux-fine">
            {PROXIMITY_NOTE} {CONTACT_METHOD}
          </p>
        </>
      )}
    </details>
  );
}

/** Nothing selected. */
export function HeartInfo() {
  return (
    <header>
      <h2 className="ux-title">Select a structure</h2>
      <p className="ux-summary">Choose a part on the heart or in the list to read about it.</p>
    </header>
  );
}
