/**
 * Short explanations for the information panel, written for CardioVanta. Every fact was checked on the US government
 * (National Institutes of Health) pages each entry cites, on 15 December 2026; no text is copied from them. A structure
 * without an entry falls back to the manifest's cited description, or says that its description is pending. Dimensions
 * such as wall thickness are left out because these pages do not give them.
 */
import type { AnatomyStructure } from "../../../lib/explorer/types";

export interface FactSource {
  title: string;
  url: string;
}

const STRUCTURE: FactSource = { title: "NCI SEER Training: Structure of the Heart", url: "https://training.seer.cancer.gov/anatomy/cardiovascular/heart/structure.html" };
const PHYSIOLOGY: FactSource = { title: "NCI SEER Training: Physiology of the Heart", url: "https://training.seer.cancer.gov/anatomy/cardiovascular/heart/physiology.html" };
const VESSELS: FactSource = { title: "NCI SEER Training: Blood Vessels", url: "https://training.seer.cancer.gov/anatomy/cardiovascular/blood/classification.html" };
const FLOW: FactSource = { title: "NHLBI: How Blood Flows through the Heart", url: "https://www.nhlbi.nih.gov/health/heart/blood-flow" };
const ANATOMY: FactSource = { title: "NHLBI: What the Heart Looks Like", url: "https://www.nhlbi.nih.gov/health/heart/anatomy" };

export type FactKind = "role" | "wall" | "receives" | "sends" | "between";
export const FACT_LABELS: Record<FactKind, string> = {
  role: "Role",
  wall: "Wall",
  receives: "Receives from",
  sends: "Sends to",
  between: "Lies between",
};

export interface StructureFacts {
  summary: string;
  rows: [FactKind, string][];
  key?: string;
  sources: FactSource[];
}

const atrioventricular = "When the ventricles contract, the valves between the atria and ventricles close, so blood cannot flow back into the atria.";
const semilunar = "When the ventricles relax, the valves at the roots of the great arteries close, so blood cannot flow back into the ventricles.";

const TRICUSPID: StructureFacts = {
  summary: "One of the flaps of the tricuspid valve, the valve between the right atrium and the right ventricle.",
  rows: [["role", "Keeps blood moving one way, from atrium to ventricle"], ["between", "Right atrium and right ventricle"]],
  key: atrioventricular,
  sources: [STRUCTURE, FLOW],
};
const MITRAL: StructureFacts = {
  summary: "One of the two flaps of the mitral (bicuspid) valve, the valve between the left atrium and the left ventricle.",
  rows: [["role", "Keeps blood moving one way, from atrium to ventricle"], ["between", "Left atrium and left ventricle"]],
  key: atrioventricular,
  sources: [STRUCTURE, FLOW],
};
const AORTIC: StructureFacts = {
  summary: "One of the cusps of the aortic valve, the semilunar valve between the left ventricle and the aorta.",
  rows: [["role", "Lets blood leave the ventricle and stops it returning"], ["between", "Left ventricle and aorta"]],
  key: semilunar,
  sources: [STRUCTURE, FLOW],
};
const PULMONARY: StructureFacts = {
  summary: "One of the cusps of the pulmonary valve, the semilunar valve between the right ventricle and the pulmonary trunk.",
  rows: [["role", "Lets blood leave the ventricle and stops it returning"], ["between", "Right ventricle and pulmonary trunk"]],
  key: semilunar,
  sources: [STRUCTURE, FLOW],
};
const PULMONARY_VEIN: StructureFacts = {
  summary: "One of the pulmonary veins, which bring blood back from the lungs to the left atrium.",
  rows: [["role", "Returns oxygen-rich blood to the heart"], ["receives", "Lungs"], ["sends", "Left atrium"]],
  key: "Most veins carry oxygen-poor blood. The pulmonary veins are the exception, because their blood has just passed through the lungs.",
  sources: [VESSELS, FLOW],
};
const PULMONARY_ARTERY: StructureFacts = {
  summary: "Part of the arterial route that carries blood from the right ventricle to the lungs.",
  rows: [["role", "Carries oxygen-poor blood to the lungs"], ["receives", "Right ventricle (through the pulmonary valve)"], ["sends", "Lungs"]],
  key: "An artery is named for carrying blood away from the heart, not for its oxygen: this route carries oxygen-poor blood.",
  sources: [VESSELS, FLOW],
};

