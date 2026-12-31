/**
 * Short explanations for the information panel, in CardioVanta's own words. The facts of the main parts were checked on
 * pages of the US National Institutes of Health on 15 December 2026, those of the smaller parts in open-access anatomy
 * papers on 31 December 2026. No text is copied. A part without a source has no entry, and the panel says so
 * (NO_EXPLANATION). Dimensions are left out. No doctor has reviewed these texts.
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
const PATHWAYS: FactSource = { title: "NCI SEER Training: Circulatory Pathways", url: "https://training.seer.cancer.gov/anatomy/cardiovascular/blood/pathways.html" };
const BEATS: FactSource = { title: "NHLBI: How the Heart Beats", url: "https://www.nhlbi.nih.gov/health/heart/heart-beats" };
const paper = (title: string, id: number): FactSource => ({ title, url: `https://pmc.ncbi.nlm.nih.gov/articles/PMC${id}/` });
const CHAMBERS = paper("Cabrera and Sánchez-Quintana: Anatomical Basis for the Cardiac Interventional Electrophysiologist", 4668306);
const CORONARY = paper("Comprehensive Review of Coronary Artery Anatomy Relevant to Cardiac Surgery", 12060931);
const VEINS = paper("Assessment of the Coronary Venous System Using 256-Slice Computed Tomography", 4121327);
const LEFT_VEINS = paper("Angiographic Anatomy of the Left Coronary Veins", 11839802);
const SINUS = paper("Anatomy of the coronary sinus with regard to cardiac resynchronization therapy", 9177481);
const FOSSA = paper("Morphological Study of Fossa Ovalis in Formalin-Fixed Human Hearts", 8619833);
const RIGHT_ATRIUM = paper("Anatomical barriers in the right atrium to the coronary sinus cannulation", 4731008);
const RIGHT_VENTRICLE = paper("Anatomy for right ventricular lead implantation", 9411240);
const OUTFLOW = paper("Right ventricular outflow tract morphology and its clinical significance", 12241634);
const ROOT = paper("Multimodality Imaging of the Anatomy of the Aortic Root", 8147821);
const SKELETON = paper("Anatomy, Histology, Aetiology, Development and Functions of Cartilago Cordis", 12500270);
const AXIS = paper("The Atrioventricular Conduction Axis Revisited for the 21st Century", 10672045);
const CONDUCTION = paper("High resolution 3-Dimensional imaging of the human cardiac conduction system", 5543124);
const EMBRYO = paper("A pictorial account of the human embryonic heart between 3.5 and 8 weeks of development", 8917235);
const LIGAMENT = paper("The so-called ligamentum arteriosum is innervated", 10513273);
const SAC = paper("Physiology of pericardial fluid production and drainage", 4364155);
const FAT = paper("Epicardial Adipose Tissue: Clinical Biomarker of Cardio-Metabolic Risk", 6929015);
const LEFT_ATRIUM = paper("Left atrium by echocardiography in clinical practice", 4070331);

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
const CS = "{coronary-sinus|Coronary sinus}";
const LAD = "{left-anterior-descending-artery|Left anterior descending artery}";
const RCA = "{right-coronary-artery|Right coronary artery}";
const RING: Omit<StructureFacts, "summary"> = {
  rows: [],
  key: "Such rings, the fibrous triangles and the membranous septum make up the heart’s fibrous skeleton.",
  sources: [SKELETON],
};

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
      ["wall", "Less muscle than the left ventricle, which has to push blood around the whole body"],
      ["supplied", "{right-coronary-artery|Right coronary artery}"],
    ],
    key: "The heart works as two pumps side by side. Both ventricles contract together: the right one for the lungs, the left one for the body.",
    sources: [STRUCTURE, FLOW],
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

  // Walls between the chambers
  "interventricular-septum": {
    summary: "The wall between the left and right ventricles. Apart from one small fibrous part, it is muscle.",
    rows: [["between", "{left-ventricle|Left} and {right-ventricle|right ventricles}"], ["supplied", "{septal-perforators|Front two thirds from the LAD}, {pda-septal-branches|back third from the posterior descending artery}"]],
    sources: [RIGHT_VENTRICLE, CORONARY],
  },
  "membranous-septum": {
    summary: "The small fibrous part of the wall between the ventricles. The rest of that wall is muscle.",
    rows: [],
    key: "The heart’s electrical bundle passes here on its way down to the ventricles.",
    sources: [RIGHT_VENTRICLE, CHAMBERS],
  },
  "interatrial-septum": {
    summary: "The wall between the right and left atria.",
    rows: [["between", `${RA} and {left-atrium|left atrium}`]],
    key: "Before birth it has an opening that lets blood pass from right to left. The opening closes after birth.",
    sources: [FOSSA, CHAMBERS],
  },
  "fossa-ovalis": {
    summary: "The oval hollow in the wall between the atria, where an opening closed after birth.",
    rows: [],
    key: "In about a quarter to a third of people it is not sealed completely (a patent foramen ovale).",
    sources: [CHAMBERS, FOSSA],
  },
  "limbus-fossae-ovalis": { summary: "The raised, crescent-shaped rim above and in front of the oval hollow in the wall between the atria.", rows: [], sources: [FOSSA] },
  "foramen-ovale-valve": {
    summary: "The thin flap that closes the opening between the atria after birth.",
    rows: [],
    key: "Before birth it lets blood pass from the right atrium to the left. When the lungs start to work, pressure on the left side rises and presses it shut.",
    sources: [FOSSA],
  },

  // Great vessels
  "aortic-arch": {
    summary: "The part of the aorta that curves backwards and to the left. The arteries to the head and arms branch from it.",
    rows: [["receives", "{ascending-aorta|Ascending aorta}"], ["sends", "{brachiocephalic-trunk|Brachiocephalic trunk}, {left-common-carotid-artery|left common carotid artery} and others"]],
    sources: [PATHWAYS],
  },
  "brachiocephalic-trunk": { summary: "One of the three arteries that usually branch from the arch of the aorta.", rows: [["receives", "{aortic-arch|Arch of the aorta}"]], sources: [PATHWAYS] },
  "left-common-carotid-artery": { summary: "One of the three arteries that usually branch from the arch of the aorta. The carotid arteries carry blood toward the head.", rows: [["receives", "{aortic-arch|Arch of the aorta}"]], sources: [PATHWAYS] },
  "left-subclavian-artery": { summary: "One of the three arteries that usually branch from the arch of the aorta. It supplies the left arm.", rows: [["receives", "{aortic-arch|Arch of the aorta}"], ["supplies", "Left arm"]], sources: [PATHWAYS] },
  "descending-aorta": { summary: "The last part of the aorta. It runs down through the chest and the abdomen; this model shows only its beginning.", rows: [["receives", "{aortic-arch|Arch of the aorta}"]], sources: [PATHWAYS] },
  "ligamentum-arteriosum": {
    summary: "A band of tissue between the aorta and the pulmonary artery, left over from a vessel that was open before birth.",
    rows: [],
    key: "Before birth this vessel lets blood skip the lungs. After birth it closes and turns into a ligament.",
    sources: [LIGAMENT],
  },

  // Coronary arteries
  "diagonal-branches": { summary: "Branches of the anterior descending artery that run diagonally across the front and side of the left ventricle.", rows: [["receives", LAD], ["supplies", "Front and side wall of the {left-ventricle|left ventricle}"]], sources: [CORONARY] },
  "lad-right-ventricular-branches": { summary: "Small branches of the anterior descending artery to the right ventricle.", rows: [["receives", LAD], ["supplies", "Part of the {right-ventricle|right ventricle}"]], sources: [FLOW] },
  "lad-conus-branch": { summary: "A small branch of the anterior descending artery near the outlet of the right ventricle. Not everyone has one.", rows: [["receives", LAD]], key: "It can join the conus branch of the right coronary artery and form a ring.", sources: [CORONARY] },
  "septal-perforators": { summary: "Branches that leave the anterior descending artery at a right angle and go into the wall between the ventricles.", rows: [["receives", LAD], ["supplies", "Front two thirds of the {interventricular-septum|septum}"]], sources: [CORONARY] },
  "obtuse-marginal-branches": { summary: "Branches of the circumflex artery to the left ventricle.", rows: [["receives", "{circumflex-artery|Circumflex artery}"], ["supplies", "Part of the {left-ventricle|left ventricle}"]], sources: [FLOW, CORONARY] },
  "right-conus-artery": { summary: "Usually the first branch of the right coronary artery.", rows: [["receives", RCA]], key: "In some people it starts from the aorta itself. It is then called the third coronary artery.", sources: [CORONARY] },
  "rca-anterior-ventricular-branches": { summary: "Branches of the right coronary artery to the front of the right ventricle.", rows: [["receives", RCA], ["supplies", "Part of the {right-ventricle|right ventricle}"]], sources: [FLOW] },
  "acute-marginal-artery": { summary: "A branch of the right coronary artery that runs along the edge of the heart toward its tip.", rows: [["receives", RCA], ["supplies", "Side wall of the {right-ventricle|right ventricle}"]], sources: [CORONARY] },
  "posterior-descending-artery": { summary: "Runs in the groove between the ventricles on the underside of the heart.", rows: [["receives", RCA], ["supplies", "Bottom of both ventricles and the back of the {interventricular-septum|septum}"]], key: "It comes from the right coronary artery in most people, from the circumflex in some, and from both in a few. This model shows the first.", sources: [FLOW, CORONARY] },
  "pda-septal-branches": { summary: "Branches of the posterior descending artery that go into the wall between the ventricles.", rows: [["receives", "{posterior-descending-artery|Posterior descending artery}"], ["supplies", "Back third of the {interventricular-septum|septum}"]], sources: [CORONARY] },
  "posterolateral-branches": { summary: "Branches of the right coronary artery to the back of the left ventricle.", rows: [["receives", RCA], ["supplies", "Back of the {left-ventricle|left ventricle}"]], sources: [CORONARY] },
  "sinoatrial-nodal-artery": { summary: "The small artery to the heart’s natural pacemaker.", rows: [["supplies", "{sa-node|SA node}"]], key: "It starts from the right coronary artery in a little over half of people, and from the circumflex artery in most others.", sources: [CHAMBERS] },
  "atrioventricular-nodal-artery": { summary: "The small artery to the AV node.", rows: [["receives", RCA], ["supplies", "{av-node|AV node} and the tissue around it"]], key: "In a minority of people it does not come from the right coronary artery.", sources: [CHAMBERS, CORONARY] },

  // Veins of the heart
  "great-cardiac-vein": { summary: "A large vein of the heart that runs in the groove between the left atrium and the left ventricle and continues as the coronary sinus.", rows: [["receives", "{anterior-interventricular-vein|Anterior interventricular vein}"], ["sends", CS]], sources: [VEINS, SINUS] },
  "anterior-interventricular-vein": { summary: "Starts at the tip of the heart and runs up its front, in the groove between the ventricles.", rows: [["sends", "{great-cardiac-vein|Great cardiac vein}"]], sources: [VEINS] },
  "left-marginal-vein": { summary: "A vein along the left edge of the heart.", rows: [["sends", "{great-cardiac-vein|Great cardiac vein}"]], sources: [VEINS] },
  "posterior-vein-of-left-ventricle": { summary: "A vein on the underside of the left ventricle, one of those that feed the coronary sinus.", rows: [["sends", CS]], sources: [LEFT_VEINS, VEINS] },
  "middle-cardiac-vein": { summary: "Starts near the tip of the heart and runs along its underside, in the groove between the ventricles.", rows: [["sends", CS]], sources: [VEINS, SINUS] },
  "small-cardiac-vein": { summary: "Starts on the front of the heart and runs around its underside, in the groove between the right atrium and the right ventricle.", rows: [], sources: [VEINS] },
  "anterior-cardiac-veins": { summary: "Small veins at the front of the heart that return used blood from its muscle.", rows: [["sends", RA]], sources: [FLOW] },
  "oblique-vein-of-left-atrium": { summary: "A small vein on the back of the left atrium, also called the vein of Marshall.", rows: [["sends", CS]], key: "It is what remains of a larger vein that was there before birth.", sources: [SINUS, CHAMBERS] },
  "epicardial-fat": { summary: "Fat on the surface of the heart, between the muscle and the sac. It lies mostly in the grooves, around the coronary vessels.", rows: [], sources: [FAT] },

  // Inside the right atrium
  "crista-terminalis": { summary: "A bundle of muscle inside the right atrium. It passes in front of the superior vena cava and runs down toward the inferior vena cava.", rows: [], key: "The natural pacemaker lies close to it, and the pectinate muscles start from it.", sources: [CHAMBERS] },
  "ra-pectinate-muscles": { summary: "Ridges of muscle that fan out from the crista terminalis over the wall of the right atrium.", rows: [], sources: [CHAMBERS] },
  "eustachian-valve": { summary: "A fold at the opening of the inferior vena cava. In adults it is normally a thin crescent of no importance.", rows: [], sources: [CHAMBERS, RIGHT_ATRIUM] },
  "thebesian-valve": { summary: "A fold at the opening of the coronary sinus. Its size and shape differ from person to person.", rows: [], sources: [SINUS, RIGHT_ATRIUM] },
  "tendon-of-todaro": { summary: "A thin band of fibrous tissue that continues from the Eustachian valve, under the lining of the right atrium.", rows: [], key: "It is one side of the triangle that surgeons and heart rhythm doctors use to find the AV node.", sources: [CHAMBERS, RIGHT_ATRIUM] },
  "la-pectinate-muscles": { summary: "Ridges of muscle inside the left atrial appendage. The rest of the left atrium is fairly smooth.", rows: [], sources: [LEFT_ATRIUM] },

  // Inside the ventricles
  "moderator-band": { summary: "A bridge of muscle across the right ventricle, from the septal band to the anterior papillary muscle.", rows: [], key: "It carries a large part of the right bundle branch, so the signal reaches the far wall.", sources: [CHAMBERS, RIGHT_VENTRICLE] },
  "septal-band": { summary: "A Y-shaped band of muscle that lies against the septum in the right ventricle and continues into the moderator band.", rows: [], sources: [CHAMBERS, RIGHT_VENTRICLE] },
  "supraventricular-crest": { summary: "A fold of muscle in the roof of the right ventricle. It separates the way in from the way out.", rows: [], sources: [CHAMBERS, OUTFLOW] },
  "rv-trabeculae": { summary: "Ridges of muscle on the inner wall of the right ventricle. They are coarser than those on the left.", rows: [], sources: [CHAMBERS] },
  "lv-trabeculae": { summary: "Ridges of muscle on the inner wall of the left ventricle. They are finer than those on the right.", rows: [], sources: [CHAMBERS] },
  "mitral-chordae-tendineae": { summary: "Fine cords that tie the flaps of the mitral valve to the two papillary muscles of the left ventricle.", rows: [], sources: [CHAMBERS] },
  "tricuspid-chordae-tendineae": { summary: "Fine cords that tie the flaps of the tricuspid valve to the papillary muscles and the septum of the right ventricle.", rows: [], sources: [CHAMBERS] },

  // Valves and the fibrous skeleton
  "aortic-nodules": { summary: "Small thick spots in the middle of the free edge of each aortic cusp, where the three cusps meet.", rows: [], sources: [ROOT] },
  "mitral-annulus": { ...RING, summary: "The ring of fibrous tissue at the mitral valve." },
  "tricuspid-annulus": { ...RING, summary: "The ring of fibrous tissue at the tricuspid valve." },
  "aortic-annulus": { summary: "The base of the aortic valve. It is shaped more like a crown than like a flat ring.", rows: [], sources: [ROOT] },
  "pulmonary-annulus": { summary: "The base of the pulmonary valve. All three cusps are supported by muscle here, which is not so at the aortic valve.", rows: [], sources: [CHAMBERS] },
  "right-fibrous-trigone": { summary: "A triangle of tough tissue between the aortic and the mitral valve. With the membranous septum it forms the center of the heart’s fibrous skeleton.", rows: [], key: "The heart’s electrical bundle passes through this center.", sources: [CHAMBERS, SKELETON] },
  "left-fibrous-trigone": { summary: "A triangle of tough tissue between the aortic and the mitral valve, on the left side.", rows: [], sources: [CHAMBERS, SKELETON] },
  "intervalvular-fibrosa": { summary: "A sheet of fibrous tissue without blood vessels that joins the aortic and the mitral valve.", rows: [], sources: [ROOT] },
  "conus-tendon": { summary: "A cord-like band between the roots of the aorta and the pulmonary artery, left over from the heart’s development. Not everyone has one.", rows: [], sources: [EMBRYO] },

  // The electrical system. Its places in this model are schematic.
  "internodal-pathways": { summary: "The way the signal takes through the right atrium, from the SA node to the AV node.", rows: [], key: "The three tracts drawn here come from older descriptions. Whether special tracts exist has been debated for a century: they are not separate, insulated cables.", sources: [BEATS, AXIS] },
  "av-node": { summary: "A group of cells between the atria and the ventricles. It slows the signal a little, so the ventricles have time to fill.", rows: [], sources: [BEATS] },
  "bundle-of-his": { summary: "Carries the signal from the AV node through the heart’s fibrous center to the ventricles.", rows: [], sources: [CHAMBERS] },
  "left-bundle-branch": { summary: "Carries the signal down the left side of the septum. It usually splits into three main parts.", rows: [], sources: [CHAMBERS] },
  "right-bundle-branch": { summary: "Carries the signal down the right side of the septum and through the moderator band.", rows: [], sources: [CHAMBERS] },
  "purkinje-fibres": { summary: "The fine endings of the bundle branches, which spread the signal through both ventricles.", rows: [], sources: [CONDUCTION] },
  "parietal-serous-pericardium": { summary: "The smooth layer that lines the inside of the fibrous sac around the heart.", rows: [], sources: [SAC] },
};

const BY_PREFIX: [RegExp, StructureFacts][] = [
  [/^lv-papillary-muscle-/, { summary: "One of the two muscles in the left ventricle that hold the flaps of the mitral valve by fine cords.", rows: [], sources: [CHAMBERS] }],
  [/^rv-.*-papillary-muscle$/, { summary: "One of the muscles in the right ventricle that hold the flaps of the tricuspid valve by fine cords.", rows: [], sources: [CHAMBERS] }],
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

/** Shown for a part that no source we may use explains. */
export const NO_EXPLANATION = "No explanation available: we have not found a reliable source for this part.";

/** Ids with their own entry, for the content test. */
export const FACT_IDS = Object.keys(FACTS);
