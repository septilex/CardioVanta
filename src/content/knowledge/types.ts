/** The Knowledge Centre's content model: topics are plain data, and every piece of prose names its sources. */
import type { FeatureId } from "../../types/generated-features";
import type { SourceId } from "./sources";

/** Prose and the sources that support it. No source is a type error; scripts/check-knowledge-content.ts checks it too. */
export interface Cited {
  text: string;
  sources: readonly [SourceId, ...SourceId[]];
}

export interface SectionItem {
  title?: string;
  paragraphs: readonly Cited[];
}

export interface TopicSection {
  id: string;
  heading: string;
  /** steps: numbered cards. definitions: term and meaning rows. prose: plain paragraphs. */
  layout: "steps" | "definitions" | "prose";
  items: readonly SectionItem[];
  /** A closing paragraph under steps or definitions. */
  note?: Cited;
}

export interface Caption extends Cited {
  title: string;
}

export interface QuizContent {
  question: string;
  options: readonly string[];
  /** Index into options. */
  answer: number;
  right: Cited;
  wrong: Cited;
}

export type PerfusionResult = "normal" | "reversible" | "fixed";
export type PerfusionImage = "stress" | "rest";
export type EcgCaption = "none" | "small" | "flat" | "down" | "up" | "upDeep";

export interface PerfusionMapContent {
  kind: "perfusion-map";
  heading: string;
  intro: Cited;
  captions: Record<PerfusionResult, Record<PerfusionImage, Caption>>;
}

export interface EcgTraceContent {
  kind: "ecg-trace";
  heading: string;
  intro: Cited;
  rangeNote: Cited;
  /** "{mm}" in a title becomes the slider's value. */
  captions: Record<EcgCaption, Caption>;
}

export interface SampleResultsContent {
  kind: "sample-results";
  heading: string;
  intro: Cited;
  /** Shown for the first patient; the others say what changed. */
  sample: Caption;
  note: Cited;
}

/** The interactive part of a topic. Captions are content, so they carry sources like every other sentence. */
export type WidgetContent = PerfusionMapContent | EcgTraceContent | SampleResultsContent;

export interface Topic {
  slug: string;
  title: string;
  /** The Assessment stage, or the part of the result, the topic belongs to (shown in the breadcrumb). */
  category: string;
  summary: Cited;
  /** Assessment input ids (assessment-fields.json); empty for the result topic. */
  assessmentFields: readonly FeatureId[];
  inAssessment: { title: string; body: Cited };
  /** Ids from the 3D Heart Explorer's registry. The link opens the first one. */
  explorerStructures: readonly string[];
  explorerHeading: string;
  widget: WidgetContent;
  sections: readonly TopicSection[];
  model: { title: string; paragraphs: readonly Cited[]; caution: Cited };
  quiz: QuizContent;
  related: readonly { label: string; href: string }[];
  /** Every source used on the page, in the order shown. */
  sources: readonly SourceId[];
  /** The date the sources were last opened and compared with the text (YYYY-MM-DD). */
  lastChecked: string;
}
