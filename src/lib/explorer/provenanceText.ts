/**
 * Plain-language provenance for students: one sentence on where a structure's shape comes from. The exact basis, the
 * source mesh names and the references stay available behind "Source details".
 */
import type { AnatomyStructure } from "./types";

export function plainProvenance(structure: Pick<AnatomyStructure, "category" | "provenance">): string | null {
  const p = structure.provenance;
  if (!p) return null;
  const vessel = structure.category === "coronary-artery" || structure.category === "cardiac-vein";
  if (p.kind === "constructed") {
    if (vessel) return "Added from textbook anatomy: this branch is not in the donor data.";
    if (structure.category === "fat") return "Built from textbook anatomy: fat filling the heart's grooves, not traced from a donor.";
    return "Built from textbook anatomy and fitted inside the donor heart's shape; not scanned from a donor.";
  }
  if (vessel) return "Course traced from the HRA donor heart; its thickness follows textbook values.";
  if (p.kind === "derived") return "Shape from the HRA donor heart, smoothed and given wall thickness for display.";
  return "Shape from the HRA donor heart (Visible Human Male).";
}
