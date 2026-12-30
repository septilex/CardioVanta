/** The Explorer's five buttons, and what each one shows. */
import type { BeatState, CutPlane, ViewerLayer } from "../../../lib/explorer/types";
import { STRUCTURES } from "./content";

export type ModeId = "beat" | "blood" | "layers" | "open" | "find";

/** Icons are single paths in a 24 × 24 box. */
export const MODES: { id: ModeId; label: string; icon: string }[] = [
  { id: "beat", label: "Beat", icon: "M2 12h5l3-7 4 14 3-7h5" },
  { id: "blood", label: "Blood", icon: "M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" },
  { id: "layers", label: "Layers", icon: "M12 3l9 5-9 5-9-5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5" },
  { id: "open", label: "Open", icon: "M12 3v18M8 6L3 9v6l5 3M16 6l5 3v6l-5 3" },
  { id: "find", label: "Find", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21" },
];

const idsOf = (category: string) => STRUCTURES.filter((s) => s.category === category).map((s) => s.id);
export const SHOWN: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };

interface Choice {
  label: string;
  title: string;
  text: string;
}
export const LAYERS: (Choice & { layers: Record<ViewerLayer, boolean>; group?: string[] })[] = [
  { label: "Whole heart", title: "The whole heart", text: "Muscle, fat, arteries and veins together.", layers: SHOWN },
  { label: "No fat", title: "Without the fat", text: "The arteries and veins are easier to follow with the fat gone.", layers: { ...SHOWN, fat: false } },
  { label: "Only muscle", title: "Only the muscle", text: "The four chambers and the large vessels, with nothing on top.", layers: { ...SHOWN, fat: false, coronary: false } },
  { label: "Outer sac", title: "The outer sac", text: "The pericardium surrounds the heart, holds it in place and protects it.", layers: { ...SHOWN, pericardium: true } },
  { label: "Arteries", title: "Its own arteries", text: "The coronary arteries branch from the aorta and feed the heart itself.", layers: SHOWN, group: idsOf("coronary-artery") },
  { label: "Wiring", title: "The wiring", text: "The natural pacemaker starts each heartbeat. Its place here is only approximate.", layers: { ...SHOWN, conduction: true }, group: idsOf("conduction") },
];

export const OPENINGS: (Choice & { plane: CutPlane })[] = [
  { label: "Four chambers", title: "Four chambers", text: "Cut along the long axis, through all four chambers.", plane: "four-chamber" },
  { label: "Valves", title: "The four valves", text: "The atria are taken away to show the four valves from above.", plane: "valve-plane" },
  { label: "Across", title: "Cut across", text: "Cut across both ventricles. The left ventricle has the thicker wall.", plane: "short-axis" },
  { label: "Right atrium", title: "Inside the right atrium", text: "Collects oxygen-poor blood returning from the body.", plane: "inside-right-atrium" },
  { label: "Right ventricle", title: "Inside the right ventricle", text: "Pumps oxygen-poor blood to the lungs.", plane: "inside-right-ventricle" },
  { label: "Left atrium", title: "Inside the left atrium", text: "Collects oxygen-rich blood returning from the lungs.", plane: "inside-left-atrium" },
  { label: "Left ventricle", title: "Inside the left ventricle", text: "Pumps oxygen-rich blood to the whole body.", plane: "inside-left-ventricle" },
];

/** The names pinned on the heart in Find. */
export const PINS = [
  { id: "superior-vena-cava", label: "Superior vena cava" },
  { id: "ascending-aorta", label: "Aorta" },
  { id: "right-atrium", label: "Right atrium" },
  { id: "right-ventricle", label: "Right ventricle" },
  { id: "pulmonary-trunk", label: "Pulmonary trunk" },
  { id: "left-atrium", label: "Left atrium" },
  { id: "left-anterior-descending-artery", label: "Front artery" },
  { id: "left-ventricle", label: "Left ventricle" },
] as const;

/** The moments of one heartbeat, and what happens at each. */
export const PHASES: Record<NonNullable<BeatState["phase"]>, string> = {
  "atrial-systole": "Atria squeeze",
  "isovolumic-contraction": "Ventricles tighten",
  ejection: "Blood pumps out",
  "isovolumic-relaxation": "Ventricles relax",
  filling: "Ventricles fill",
};
export const MOMENTS: Record<NonNullable<BeatState["phase"]>, string> = {
  "isovolumic-contraction": "All four valves are closed for a moment.",
  ejection: "The two exit valves are open. Blood leaves for the lungs and the body.",
  "isovolumic-relaxation": "All four valves are closed for a moment.",
  filling: "The two inner valves are open. Blood drops in from the atria.",
  "atrial-systole": "The atria push the last of the blood into the ventricles.",
};
