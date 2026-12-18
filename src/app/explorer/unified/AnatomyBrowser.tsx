"use client";

import { Minus, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AnatomyStructure } from "../../../lib/explorer/types";
import { CATEGORY_NAMES, MANIFEST, SECTIONS, STRUCTURES, groupStructures, shortName, type SectionId } from "./content";

/** On equal text matches, the structures a learner most likely means come first. */
const CATEGORY_RANK: Record<string, number> = { chamber: 0, valve: 1, "great-vessel": 2, septum: 3, "coronary-artery": 4, internal: 5, conduction: 6, "cardiac-vein": 7, fibrous: 8, pericardium: 9, fat: 10 };

function matches(query: string): AnatomyStructure[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  return STRUCTURES.map((s) => {
    const hay = `${s.name} ${s.id.replace(/-/g, " ")} ${CATEGORY_NAMES[s.category]}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return null;
    const name = s.name.toLowerCase();
    return { s, score: name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2 };
  })
    .filter((m): m is { s: AnatomyStructure; score: number } => m !== null)
    .sort((a, b) => a.score - b.score || (CATEGORY_RANK[a.s.category] ?? 11) - (CATEGORY_RANK[b.s.category] ?? 11) || a.s.name.length - b.s.name.length)
    .map((m) => m.s);
}

/** The structure tree: every structure of the heart by group, with a search over all of them. A drawer on narrower windows. */
export function AnatomyBrowser({
  open,
  onOpen,
  selectedId,
  onPick,
  drawerOpen,
  onClose,
}: {
  open: SectionId | null;
  onOpen(id: SectionId | null): void;
  selectedId: string | null;
  onPick(id: string): void;
  drawerOpen: boolean;
  onClose(): void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => matches(query), [query]);
  const listRef = useRef<HTMLDivElement>(null);
  const searching = query.trim().length > 0;

  // Keep the selected structure in view in the list, without scrolling the page.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>("[aria-current=true]");
    if (!list || !item) return;
    const a = list.getBoundingClientRect();
    const b = item.getBoundingClientRect();
    if (b.top < a.top || b.bottom > a.bottom) list.scrollTop += b.top - a.top - a.height / 2;
  }, [selectedId, open, searching]);

  const item = (s: AnatomyStructure) => (
    <li key={s.id}>
      <button type="button" aria-current={s.id === selectedId ? "true" : undefined} data-structure-id={s.id} onClick={() => onPick(s.id)}>
        {shortName(s)}
      </button>
    </li>
  );

  return (
    <aside id="ux-tree" className="ux-browser" aria-label="Structures" data-open={drawerOpen}>
      <div className="ux-search">
        <Search aria-hidden="true" size={17} strokeWidth={1.75} />
        <input
          type="search"
          placeholder="Find a structure"
          aria-label="Find a structure"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) onPick(results[0].id);
            if (e.key === "Escape" && query) {
              e.preventDefault();
              e.nativeEvent.stopImmediatePropagation();
              setQuery("");
            }
          }}
          data-testid="ux-search"
        />
        <button type="button" className="ux-ctl ux-drawer-close" onClick={onClose} aria-label="Close the structure list">
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      <div className="ux-browser-list" ref={listRef}>
        {searching ? (
          <>
            <p className="ux-count" role="status">
              {results.length ? `${results.length} ${results.length === 1 ? "structure" : "structures"}` : `No structure matches “${query.trim()}”.`}
            </p>
            <ul className="ux-items">{results.map(item)}</ul>
          </>
        ) : (
          SECTIONS.map((section) => {
            const isOpen = open === section.id;
            return (
              <div key={section.id} data-section={section.id}>
                <button
                  type="button"
                  className="ux-cat-head"
                  aria-expanded={isOpen}
                  aria-controls={`ux-cat-${section.id}`}
                  onClick={() => onOpen(isOpen ? null : section.id)}
                >
                  <span>{section.label}</span>
                  {isOpen ? <Minus aria-hidden="true" size={14} /> : <Plus aria-hidden="true" size={14} />}
                </button>
                <div id={`ux-cat-${section.id}`} className="ux-cat-body" hidden={!isOpen}>
                  {section.groups.map((g) => (
                    <div key={g.category}>
                      {section.groups.length > 1 && <h3>{g.label}</h3>}
                      <ul className="ux-items">{groupStructures(g.category).map(item)}</ul>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
      <p className="ux-credit">
        Educational composite model. Shape from BodyParts3D (
        <a href={MANIFEST.sources[0].licenseUrl ?? MANIFEST.sources[0].metadata} target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
        ); some parts constructed from cited sources. Not your heart and not a diagnosis.
      </p>
    </aside>
  );
}
