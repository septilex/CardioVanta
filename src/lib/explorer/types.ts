/** Shared types for the 3D Heart Explorer. The engine and the React layer only meet through these. */

import type { SectionShape } from "./lvSection";
import type { HeartWall } from "./lvWalls";

export type { SectionShape };

export type StructureCategory =
  | "chamber"
  | "great-vessel"
  | "coronary-artery"
  | "cardiac-vein"
  /** Realism heart only. */
  | "valve"
  | "internal"
  | "fat"
  /** Anatomy v3 only. */
  | "septum"
  | "fibrous"
  | "conduction"
  | "pericardium";

/** How a structure came to be: from donor data (possibly re-meshed), or built from textbook anatomy. */
export interface StructureProvenance {
  kind: "sourced" | "derived" | "constructed";
  basis: string;
  sourceMeshes?: string[];
  /** Published descriptions a constructed structure follows. */
  references?: string[];
}

/** One selectable structure, as written by scripts/explorer/build_heart_asset.py. */
export interface AnatomyStructure {
  id: string;
  name: string;
  category: StructureCategory;
  /** Mesh (and node) names in the GLB; these are the original HRA mesh names. */
  meshes: string[];
  source: "heart" | "vasculature" | "constructed" | "bodyparts3d";
  /** How far the structure moves outward while selected, in millimetres. */
  liftMm: number;
  /** Centre of the structure's vertices in model space (metres). */
  centroid: [number, number, number];
  radius: number;
  /** The source node's own label and ontology term for each mesh, kept for traceability. */
  sourceLabels: SourceLabel[];
  note?: string;
  /** Realism heart only: tissue look, provenance and the list swatch colour (sRGB hex). */
  tissue?: string;
  provenance?: StructureProvenance;
  colour?: string;
  /** Anatomy v3: the build layer (1-12) the structure belongs to, for the grouped structure list. */
  layer?: number;
  /** Anatomy v3: one sentence from a cited reference, or null ("Description pending"). */
  description?: string | null;
  /** Anatomy v3: the reference the description is taken from. */
  descriptionSource?: { title: string; url: string } | null;
  /** Anatomy v3: "excerpt" (quoted from descriptionSource) or "cardiovanta" (CardioVanta's wording of facts checked on every page in descriptionSources). */
  descriptionWording?: "excerpt" | "cardiovanta" | null;
  descriptionSources?: { title: string; url: string }[] | null;
}

/**
 * Where a model's left-ventricular long axis and four-chamber plane are, in its own model frame. The HRA, v1 and v2
 * models share lvSection.ts and realism/cuts.ts; anatomy v3 (a different source heart) carries its own in the manifest.
 */
/** A whole-heart cut: the plane through pointM with normal toward the removed side (and the camera). */
export interface CutFrame {
  normal: [number, number, number];
  pointM: [number, number, number];
  targetM: [number, number, number];
  distanceM: number;
  offMm: number;
  /** Internal View openings: the camera fits this radius around targetM instead of everything the cut leaves. */
  radiusM?: number;
  /** Where the camera looks from, when not straight at the cut. */
  viewFrom?: [number, number, number];
}

/** The whole-heart cuts; short-axis and valve-plane exist only when the model frame provides them (anatomy v3). */
export type WholeHeartCut = "four-chamber" | "short-axis" | "valve-plane";
/** The four chambers of the Internal View; each is opened by its own plane (ModelFrame.interior). */
export type ChamberId = "right-atrium" | "right-ventricle" | "left-atrium" | "left-ventricle";
export type CutPlane = WholeHeartCut | `inside-${ChamberId}`;

export interface ModelFrame {
  apexM: [number, number, number];
  baseCentreM: [number, number, number];
  extentMm: number;
  fourChamber: CutFrame;
  shortAxis?: CutFrame;
  valvePlane?: CutFrame;
  interior?: Record<ChamberId, CutFrame>;
}

export interface SourceLabel {
  mesh: string;
  label: string;
  ontologyId: string;
}

/** A display name that differs from the source label, with the reason. */
export interface DisplayCorrection extends SourceLabel {
  structureId: string;
  displayName: string;
  reason: string;
}

/** A source mesh restored unchanged, with its source fingerprint (see build_heart_asset.py). */
export interface PreservedMesh {
  mesh: string;
  structureId: string;
  sourceFile: string;
  sourceSha256: string;
  source: { vertices: number; triangles: number; positionsSha256: string; indicesSha256: string };
  derivedIndicesSha256: string;
  maxPositionChangeAfterTranslationM: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  sourceBoundsM: { min: [number, number, number]; max: [number, number, number] };
}

