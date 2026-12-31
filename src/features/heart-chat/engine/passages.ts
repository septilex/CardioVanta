/**
 * Everything the assistant can answer from: the Knowledge Centre, the input guide, the heart's facts, and a few notes on
 * the project itself. Each passage keeps its sources. scripts/build-assistant-passages.ts writes them to
 * src/content/assistant-passages.json, which the browser searches.
 */
import { FACT_LABELS, factsOf, partsOf } from "../../../app/explorer/unified/facts";
import { FIELD_GUIDE } from "../../../app/assessment/studio/fields";
import { hubInputs } from "../../../content/knowledge/hub";
import { TOPICS } from "../../../content/knowledge";
import { SOURCES, type SourceId } from "../../../content/knowledge/sources";
import type { Cited } from "../../../content/knowledge/types";
import type { FeatureId } from "../../../types/generated-features";

export interface Passage {
  id: string;
  title: string;
  text: string;
  /** Other words people use for it. Searched, never shown. */
  also?: string;
  sources: { title: string; url: string }[];
  /** The page that says more. */
  href?: string;
}

const REPO = "https://github.com/septilex/CardioVanta/blob/main";
const join = (parts: readonly Cited[]) => parts.map((p) => p.text).join(" ");
const cite = (parts: readonly Cited[]) => [...new Set(parts.flatMap((p) => p.sources as readonly SourceId[]))].map((id) => ({ title: SOURCES[id].title, url: SOURCES[id].url }));

const topics = (): Passage[] =>
  TOPICS.flatMap((t) => {
    const href = `/knowledge/${t.slug}`;
    return [
      { id: `${t.slug}#summary`, title: t.title, text: t.summary.text, sources: cite([t.summary]), href },
      ...t.sections.flatMap((s) =>
        s.layout === "definitions"
          ? s.items.map((item, i) => ({ id: `${t.slug}#${s.id}.${i + 1}`, title: item.title ?? s.heading, text: join(item.paragraphs), also: s.heading, sources: cite(item.paragraphs), href: `${href}#${s.id}` }))
          : [
              {
                id: `${t.slug}#${s.id}`,
                title: s.heading,
                text: join([...s.items.flatMap((item) => item.paragraphs), ...(s.note ? [s.note] : [])]),
                also: t.title,
                sources: cite([...s.items.flatMap((item) => item.paragraphs), ...(s.note ? [s.note] : [])]),
                href: `${href}#${s.id}`,
              },
            ]
      ),
      { id: `${t.slug}#model`, title: t.model.title, text: join([...t.model.paragraphs, t.model.caution]), also: `${t.title} model matters most important`, sources: cite([...t.model.paragraphs, t.model.caution]), href },
    ];
  });

const inputs = (): Passage[] =>
  (Object.keys(hubInputs) as FeatureId[]).map((id) => ({
    id: `input:${id}`,
    title: hubInputs[id].label,
    text: `${FIELD_GUIDE[id].help} It comes from: ${FIELD_GUIDE[id].source.toLowerCase()}.`,
    also: "input measurement value",
    sources: [{ title: SOURCES["cv-field-help"].title, url: SOURCES["cv-field-help"].url }],
    href: hubInputs[id].href ?? `/knowledge#input-${id}`,
  }));

/** Valves share one fact for all their flaps. */
const VALVES: [id: string, title: string][] = [
  ["mitral-anterior-leaflet", "Mitral valve"],
  ["tricuspid-anterior-leaflet", "Tricuspid valve"],
  ["aortic-cusp-a", "Aortic valve"],
  ["pulmonary-cusp-a", "Pulmonary valve"],
];
const OTHER_NAMES: Record<string, string> = {
  "sa-node": "sinoatrial node pacemaker rhythm heartbeat",
  "left-anterior-descending-artery": "LAD",
  "right-coronary-artery": "RCA",
  "circumflex-artery": "LCX",
  "ascending-aorta": "aorta",
};
/** The parts people ask about by name. The small ones are explained in the Explorer; here their texts would catch other questions. */
const MAIN_PARTS = [
  "left-ventricle", "right-ventricle", "right-atrium", "left-atrium", "ascending-aorta", "pulmonary-trunk",
  "right-pulmonary-artery", "left-pulmonary-artery", "superior-vena-cava", "inferior-vena-cava", "coronary-sinus",
  "left-main-coronary-artery", "left-anterior-descending-artery", "circumflex-artery", "right-coronary-artery",
  "sa-node", "fibrous-pericardium",
];
const parts = (): Passage[] =>
  [...MAIN_PARTS.map((id) => [id, id === "sa-node" ? "Sinoatrial node" : id.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase())] as const), ...VALVES].map(([id, title]) => {
    const facts = factsOf({ id })!;
    const rows = facts.rows.map(([kind, value]) => `${FACT_LABELS[kind]}: ${partsOf(value).map((p) => p.text).join("").replace(/^./, (c) => c.toLowerCase())}.`);
    return {
      id: `part:${id}`,
      title,
      text: [facts.summary, ...rows, facts.key].filter(Boolean).join(" "),
      also: `${OTHER_NAMES[id] ?? ""} blood goes comes function job`.trim(),
      sources: facts.sources.map(({ title: name, url }) => ({ title: name, url })),
      href: `/explorer?s=${id}`,
    };
  });

