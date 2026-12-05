/**
 * Research record shown on /research. Every entry is taken from a tracked report; `source` names it.
 * Dates and figures were checked against the reports and git history on 2026-12-05.
 */
import { sourceUrl } from "./model";

export type MilestoneStatus = "adopted" | "rejected" | "finding" | "resolved";

export const MILESTONE_LABEL: Record<MilestoneStatus, string> = {
  adopted: "Adopted",
  rejected: "Not adopted",
  finding: "Finding",
  resolved: "Resolved",
};

export interface Milestone {
  when: string;
  title: string;
  status: MilestoneStatus;
  body: string;
}

export interface Era {
  name: string;
  items: Milestone[];
}

export const ERAS: Era[] = [
  {
    name: "Foundations · Oct 2026",
    items: [
      {
        when: "2 Oct",
        title: "Training provenance and artifact integrity",
        status: "adopted",
        body: "Model metadata records the data hashes, random seed and Git commit used for training, and a SHA-256 manifest of the model files is checked in CI.",
      },
      {
        when: "6 Oct",
        title: "Nested cross-validation correction",
        status: "adopted",
        body: "Model selection moved inside a global nested cross-validation, with a dedicated leakage test.",
      },
      {
        when: "19 Oct",
        title: "Phase 16: feature engineering",
        status: "rejected",
        body: "Alternative feature representations were evaluated. The recorded decision was to keep the frozen baseline.",
      },
      {
        when: "21 Oct",
        title: "Phase 17: cross-cohort research",
        status: "finding",
        body: "Work with the Hungarian and Long Beach cohorts and the UCI codebook revealed that the training target was inverted and that chest-pain codes had been recoded. Both were corrected in the next era.",
      },
    ],
  },
  {
    name: "Foundation rebuild · 31 Oct 2026",
    items: [
      {
        when: "R0.3",
        title: "Outcome orientation correction",
        status: "adopted",
        body: "The probability column had meant no disease: a synthetic profile with signs associated with CAD scored 1.4%. Disease orientation is now declared per model and mapped explicitly.",
      },
      {
        when: "R1",
        title: "Unified clinical feature contract",
        status: "adopted",
        body: "One JSON contract (now v2.1.0) defines the 13 inputs, codes, units, ranges and per-code evidence. Python and TypeScript definitions are generated from it, and CI rejects stale generated code.",
      },
      {
        when: "R2",
        title: "Model registry and artifact verification",
        status: "adopted",
        body: "The cardiovanta_ml package loads an explicitly versioned model and verifies every file's SHA-256 before reading it. Any mismatch stops the service from starting.",
      },
      {
        when: "R3",
        title: "Runtime and CI hardening",
        status: "adopted",
        body: "Python 3.12, a pinned numerical stack, a clean-install check of the model package and a restructured CI.",
      },
    ],
  },
  {
    name: "Pre-registered studies · Oct to Nov 2026",
    items: [
      {
        when: "R4",
        title: "Count encoding of major vessels (ca)",
        status: "rejected",
        body: "Treating ca as a count did not improve calibration or stability. The production encoding was kept.",
      },
      {
        when: "H2",
        title: "Calibration of the training recipe",
        status: "finding",
        body: "The original recipe is under-confident (calibration slope about 1.29). Pooled out-of-fold calibration brought it to about 1.02 in 10 of 10 repeats; class weighting had no effect.",
      },
      {
        when: "H2.1",
        title: "Calibration confirmation",
        status: "adopted",
        body: "On 20 new partitions, pooled out-of-fold calibration moved the slope from 1.267 to 1.003 with no loss of discrimination; all four pre-registered criteria passed. Adopted as model 1.1.0.",
      },
      {
        when: "R5",
        title: "Explanation stability",
        status: "finding",
        body: "Across 3,562 single-feature changes to 100 synthetic profiles, the explanation always moved in the same direction as the probability. Instability concentrates on inputs whose codes had no established meaning.",
      },
      {
        when: "R6",
        title: "Feature codebook resolution",
        status: "resolved",
        body: "All 242 development rows were matched one-to-one to the UCI Cleveland records: restecg, slope and thal use a different code order from the UCI codebook, and ca = 4 and thal = 0 are missing values. Contract 2.1.0 records the verified meanings.",
      },
      {
        when: "R7",
        title: "Unverified feature ablation",
        status: "finding",
        body: "The recipe depends materially on ca and thal and barely on slope. Removing all three lowered ROC-AUC from 0.913 to 0.877.",
      },
    ],
  },
  {
    name: "Operations · Nov to Dec 2026",
    items: [
      {
        when: "3 Nov",
        title: "Production verification",
        status: "finding",
        body: "A read-only check found the live deployment still serving the inverted, pre-correction output.",
      },
      {
        when: "4 Nov",
        title: "Prediction containment",
        status: "adopted",
        body: "Predictions were switched off by a committed setting until corrected serving code was verified in production.",
      },
      {
        when: "11 Nov",
        title: "Predictions re-enabled",
        status: "resolved",
        body: "Corrected serving code was deployed and verified, and the committed switch was opened again.",
      },
      {
        when: "15–16 Nov",
        title: "Model 1.1.0 served, then 1.1.1",
        status: "adopted",
        body: "The pooled-calibration model (1.1.0) replaced 1.0.0, then was exported parameter-for-parameter to a NumPy-only form (1.1.1) for faster cold starts. Probabilities agree to within 2.2e-16.",
      },
      {
        when: "5 Dec",
        title: "Privacy, abuse and session hardening",
        status: "adopted",
        body: "Prediction logs stopped carrying results, anonymous feedback gained limits and a 180-day retention, sessions refresh safely, and AI explanation output is checked against the scientific scope.",
      },
    ],
  },
];

