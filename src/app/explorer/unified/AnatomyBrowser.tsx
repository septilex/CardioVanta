"use client";

import { ChevronDown, Layers, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AnatomyStructure } from "../../../lib/explorer/types";
import { CATEGORY_NAMES, SECTIONS, STRUCTURES, groupStructures, shortName, type SectionId } from "./content";
import { SECTION_ICONS } from "./icons";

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

/** Every structure of the heart, by category, with a search over all of them. */
export function AnatomyBrowser({
  open,
  onOpen,
  selectedId,
  onPick,
}: {
  open: SectionId | null;
  onOpen(id: SectionId | null): void;
  selectedId: string | null;
  onPick(id: string): void;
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
    <aside className="ux-browser" aria-label="Heart Anatomy">
      <h2>
        <Layers aria-hidden="true" size={20} strokeWidth={1.6} /> Heart Anatomy
      </h2>
      <div className="ux-search">
        <Search aria-hidden="true" size={17} strokeWidth={1.75} />
        <input
          type="search"
          placeholder="Search heart anatomy…"
          aria-label="Search heart anatomy"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) onPick(results[0].id);
            if (e.key === "Escape") setQuery("");
          }}
          data-testid="ux-search"
        />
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
            const Icon = SECTION_ICONS[section.id];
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
                  <Icon aria-hidden="true" size={19} strokeWidth={1.6} />
                  <span>{section.label}</span>
                  <ChevronDown aria-hidden="true" size={17} />
                </button>
                <div id={`ux-cat-${section.id}`} className="ux-cat-body" hidden={!isOpen}>
                  {section.groups.map((g) => (
                    <div key={g.category}>
                      {section.groups.length > 1 && <h3>{g.label}</h3>}
                      <ul className="ux-items">{groupStructures(g.category).map(item)}</ul>
                    </div>
                  ))}
                  {section.soon && <p className="ux-cat-soon">{section.soon}: coming soon.</p>}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
