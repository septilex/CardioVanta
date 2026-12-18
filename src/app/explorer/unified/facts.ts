/**
 * Short explanations for the information panel, written for CardioVanta. Every fact was checked on the US government
 * (National Institutes of Health) pages each entry cites, on 15 December 2026; no text is copied from them. A structure
 * without an entry falls back to the manifest's cited description, or says that its description is pending. Dimensions
 * such as wall thickness are left out because these pages do not give them. The one page outside that set is OpenStax 19.1 (CC
 * BY 4.0), already cited by the registry, which is the source for the two ventricles' walls being unequal.
 *
 * In a row's value, {structure-id|text} is a link to that structure (see partsOf).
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
const OPENSTAX: FactSource = { title: "OpenStax: Heart Anatomy", url: "https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy" };

export type FactKind = "receives" | "sends" | "wall" | "supplied" | "supplies" | "between";
export const FACT_LABELS: Record<FactKind, string> = {
  receives: "Receives from",
  sends: "Sends to",
  wall: "Wall",
  supplied: "Supplied by",
  supplies: "Supplies",
  between: "Lies between",
};

/** A row's value as plain text and links to structures. */
export function partsOf(value: string): { text: string; id?: string }[] {
  return value.split(/(\{[^}]+\})/).filter(Boolean).map((piece) => {
    const link = /^\{([^|]+)\|([^}]+)\}$/.exec(piece);
    return link ? { id: link[1], text: link[2] } : { text: piece };
  });
}

export interface StructureFacts {
  summary: string;
  rows: [FactKind, string][];
  key?: string;
  sources: FactSource[];
}

const atrioventricular = "When the ventricles contract, the valves between the atria and ventricles close, so blood cannot flow back into the atria.";
const semilunar = "When the ventricles relax, the valves at the roots of the great arteries close, so blood cannot flow back into the ventricles.";

const RA = "{right-atrium|Right atrium}";
const LA = "{left-atrium|Left atrium}";

const TRICUSPID: StructureFacts = {
  summary: "One of the flaps of the tricuspid valve, which keeps blood moving one way, from the right atrium to the right ventricle.",
  rows: [["between", `${RA} and {right-ventricle|right ventricle}`]],
  key: atrioventricular,
  sources: [STRUCTURE, FLOW],
};
const MITRAL: StructureFacts = {
  summary: "One of the two flaps of the mitral (bicuspid) valve, which keeps blood moving one way, from the left atrium to the left ventricle.",
  rows: [["between", `${LA} and {left-ventricle|left ventricle}`]],
  key: atrioventricular,
  sources: [STRUCTURE, FLOW],
};
const AORTIC: StructureFacts = {
  summary: "One of the cusps of the aortic valve, which lets blood leave the left ventricle and stops it returning.",
  rows: [["between", "{left-ventricle|Left ventricle} and {ascending-aorta|aorta}"]],
  key: semilunar,
  sources: [STRUCTURE, FLOW],
};
const PULMONARY: StructureFacts = {
  summary: "One of the cusps of the pulmonary valve, which lets blood leave the right ventricle and stops it returning.",
  rows: [["between", "{right-ventricle|Right ventricle} and {pulmonary-trunk|pulmonary trunk}"]],
  key: semilunar,
  sources: [STRUCTURE, FLOW],
};
const PULMONARY_VEIN: StructureFacts = {
  summary: "One of the pulmonary veins, which bring oxygen-rich blood back from the lungs to the left atrium.",
  rows: [["receives", "Lungs"], ["sends", LA]],
  key: "Most veins carry oxygen-poor blood. The pulmonary veins are the exception, because their blood has just passed through the lungs.",
  sources: [VESSELS, FLOW],
};
const PULMONARY_ARTERY: Omit<StructureFacts, "summary"> = {
  rows: [["receives", "{right-ventricle|Right ventricle, through the pulmonary valve}"], ["sends", "Lungs"]],
  key: "An artery is named for carrying blood away from the heart, not for its oxygen: this route carries oxygen-poor blood.",
  sources: [VESSELS, FLOW],
};