export interface MetricRow {
  name: string;
  original: string;
  range?: string;
  pooled: string;
  meaning: string;
  limit: string;
}

/** H2.1: mean over 20 repeats of 5-fold nested, duplicate-aware cross-validation on the 242-patient cohort. */
export const METRICS: MetricRow[] = [
  {
    name: "ROC-AUC",
    original: "0.911",
    range: "0.904–0.919",
    pooled: "0.911",
    meaning: "How often the model ranks a patient with disease above one without (1 is perfect, 0.5 is chance).",
    limit: "Ranking only: a model can rank well and still give wrong-sized probabilities.",
  },
  {
    name: "Log loss",
    original: "0.380",
    pooled: "0.374",
    meaning: "Penalises probabilities that are confidently wrong. Lower is better.",
    limit: "Depends on how common the disease is in this cohort.",
  },
  {
    name: "Brier score",
    original: "0.117",
    pooled: "0.116",
    meaning: "Mean squared gap between the probability and what happened. Lower is better.",
    limit: "Mixes ranking and calibration; also depends on prevalence.",
  },
  {
    name: "Calibration slope",
    original: "1.267",
    range: "1.169–1.374",
    pooled: "1.003",
    meaning: "1 is ideal. Above 1 means the probabilities are too timid, pulled towards 50%.",
    limit: "Measured on the development cohort only; calibration on other populations is unknown.",
  },
  {
    name: "Expected calibration error",
    original: "0.059",
    pooled: "0.040",
    meaning: "Average gap between predicted and observed frequency across 10 probability bins.",
    limit: "Sensitive to binning with only 242 patients.",
  },
];

export interface Cohort {
  name: string;
  place: string;
  patients: string;
  role: string;
  use: string;
}

/** The UCI heart-disease cohorts that appear in the project's research. */
export const COHORTS: Cohort[] = [
  {
    name: "Cleveland Clinic Foundation",
    place: "Cleveland, United States",
    patients: "242 development + 61 locked",
    role: "Development cohort",
    use: "Trains and internally validates the served model (Kaggle redistribution of the UCI Cleveland data). The 61 locked rows are recorded for provenance only.",
  },
  {
    name: "Hungarian Institute of Cardiology",
    place: "Budapest, Hungary",
    patients: "294",
    role: "Cross-cohort research",
    use: "Used in Phase 17 to study candidate models across centres. It has not been used to validate the served model.",
  },
  {
    name: "VA Medical Center, Long Beach",
    place: "California, United States",
    patients: "200",
    role: "Cross-cohort research",
    use: "Used in Phase 17 alongside the Hungarian cohort. A high-prevalence veteran population; not used to validate the served model.",
  },
];

export interface SourceDoc {
  path: string;
  title: string;
  note: string;
}

export const SOURCES: SourceDoc[] = [
  { path: "artifacts/models/cardiovanta-lr13/1.1.1/model_card.md", title: "Model card: cardiovanta-lr13 1.1.1", note: "The served model" },
  { path: "artifacts/models/cardiovanta-lr13/1.1.0/model_card.md", title: "Model card: cardiovanta-lr13 1.1.0", note: "Evaluation, intended use and limits" },
  { path: "reports/h2_1_calibration_confirmation.md", title: "H2.1 Calibration confirmation", note: "Source of the evaluation table" },
  { path: "reports/h2_calibration_recipe.md", title: "H2 Calibration recipe", note: "Under-confidence finding" },
  { path: "reports/r4_ca_count_encoding.md", title: "R4 Count encoding of ca", note: "Pre-registered, not supported" },
  { path: "reports/r5_explanation_stability.md", title: "R5 Explanation stability", note: "3,562 synthetic perturbations" },
  { path: "reports/r6_feature_codebook_resolution.md", title: "R6 Codebook resolution", note: "Verified feature codes" },
  { path: "reports/r7_unverified_feature_ablation.md", title: "R7 Unverified feature ablation", note: "Dependence on ca, thal, slope" },
  { path: "reports/phase17_multicenter_validation.md", title: "Phase 17 Cross-cohort research", note: "Hungarian and Long Beach cohorts" },
  { path: "cardiovanta_ml/contracts/feature_schema.v2.json", title: "Clinical feature contract v2.1.0", note: "Inputs, codes and evidence levels" },
  { path: "docs/threshold-policy.md", title: "Threshold policy", note: "Why no decision threshold is set" },
  { path: "docs/privacy.md", title: "Privacy and data retention", note: "What is stored, and for how long" },
  { path: "docs/ai-safety.md", title: "AI explanation safety", note: "Constraints and evaluation (AI is off)" },
  { path: "docs/reports/CARDIOVANTA_ULTIMATE_MASTER_ENGINEERING_REPORT.md", title: "Master engineering report", note: "Full history and evidence levels" },
];

export const sourceLink = (doc: SourceDoc) => sourceUrl(doc.path);
