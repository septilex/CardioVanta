/**
 * What the 3D heart shows during one step, written in a lesson as a few words ("open:left-atrium flow slow"):
 *
 *   whole             the heart as it is              arteries          only the heart's own arteries, the rest faded
 *   p:ID  z:ID        turned to a part; close up      spark:ID          the electrical system, with one part lit
 *   b:ID              close up, with an example       open:ID           opened, showing the four chambers
 *                     blockage marked on it           valves:ID         cut across, showing the four valves
 *   w:WALL            a wall of the muscle lit up     in:ID             opened on one chamber
 *   flow  cor         blood in the chambers; in the heart's arteries
 *   slow fast uneven still   how it beats
 *
 * An empty text shows no heart: the step is not about one.
 */
import { STRUCTURES, viewOf } from "../../../app/explorer/unified/content";
import type { CutPlane } from "../../../lib/explorer/types";
import type { HeartWall } from "../../../lib/explorer/lvWalls";
import { placeOf } from "./subject";

export type Pace = "slow" | "fast" | "uneven" | "still";
export interface View {
  /** The words it was made from. */
  see?: string;
  /** A structure of the 3D heart, or null for the whole heart. */
  part: string | null;
  cut?: CutPlane;
  /** Only these parts, with the rest of the heart faded. */
  group?: "arteries" | "spark";
  close?: boolean;
  /** Mark an example blockage on the part. */
  block?: boolean;
  wall?: HeartWall;
  flow?: boolean;
  coronary?: boolean;
  pace?: Pace;
  /** One line under the heart. */
  note?: string;
  /** Selected by hand in the 3D view: the camera stays where the visitor put it. */
  picked?: boolean;
}

const of = (...categories: string[]) => STRUCTURES.filter((s) => categories.includes(s.category)).map((s) => s.id);
export const GROUPS: Record<NonNullable<View["group"]>, string[]> = { arteries: of("coronary-artery"), spark: of("conduction") };
const EXAMPLE = "An example to show the idea. It is not anyone's own heart.";
const PACES = new Set<string>(["slow", "fast", "uneven", "still"]);

export function sceneOf(see: string): View | null {
  if (!see) return null;
  const view: View = { see, part: null };
  for (const word of see.split(" ")) {
    const [kind, id = null] = word.split(":");
    if (PACES.has(kind)) view.pace = kind as Pace;
    else if (kind === "flow") view.flow = true;
    else if (kind === "cor") view.coronary = true;
    else if (kind === "arteries" || kind === "spark") Object.assign(view, { group: kind, part: id });
    else if (kind === "open") Object.assign(view, { cut: "four-chamber", part: id });
    else if (kind === "valves") Object.assign(view, { cut: "valve-plane", part: id });
    else if (kind === "in") Object.assign(view, { cut: id ? viewOf(id) : undefined, part: id });
    else if (kind === "w") view.wall = id as HeartWall;
    else if (kind !== "whole") Object.assign(view, { part: id, close: kind !== "p", block: kind === "b" });
  }
  if (view.block || view.pace) view.note = EXAMPLE;
  if (view.wall) view.note = `Blue marks the muscle this step is about. ${EXAMPLE}`;
  return view;
}

/** The view for a sentence that is in no lesson: the part it names, or the place its subject belongs to. */
export const sceneFor = (text: string): string => placeOf(text, STRUCTURES) ?? "";
