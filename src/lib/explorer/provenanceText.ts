/**
 * Plain-language provenance for students: one sentence on where a structure's shape comes from. The exact basis, the
 * source mesh names and the references stay available behind "Source details".
 */
import type { AnatomyStructure } from "./types";

export function plainProvenance(
  structure: Pick<AnatomyStructure, "category" | "provenance"> & { source?: AnatomyStructure["source"] }
): string | null {
  const p = structure.provenance;
  if (!p) return null;
  // Anatomy v3: BodyParts3D geometry, or modelled in Blender where BodyParts3D has no such part.
  if (structure.source === "bodyparts3d") {
    return p.kind === "derived"
      ? "Shape from the BodyParts3D heart (CC BY 4.0), divided or opened for display (Source details says how)."
      : "Shape from the BodyParts3D heart (CC BY 4.0), cleaned and placed; not reshaped.";
  }
  if (p.kind === "constructed" && structure.source === "constructed" && p.basis.startsWith("Blender:")) {
    return "Modelled in Blender from cited anatomy descriptions; not from a scan or a donor.";
  }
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