/** An earlier derived model that is no longer served but stays recoverable from Git history. */
export interface PreviousAsset {
  url: string;
  sha256: string;
  bytes: number;
  structures: number;
  introducedIn: string;
  lastIn: string;
  note: string;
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
  /**
   * "realism": the composite realism heart (tools/heart-realism); "anatomy": anatomy v3 (tools/heart-anatomy-v3,
   * static, no animation); absent for the HRA donor model.
   */
  variant?: "realism" | "anatomy";
  /** Anatomy v3: the model's own long axis and cut planes. */
  frame?: ModelFrame;
  /** Anatomy v3: the build layers, for grouping the structure list. */
  layers?: { id: number; label: string }[];
  title: string;
  asset: { url: string; sha256: string; bytes: number; sourceOffsetM: [number, number, number] };
  sources: AnatomySource[];
  libraryCitation: string;
  modifications: string[];
  review: { status: "not-reviewed" | "reviewed"; note: string };
  structures: AnatomyStructure[];
  excluded: { name: string; meshes: string[]; reason: string }[];
  /** Limits of what the model can show, beyond structures left out. */
  limitations: { name: string; text: string }[];
  displayCorrections: DisplayCorrection[];
  preservedMeshes: PreservedMesh[];
  previousAssets: PreviousAsset[];
}

export type ViewerState = "loading" | "ready" | "error" | "unsupported";

/**
 * Whether the selected structure can be pointed at from the current camera angle:
 * - visible: the anchor is on a part of the structure that is in front of everything else at that pixel, with a
 *   measurable margin of the structure around it (or it is the point the user just clicked);
 * - unclear: some of the structure is in front at some pixels, but only as a sliver too thin to see or point at;
 * - occluded: the structure is inside the view but every part of it is behind other structures;
 * - unavailable: no part of the structure is inside the view (or it has no geometry), so there is nothing to point at.
 */
export type AnchorState = "visible" | "unclear" | "occluded" | "unavailable";

/** Where the selection label should point, in CSS pixels relative to the viewport element (full precision). */
export interface LabelAnchor {
  x: number;
  y: number;
  /** Screen position of the model's centre, so the label can sit on the outside of the heart. */
  centreX: number;
  centreY: number;
  state: AnchorState;
  /**
   * For a visible anchor, the largest tested radius (CSS px) around it where every sampled pixel still shows the same
   * structure; 0 when only the anchor pixel itself is known to show it.
   */
  marginPx: number;
  /** True once the anchor has been checked with the camera and every selection animation at rest. */
  settled: boolean;
  /**
   * Only while the view is at rest, for a visible anchor: the same surface point with the structure in its unselected
   * position (a selected structure lifts outward), and the margin (CSS px) a click there has when nothing is selected.
   * Tools use it to click the model from an empty selection; null otherwise.
   */
  home?: { x: number; y: number; marginPx: number } | null;
}

export interface ViewerCallbacks {
  onState(state: ViewerState, detail?: string): void;
  /** Download progress from 0 to 1, or null when the size is unknown. */
  onProgress(fraction: number | null): void;
  /** The user selected a structure (or cleared the selection) inside the 3D view. */
  onSelect(id: string | null): void;
  /** Called after every rendered frame while a structure is selected; null when nothing is selected. */
  onAnchor(anchor: LabelAnchor | null): void;
  /**
   * The user asked to inspect a structure from inside the 3D view (Enter on the canvas, or a double-click on the
   * structure). React decides whether it can be inspected and, if so, calls HeartViewer.inspect.
   */
  onInspect?(id: string): void;
  /**
   * The left ventricle's cut, measured from the mesh each time the section plane comes to rest; null when the section
   * is removed.
   */
  onSection?(shape: SectionShape | null): void;
  /** The realism heart's beat changed state or phase (phase is null unless it is beating). */
  onBeat?(beat: BeatState): void;
  /** Every frame while the heart beats: where in the cycle it is (0 to 1). */
  onPulse?(phase: number): void;
  /** Blood flow in the chambers was switched on or off. */
  onFlow?(on: boolean): void;
  /** The view started moving (true) or came to rest (false); labels placed with HeartViewer.locate wait for rest. */
  onView?(moving: boolean): void;
  /** The structure under a resting mouse pointer (null: none), with the pointer's position in the viewport. */
  onHover?(id: string | null, x: number, y: number): void;
}

/** Where a structure shows on screen at rest (HeartViewer.locate): a pixel that shows it, in CSS px of the viewport. */
export interface StructureLocation {
  id: string;
  x: number;
  y: number;
  /** How many pixels of the structure are visible (in front of everything else) in the current view. */
  pixels: number;
}

