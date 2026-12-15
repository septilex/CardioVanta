import { CircleDot, Component, Heart, Layers, SquareSplitHorizontal, Waypoints, type LucideIcon } from "lucide-react";
import type { SectionId } from "./content";

/** One icon per Heart Anatomy category, shared by the browser and the information panel. */
export const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  chambers: Heart,
  valves: CircleDot,
  vessels: Waypoints,
  septa: SquareSplitHorizontal,
  muscles: Component,
  layers: Layers,
};
