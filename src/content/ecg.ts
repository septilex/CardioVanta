/** The sample ECGs of Case Studio and what is said about each wall. Records and licence: scripts/research/ecg/samples.py. */
import type { HeartWall } from "../lib/explorer/lvWalls";
import RECORDS from "./ecg-samples.json";

export type SampleId = keyof typeof RECORDS;

export const SAMPLES: readonly { id: SampleId; title: string; doctor: string }[] = [
  { id: "normal", title: "Normal ECG", doctor: "Normal ECG." },
  { id: "inferior", title: "Infarct, inferior wall", doctor: "An old infarct in the inferior wall." },
  { id: "front", title: "Infarct, front wall and septum", doctor: "An infarct in the front wall and septum, probably old." },
  { id: "two-walls", title: "Infarct, two walls", doctor: "An infarct in the inferior and lateral walls." },
  { id: "false-alarm", title: "A false alarm", doctor: "Normal ECG. Anything the model flags here is wrong." },
  { id: "missed", title: "An infarct the model misses", doctor: "An infarct in the inferior wall, probably old. The model does not see it." },
  { id: "loose-lead", title: "A disconnected electrode", doctor: "Normal ECG. We removed lead V3 to show what happens." },
];
export const RECORD_OF = RECORDS;

export const WALL_INFO: Record<HeartWall, { name: string; leads: readonly string[]; where: string; artery: string }> = {
  inferior: { name: "Inferior wall", leads: ["II", "III", "aVF"], where: "The underside of the left ventricle.", artery: "the right coronary artery" },
  front_septal: {
    name: "Front wall and septum",
    leads: ["V1", "V2", "V3", "V4"],
    where: "The front of the left ventricle, and the wall hidden between the ventricles.",
    artery: "the left anterior descending artery",
  },
  lateral: { name: "Lateral wall", leads: ["I", "aVL", "V5", "V6"], where: "The side of the left ventricle, toward the left arm.", artery: "the circumflex artery" },
};
