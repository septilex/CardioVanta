"use client";

import { Box, ChevronDown, Heart, Info, Layers, Link2, LogIn, LogOut, MoveHorizontal, Scissors, type LucideIcon } from "lucide-react";
import type { AnatomyStructure } from "../../../lib/explorer/types";
import {
  CATEGORY_NAMES,
  CONTACT_METHOD,
  CUTS,
  MANIFEST,
  MODEL_GEOMETRY_NOTE,
  MODEL_MEASUREMENTS,
  PROXIMITY_NOTE,
  SECTION_OF_CATEGORY,
  STRUCTURES,
  contactsOf,
  shortName,
  thumbOf,
} from "./content";
import { FACT_LABELS, factsOf, type FactKind, type FactSource } from "./facts";
import { SECTION_ICONS } from "./icons";

const FACT_ICONS: Record<FactKind, LucideIcon> = { role: Heart, wall: Layers, receives: LogIn, sends: LogOut, between: MoveHorizontal };

export function StructureInfo({ s, onPick, onShare }: { s: AnatomyStructure; onPick(id: string): void; onShare(): void }) {
  const facts = factsOf(s);
  const corrections = MANIFEST.displayCorrections.filter((c) => c.structureId === s.id);
  const near = contactsOf(s.id);
  const measures = MODEL_MEASUREMENTS[s.id] ?? [];
  const CategoryIcon = SECTION_ICONS[SECTION_OF_CATEGORY[s.category]];
  return (
    <>
      <header className="ux-info-head">
        <div>
          <p className="ux-kind">
            <CategoryIcon aria-hidden="true" size={19} strokeWidth={1.6} /> {s.category === "chamber" ? "Heart Chamber" : CATEGORY_NAMES[s.category]}
          </p>
          <h2>{shortName(s)}</h2>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- small static renders of this model */}
        <img src={thumbOf(s.id)} alt="" width={96} height={96} />
      </header>
      <p className="ux-summary">{facts?.summary ?? s.description ?? "Description pending: no reference cleared for CardioVanta covers this structure yet."}</p>
      {facts && (
        <dl className="ux-facts">
          {facts.rows.map(([kind, value]) => {
            const Icon = FACT_ICONS[kind];
            return (
              <div key={kind}>
                <dt>
                  <Icon aria-hidden="true" size={16} strokeWidth={1.7} /> {FACT_LABELS[kind]}
                </dt>
                <dd>{value}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {facts?.key && (
        <div className="ux-key">
          <Info aria-hidden="true" size={22} strokeWidth={1.6} />
          <div>
            <h3>Key point</h3>
            <p>{facts.key}</p>
          </div>
        </div>
      )}
      <Sources s={s} facts={facts?.sources} />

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
                  <button type="button" onClick={() => onPick(n.id)}>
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
      <button type="button" className="ux-share" onClick={onShare}>
        <Link2 aria-hidden="true" size={15} /> Copy link
      </button>
    </>
  );
}

/** Where the explanation comes from: CardioVanta's own wording of checked facts, or a quoted excerpt. */
function Sources({ s, facts }: { s: AnatomyStructure; facts?: FactSource[] }) {
  const own = !!facts || s.descriptionWording === "cardiovanta";
  const list = facts ?? (s.description ? s.descriptionSources ?? (s.descriptionSource ? [s.descriptionSource] : []) : []);
  if (!list.length) return null;
  return (
    <p className="ux-sources">
      {own ? "Written by CardioVanta; facts checked on " : "Quoted from "}
      {list.map((src, i) => (
        <span key={src.url}>
          {i > 0 && (i === list.length - 1 ? " and " : ", ")}
          <a href={src.url} target="_blank" rel="noreferrer">
            {src.title.replace(/\s*\((?:CC BY 4\.0|facts checked; no text copied)\)$/, "")}
          </a>
        </span>
      ))}
      .
    </p>
  );
}

/** Nothing selected: what this heart is. */
export function HeartInfo() {
  const sourced = STRUCTURES.filter((x) => x.source === "bodyparts3d").length;
  return (
    <>
      <header className="ux-info-head">
        <div>
          <p className="ux-kind">
            <Heart aria-hidden="true" size={19} strokeWidth={1.6} /> Whole heart
          </p>
          <h2>The Adult Heart</h2>
        </div>
      </header>
      <p className="ux-summary">Select a structure on the model, or choose one from Heart Anatomy, to read about it.</p>
      <dl className="ux-facts">
        <div>
          <dt>
            <Layers aria-hidden="true" size={16} /> Structures
          </dt>
          <dd>{STRUCTURES.length} you can select</dd>
        </div>
        <div>
          <dt>
            <Box aria-hidden="true" size={16} /> Shape
          </dt>
          <dd>
            {sourced} from BodyParts3D, {STRUCTURES.length - sourced} constructed
          </dd>
        </div>
        <div>
          <dt>
            <Scissors aria-hidden="true" size={16} /> Cuts
          </dt>
          <dd>{CUTS.length} cross-sections</dd>
        </div>
      </dl>
    </>
  );
}
