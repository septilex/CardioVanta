"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AnatomyStructure } from "../../../lib/explorer/types";
import { CATEGORY_NAMES, SECTIONS, STRUCTURES, groupStructures, shortName } from "./content";

/** On equal text matches, the structures a learner most likely means come first. */
const CATEGORY_RANK: Record<string, number> = { chamber: 0, valve: 1, "great-vessel": 2, septum: 3, "coronary-artery": 4, internal: 5, conduction: 6, "cardiac-vein": 7, fibrous: 8, pericardium: 9, fat: 10 };

export function matches(query: string): AnatomyStructure[] {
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

/** One field over all the parts of the heart: pressing it lists every part by group, typing narrows the list. */
export function PartFinder({ selectedId, onPick }: { selectedId: string | null; onPick(id: string): void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => matches(query), [query]);
  const searching = query.trim().length > 0;

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const pick = (id: string) => {
    setOpen(false);
    setQuery("");
    input.current?.blur();
    onPick(id);
  };
  const item = (s: AnatomyStructure) => (
    <li key={s.id}>
      <button type="button" aria-current={s.id === selectedId ? "true" : undefined} data-structure-id={s.id} onClick={() => pick(s.id)}>
        {shortName(s)}
      </button>
    </li>
  );

  return (
    <div
      className="fx-finder"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.preventDefault();
        setOpen(false);
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      {open && (
        <div className="fx-parts" id="fx-parts">
          {searching ? (
            results.length ? (
              <ul>{results.map(item)}</ul>
            ) : (
              <p role="status">No part is called “{query.trim()}”.</p>
            )
          ) : (
            SECTIONS.flatMap((section) => section.groups).map((g) => (
              <section key={g.category} aria-label={g.label}>
                <h3>{g.label}</h3>
                <ul>{groupStructures(g.category).map(item)}</ul>
              </section>
            ))
          )}
        </div>
      )}
      <label>
        Name
        <input
          ref={input}
          type="text"
          autoComplete="off"
          placeholder={`Any of ${STRUCTURES.length} parts`}
          value={query}
          aria-expanded={open}
          aria-controls="fx-parts"
          role="combobox"
          aria-autocomplete="list"
          data-testid="fx-search"
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) pick(results[0].id);
          }}
        />
      </label>
    </div>
  );
}