/** The realism heart's beat as the interface shows it. */
export interface BeatState {
  playing: boolean;
  speed: number;
  /** Where in the cycle the beat is (realism/beat.ts: BeatPhase). */
  phase: "isovolumic-contraction" | "ejection" | "isovolumic-relaxation" | "filling" | "atrial-systole" | null;
  /** "playing", "paused", "rest", or "rest-for-section" (the heart rests while a section is shown). */
  status: string;
}

export interface ViewerOptions {
  modelUrl: string;
  /** Which model is loaded: the realism heart gets tissue materials, layers and animation. */
  variant?: "hra" | "realism";
  /** False for a realism-style model without the beat, valve motion or flow (anatomy v3). Default true. */
  animated?: boolean;
  /** The model's own long axis and cut planes (anatomy v3); default: the HRA frame (lvSection.ts, realism/cuts.ts). */
  frame?: ModelFrame;
  /** What was measured about this model that lets the viewer leave work out (heart-anatomy-v3.drawing.json). */
  drawing?: { openPieces: readonly string[]; neverOutside: readonly string[] };
  structures: AnatomyStructure[];
  /** The page behind the heart: "light" brightens the heart a little and dims unselected parts less. Default dark. */
  stage?: "dark" | "light";
  reducedMotion: boolean;
  /** Most frames a second while nothing but the heartbeat moves. Default: every frame the screen can show. */
  beatFps?: number;
  /** What stays free around an opened heart (CSS pixels); by default room for the controls drawn over the viewport. */
  cutInset?: (width: number) => { top: number; bottom: number; side: number };
  callbacks: ViewerCallbacks;
}

/** The 3D engine as React sees it. Implemented with plain three.js in engine/HeartViewerEngine.ts. */
export interface HeartViewer {
  select(id: string | null): void;
  /**
   * Inspect a structure in place (null: back to the whole heart). Every other structure fades to a ghost, the inspected
   * one stays exactly where it sits in the donor heart, and the camera frames it and orbits around it. Inspecting also
   * selects the structure; leaving keeps the selection.
   */
  inspect(id: string | null): void;
  /**
   * While the left ventricle is inspected: cut it across its long axis with one plane, `mm` millimetres from the apex,
   * and cap the cut face (null removes the section). Ignored unless the left ventricle is inspected.
   */
  section(mm: number | null): void;
  resetView(): void;
  /** Turns the view around the heart's vertical axis by `degrees` (positive: toward the heart's left side). */
  turn?(degrees: number): void;
  /** Positive zooms in, negative zooms out. */
  zoom(direction: 1 | -1): void;
  setReducedMotion(reduce: boolean): void;
  /** The realism heart's beat (no effect on the HRA heart): play or pause, speed, or back to the resting pose. */
  /** `phase` (0 to 1, paused there) is for review captures. */
  /** The realism heart's whole-heart cut (four-chamber long axis), or none. Ignored while inspecting. */
  setCut?(plane: CutPlane | null): void;
  /** Shows only these structures, where they sit, with the rest of the heart faded (null: the whole heart again). `front`: seen from the front, near enough for thin parts, instead of closing in from here. */
  setGroup?(ids: string[] | null, from?: "here" | "front"): void;
  /** `settle`: finish the beat under way, then rest. */
  setBeat?(change: { playing?: boolean; speed?: number; rest?: boolean; settle?: boolean; phase?: number }): void;
  /** Realism heart only: shows or hides one group of blood-flow particles (chambers and great vessels, or coronary). */
  setFlow?(group: "chambers" | "coronary", on: boolean): void;
  /** Realism heart only: shows or hides the epicardial fat, or the coronary arteries and cardiac veins. */
  setLayer?(layer: ViewerLayer, shown: boolean): void;
  /**
   * For each id, a pixel where the structure is in front of everything else in the current view (the visible pixel
   * nearest the middle of its visible area), or nothing when no part of it is visible. One ID render; call at rest.
   */
  locate?(ids: string[]): StructureLocation[];
  /** Turns the camera toward a structure and frames it in the whole heart (ignored in a cut or while inspecting). `near` below 1 comes closer. */
  focus?(id: string, near?: number): void;
  /** Anatomy v3: lights these walls of the left ventricle (none: []) and, when `face` is given, turns to that wall. */
  setWalls?(lit: readonly HeartWall[], face?: HeartWall | null): void;
  /** Review tooling: puts the camera exactly at `positionM` looking at `targetM` (model metres). */
  setCamera?(targetM: [number, number, number], positionM: [number, number, number]): void;
  dispose(): void;
}

/** Optional layers: the realism heart has fat and coronary; anatomy v3 adds the conduction system and pericardium. */
export type ViewerLayer = "fat" | "coronary" | "conduction" | "pericardium";

export type HeartViewerFactory = (container: HTMLElement, options: ViewerOptions) => HeartViewer;
