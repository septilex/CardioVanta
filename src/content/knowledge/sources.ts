/**
 * Every source the Knowledge Centre cites. Each address was opened and read on the date given; add a source only
 * after doing the same. Sources with kind "project" are CardioVanta's own files, for facts about its model.
 */
export interface Source {
  title: string;
  publisher: string;
  url: string;
  /** YYYY-MM-DD */
  opened: string;
  kind: "medical" | "project";
}

const REPO = "https://github.com/septilex/CardioVanta/blob/main";
const MEDLINEPLUS = "MedlinePlus, US National Library of Medicine";
const NHLBI = "National Heart, Lung, and Blood Institute (NIH)";
const opened = "2026-12-18";

export const SOURCES = {
  "mp-nuclear-stress": { title: "Nuclear stress test", publisher: MEDLINEPLUS, url: "https://medlineplus.gov/ency/article/007201.htm", opened, kind: "medical" },
  "mp-exercise-stress": { title: "Exercise stress test", publisher: MEDLINEPLUS, url: "https://medlineplus.gov/ency/article/003878.htm", opened, kind: "medical" },
  "mp-stress-tests": { title: "Stress Tests", publisher: MEDLINEPLUS, url: "https://medlineplus.gov/lab-tests/stress-tests/", opened, kind: "medical" },
  "mp-stable-angina": { title: "Stable angina", publisher: MEDLINEPLUS, url: "https://medlineplus.gov/ency/article/000198.htm", opened, kind: "medical" },
  "mp-chd": { title: "Coronary heart disease", publisher: MEDLINEPLUS, url: "https://medlineplus.gov/ency/article/007115.htm", opened, kind: "medical" },
  "nhlbi-heart-tests": { title: "Heart Tests", publisher: NHLBI, url: "https://www.nhlbi.nih.gov/health/heart-tests", opened, kind: "medical" },
  "nhlbi-angina": { title: "Angina (Chest Pain)", publisher: NHLBI, url: "https://www.nhlbi.nih.gov/health/angina", opened, kind: "medical" },
  "nhlbi-blood-flow": { title: "How the Heart Works: How Blood Flows through the Heart", publisher: NHLBI, url: "https://www.nhlbi.nih.gov/health/heart/blood-flow", opened, kind: "medical" },
  "eacvi-spect-2025": {
    title: "Patient centric performance and interpretation of SPECT and SPECT/CT myocardial perfusion imaging: a clinical consensus statement",
    publisher: "European Association of Cardiovascular Imaging, 2025",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12096082/",
    opened,
    kind: "medical",
  },
  "mps-evidence-2004": {
    title: "Myocardial perfusion scintigraphy: the evidence",
    publisher: "European Journal of Nuclear Medicine and Molecular Imaging, 2004",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2562441/",
    opened,
    kind: "medical",
  },
  "brazil-nuclear-2020": {
    title: "Update of the Brazilian Guideline on Nuclear Cardiology",
    publisher: "Arquivos Brasileiros de Cardiologia, 2020",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7077582/",
    opened,
    kind: "medical",
  },
  "viability-2011": {
    title: "Radionuclide Imaging of Viable Myocardium: Is it Underutilized?",
    publisher: "Current Cardiovascular Imaging Reports, 2011",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3085107/",
    opened,
    kind: "medical",
  },
  "est-guide-2026": {
    title: "Exercise Stress Testing in Clinical Cardiology: A Practical Guide to Performance and Interpretation",
    publisher: "Journal of Clinical Medicine, 2026",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12942606/",
    opened,
    kind: "medical",
  },
  "est-review-2017": {
    title: "Application of exercise ECG stress test in the current high cost modern-era healthcare system",
    publisher: "Indian Heart Journal, 2017",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5560878/",
    opened,
    kind: "medical",
  },
  "j-point-2021": {
    title: "J wave syndrome: Benign or malignant?",
    publisher: "ARYA Atherosclerosis, 2021",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9137236/",
    opened,
    kind: "medical",
  },

  "cv-contract": { title: "Clinical feature contract 2.1.0: the 13 inputs and the outcome", publisher: "CardioVanta", url: `${REPO}/cardiovanta_ml/contracts/feature_schema.v2.json`, opened, kind: "project" },
  "cv-field-help": { title: "Assessment field guide", publisher: "CardioVanta", url: `${REPO}/src/app/assessment/studio/fields.ts`, opened, kind: "project" },
  "cv-result-screen": { title: "Assessment result screen", publisher: "CardioVanta", url: `${REPO}/src/app/assessment/page.tsx`, opened, kind: "project" },
  "cv-model-metadata": { title: "Model 1.1.1: training data, input importance and threshold policy", publisher: "CardioVanta", url: `${REPO}/artifacts/model-1.1.1/metadata.json`, opened, kind: "project" },
  "cv-model-weights": { title: "Model 1.1.1: weights and calibration", publisher: "CardioVanta", url: `${REPO}/artifacts/model-1.1.1/model.json`, opened, kind: "project" },
  "cv-model-background": { title: "Model 1.1.1: the average patient used for explanations", publisher: "CardioVanta", url: `${REPO}/artifacts/model-1.1.1/shap_background.json`, opened, kind: "project" },
  "cv-explain": { title: "How factor contributions are calculated", publisher: "CardioVanta", url: `${REPO}/cardiovanta_ml/inference/explain.py`, opened, kind: "project" },
  "cv-evaluation": { title: "H2.1 calibration confirmation: model evaluation", publisher: "CardioVanta", url: `${REPO}/reports/h2_1_calibration_confirmation.md`, opened, kind: "project" },
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