const FACTS: Record<string, StructureFacts> = {
  "left-ventricle": {
    summary: "The left ventricle is the pump for the whole body. It contracts forcefully to drive oxygen-rich blood into the aorta.",
    rows: [
      ["role", "Pumps oxygen-rich blood to the body"],
      ["wall", "Thick muscle"],
      ["receives", "Left atrium (through the mitral valve)"],
      ["sends", "Aorta (through the aortic valve)"],
    ],
    key: "The amount of muscle in a chamber’s wall reflects the force it has to produce. The left ventricle must create enough pressure to send blood around the whole body.",
    sources: [STRUCTURE, FLOW],
  },
  "right-ventricle": {
    summary: "The right ventricle pumps oxygen-poor blood to the lungs, where it picks up oxygen.",
    rows: [
      ["role", "Pumps oxygen-poor blood to the lungs"],
      ["wall", "Thick muscle compared with the atria"],
      ["receives", "Right atrium (through the tricuspid valve)"],
      ["sends", "Pulmonary trunk (through the pulmonary valve)"],
    ],
    key: "The heart works as two pumps side by side. Both ventricles contract at the same time, the right one for the lungs and the left one for the body.",
    sources: [STRUCTURE, FLOW],
  },
  "right-atrium": {
    summary: "The right atrium collects oxygen-poor blood returning from the body and passes it to the right ventricle.",
    rows: [
      ["role", "Receives blood returning from the body"],
      ["wall", "Thin"],
      ["receives", "Superior and inferior vena cava; coronary sinus"],
      ["sends", "Right ventricle (through the tricuspid valve)"],
    ],
    key: "Blood that has supplied the heart’s own muscle also returns here, mostly through the coronary sinus.",
    sources: [STRUCTURE, FLOW],
  },
  "left-atrium": {
    summary: "The left atrium collects oxygen-rich blood returning from the lungs and passes it to the left ventricle.",
    rows: [
      ["role", "Receives blood returning from the lungs"],
      ["wall", "Thin"],
      ["receives", "Pulmonary veins"],
      ["sends", "Left ventricle (through the mitral valve)"],
    ],
    key: "Both atria contract at the same time, so the left and right sides of the heart fill their ventricles together.",
    sources: [STRUCTURE, FLOW],
  },
  "ascending-aorta": {
    summary: "The first part of the aorta, the large artery that takes blood from the heart to the rest of the body.",
    rows: [
      ["role", "Carries oxygen-rich blood away from the heart"],
      ["receives", "Left ventricle (through the aortic valve)"],
      ["sends", "The body; the coronary arteries branch off here"],
    ],
    key: "The heart supplies itself first: the right and left coronary arteries are branches of the ascending aorta.",
    sources: [STRUCTURE, FLOW],
  },
  "pulmonary-trunk": { ...PULMONARY_ARTERY, summary: "The large artery that leaves the right ventricle and carries blood toward the lungs." },
  "right-pulmonary-artery": { ...PULMONARY_ARTERY, summary: "The pulmonary artery to the right lung, part of the route that carries blood from the right ventricle to the lungs." },
  "left-pulmonary-artery": { ...PULMONARY_ARTERY, summary: "The pulmonary artery to the left lung, part of the route that carries blood from the right ventricle to the lungs." },
  "superior-vena-cava": {
    summary: "One of the two large veins through which blood from the body enters the heart.",
    rows: [["role", "Returns oxygen-poor blood to the heart"], ["sends", "Right atrium"]],
    sources: [FLOW],
  },
  "inferior-vena-cava": {
    summary: "One of the two large veins through which blood from the body enters the heart.",
    rows: [["role", "Returns oxygen-poor blood to the heart"], ["sends", "Right atrium"]],
    sources: [FLOW],
  },
  "coronary-sinus": {
    summary: "The vein that most of the heart’s own veins drain into.",
    rows: [["role", "Collects blood from the heart muscle"], ["receives", "Most of the cardiac veins"], ["sends", "Right atrium"]],
    sources: [STRUCTURE],
  },
  "left-main-coronary-artery": {
    summary: "The beginning of the left coronary artery, which supplies the left side of the heart.",
    rows: [["role", "Supplies the left atrium, left ventricle and the septum between the ventricles"], ["receives", "Ascending aorta"], ["sends", "Anterior descending and circumflex arteries"]],
    sources: [FLOW, STRUCTURE],
  },
  "left-anterior-descending-artery": {
    summary: "A branch of the left coronary artery that supplies parts of both ventricles.",
    rows: [["role", "Supplies parts of the left and right ventricles"], ["receives", "Left coronary artery"]],
    sources: [FLOW],
  },
  "circumflex-artery": {
    summary: "A branch of the left coronary artery that supplies part of the left ventricle.",
    rows: [["role", "Supplies part of the left ventricle"], ["receives", "Left coronary artery"]],
    sources: [FLOW],
  },
  "right-coronary-artery": {
    summary: "One of the two coronary arteries that arise from the ascending aorta.",
    rows: [["role", "Supplies the right atrium and parts of both ventricles"], ["receives", "Ascending aorta"]],
    sources: [FLOW, STRUCTURE],
  },
  "sa-node": {
    summary: "The natural pacemaker of the heart: it starts each heartbeat without needing a signal from the nerves.",
    rows: [["role", "Sets the basic rhythm of the heart"]],
    key: "Its place in this model is schematic, positioned from published descriptions.",
    sources: [PHYSIOLOGY],
  },
  "fibrous-pericardium": {
    summary: "Part of the pericardium, the sac that surrounds the heart.",
    rows: [["role", "Holds the heart in place and protects it"]],
    key: "A small amount of fluid between the layers of the sac reduces friction as the heart beats.",
    sources: [ANATOMY],
  },
};

const BY_PREFIX: [RegExp, StructureFacts][] = [
  [/^tricuspid-.*-leaflet$/, TRICUSPID],
  [/^mitral-.*-leaflet$/, MITRAL],
  [/^aortic-cusp-/, AORTIC],
  [/^pulmonary-cusp-/, PULMONARY],
  [/-pulmonary-vein$/, PULMONARY_VEIN],
];

export function factsOf(s: Pick<AnatomyStructure, "id">): StructureFacts | null {
  return FACTS[s.id] ?? BY_PREFIX.find(([test]) => test.test(s.id))?.[1] ?? null;
}

/** Ids with their own entry, for the content test. */
export const FACT_IDS = Object.keys(FACTS);
