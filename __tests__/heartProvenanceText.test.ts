/** Plain-language provenance (src/lib/explorer/provenanceText.ts): never presents constructed anatomy as donor data. */
import { plainProvenance } from "../src/lib/explorer/provenanceText";
import manifest from "../src/content/anatomy/heart-male-realism.v2.json";
import type { AnatomyStructure } from "../src/lib/explorer/types";

describe("plainProvenance", () => {
  const structures = manifest.structures as unknown as AnatomyStructure[];

  it("says constructed structures were built from textbook anatomy, and derived ones come from the donor", () => {
    for (const s of structures) {
      const text = plainProvenance(s)!;
      expect(text).toBeTruthy();
      if (s.provenance!.kind === "constructed") {
        expect(text).toMatch(/textbook anatomy/);
        expect(text).not.toMatch(/^Shape from the HRA donor/);
      } else {
        expect(text).toMatch(/HRA donor heart/);
      }
    }
  });

  it("keeps a published reference on every constructed interior structure and valve", () => {
    for (const s of structures.filter((x) => (x.category === "internal" || x.category === "valve") && x.provenance!.kind === "constructed")) {
      expect(s.provenance!.references?.length).toBeGreaterThan(0);
    }
  });
});