const file = (title: string, path: string) => ({ title, url: `${REPO}/${path}` });
const CARD = file("ECG model card", "public/models/ecg/1.0.0/MODEL_CARD.md");
const README = file("CardioVanta: overview", "README.md");
const LIMITS = file("CardioVanta: limitations", "docs/limitations.md");
const ARTERIES = file("Plan of December 2026: why the arteries are not coloured", "docs/archive/plans/MASTER-PLAN.md");
const BEFORE = file("Before-scans model: how it was built", "artifacts/before-scans/1.0.0/metadata.json");
const PRIVACY = file("Privacy and data retention", "docs/privacy.md");
const LOCO = file("Before-scans model: scores on other hospitals", "experiments/results/before_scans_loco.json");

/** About the project. Every figure is checked against the file it cites (__tests__/heartChat.test.ts). */
const project: Passage[] = [
  {
    id: "project:about",
    title: "What CardioVanta is",
    text: "CardioVanta is a study project. It estimates the chance of a narrowed coronary artery, reads sample ECGs for signs of a heart attack, and shows both beside a 3D heart. It is not a diagnosis and is not clinically validated.",
    also: "website app project purpose",
    sources: [README],
    href: "/about",
  },
  {
    id: "project:two-steps",
    title: "Before scans and after scans",
    text: "There are two estimates. Before scans uses 9 everyday measurements. After scans uses all 13, including cholesterol, ST slope, the vessels seen on fluoroscopy and the thallium scan. They are two separate models that learned from different patients, so the difference between them is not the effect of the scans alone.",
    also: "difference between estimates 9 13 inputs measurements",
    sources: [BEFORE, { title: SOURCES["cv-model-weights"].title, url: SOURCES["cv-model-weights"].url }],
    href: "/case",
  },
  {
    id: "project:how-score",
    title: "How the score is worked out",
    text: "The Assessment takes 13 inputs. The model gives each one a weight, which it learned from 242 patients, and adds them up into one raw score. A last step, calibration, turns that score into a percentage. It is the model's estimate of the chance that a major heart artery is narrowed by more than 50%.",
    also: "CardioVanta work out calculate calculated result percentage estimate method",
    sources: (["cv-model-weights", "cv-contract"] as const).map((id) => ({ title: SOURCES[id].title, url: SOURCES[id].url })),
    href: "/knowledge/reading-your-result",
  },
  {
    id: "project:inputs",
    title: "The 13 inputs the Assessment needs",
    text: `The Assessment needs 13 inputs: ${Object.values(hubInputs).map((i) => i.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())).join(", ")}.`,
    also: "enter fill in form measurements values fields",
    sources: [{ title: SOURCES["cv-contract"].title, url: SOURCES["cv-contract"].url }],
    href: "/assessment",
  },
  {
    id: "project:cad-score",
    title: "How well the CAD models were tested",
    text: "The before-scans model was tested on two hospitals it had never seen. It scored 0.89 in Hungary and 0.74 in Long Beach (ROC-AUC: 1 is perfect, 0.5 is guessing). The after-scans model scored 0.91 in repeated checks on the same 242 patients it was built from, all from one hospital. It has not been tested on patients from anywhere else.",
    also: "accuracy accurate score performance validated validation tested other hospitals trust good",
    sources: [LOCO, { title: SOURCES["cv-evaluation"].title, url: SOURCES["cv-evaluation"].url }],
  },
  {
    id: "project:ecg-model",
    title: "What the ECG model does",
    text: "The ECG model reads a 10-second, 12-lead ECG and looks for signs of a heart attack in three walls of the left ventricle: inferior, front with septum, and lateral. It learned from PTB-XL, a public set of 21,799 ECGs. It runs in your browser. In Case Studio, a wall it flags lights up on the 3D heart.",
    also: "infarct infarction wall neural network deep learning trained dataset",
    sources: [CARD],
    href: "/case",
  },
  {
    id: "project:ecg-score",
    title: "How accurate the ECG model is",
    text: "On test ECGs from patients it had never seen, it scored 0.95 for the inferior wall, 0.97 for the front wall and septum, and 0.94 for the lateral wall (ROC-AUC: 1 is perfect, 0.5 is guessing). When it flags the lateral wall it is right only about 2 times in 10, because those heart attacks are rare in the data.",
    also: "accuracy score performance test results good right wrong false alarm",
    sources: [CARD, file("ECG model: the one-time test", "experiments/results/ecg_infarct_test.json")],
  },
  {
    id: "project:ecg-limits",
    title: "What the ECG model can't do",
    text: "It cannot tell a new heart attack from an old one. It does not cover the posterior wall. It learned from one German archive, so other hospitals are untested. It can miss a heart attack and it can raise a false alarm.",
    also: "limits limitations cannot weakness posterior miss recent",
    sources: [CARD],
  },
  {
    id: "project:cases",
    title: "The teaching cases",
    text: "The six teaching cases in Case Studio are invented. No case describes a real person. The sample ECGs are real recordings from the public PTB-XL set, and they belong to other people than the cases.",
    also: "patients real fake made up sample",
    sources: [file("Teaching cases", "src/content/cases.ts"), CARD],
    href: "/case",
  },
  {
    id: "project:privacy",
    title: "What happens to your data",
    text: "We do not save your health data. The measurements you enter are sent to the prediction service to calculate the estimate. They are not stored in any database. ECGs are read in your browser and are not uploaded.",
    also: "store save keep privacy private personal information upload server share",
    sources: [PRIVACY],
  },
  {
    id: "project:no-artery-colours",
    title: "Why the arteries are not coloured by risk",
    text: "We checked whether everyday measurements can tell which artery is narrowed. They barely can: the scores were 0.49 to 0.65, where 0.50 is guessing. Colouring arteries that way would look impressive and mean almost nothing, so the 3D heart doesn't do it.",
    also: "color colour blocked narrowed which artery show",
    sources: [ARTERIES],
  },
];

