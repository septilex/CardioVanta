/** Shared types for the 3D Heart Explorer. The engine and the React layer only meet through these. */

export type StructureCategory = "chamber" | "great-vessel" | "coronary-artery" | "cardiac-vein";

/** One selectable structure, as written by scripts/explorer/build_heart_asset.py. */
export interface AnatomyStructure {
  id: string;
  name: string;
  category: StructureCategory;
  /** Mesh (and node) names in the GLB; these are the original HRA mesh names. */
  meshes: string[];
  source: "heart" | "vasculature";
  /** How far the structure moves outward while selected, in millimetres. */
  liftMm: number;
  /** Centre of the structure's vertices in model space (metres). */
  centroid: [number, number, number];
  radius: number;
  note?: string;
}

export interface AnatomySource {
  title: string;
  version: string;
  creators: string[];
  sourceReviewers: string[];
  date: string;
  doi: string;
  url: string;
  metadata: string;
  citation: string;
  license: string;
  licenseUrl: string;
  retrieved: string;
}

export interface AnatomyManifest {
  schemaVersion: number;
  id: string;
  title: string;
  asset: { url: string; sha256: string; bytes: number };
  sources: AnatomySource[];
  libraryCitation: string;
  review: { status: "not-reviewed" | "reviewed"; note: string };
  structures: AnatomyStructure[];
  excluded: { name: string; meshes: string[]; reason: string }[];
}

export type ViewerState = "loading" | "ready" | "error" | "unsupported";

/** Where the selection label should point, in CSS pixels relative to the viewport element. */
export interface LabelAnchor {
  x: number;
  y: number;
  /** Screen position of the model's centre, so the label can sit on the outside of the heart. */
  centreX: number;
  centreY: number;
  /** True when the structure is hidden behind other structures from the current angle. */
  occluded: boolean;
}

export interface ViewerCallbacks {
  onState(state: ViewerState, detail?: string): void;
  /** Download progress from 0 to 1, or null when the size is unknown. */
  onProgress(fraction: number | null): void;
  /** The user selected a structure (or cleared the selection) inside the 3D view. */
  onSelect(id: string | null): void;
  /** Called after every rendered frame while a structure is selected; null when nothing is selected. */
  onAnchor(anchor: LabelAnchor | null): void;
}

export interface ViewerOptions {
  modelUrl: string;
  structures: AnatomyStructure[];
  reducedMotion: boolean;
  callbacks: ViewerCallbacks;
}

/** The 3D engine as React sees it. Implemented with plain three.js in engine/HeartViewerEngine.ts. */
export interface HeartViewer {
  select(id: string | null): void;
  resetView(): void;
  /** Positive zooms in, negative zooms out. */
  zoom(direction: 1 | -1): void;
  setReducedMotion(reduce: boolean): void;
  dispose(): void;
}

export type HeartViewerFactory = (container: HTMLElement, options: ViewerOptions) => HeartViewer;