const FACTS: Record<string, StructureFacts> = {
  "left-ventricle": {
    summary: "Pumps oxygen-rich blood into the aorta and on to the whole body.",
    rows: [
      ["receives", "{left-atrium|Left atrium, through the mitral valve}"],
      ["sends", "{ascending-aorta|Aorta, through the aortic valve}"],
      ["wall", "Thick muscle"],
      ["supplied", "{left-main-coronary-artery|Left coronary artery}"],
    ],
    key: "The amount of muscle in a chamber’s wall reflects the force it has to produce. The left ventricle must create enough pressure to send blood around the whole body.",
    sources: [STRUCTURE, FLOW],
  },
  "right-ventricle": {
    summary: "Pumps oxygen-poor blood to the lungs, where it picks up oxygen.",
    rows: [
      ["receives", "{right-atrium|Right atrium, through the tricuspid valve}"],
      ["sends", "{pulmonary-trunk|Pulmonary trunk, through the pulmonary valve}"],
      ["wall", "Thinner than the left ventricle, which pumps to the whole body"],
      ["supplied", "{right-coronary-artery|Right coronary artery}"],
    ],
    key: "The heart works as two pumps side by side. Both ventricles contract together: the right one for the lungs, the left one for the body.",
    sources: [STRUCTURE, FLOW, OPENSTAX],
  },
  "right-atrium": {
    summary: "Collects oxygen-poor blood returning from the body and passes it to the right ventricle.",
    rows: [
      ["receives", "{superior-vena-cava|Superior vena cava}, {inferior-vena-cava|inferior vena cava} and {coronary-sinus|coronary sinus}"],
      ["sends", "{right-ventricle|Right ventricle, through the tricuspid valve}"],
      ["wall", "Thin"],
      ["supplied", "{right-coronary-artery|Right coronary artery}"],
    ],
    key: "Blood that has supplied the heart’s own muscle also returns here, mostly through the coronary sinus.",
    sources: [STRUCTURE, FLOW],
  },
  "left-atrium": {
    summary: "Collects oxygen-rich blood returning from the lungs and passes it to the left ventricle.",
    rows: [
      ["receives", "Pulmonary veins"],
      ["sends", "{left-ventricle|Left ventricle, through the mitral valve}"],
      ["wall", "Thin"],
      ["supplied", "{left-main-coronary-artery|Left coronary artery}"],
    ],
    key: "Both atria contract at the same time, so the left and right sides of the heart fill their ventricles together.",
    sources: [STRUCTURE, FLOW],
  },
  "ascending-aorta": {
    summary: "The first part of the aorta, the large artery that takes oxygen-rich blood from the heart to the rest of the body.",
    rows: [
      ["receives", "{left-ventricle|Left ventricle, through the aortic valve}"],
      ["sends", "The body, and the {right-coronary-artery|right} and {left-main-coronary-artery|left coronary arteries}"],
    ],
    key: "The heart supplies itself first: the right and left coronary arteries are branches of the ascending aorta.",
    sources: [STRUCTURE, FLOW],
  },
  "pulmonary-trunk": { ...PULMONARY_ARTERY, summary: "The large artery that leaves the right ventricle and carries blood toward the lungs." },
  "right-pulmonary-artery": { ...PULMONARY_ARTERY, summary: "The pulmonary artery to the right lung, part of the route that carries blood from the right ventricle to the lungs." },
  "left-pulmonary-artery": { ...PULMONARY_ARTERY, summary: "The pulmonary artery to the left lung, part of the route that carries blood from the right ventricle to the lungs." },
  "superior-vena-cava": {
    summary: "One of the two large veins that return oxygen-poor blood from the body to the heart.",
    rows: [["sends", RA]],
    sources: [FLOW],
  },
  "inferior-vena-cava": {
    summary: "One of the two large veins that return oxygen-poor blood from the body to the heart.",
    rows: [["sends", RA]],
    sources: [FLOW],
  },
  "coronary-sinus": {
    summary: "The vein that most of the heart’s own veins drain into.",
    rows: [["receives", "Most of the cardiac veins"], ["sends", RA]],
    sources: [STRUCTURE],
  },
  "left-main-coronary-artery": {
    summary: "The beginning of the left coronary artery, which supplies the left side of the heart.",
    rows: [
      ["receives", "{ascending-aorta|Ascending aorta}"],
      ["sends", "{left-anterior-descending-artery|Anterior descending} and {circumflex-artery|circumflex arteries}"],
      ["supplies", "{left-atrium|Left atrium}, {left-ventricle|left ventricle} and the {interventricular-septum|septum between the ventricles}"],
    ],
    sources: [FLOW, STRUCTURE],
  },
  "left-anterior-descending-artery": {
    summary: "A branch of the left coronary artery that supplies parts of both ventricles.",
    rows: [["receives", "{left-main-coronary-artery|Left coronary artery}"], ["supplies", "Parts of the {left-ventricle|left} and {right-ventricle|right ventricles}"]],
    sources: [FLOW],
  },
  "circumflex-artery": {
    summary: "A branch of the left coronary artery that supplies part of the left ventricle.",
    rows: [["receives", "{left-main-coronary-artery|Left coronary artery}"], ["supplies", "Part of the {left-ventricle|left ventricle}"]],
    sources: [FLOW],
  },
  "right-coronary-artery": {
    summary: "One of the two coronary arteries that arise from the ascending aorta.",
    rows: [["receives", "{ascending-aorta|Ascending aorta}"], ["supplies", "{right-atrium|Right atrium} and parts of {right-ventricle|the right} and {left-ventricle|left ventricles}"]],
    sources: [FLOW, STRUCTURE],
  },
  "sa-node": {
    summary: "The natural pacemaker of the heart: it starts each heartbeat without needing a signal from the nerves.",
    rows: [],
    key: "Its place in this model is schematic, positioned from published descriptions.",
    sources: [PHYSIOLOGY],
  },
  "fibrous-pericardium": {
    summary: "Part of the pericardium, the sac that surrounds the heart, holds it in place and protects it.",
    rows: [],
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

/** The structures a structure's blood comes from and goes to (or that it lies between): its neighbours on the heart. */
export function neighboursOf(s: Pick<AnatomyStructure, "id">): string[] {
  const rows = factsOf(s)?.rows.filter(([kind]) => kind === "receives" || kind === "sends" || kind === "between") ?? [];
  return [...new Set(rows.flatMap(([, value]) => partsOf(value).flatMap((p) => p.id ?? [])))].slice(0, 3);
}

/** Ids with their own entry, for the content test. */
export const FACT_IDS = Object.keys(FACTS);
