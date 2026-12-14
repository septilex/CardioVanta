/**
 * @jest-environment node
 *
 * The unified Explorer has one canonical heart (anatomy v3). Its sidebar, labels, contacts and thumbnails must all
 * refer to structure ids that exist in that heart's manifest, so a later layer, flow or motion view can reuse them.
 */
import fs from "node:fs";
import path from "node:path";
import contacts from "../src/content/anatomy/heart-anatomy-v3.contacts.json";
import { BY_ID, CUTS, INFO_TABS, MODEL_MEASUREMENTS, MODES, PROXIMITY_NOTE, OVERVIEW_LABELS, SECTIONS, SECTION_OF_CATEGORY, STRUCTURES, contactsOf, sectionStructures, thumbOf, cutThumbOf } from "../src/app/explorer/unified/content";

const publicDir = path.join(__dirname, "..", "public");

describe("unified Explorer content", () => {
  it("files every structure under a working sidebar section", () => {
    for (const s of STRUCTURES) {
      const section = SECTIONS.find((x) => x.id === SECTION_OF_CATEGORY[s.category]);
      expect(section).toBeDefined();
      expect(section!.soon).toBeUndefined();
      expect(sectionStructures(section!).map((x) => x.id)).toContain(s.id);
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
  });

  it("calls measured mesh contact proximity, not anatomical relations", () => {
    expect(INFO_TABS.find((t) => t.id === "relations")!.label).toBe("Mesh proximity");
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

  it("marks unfinished modes as coming soon instead of pretending they work", () => {
    const working = MODES.filter((m) => !m.soon).map((m) => m.id);
    expect(working).toEqual(["3d", "cross-section"]);
  });
});
