/**
 * @jest-environment node
 *
 * The unified Explorer has one canonical heart (anatomy v3). Its sidebar, labels, contacts and thumbnails must all
 * refer to structure ids that exist in that heart's manifest, so a later layer, flow or motion view can reuse them.
 */
import fs from "node:fs";
import path from "node:path";
import contacts from "../src/content/anatomy/heart-anatomy-v3.contacts.json";
import { BY_ID, CUTS, MODES, OVERVIEW_LABELS, SECTIONS, SECTION_OF_CATEGORY, STRUCTURES, contactsOf, sectionStructures, thumbOf, cutThumbOf } from "../src/app/explorer/unified/content";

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

  it("marks unfinished modes as coming soon instead of pretending they work", () => {
    const working = MODES.filter((m) => !m.soon).map((m) => m.id);
    expect(working).toEqual(["3d", "cross-section"]);
  });
});
