/**
 * @jest-environment node
 *
 * The unified Explorer has one canonical heart (anatomy v3). Its sidebar, labels, contacts and thumbnails must all
 * refer to structure ids that exist in that heart's manifest, so a later layer, flow or motion view can reuse them.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import contacts from "../src/content/anatomy/heart-anatomy-v3.contacts.json";
import { BY_ID, CUTS, DEFAULT_STRUCTURE, INTERIOR, LEARN_CARDS, MANIFEST, MODEL_MEASUREMENTS, MODES, PROXIMITY_NOTE, OVERVIEW_LABELS, SECTIONS, SECTION_OF_CATEGORY, STRUCTURES, contactsOf, sectionStructures, thumbOf, cutThumbOf, cardImageOf } from "../src/app/explorer/unified/content";
import { FACT_IDS, factsOf } from "../src/app/explorer/unified/facts";

const publicDir = path.join(__dirname, "..", "public");

describe("unified Explorer content", () => {
  it("ships the model the structure list was made for (its hash also versions the model's address)", () => {
    const file = fs.readFileSync(path.join(__dirname, "..", "public", MANIFEST.asset.url));
    expect(createHash("sha256").update(file).digest("hex")).toBe(MANIFEST.asset.sha256);
  });

  it("lists every structure exactly once in the Heart Anatomy browser", () => {
    const listed = SECTIONS.flatMap((section) => sectionStructures(section).map((s) => s.id));
    expect([...listed].sort()).toEqual(STRUCTURES.map((s) => s.id).sort());
    for (const s of STRUCTURES) expect(SECTIONS.map((x) => x.id)).toContain(SECTION_OF_CATEGORY[s.category]);
    expect(BY_ID.has(DEFAULT_STRUCTURE)).toBe(true);
  });

  it("cites a US government page for every explanation, and states no dimensions they do not give", () => {
    for (const id of FACT_IDS) expect(BY_ID.has(id)).toBe(true);
    for (const s of STRUCTURES) {
      const facts = factsOf(s);
      if (!facts) continue;
      expect(facts.sources.length).toBeGreaterThan(0);
      for (const src of facts.sources) expect(src.url).toMatch(/^https:\/\/(training\.seer\.cancer\.gov|www\.nhlbi\.nih\.gov)\//);
      expect(JSON.stringify([facts.summary, facts.rows, facts.key])).not.toMatch(/\d\s*(mm|cm|bpm|%)/);
    }
  });

  it("labels only structures that exist", () => {
    for (const l of OVERVIEW_LABELS) expect(BY_ID.has(l.id)).toBe(true);
  });

  it("lists contacts measured on this model, between real structures, both ways", () => {
    const table = (contacts as { contacts: Record<string, { id: string }[]> }).contacts;
    for (const [id, list] of Object.entries(table)) {
      expect(BY_ID.has(id)).toBe(true);
      for (const c of list) {
        expect(BY_ID.has(c.id)).toBe(true);
        expect(contactsOf(id).map((s) => s.id)).toContain(c.id);
        expect(contactsOf(c.id).map((s) => s.id)).toContain(id);
      }
    }
    expect(contactsOf("left-ventricle").map((s) => s.id)).toContain("left-atrium");
  });

  it("has a rendered thumbnail for every structure and cut", () => {
    for (const s of STRUCTURES) expect(fs.existsSync(path.join(publicDir, thumbOf(s.id)))).toBe(true);
    for (const c of CUTS) expect(fs.existsSync(path.join(publicDir, cutThumbOf(c.id)))).toBe(true);
    for (const c of LEARN_CARDS) expect(fs.existsSync(path.join(publicDir, cardImageOf(c.id)))).toBe(true);
  });

  it("calls measured mesh contact proximity, not anatomical relations", () => {
    expect(PROXIMITY_NOTE).toMatch(/not an established anatomical relationship/);
    for (const list of Object.values(MODEL_MEASUREMENTS)) for (const m of list) expect(m.label).toMatch(/^Mesh /);
  });

  it("marks the septum explanation as CardioVanta's wording and cites every page its facts were checked on", () => {
    const septum = BY_ID.get("interventricular-septum")!;
    expect(septum.descriptionWording).toBe("cardiovanta");
    expect(septum.descriptionSources?.map((s) => s.url)).toEqual([
      "https://en.wikipedia.org/wiki/Interventricular_septum",
      "https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy",
    ]);
    // Every other description is still an excerpt from the one page it cites.
    for (const s of STRUCTURES) if (s.description && s.id !== septum.id) expect(s.descriptionWording).toBe("excerpt");
  });

  it("opens all four chambers of the one heart, with only structures that exist", () => {
    expect(INTERIOR.map((c) => c.id).sort()).toEqual(["left-atrium", "left-ventricle", "right-atrium", "right-ventricle"]);
    for (const c of INTERIOR) {
      for (const l of c.labels) expect(BY_ID.has(l.id)).toBe(true);
      expect(new Set(c.parts.map((p) => p.id)).size).toBe(c.parts.length);
      for (const p of c.parts) for (const id of p.structures) expect(BY_ID.has(id)).toBe(true);
    }
    for (const [chamber, chordae] of [["left-ventricle", "mitral-chordae-tendineae"], ["right-ventricle", "tricuspid-chordae-tendineae"]]) {
      expect(INTERIOR.find((c) => c.id === chamber)!.parts.flatMap((p) => p.structures)).toContain(chordae);
    }
  });

  it("marks unfinished modes as coming soon instead of pretending they work", () => {
    const working = MODES.filter((m) => !m.soon).map((m) => m.id);
    expect([...working].sort()).toEqual(["cross-section", "exterior", "internal"]);
    expect(LEARN_CARDS.filter((c) => !c.soon).map((c) => c.id)).toEqual(["inside"]);
  });
});