const web = (title: string, url: string) => ({ title, url });
const NHLBI_FLOW = web("How Blood Flows through the Heart (NHLBI)", "https://www.nhlbi.nih.gov/health/heart/blood-flow");
const VENTRICLES = factsOf({ id: "right-ventricle" })!.sources.map(({ title, url }) => ({ title, url }));

/** Common questions no simple page in the library answers. Wording approved by the project owner on 2026-12-25. */
const basics: Passage[] = [
  {
    id: "basics:left-side",
    title: "Why the left side of the heart is thicker",
    text: "The left ventricle pumps blood to the whole body, so it needs high pressure. The right ventricle only pumps to the lungs, which are close by. Harder work needs a thicker muscle wall.",
    also: "left side heart thicker than right wall muscle bigger stronger",
    sources: [NHLBI_FLOW, ...VENTRICLES],
    href: "/explorer?s=left-ventricle",
  },
  {
    id: "basics:q-wave",
    title: "What a Q wave is",
    text: "A Q wave is a small dip at the start of the heart's main spike on an ECG. Small ones can be normal. Large ones can be a sign of scarring from an earlier heart attack.",
    also: "Q waves ECG pathological",
    sources: [web("Q Wave (LITFL ECG Library)", "https://litfl.com/q-wave-ecg-library/")],
  },
  {
    id: "basics:st-elevation",
    title: "What ST elevation means",
    text: "Part of the ECG line sits higher than normal. It can be a sign of a heart attack happening now, which is an emergency. Other conditions can cause it too, so a doctor must check it.",
    also: "ST elevation raised segment STEMI",
    sources: [
      web("Comprehensive review of ST-segment elevation myocardial infarction", "https://pmc.ncbi.nlm.nih.gov/articles/PMC10615529/"),
      web("Myocardial Ischemic Syndromes, Heart Failure Syndromes, Electrocardiographic Abnormalities", "https://pmc.ncbi.nlm.nih.gov/articles/PMC7211159/"),
    ],
  },
  {
    id: "project:not-a-doctor",
    title: "CardioVanta can't replace a doctor",
    text: "No. CardioVanta is a study project. It cannot diagnose you, and it is not clinically validated. If you feel unwell, see a doctor. For chest pain, breathlessness or fainting, call your local emergency number.",
    also: "can this website replace a doctor instead of diagnosis",
    sources: [LIMITS],
    href: "/about",
  },
];

export const buildPassages = (): Passage[] => [...topics(), ...inputs(), ...parts(), ...project, ...basics];
