/**
 * The platform capability map: every area of CardioVanta and its honest status.
 *
 * "live" means usable on the public deployment today. "conditional" means built and tested but only active where
 * the deployment switches it on (and the page says so when it is off). "planned" means not built: the entry
 * describes intent and links to the architecture note in docs/v2, never to a working feature.
 */
export type CapabilityStatus = "live" | "conditional" | "planned";

export const STATUS_LABEL: Record<CapabilityStatus, string> = {
  live: "Live",
  conditional: "When enabled",
  planned: "Planned · not built",
};

export interface Capability {
  id: string;
  name: string;
  summary: string;
  status: CapabilityStatus;
  /** Route for live and conditional capabilities; planned ones have none. */
  href?: string;
  /** For conditional capabilities: what must be switched on. */
  requires?: string;
}

export const CAPABILITIES: Capability[] = [
  {
    id: "assessment",
    name: "CAD probability assessment",
    summary: "Thirteen clinical measurements in, a calibrated probability of existing significant obstructive CAD out, explained input by input.",
    status: "live",
    href: "/assessment",
  },
  {
    id: "model",
    name: "Model intelligence",
    summary: "The served model, its inputs, calibration, explanation method and limits, generated from the registered artifact and the feature contract.",
    status: "live",
    href: "/model",
  },
  {
    id: "research",
    name: "Research and evidence",
    summary: "Pre-registered studies, development-cohort evaluation, cohorts and every source report.",
    status: "live",
    href: "/research",
  },
  {
    id: "learn",
    name: "Heart and CAD basics",
    summary: "What coronary artery disease is, how it is confirmed, and what each of the thirteen measurements records.",
    status: "live",
    href: "/learn",
  },
  {
    id: "workspace",
    name: "Researcher workspace",
    summary: "Accounts with roles, evaluation-metric imports with live status, and review of anonymous explanation feedback.",
    status: "conditional",
    href: "/research/workspace",
    requires: "research accounts (off on the public deployment)",
  },
  {
    id: "anatomy-3d",
    name: "Interactive 3D heart anatomy",
    summary: "An explorable, labelled anatomical heart for education. Personalised anatomy would need validated imaging data, which the 13-input model cannot provide.",
    status: "planned",
  },
  {
    id: "global",
    name: "Global cardiovascular intelligence",
    summary: "Country and regional cardiovascular statistics with source, reporting period and licence attached to every figure.",
    status: "planned",
  },
  {
    id: "assistant",
    name: "Evidence-grounded research assistant",
    summary: "Answers drawn only from a curated, licensed library of cardiovascular papers, with exact citations, abstention and clinical review.",
    status: "planned",
  },
];

export interface RoadmapItem {
  id: string;
  name: string;
  why: string;
  prerequisites: string[];
  /** Architecture note in docs/v2. */
  doc: string;
}

export const ROADMAP: RoadmapItem[] = [
  {
    id: "anatomy-3d",
    name: "Interactive 3D heart anatomy",
    why: "Coronary disease is easier to understand when you can see where the arteries run. A generic, labelled model can teach that; it cannot show an individual heart.",
    prerequisites: [
      "A licensed, anatomically reviewed 3D model",
      "A rendering module loaded only on its own route",
      "Clinical review of every label and explanation",
    ],
    doc: "docs/v2/07-future-3d-heart.md",
  },
  {
    id: "global",
    name: "Global cardiovascular intelligence",
    why: "Cardiovascular disease differs widely between countries. Comparisons are only useful when every figure carries its source, period and licence.",
    prerequisites: [
      "Licensed data sources with stable identifiers",
      "Provenance, reporting period and licence stored with each value",
      "Localisation of units, names and number formats",
    ],
    doc: "docs/v2/08-future-global-intelligence.md",
  },
  {
    id: "assistant",
    name: "Evidence-grounded research assistant",
    why: "Questions about cardiovascular research deserve answers that cite exact passages and say when the evidence is weak, conflicting or missing.",
    prerequisites: [
      "A curated, licensed paper library with DOIs and versions",
      "Hybrid retrieval, citation checking and abstention",
      "An evaluation set and clinician review before any release",
    ],
    doc: "docs/v2/09-future-research-assistant.md",
  },
];
