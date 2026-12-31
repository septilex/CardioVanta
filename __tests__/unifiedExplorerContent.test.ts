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
import { BY_ID, CUTS, INTERIOR, MANIFEST, MODEL_MEASUREMENTS, PROXIMITY_NOTE, SECTIONS, SECTION_OF_CATEGORY, STRUCTURES, contactsOf, isInner, sectionStructures, thumbOf, cutThumbOf, viewOf } from "../src/app/explorer/unified/content";
import views from "../src/content/anatomy/heart-anatomy-v3.views.json";
import { LAYERS, MODES, OPENINGS, PINS } from "../src/app/explorer/unified/modes";
import { FACT_IDS, NO_EXPLANATION, factsOf, neighboursOf, partsOf } from "../src/app/explorer/unified/facts";

const publicDir = path.join(__dirname, "..", "public");

describe("unified Explorer content", () => {
  it("ships the model the structure list was made for (its hash also versions the model's address)", () => {
    const file = fs.readFileSync(path.join(__dirname, "..", "public", MANIFEST.asset.url));
    expect(createHash("sha256").update(file).digest("hex")).toBe(MANIFEST.asset.sha256);
  });

  it("lists every structure exactly once in the structure tree, in groups that are not empty", () => {
    const listed = SECTIONS.flatMap((section) => sectionStructures(section).map((s) => s.id));
    expect([...listed].sort()).toEqual(STRUCTURES.map((s) => s.id).sort());
    for (const s of STRUCTURES) expect(SECTIONS.map((x) => x.id)).toContain(SECTION_OF_CATEGORY[s.category]);
    for (const section of SECTIONS) expect(sectionStructures(section).length).toBeGreaterThan(0);
  });

  it("cites a US government page or an open-access paper for every explanation, and states no dimensions", () => {
    for (const id of FACT_IDS) expect(BY_ID.has(id)).toBe(true);
    for (const s of STRUCTURES) {
      const facts = factsOf(s);
      if (!facts) continue;
      expect(facts.sources.length).toBeGreaterThan(0);
      for (const src of facts.sources) expect(src.url).toMatch(/^https:\/\/(training\.seer\.cancer\.gov|www\.nhlbi\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov)\//);
      expect(JSON.stringify([facts.summary, facts.rows, facts.key])).not.toMatch(/\d\s*(mm|cm|bpm|%)/);
    }
  });

  it("links and labels only structures that exist", () => {
    for (const s of STRUCTURES) {
      for (const [, value] of factsOf(s)?.rows ?? []) {
        expect(partsOf(value).map((p) => p.text).join("")).not.toMatch(/[{}|]/);
        for (const p of partsOf(value)) if (p.id) expect(BY_ID.has(p.id)).toBe(true);
      }
      expect(neighboursOf(s).length).toBeLessThanOrEqual(3); // with the selected structure, at most four labels
    }
    expect(neighboursOf({ id: "right-ventricle" })).toEqual(["right-atrium", "pulmonary-trunk"]);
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
    expect(PROXIMITY_NOTE).toMatch(/not an established anatomical relationship/);
    for (const list of Object.values(MODEL_MEASUREMENTS)) for (const m of list) expect(m.label).toMatch(/^Mesh /);
  });

  it("explains every part except three without a source, and says so for those", () => {
    expect(STRUCTURES.filter((s) => !factsOf(s)).map((s) => s.id)).toEqual(["right-marginal-vein", "intervenous-tubercle", "pulmonary-nodules"]);
    expect(NO_EXPLANATION).toMatch(/not found a reliable source/);
    // The short OpenStax and Visible Heart Lab excerpts are gone: their licences do not allow every use of this site.
    for (const s of STRUCTURES) expect(s).not.toHaveProperty("description");
  });

  it("opens all four chambers of the one heart, and every part offered inside one is shown by some view", () => {
    expect(INTERIOR.map((c) => c.id).sort()).toEqual(["left-atrium", "left-ventricle", "right-atrium", "right-ventricle"]);
    for (const c of INTERIOR) {
      expect(viewOf(c.id)).toBe(`inside-${c.id}`);
      for (const p of c.parts) {
        expect(BY_ID.has(p.id)).toBe(true);
        expect(isInner(BY_ID.get(p.id)!)).toBe(true);
        expect(viewOf(p.id, c.id)).not.toBeNull();
      }
    }
    expect(viewOf("moderator-band", "right-ventricle")).toBe("inside-right-ventricle");
    expect(viewOf("brachiocephalic-trunk")).toBeNull();
  });

  it("measured the views on the model it ships", () => {
    expect(views.model).toBe(MANIFEST.asset.sha256);
    for (const id of Object.keys(views.views)) expect(BY_ID.has(id)).toBe(true);
  });

  it("shows only structures and views that exist behind the five buttons", () => {
    expect(MODES.map((m) => m.id)).toEqual(["beat", "blood", "layers", "open", "find"]);
    for (const pin of PINS) expect(BY_ID.has(pin.id)).toBe(true);
    for (const layer of LAYERS) if (layer.group) expect(layer.group.length).toBeGreaterThan(0);
    const planes = [...CUTS.map((c) => c.id), ...INTERIOR.map((r) => `inside-${r.id}`)];
    expect(OPENINGS.map((o) => o.plane).sort()).toEqual(planes.sort());
  });
});
