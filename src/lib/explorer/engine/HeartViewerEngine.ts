/**
 * The 3D Heart Explorer engine: plain three.js, no React. It loads the derived HRA model, renders it on demand,
 * handles camera controls and picking, and reports selection and label positions through callbacks.
 *
 * The model is in metres with +X toward the body's left, +Y superior and +Z anterior, so a camera on +Z gives the
 * standard anterior view (the body's left on the viewer's right).
 */
import {
  ACESFilmicToneMapping,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  BackSide,
  MeshBasicMaterial,
  MeshDepthMaterial,
  RGBADepthPacking,
  MeshPhysicalMaterial,
  PCFShadowMap,
  PMREMGenerator,
  type Intersection,
  type Plane,
  PlaneGeometry,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Sphere,
  Spherical,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  WebGLRenderer,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { LV_SECTION, clampSectionMm, longAxisToApex } from "../lvSection";
import type { AnatomyStructure, ChamberId, CutFrame, CutPlane, HeartViewer, LabelAnchor, ModelFrame, StructureLocation, ViewerLayer, ViewerOptions } from "../types";
import {
  AnchorFinder,
  SelectionAnchor,
  structureOf,
  type AnchorTarget,
  type CoverageMap,
  type ScreenRect,
} from "./anchors";
import { CameraDirector, DIRECTOR, easeInOut, fitDistance, framePose, lerpPose, type CameraPose } from "./cameraDirector";
import { CameraRestTracker } from "./cameraRest";
import { ghostLook, ghostTarget, isInteractive } from "./ghost";
import { structureColour } from "./palette";
import { Pacer } from "./pace";
import { decodePickId, encodePickId } from "./pickId";
import { LOOK, darkensInnerWalls, keyLightDirection, materialSettings } from "./look";
import { SelectionOutline } from "./outline";
import { perfOverlay, type PerfOverlay } from "./perfOverlay";
import { growRayTrees } from "./rayTrees";
import { REALISM_CUT_FACE_COLOUR, SectionCut, clipExactly, exactClipPatch, maskByCutFace, sectionHit, stepSectionPlane } from "./section";
import { sliceMesh } from "./slice";
import { loadTissueTextures, setGhostStage, setTransparent, sheerTissue, tissueMaterial, type TissueOverlay, type TissueTextures } from "./realism/tissue";
import { bindValves, loadValvePoses } from "./realism/valves";
import { BEAT, beatPatch, beatUniforms, cycle, type BeatUniforms } from "./realism/beat";
import { wallPatch } from "./realism/walls";
import { WALL_ORDER, wallAxes, wallView, type HeartWall, type WallAxes } from "../lvWalls";
import { CUT_TISSUES, FOUR_CHAMBER } from "./realism/cuts";
import { STUDIO, groundShadow, loadWallLayers, measureThickness, studioEnvironment, studioFilm, studioOpened } from "./realism/studio";
import { FlowParticles, flowRoutesUrl, loadFlowRoutes, type FlowGroup, type FlowJson } from "./realism/flow";
import { SELECTION, dimmedLinear, outlineRadiusPx, outlineRect, outlineWidthPx } from "./selection";

const FOV = 30;
const CLICK_SLOP_PX = 5;
/**
 * How far (m) behind a cut the vessels on the heart's surface begin (light page only). The right atrium's plane runs
 * close along the front of the right ventricle, which keeps its vessels.
 */
const VESSEL_RECESS_M = 0.014;
const ROOM_RECESS_M: Partial<Record<CutPlane, number>> = { "inside-right-atrium": 0.002, "inside-left-atrium": 0.006 };
const SEPTAL_VESSELS = new Set(["septal-perforators", "pda-septal-branches"]);
const SETTLE_MS = 280;
/** How fast (times the resting rate) a heart that is asked to rest finishes its beat. */
const SETTLE_SPEED = 1.8;
/** Home framing: distance as a multiple of the one that just fits the heart's (loose) bounding sphere. */
const HOME_FIT = 0.86;
/** On the light page: the whole heart stays clear of the bar above it and the message and buttons below it. */
const HOME_FIT_LIGHT = 0.96;
/** What stays free around an opened heart (CSS pixels): the breadcrumb row above, the heartbeat controls below. */
const CUT_INSET = {
  wideFrom: 660,
  wide: { top: 84, bottom: 72, side: 24 },
  narrow: { top: 116, bottom: 100, side: 18 },
  /** A little further back: the samples are not every vertex, and the beating heart moves. */
  beat: 1.03,
} as const;
/** Margin around a cut's kept geometry when the camera frames it. */
const CUT_FIT = 1.15;
const KEY_ROTATE = Math.PI / 18;
const ZOOM_STEP = 0.8;
const MAX_PIXELS = 2_600_000;
const DAMPING = 0.12;
/** How long after the last change of size the view still counts as being resized. */
const RESIZE_SETTLE_MS = 150;
/** Longest the loading message waits for shaders; after that the first frame compiles what is left itself. */
const WARM_LIMIT_MS = 8000;
const HOME_DIRECTION = new Vector3(0.12, 0.1, 1).normalize();
const KEY_DIRECTION = new Vector3(...keyLightDirection());
/** Where the section plane rests while it is off: just beyond the base, so it cuts nothing. */

// Colours come from palette.ts (shared with the structure list); lighting and material values from look.ts.

/**
 * Darkens the inside of chamber and great-vessel walls (seen through vessel openings) so openings read as openings.
 * The source meshes are wound outward (front faces outside), so gl_FrontFacing separates outer and inner surfaces;
 * look.ts limits this to structures whose winding was checked to be consistent.
 */
const darkenInnerWalls = (shader: { fragmentShader: string }) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <color_fragment>",
    `#include <color_fragment>\n\tdiffuseColor.rgb *= gl_FrontFacing ? 1.0 : ${LOOK.innerWallShade.toFixed(3)};`
  );
};

interface Part {
  structure: AnatomyStructure;
  group: Group;
  material: MeshPhysicalMaterial;
  base: Color;
  /** The colour while another structure is selected (selection.ts): mostly darker, slightly less saturated. */
  muted: Color;
  /** Outward unit direction from the heart centre, used for the selection lift. */
  outward: Vector3;
  /** Up to ~1500 vertices in group space, used to choose a visible label anchor. */
  samples: Vector3[];
  target: AnchorTarget;
  /** Flat colour that encodes the structure in the ID render used to find label anchors. */
  idMaterial: MeshBasicMaterial;
  selected: number;
  dimmed: number;
  /** 0–1: how far the selection lift is applied (selected and not inspected). */
  lift: number;
  /** 0–1: how faded the structure is while another one is inspected (ghost.ts). */
  ghost: number;
  /** Whether the material is currently set up for the transparent pass (changing it recompiles the shader). */
  transparent: boolean;
  /** Bounding sphere in its unlifted (anatomical) position, used to frame the structure for Inspect. */
  sphere: Sphere;
  /** Realism heart: depth-only copies of the meshes, drawn before the x-ray shell so only its nearest layer shows. */
  xrayDepth?: Mesh[];
  /** The v3 heart: how much of `xrayDepth` has dissolved while the structure fades to a ghost (0–1). */
  fadeGone?: { value: number };
}

export function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

const smoothstep = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Writes only depth, for all but a share `gone` of the pixels (a fixed, evenly spread noise). */
function fadeDepthMaterial(gone: { value: number }, beat?: BeatUniforms): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ colorWrite: false, transparent: true, side: FrontSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  material.onBeforeCompile = (shader) => {
    if (beat) beatPatch(beat)(shader);
    shader.uniforms.fadeGone = gone;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float fadeGone;")
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n\tif ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < fadeGone ) discard;");
  };
  material.customProgramCacheKey = () => "fade-depth";
  return material;
}

/** Ghosts are drawn after everything else, each structure at a fixed place in that order. */
const GHOST_RENDER_ORDER = 100;
/** While flow is shown the walls are a see-through shell, drawn in a fixed order after the particles. */
const XRAY_RENDER_ORDER = 50;
/** Interior structures that stay solid inside the x-ray shell (the septa belong to the shell). */
const XRAY_SOLID = (s: { id: string; category: string }) =>
  s.category === "valve" || (s.category === "internal" && !["interventricular-septum", "interatrial-septum", "fossa-ovalis"].includes(s.id));
/** Which of the cycle's valve openings (beat.ts: cycle) drives each valve structure's "open" morph target. */
const VALVE_OPENING: Record<string, "av" | "sl"> = {
  "mitral-valve": "av",
  "tricuspid-valve": "av",
  "chordae-tendineae": "av",
  "aortic-valve": "sl",
  "pulmonary-valve": "sl",
};

/** The realism heart's optional layers and the structure categories each one holds. */
const LAYER_CATEGORIES: Record<ViewerLayer, readonly string[]> = {
  fat: ["fat"],
  coronary: ["coronary-artery", "cardiac-vein"],
  conduction: ["conduction"],
  pericardium: ["pericardium"],
};

/** The HRA frame shared by the HRA, v1 and v2 models (lvSection.ts, realism/cuts.ts). */
const HRA_FRAME: ModelFrame = {
  apexM: [...LV_SECTION.apexM],
  baseCentreM: [...LV_SECTION.baseCentreM],
  extentMm: LV_SECTION.extentMm,
  fourChamber: {
    normal: [...FOUR_CHAMBER.normal],
    pointM: [...FOUR_CHAMBER.pointM],
    targetM: [...FOUR_CHAMBER.targetM],
    distanceM: FOUR_CHAMBER.distanceM,
    offMm: FOUR_CHAMBER.offMm,
  },
};

export class HeartViewerEngine implements HeartViewer {
  private readonly container: HTMLElement;
  private readonly options: ViewerOptions;
  private readonly abort = new AbortController();
  private readonly cleanups: (() => void)[] = [];
  private renderer?: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.001, 10);
  private controls?: OrbitControls;
  private environment?: Texture;
  private parts = new Map<string, Part>();
  private pickables: Mesh[] = [];
  private finder?: AnchorFinder;
  /** Off-screen targets for the ID render, by how many CSS pixels one of their pixels covers. */
  private readonly idTargets = new Map<number, WebGLRenderTarget>();
  private idOrder: string[] = [];
  private anchor?: SelectionAnchor;
  private cameraRest?: CameraRestTracker;
  private bounds?: Sphere;
  /** The model's bounds with room for the selection lift; the key light's shadow frustum is fitted to these. */
  private shadowBox?: Box3;
  private keyLight?: DirectionalLight;
  /** Draws the thin line around the selected structure (outline.ts); created on the first selection. */
  private outline?: SelectionOutline;
  private readonly outlineBox = new Box3();
  private readonly outlineCorner = new Vector3();
  private readonly bufferSize = new Vector2();
  /** The viewport's size in CSS pixels, as last applied. */
  private readonly stageSize = new Vector2();
  /** Every scripted camera move (Reset view, entering and leaving Inspect) goes through the director. */
  private readonly director = new CameraDirector();
  private selectedId: string | null = null;
  /** The left ventricle's lit walls (anatomy v3 only): amounts read by the shader, and the axes they are measured from. */
  private readonly wallsLit = { value: new Vector3() };
  private wallAxes?: WallAxes;
  /** The structure being inspected in place (Inspect mode), or null. */
  private inspectedId: string | null = null;
  /** A selection requested before the model finished loading. */
  private pendingId: string | null = null;
  /** An inspection requested before the model finished loading. */
  private pendingInspectId: string | null = null;
  /** Orbit limits for the whole heart, restored when an inspection ends. */
  private homeMinDistance = 0;
  /** How many structures are fully faded (exposed as data-ghosted for tests and tooling). */
  private ghostedCount = -1;
  /** Material copies that keep the precompiled ghost shader variants alive (warmInteractions). */
  private warmMaterials: MeshPhysicalMaterial[] = [];
  /** The left ventricle's cross-section (section.ts); created with the model when the ventricle is present. */
  private cut?: SectionCut;
  private wallLayers?: Awaited<ReturnType<typeof loadWallLayers>>;
	/** 1 when a whole-heart section leaves the surface vessels out completely, 0 when they begin just behind the cut. */
	private vesselsBack = 0;
  /** Requested section plane, in millimetres from the apex; null while no section is shown. */
  private sectionTarget: number | null = null;
  /** Where the plane is now (mm from the apex); sectionOffMm when it cuts nothing. */
  private sectionNow = HRA_FRAME.extentMm + 2;
  /** A section requested before the model finished loading. */
  private pendingSection: number | null = null;
  /** The realism heart's four-chamber (long-axis) cut: wanted or not, and where its plane is now (mm beyond the cut). */
  /** Whether a whole-heart cut is on, and which plane (four-chamber unless the model frame offers others). */
  private fourChamber = false;
  private cutPlane: CutPlane = "four-chamber";
  /**
   * Switching from one open cut to another: where the plane was (unit normal to the removed side, distance from the
   * heart's centre along it) and how far it has swung to the new one (0–1). It keeps pace with the camera.
   */
  private swing?: { normal: Vector3; offset: number; k: number };
  /** The structures shown on their own (Internal View), the rest ghosted; null for the whole heart. */
  private group: ReadonlySet<string> | null = null;
  private pendingGroup: string[] | null = null;
  private fourChamberNow: number = FOUR_CHAMBER.offMm;
  /**
   * The cut last measured from the geometry (slice.ts), with the plane position it was measured at, so the slice is
   * computed once per resting plane position. The probe point is re-projected at every rest, because the camera can
   * move while the plane stays put.
   */
  private measured: { mm: number; record: Record<string, unknown>; inside: Vector3 | null } | null = null;
  /**
   * The realism heart's beat (realism/beat.ts): shared shader uniforms, play state and where in the cycle it is. The
   * heart rests (no deformation) while a section is shown, because the cut is drawn from the rest geometry.
   */
  private beatDepth?: MeshDepthMaterial;
  private beat?: { uniforms: BeatUniforms; playing: boolean; speed: number; phase: number; shown: string | null; settling?: boolean };
  /** The realism heart's blood-flow particles (realism/flow.ts), and their routes until the model is built. */
  private flow?: FlowParticles;
  private flowData: FlowJson | null = null;
  private readonly flowShown: Record<FlowGroup, boolean> = { chambers: false, coronary: false };
  /**
   * How far the walls (chamber flow) and the coronary vessels (any flow) have turned into the see-through flow shell
   * (0 to 1). Coronary flow alone keeps the heart solid and opens only the vessels it runs in.
   */
  private xray = 0;
  private xrayVessels = 0;
  /** The valve meshes that open and close with the beat (their first morph target is the open state). */
  private readonly valves: { mesh: Mesh; opening: "av" | "sl" }[] = [];
  /** Shared depth-only material for the x-ray prepass (deformed by the beat like the tissue). */
  private xrayDepthMaterial?: MeshBasicMaterial;
  /** Structure categories hidden by the realism heart's layer toggles. */
  private readonly hiddenCategories = new Set<string>();
  /** The realism heart's procedural detail maps (empty for the HRA heart). */
  private tissueTextures: TissueTextures = {};
  /** The geometry sections are measured on (sectionGeometry), built once. */
  private sliceSource?: { positions: ArrayLike<number>; index: ArrayLike<number> | null };
  private axisToApex = new Vector3(...longAxisToApex());
  /** The model's long axis and cut planes (anatomy v3 carries its own; otherwise the HRA frame). */
  private readonly modelFrame: ModelFrame;
  /** Structures no view of the whole, uncut heart shows (ViewerOptions.drawing); a selected one is drawn all the same. */
  private readonly skipOutside: Set<string>;
  /** The resolution of a moving heart (paceResolution). */
  private readonly pacer = new Pacer();
  private motionScale = 1;
  private rehearseFrame = 0;
  /** Frames drawn since the shadow map was, while only the heart beats on a slow chip. */
  private shadowAge = 0;
  /** What the shadow map was last drawn for (shadowKey). */
  private shadowDrawn = "";
  /** False for a static realism-style model (anatomy v3): no beat, valve motion or flow. */
  private readonly animated: boolean;
  /** Where the section plane rests when it cuts nothing (mm from the apex). */
  private readonly sectionOffMm: number;
  /** A pointer or wheel gesture is in progress on the controls. */
  private interacting = false;
  /** Whether onView last reported a moving view. */
  private viewMoving = true;
  /** Incremented every time the view comes to rest; exposed as data-rest-seq for tests and tooling. */
  private restSeq = 0;
  /** The v3 heart on the light page: its own materials, light and ground shadow (realism/studio.ts). */
  private readonly studio: boolean;
  private ground?: ReturnType<typeof groundShadow>;
  private reducedMotion: boolean;
  private frame = 0;
  /** The last frame moved only for the heartbeat (ViewerOptions.beatFps). */
  private onlyBeating = false;
  private lastTime = 0;
  /** While the window or a panel is being resized (performance.now() time), the view counts as moving. */
  private resizingUntil = 0;
  private disposed = false;
  /** The solid heart's shaders are compiled: from here on frames may be drawn and the model can be used. */
  private warmed = false;
  private perf?: PerfOverlay;

  constructor(container: HTMLElement, options: ViewerOptions) {
    this.container = container;
    this.options = options;
    this.modelFrame = options.frame ?? HRA_FRAME;
    this.animated = options.animated ?? true;
    const septum = options.frame && options.structures.find((s) => s.id === "interventricular-septum");
    if (options.frame && septum) this.wallAxes = wallAxes(options.frame.apexM, options.frame.baseCentreM, septum.centroid);
    this.skipOutside = new Set(options.drawing?.neverOutside);
    this.studio = options.variant === "realism" && options.stage === "light";
    this.sectionOffMm = this.modelFrame.extentMm + 2;
    this.sectionNow = this.sectionOffMm;
    this.fourChamberNow = this.modelFrame.fourChamber.offMm;
    if (options.frame) {
      const axis = new Vector3(...this.modelFrame.apexM).sub(new Vector3(...this.modelFrame.baseCentreM));
      this.axisToApex = axis.normalize();
    }
    this.reducedMotion = options.reducedMotion;
    this.setState("loading");
    if (!supportsWebGL2()) {
      this.setState("unsupported");
      return;
    }
    try {
      // The stencil buffer is used only by the left ventricle's cross-section (section.ts).
      this.renderer = new WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: "high-performance" });
    } catch {
      this.setState("unsupported");
      return;
    }
    this.perf = perfOverlay(this.renderer, this);
    this.setUpScene();
    void this.load();
  }

  // ─── Public API ───

  select(id: string | null): void {
    if (!this.warmed) {
      this.pendingId = id;
      return;
    }
    if (id === this.selectedId) return;
    this.applySelection(id && this.parts.has(id) ? id : null, null);
  }

  inspect(id: string | null): void {
    if (!this.warmed) {
      this.pendingInspectId = id;
      return;
    }
    const next = id && this.parts.has(id) ? id : null;
    if (next === this.inspectedId) return;
    const controls = this.controls;
    if (!controls || !this.bounds) return;
    this.inspectedId = next;
    // A section belongs to the inspection: leaving (or inspecting something else) takes the plane away. The whole-heart
    // cut belongs to the whole-heart view.
    this.sectionTarget = null;
    if (next) this.fourChamber = false;
    const part = next ? this.parts.get(next)! : undefined;
    if (part) {
      // Inspecting selects the structure (React keeps both in step; this covers a direct call).
      if (this.selectedId !== part.structure.id) this.applySelection(part.structure.id, null);
      this.container.dataset.inspectedId = part.structure.id;
      const c = part.sphere.center;
      this.container.dataset.focusCentre = [c.x, c.y, c.z].map((v) => (v * 1000).toFixed(2)).join(",");
      // Let the student come closer to one chamber than to the whole heart.
      controls.minDistance = Math.min(this.homeMinDistance, part.sphere.radius * 1.05);
      this.moveCamera(this.framing(part, this.viewDirection()), DIRECTOR.inspectMs);
    } else {
      delete this.container.dataset.inspectedId;
      delete this.container.dataset.focusCentre;
      controls.minDistance = this.homeMinDistance;
      // Back to the whole heart from the direction the student is looking now, so they keep their bearings.
      const whole = this.wholeHeartPose(this.viewDirection());
      if (whole) this.moveCamera(whole, DIRECTOR.inspectMs);
    }
    this.requestRender();
  }

  section(mm: number | null): void {
    if (!this.warmed) {
      this.pendingSection = mm;
      return;
    }
    const part = this.parts.get(LV_SECTION.structureId);
    const available = this.cut && part && this.inspectedId === LV_SECTION.structureId;
    const want = mm !== null && available ? clampSectionMm(mm) : null;
    if (want === this.sectionTarget) return;
    const entering = want !== null && this.sectionTarget === null;
    this.sectionTarget = want;
    // Entering: the plane sweeps in from beyond the base, and the camera turns to look at the cut face.
    if (entering && part) this.moveCamera(this.sectionPose(part), DIRECTOR.inspectMs);
    this.requestRender();
  }

  /** The plane of the current whole-heart cut (the four-chamber plane unless the frame offers the one chosen). */
  private cutFrame(): CutFrame {
    return this.frameOf(this.cutPlane) ?? this.modelFrame.fourChamber;
  }

  private frameOf(plane: CutPlane): CutFrame | undefined {
    const frame = this.modelFrame;
    if (plane === "four-chamber") return frame.fourChamber;
    if (plane === "short-axis") return frame.shortAxis;
    if (plane === "valve-plane") return frame.valvePlane;
    return frame.interior?.[plane.slice("inside-".length) as ChamberId];
  }

  setGroup(ids: string[] | null, from: "here" | "front" = "here"): void {
    if (!this.warmed) {
      this.pendingGroup = ids;
      return;
    }
    const known = ids?.filter((id) => this.parts.has(id)) ?? [];
    const next = known.length ? new Set(known) : null;
    if (!next && !this.group) return;
    this.group = next;
    this.container.dataset.group = known.join(" ");
    const controls = this.controls;
    if (next && controls && !this.inspectedId) {
      const box = new Box3();
      for (const id of known) {
        const { center, radius } = this.parts.get(id)!.sphere;
        box.union(new Box3(center.clone().subScalar(radius), center.clone().addScalar(radius)));
      }
      const radius = Math.max(...known.map((id) => this.parts.get(id)!.sphere.center.distanceTo(box.getCenter(new Vector3())) + this.parts.get(id)!.sphere.radius));
      controls.minDistance = Math.min(this.homeMinDistance, radius * 1.05);
      const pose =
        from === "front" && this.bounds
          ? framePose(this.bounds.center.clone().lerp(box.getCenter(new Vector3()), 0.6), this.bounds.radius * 0.84, HOME_DIRECTION, FOV, this.camera.aspect, HOME_FIT_LIGHT)
          : framePose(box.getCenter(new Vector3()), radius, this.viewDirection(), FOV, this.camera.aspect, DIRECTOR.inspectFit);
      this.moveCamera(pose, DIRECTOR.inspectMs);
    }
    this.requestRender();
  }

  /** Whether a structure is solid (not a ghost), so it can be clicked and labelled and hides what is behind it. */
  private isActive(id: string): boolean {
    return isInteractive(id, this.inspectedId) && (this.inspectedId !== null || !this.group || this.group.has(id));
  }

  /** The realism heart's whole-heart cut (four-chamber long axis; anatomy v3 also short-axis and valve plane), or none. Ignored while inspecting. */
  setCut(plane: CutPlane | null): void {
    const offered = plane !== null && !!this.frameOf(plane);
    const want = offered && !!this.cut && this.options.variant === "realism" && !this.inspectedId;
    const switching = want && this.fourChamber && plane !== this.cutPlane;
    if (want === this.fourChamber && !switching) return;
    if (want) {
      this.cutPlane = plane!;
      // Another plane: the open cut swings over to it, so the heart does not close and get sliced open again.
      const plane0 = this.cut!.plane;
      if (switching && this.cut!.isActive && this.bounds) {
        this.swing = { normal: plane0.normal.clone().negate(), offset: plane0.distanceToPoint(this.bounds.center), k: 0 };
        this.fourChamberNow = 0;
      } else if (switching) this.fourChamberNow = this.cutFrame().offMm;
    } else this.swing = undefined;
    this.fourChamber = want;
    this.container.dataset.cut = want ? plane! : "none";
    // An opened chamber is looked at from closer than the whole heart.
    const near = want ? this.cutFrame().radiusM : undefined;
    if (this.controls) this.controls.minDistance = near ? Math.min(this.homeMinDistance, near) : this.homeMinDistance;
    if (want) this.moveCamera(this.cutPose(this.cutFrame()), DIRECTOR.inspectMs);
    this.requestRender();
  }

  /**
   * Looks straight at a whole-heart cut with everything the cut leaves inside the view. The kept half of every shown
   * structure (sampled vertices on the far side of the plane) is measured in the camera's own right/up axes, and the
   * camera backs off until that extent fits the viewport at its current aspect, so a tall phone viewer frames the same
   * section as a wide desktop one. Nothing is hidden or moved; only the camera changes.
   */
  private cutPose(fc: CutFrame): CameraPose {
    const n = new Vector3(...fc.normal).normalize();
    const point = new Vector3(...fc.pointM);
    const fallback = { target: new Vector3(...fc.targetM), spherical: new Spherical().setFromVector3(n.clone().multiplyScalar(fc.distanceM)) };
    if (this.studio) return this.fitCut(fc, n, point) ?? fallback;
    // The camera's right and up axes when it looks along -n with the world up (OrbitControls keeps Y up).
    if (fc.radiusM) {
      const v = ((FOV / 2) * Math.PI) / 180;
      const half = Math.min(v, Math.atan(Math.tan(v) * Math.max(this.camera.aspect, 0.1)));
      return { target: fallback.target, spherical: new Spherical().setFromVector3((fc.viewFrom ? new Vector3(...fc.viewFrom).normalize() : n.clone()).multiplyScalar(fc.radiusM / Math.tan(half))) };
    }
    const right = new Vector3(0, 1, 0).cross(n);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    const up = n.clone().cross(right).normalize();
    let minR = Infinity;
    let maxR = -Infinity;
    let minU = Infinity;
    let maxU = -Infinity;
    const p = new Vector3();
    for (const part of this.parts.values()) {
      if (!part.group.visible) continue;
      part.group.updateWorldMatrix(true, false);
      for (const sample of part.samples) {
        p.copy(sample).applyMatrix4(part.group.matrixWorld).sub(point);
        if (p.dot(n) > 0) continue; // on the removed side
        const r = p.dot(right);
        const u = p.dot(up);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
      }
    }
    if (!Number.isFinite(minR) || !Number.isFinite(minU)) return fallback;
    const target = point.clone().addScaledVector(right, (minR + maxR) / 2).addScaledVector(up, (minU + maxU) / 2);
    const halfV = ((FOV / 2) * Math.PI) / 180;
    const halfH = Math.atan(Math.tan(halfV) * Math.max(this.camera.aspect, 0.1));
    // Measured at the plane; the kept geometry lies beyond it, so it appears no larger than this.
    const distance = Math.max((maxR - minR) / 2 / Math.tan(halfH), (maxU - minU) / 2 / Math.tan(halfV)) * CUT_FIT;
    return { target, spherical: new Spherical().setFromVector3(n.clone().multiplyScalar(distance)) };
  }

  /**
   * The closest camera that keeps everything a cut leaves inside the free part of the card: below the breadcrumb, above
   * the heartbeat controls and clear of the sides (CUT_INSET). Solved exactly in perspective: a point `r` to the right
   * and `d` toward the camera stays inside when r - x <= b (D - d), so the distance D follows from the extremes of
   * r + b d over all points, and the camera's offset x is the middle of what is left.
   */
  private fitCut(fc: CutFrame, n: Vector3, point: Vector3): CameraPose | null {
    const back = fc.viewFrom ? new Vector3(...fc.viewFrom).normalize() : n.clone();
    const right = new Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height || right.lengthSq() < 0.5) return null;
    const inset = this.options.cutInset?.(width) ?? (width > CUT_INSET.wideFrom ? CUT_INSET.wide : CUT_INSET.narrow);
    const tan = Math.tan((FOV / 2) * (Math.PI / 180));
    const perPixel = (2 * tan) / height;
    const side = (width / 2 - inset.side) * perPixel;
    const above = (height / 2 - inset.top) * perPixel;
    const below = (height / 2 - inset.bottom) * perPixel;
    if (side <= 0 || above + below <= 0) return null;
    const extent = { right: -Infinity, left: Infinity, top: -Infinity, bottom: Infinity };
    const p = new Vector3();
    for (const part of this.parts.values()) {
      if (!part.group.visible) continue;
      for (const sample of part.samples) {
        p.copy(sample).sub(point);
        if (p.dot(n) > 0) continue; // on the removed side
        const r = p.dot(right);
        const u = p.dot(up);
        const d = p.dot(back);
        extent.right = Math.max(extent.right, r + side * d);
        extent.left = Math.min(extent.left, r - side * d);
        extent.top = Math.max(extent.top, u + above * d);
        extent.bottom = Math.min(extent.bottom, u - below * d);
      }
    }
    const distance = Math.max((extent.right - extent.left) / (2 * side), (extent.top - extent.bottom) / (above + below)) * CUT_INSET.beat;
    if (!Number.isFinite(distance)) return null;
    const x = (extent.right + extent.left) / 2;
    const y = (extent.top - above * distance + extent.bottom + below * distance) / 2;
    const target = point.clone().addScaledVector(right, x).addScaledVector(up, y);
    return { target, spherical: new Spherical().setFromVector3(back.multiplyScalar(distance)) };
  }

  /**
   * Turns toward a structure and frames it with some of the heart around it (search). The view swings mostly to the
   * structure's own side of the heart, keeping part of the current direction so the student keeps their bearings. A
   * cut keeps its own view and Inspect keeps its framing; the caller checks the result with the selection anchor.
   */
  focus(id: string, near = 1): void {
    const part = this.parts.get(id);
    if (!part || !this.controls || !this.bounds || this.inspectedId) return;
    if (this.fourChamber) {
      // In an opened view the camera keeps that view's own direction, where the cut has cleared the way.
      const view = this.cutPose(this.cutFrame());
      const direction = new Vector3().setFromSpherical(view.spherical).normalize();
      const close = framePose(part.sphere.center, Math.max(part.sphere.radius * 1.8, this.bounds.radius * 0.3), direction, FOV, this.camera.aspect, 1);
      this.moveCamera(close.spherical.radius < view.spherical.radius ? close : view, DIRECTOR.inspectMs);
      this.requestRender();
      return;
    }
    const current = this.viewDirection().normalize();
    const side = part.sphere.center.clone().sub(this.bounds.center);
    const direction = side.lengthSq() > 1e-10 ? side.normalize().multiplyScalar(0.7).add(current.multiplyScalar(0.3)) : current;
    // Enough of the heart around it to keep bearings, never further out than the whole-heart view.
    const radius = Math.min(Math.max(part.sphere.radius * 1.6, this.bounds.radius * 0.55), this.bounds.radius * HOME_FIT);
    this.moveCamera(framePose(part.sphere.center, radius * near, direction, FOV, this.camera.aspect, 1), DIRECTOR.inspectMs);
    this.requestRender();
  }

  resetView(): void {
    const part = this.inspectedId ? this.parts.get(this.inspectedId) : undefined;
    // While inspecting, Reset view re-frames the inspected structure from the standard anterior direction; with a
    // section shown, it looks straight at the cut face.
    const pose = part
      ? this.sectionTarget !== null
        ? this.sectionPose(part)
        : this.framing(part, HOME_DIRECTION)
      : this.fourChamber
        ? this.cutPose(this.cutFrame())
        : this.homePose();
    if (!this.controls || !pose) return;
    this.moveCamera(pose, DIRECTOR.resetMs);
    this.requestRender();
  }

  turn(degrees: number): void {
    if (!this.controls) return;
    // From where a turn already under way is heading, so quick presses add up.
    const from = this.director.destination ?? this.currentPose();
    const spherical = from.spherical.clone();
    spherical.theta += (degrees * Math.PI) / 180;
    this.moveCamera({ target: from.target.clone(), spherical }, DIRECTOR.resetMs);
    this.requestRender();
  }

  zoom(direction: 1 | -1): void {
    if (!this.controls) return;
    if (direction > 0) this.controls.dollyIn(ZOOM_STEP);
    else this.controls.dollyOut(ZOOM_STEP);
    this.controls.update();
    this.requestRender();
  }

  setWalls(lit: readonly HeartWall[], face: HeartWall | null = null): void {
    this.wallsLit.value.fromArray(WALL_ORDER.map((wall) => (lit.includes(wall) ? 1 : 0)));
    this.container.dataset.walls = lit.join(" ") || "none";
    if (face && this.bounds && this.wallAxes && this.controls && !this.inspectedId && !this.fourChamber) {
      const direction = new Vector3(...wallView(face, this.wallAxes));
      // Aimed below the middle, so the ventricles stand clear of the controls along the bottom.
      const up = new Vector3(0, 1, 0).addScaledVector(direction, -direction.y).normalize();
      const target = this.bounds.center.clone().addScaledVector(up, -0.25 * this.bounds.radius);
      // Measured now: opening the ECG has just changed the viewport's size, and the camera hears of it a moment later.
      const aspect = this.container.clientWidth / this.container.clientHeight || this.camera.aspect;
      this.moveCamera(framePose(target, this.bounds.radius * HOME_FIT, direction, FOV, aspect, 1), DIRECTOR.inspectMs);
    }
    this.requestRender();
  }

  setCamera(targetM: [number, number, number], positionM: [number, number, number]): void {
    if (!this.controls) return;
    this.director.cancel();
    const target = new Vector3(...targetM);
    this.applyPose({ target, spherical: new Spherical().setFromVector3(new Vector3(...positionM).sub(target)) });
    this.requestRender();
  }

  /** The realism heart's beat: play or pause, speed (BEAT.speeds), or back to the resting pose (which also pauses). */
  setBeat(change: { playing?: boolean; speed?: number; rest?: boolean; settle?: boolean; phase?: number }): void {
    const beat = this.beat;
    if (!beat) return;
    beat.settling = false;
    if (change.speed !== undefined && Number.isFinite(change.speed) && change.speed > 0) beat.speed = change.speed;
    if (change.playing !== undefined) beat.playing = change.playing;
    if (change.rest) {
      beat.playing = false;
      beat.phase = this.restPhase;
    }
    if (change.settle && beat.phase !== this.restPhase) {
      if (this.reducedMotion) {
        beat.playing = false;
        beat.phase = this.restPhase;
        this.flow?.pose(beat.phase);
      } else beat.playing = beat.settling = true;
    }
    if (change.phase !== undefined && Number.isFinite(change.phase)) {
      beat.playing = false;
      beat.phase = ((change.phase % 1) + 1) % 1;
    }
    if (change.rest || change.phase !== undefined) this.flow?.pose(beat.phase);
    this.requestRender();
  }

  /** Where in the cycle the heart rests: relaxed and full, or (the older hearts) at its undeformed pose. */
  private get restPhase(): number {
    return this.studio ? .82 : 0;
  }

  /** Shows or hides one group of the realism heart's flow particles. */
  setFlow(group: FlowGroup, on: boolean): void {
    this.flowShown[group] = on;
    if (group === "chambers") this.options.callbacks.onFlow?.(on);
    this.applyFlow();
  }

  /** Shows or hides a layer of the realism heart: the epicardial fat, or the coronary arteries and cardiac veins. */
  setLayer(layer: ViewerLayer, shown: boolean): void {
    for (const category of LAYER_CATEGORIES[layer]) {
      if (shown) this.hiddenCategories.delete(category);
      else this.hiddenCategories.add(category);
    }
    this.applyLayers();
  }

  private applyLayers() {
    for (const part of this.parts.values()) part.group.visible = !this.hiddenCategories.has(part.structure.category);
    this.cut?.syncVisibility();
    this.container.dataset.hiddenLayers = [...this.hiddenCategories].join(" ") || "none";
    // A hidden structure cannot stay selected.
    const selected = this.selectedId ? this.parts.get(this.selectedId) : undefined;
    if (selected && !selected.group.visible && !this.inspectedId) {
      this.applySelection(null, null);
      this.options.callbacks.onSelect(null);
    }
    this.requestRender();
  }

  /** Applies the wanted flow groups (they may be chosen before the particles exist). */
  private applyFlow() {
    const flow = this.flow;
    if (!flow) return;
    const groups = (["chambers", "coronary"] as FlowGroup[]).filter((g) => this.flowShown[g]);
    for (const g of ["chambers", "coronary"] as FlowGroup[]) flow.setShown(g, this.flowShown[g]);
    if (this.beat) flow.pose(this.beat.phase);
    this.container.dataset.flow = groups.join(" ") || "off";
    this.requestRender();
  }

  setReducedMotion(reduce: boolean): void {
    if (reduce && this.beat) this.beat.playing = false;
    this.reducedMotion = reduce;
    if (this.controls) this.controls.enableDamping = !reduce;
    // A move already under way finishes at once rather than animating on.
    const destination = reduce ? this.director.destination : undefined;
    if (destination) {
      this.director.cancel();
      this.applyPose(destination);
    }
    this.requestRender();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.rehearseFrame);
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.perf?.dispose();
    this.controls?.dispose();
    this.scene.traverse((object: Object3D) => {
      if (object instanceof Mesh) object.geometry.dispose();
    });
    for (const part of this.parts.values()) {
      part.material.dispose();
      part.idMaterial.dispose();
      if (part.fadeGone) (part.xrayDepth![0].material as Material).dispose();
    }
    for (const material of this.warmMaterials.splice(0)) material.dispose();
    this.cut?.dispose();
    this.wallLayers?.dispose();
    this.beatDepth?.dispose();
    this.flow?.dispose();
    this.xrayDepthMaterial?.dispose();
    for (const target of this.idTargets.values()) target.dispose();
    this.outline?.dispose(); // its render targets, shaders and quad
    this.keyLight?.dispose(); // frees its shadow map
    this.environment?.dispose();
    this.ground?.material.dispose();
    this.parts.clear();
    this.pickables = [];
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
    delete this.container.dataset.state;
    delete this.container.dataset.selectedId;
    delete this.container.dataset.hitMesh;
    delete this.container.dataset.camera;
    delete this.container.dataset.restSeq;
    delete this.container.dataset.inspectedId;
    delete this.container.dataset.focusCentre;
    delete this.container.dataset.ghosted;
    delete this.container.dataset.orbitTarget;
    delete this.container.dataset.cameraDistance;
    delete this.container.dataset.cameraPosition;
    delete this.container.dataset.sectionMm;
    delete this.container.dataset.section;
  }

  // ─── Set-up ───

  private setUpScene() {
    const renderer = this.renderer!;
    setGhostStage(this.options.stage ?? "dark");
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = this.studio ? STUDIO.exposure : this.options.stage === "light" ? LOOK.exposureLight : LOOK.exposure;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    // Clipping planes are set per material; only the left ventricle's materials carry one (section.ts).
    renderer.localClippingEnabled = true;
    const canvas = renderer.domElement;
    canvas.className = "hx-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "3D model of the heart. Drag to rotate, scroll or pinch to zoom. With the keyboard: arrow keys rotate, " +
        "plus and minus zoom, 0 resets the view, Enter inspects the selected left ventricle, and Escape removes a " +
        "section, leaves the inspection or clears the selection."
    );
    this.container.prepend(canvas);

    const pmrem = new PMREMGenerator(renderer);
    const room = this.studio ? studioEnvironment() : new RoomEnvironment();
    this.environment = pmrem.fromScene(room instanceof Scene ? room : room.scene, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment;
    // The realism heart's wet tissue needs more of the environment in its reflections (LOOK.realism).
    this.scene.environmentIntensity =
      this.studio ? STUDIO.environmentIntensity : this.options.variant === "realism" ? LOOK.realism.environmentIntensity : LOOK.environmentIntensity;

    // The key and rim lights ride with the camera so every side of the heart is lit the same way. The key light is the
    // only one that casts shadows; it lives in the scene and is re-aimed every frame (aimKeyLight) so its shadow frustum
    // can be fitted to the heart rather than to the camera.
    const { key: keyLook, rim: rimLook, fill: fillLook } = this.studio ? STUDIO : LOOK;
    const key = new DirectionalLight(keyLook.colour, keyLook.intensity);
    key.castShadow = true;
    key.shadow.mapSize.set(LOOK.shadow.mapSize, LOOK.shadow.mapSize);
    key.shadow.radius = LOOK.shadow.radius;
    key.shadow.bias = LOOK.shadow.bias;
    key.shadow.intensity = LOOK.shadow.intensity;
    key.shadow.autoUpdate = true;
    this.keyLight = key;
    const rim = new DirectionalLight(rimLook.colour, rimLook.intensity);
    rim.position.set(...LOOK.rim.position);
    const fill = new HemisphereLight(fillLook.sky, fillLook.ground, fillLook.intensity);
    this.camera.add(rim, rim.target);
    this.scene.add(this.camera, fill, key, key.target);

    const controls = new OrbitControls(this.camera, canvas);
    controls.enableDamping = !this.reducedMotion;
    controls.dampingFactor = DAMPING;
    controls.rotateSpeed = 0.8;
    controls.zoomSpeed = 0.9;
    controls.screenSpacePanning = true;
    controls.addEventListener("change", () => this.requestRender());
    controls.addEventListener("start", () => {
      // The user took over the camera: any scripted move stops where it is.
      this.director.cancel();
      this.interacting = true;
      this.requestRender();
    });
    controls.addEventListener("end", () => {
      this.interacting = false;
      this.requestRender();
    });
    this.controls = controls;
    this.cameraRest = new CameraRestTracker(controls, DAMPING);
    this.finder = new AnchorFinder(
      this.camera,
      this.scene,
      () => this.interactivePickables(),
      () => this.viewportSize(),
      (area) => this.coverage(area),
      {
        resolve: (hits, ray) =>
          sectionHit(
            hits.filter((hit) => this.shownVessel(hit)),
            ray,
            this.cut?.isActive ? this.cut.plane : null,
            // the realism heart is cut whole
            (hit) => this.options.variant === "realism" || hit.object.userData.structureId === LV_SECTION.structureId
          ),
        span: (ray) => {
          const plane = this.cut?.isActive ? this.cut.plane : null;
          if (!plane) return { near: 0, far: Infinity };
          if (this.options.variant !== "realism") return undefined; // only one structure is cut: every hit counts
          const crossing = ray.distanceToPlane(plane);
          if (plane.distanceToPoint(ray.origin) >= 0) return { near: 0, far: crossing ?? Infinity };
          return crossing === null ? null : { near: crossing, far: Infinity };
        },
        keep: (world) => !this.cut?.isActive || this.cut.plane.distanceToPoint(world) >= 0,
      }
    );
    this.anchor = new SelectionAnchor(this.finder);
    this.listen(document, "visibilitychange", () => {
      this.lastTime = 0;
      if (!document.hidden) this.requestRender();
    });

    this.listen(canvas, "wheel", (event) => event.preventDefault(), { passive: false });
    this.listenPicking(canvas);
    // Double-click a structure to inspect it (the first click of the pair has already selected it).
    this.listen(canvas, "dblclick", (event) => {
      const e = event as MouseEvent;
      if (!this.warmed || e.button !== 0) return;
      const id = this.studio && this.beat?.phase !== .82 ? this.selectedId : structureOf(this.hit(e.clientX, e.clientY));
      if (id) this.options.callbacks.onInspect?.(id);
    });
    this.listen(canvas, "keydown", (event) => this.onKey(event as KeyboardEvent));
    this.listen(canvas, "webglcontextlost", (event) => {
      event.preventDefault();
      this.setState("error", "The 3D view lost its graphics context.");
    });

    // Runs after layout and before the browser paints: resized and drawn here, no frame is ever stretched or empty.
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(this.container);
    this.cleanups.push(() => observer.disconnect());
    this.resize();
  }

  private async load() {
    const { modelUrl, callbacks } = this.options;
    try {
      const response = await fetch(modelUrl, { signal: this.abort.signal });
      if (!response.ok) throw new Error(`The model could not be downloaded (HTTP ${response.status}).`);
      // The realism heart's procedural detail maps load alongside the model (realism/tissue.ts).
      const textures = this.options.variant === "realism" ? loadTissueTextures() : null;
      const flowRoutes = this.options.variant === "realism" && this.animated ? loadFlowRoutes(flowRoutesUrl(modelUrl)) : null;
      const valvePoses = this.studio && this.animated ? loadValvePoses(this.abort.signal) : undefined;
      const layers = this.studio ? loadWallLayers(this.abort.signal) : undefined;
      const buffer = await this.readWithProgress(response);
      // The realism heart is meshopt-compressed (tools/heart-realism/compress.mjs); the decoder ships with three.js.
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
      if (textures) this.tissueTextures = await textures;
      if (flowRoutes) this.flowData = await flowRoutes;
      this.wallLayers = await layers;
      if (this.disposed) this.wallLayers?.dispose();
      if (this.disposed) return;
      if (valvePoses) bindValves(gltf.scene, await valvePoses);
      if (this.disposed) return;
      this.buildParts(gltf.scene);
      callbacks.onProgress(1);
      await this.warmHeart();
      if (this.disposed) return;
      this.warmed = true;
      this.setState("ready");
      if (this.pendingId) this.select(this.pendingId);
      if (this.pendingInspectId) this.inspect(this.pendingInspectId);
      if (this.pendingGroup) this.setGroup(this.pendingGroup);
      if (this.pendingSection !== null) this.section(this.pendingSection);
      this.requestRender();
      void this.warmInteractions();
      void growRayTrees(this.pickables, () => this.disposed);
    } catch (error) {
      if (this.disposed || (error instanceof DOMException && error.name === "AbortError")) return;
      this.setState("error", error instanceof Error ? error.message : "The model could not be loaded.");
    }
  }

  private async readWithProgress(response: Response): Promise<ArrayBuffer> {
    const total = Number(response.headers.get("content-length")) || 0;
    if (!response.body || !total) {
      this.options.callbacks.onProgress(null);
      return response.arrayBuffer();
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      this.options.callbacks.onProgress(Math.min(received / total, 1));
    }
    const out = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out.buffer;
  }

  private buildParts(root: Group) {
    const byMesh = new Map<string, Mesh>();
    root.traverse((object: Object3D) => {
      if (object instanceof Mesh) byMesh.set(object.name, object);
    });
    const model = new Group();
    model.name = "heart";
    for (const structure of this.options.structures) {
      const meshes = structure.meshes.map((name) => byMesh.get(name));
      if (meshes.some((mesh) => !mesh)) {
        throw new Error(`The model does not contain every mesh for ${structure.name}.`);
      }
      const realism = this.options.variant === "realism";
      // The realism heart's colours are baked into its vertex colours, so its material colour is a white multiplier.
      const base = realism ? new Color(1, 1, 1) : new Color(structureColour(structure));
      // Color components are linear-light, which is what dimmedLinear works in.
      const muted = new Color().setRGB(...dimmedLinear([base.r, base.g, base.b], this.options.stage === "light" ? SELECTION.dimLight : SELECTION.dim), LinearSRGBColorSpace);
      let material: MeshPhysicalMaterial;
      let clip: { value: Vector4 } | undefined;
      if (realism) {
        this.beat ??= {
          uniforms: beatUniforms([...this.modelFrame.apexM], [...this.modelFrame.baseCentreM], [...this.modelFrame.baseCentreM]),
          playing: this.animated && !this.reducedMotion && !this.studio,
          speed: 1,
          phase: this.studio ? .82 : 0,
          shown: null,
        };
        if (this.studio && this.animated && !this.beatDepth) {
          this.beat.uniforms.beatStudio.value = 1;
          const deform = beatPatch(this.beat.uniforms);
          this.beatDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
          this.beatDepth.onBeforeCompile = (shader) => deform(shader);
          this.beatDepth.customProgramCacheKey = () => "studio:beat-shadow";
        }
        const sheer = this.studio ? sheerTissue(structure.id) : undefined;
        const walled = this.studio && this.wallAxes && (structure.id === "left-ventricle" || structure.id === "interventricular-septum");
				clip = this.studio && this.renderer!.extensions.has("WEBGL_clip_cull_distance") ? { value: new Vector4() } : undefined;
				material = tissueMaterial(sheer ?? structure.tissue, [beatPatch(this.beat.uniforms), ...(clip ? [exactClipPatch(clip)] : []), ...(walled ? [wallPatch(this.wallsLit, this.wallAxes!)] : [])], this.tissueTextures, this.studio, this.wallLayers);
      } else {
        material = new MeshPhysicalMaterial({
          color: base.clone(),
          ...materialSettings(structure.category),
          metalness: 0,
          side: DoubleSide,
          // Only back faces go into the shadow map, which keeps lit outer surfaces free of shadow acne.
          shadowSide: BackSide,
        });
        if (darkensInnerWalls(structure)) material.onBeforeCompile = darkenInnerWalls;
      }
      const group = new Group();
      group.name = structure.id;
      const samples: Vector3[] = [];
      for (const mesh of meshes as Mesh[]) {
        mesh.removeFromParent();
        mesh.material = material;
        if (this.beatDepth) mesh.customDepthMaterial = this.beatDepth;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
				if (clip) clipExactly(mesh, material, clip.value);
        mesh.userData.structureId = structure.id;
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
        const opening = this.studio
          ? (/^(mitral|tricuspid)-/.test(structure.id) ? "av" : "sl")
          : VALVE_OPENING[structure.id];
        if (opening && mesh.morphTargetInfluences?.length) this.valves.push({ mesh, opening });
        group.add(mesh);
        this.pickables.push(mesh);
        const position = mesh.geometry.getAttribute("position");
        const stride = Math.max(1, Math.floor(position.count / (1500 / structure.meshes.length)));
        for (let i = 0; i < position.count; i += stride) {
          samples.push(new Vector3().fromBufferAttribute(position, i));
        }
      }
      const outward = new Vector3(...structure.centroid);
      if (outward.lengthSq() > 0) outward.normalize();
      // The group is still at the origin here, so this is the structure's anatomical (unlifted) bounding sphere.
      const sphere = new Box3().setFromObject(group).getBoundingSphere(new Sphere());
      model.add(group);
      // The x-ray shell (flow shown) is one see-through layer: a depth-only copy of the outer surfaces is drawn after
      // the particles and the solid interior and just before the shell, so the shell shades only its nearest layer.
      let xrayDepth: Mesh[] | undefined;
      // The v3 heart has no flow; there the copies keep the heart solid while it fades (applyGhost), each structure with
      // its own amount. Without them every wall shows at once from the first frame: a heart turned inside out.
      const fadeGone = this.studio ? { value: 0 } : undefined;
      if (fadeGone) {
        const material = fadeDepthMaterial(fadeGone, this.beat?.uniforms);
        xrayDepth = (group.children as Mesh[]).map((mesh) => {
          const depth = new Mesh(mesh.geometry, material);
          depth.morphTargetInfluences = mesh.morphTargetInfluences;
          depth.name = `${mesh.name}:fade-depth`;
          depth.visible = false;
          depth.renderOrder = GHOST_RENDER_ORDER - 1;
          depth.raycast = () => {};
          model.add(depth);
          return depth;
        });
      } else if (realism && this.beat && !XRAY_SOLID(structure)) {
        if (!this.xrayDepthMaterial) {
          const patch = beatPatch(this.beat.uniforms);
          this.xrayDepthMaterial = new MeshBasicMaterial({
            colorWrite: false,
            transparent: true,
            depthWrite: true,
            side: FrontSide,
            // a hair behind the shell, so the shell's own nearest layer always passes the depth test
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          });
          this.xrayDepthMaterial.onBeforeCompile = (shader) => patch(shader);
          this.xrayDepthMaterial.customProgramCacheKey = () => "xray-depth:beat";
        }
        xrayDepth = (group.children as Mesh[]).map((mesh) => {
          const depth = new Mesh(mesh.geometry, this.xrayDepthMaterial!);
          depth.name = `${mesh.name}:xray-depth`;
          depth.visible = false;
          depth.renderOrder = XRAY_RENDER_ORDER - 1;
          depth.raycast = () => {};
          model.add(depth);
          return depth;
        });
      }
      // The group sits at the origin while not selected; stepParts() lifts it along `outward` while selected.
      const target: AnchorTarget = { id: structure.id, group, samples, home: new Vector3() };
      // Index k gets one exact 8-bit colour (pickId.ts); red alone held only 31 structures.
      this.idOrder.push(structure.id);
      const idMaterial = new MeshBasicMaterial({ side: DoubleSide, toneMapped: false });
      if (this.beat) {
        // The ID render (labels, outline) follows the beat too.
        const patch = beatPatch(this.beat.uniforms);
        idMaterial.onBeforeCompile = (shader) => patch(shader);
        idMaterial.customProgramCacheKey = () => "id:beat";
      }
      idMaterial.color.setRGB(...encodePickId(this.idOrder.length), LinearSRGBColorSpace);
      this.parts.set(structure.id, {
        structure,
        group,
        material,
        base,
        muted,
        outward,
        samples,
        target,
        idMaterial,
        selected: 0,
        dimmed: 0,
        lift: 0,
        ghost: 0,
        transparent: false,
        sphere,
        xrayDepth,
        fadeGone,
      });
    }
    this.scene.add(model);
    if (this.studio) measureThickness([...this.parts.values()].flatMap((p) => (p.group.children as Mesh[]).map((m) => ({ tissue: p.structure.tissue, category: p.structure.category, geometry: m.geometry }))));
    if (this.beat) {
      // The atria contract toward their common centre (measured on the model).
      const centres = ["right-atrium", "left-atrium"].map((id) => this.parts.get(id)?.sphere.center).filter((c): c is Vector3 => !!c);
      if (centres.length) {
        const mid = centres.reduce((sum, c) => sum.add(c), new Vector3()).divideScalar(centres.length);
        this.beat.uniforms.beatAtria.value = [mid.x, mid.y, mid.z];
      }
      // Flow particles share the beat's deformation; set up before the section so they take its clipping plane.
      if (this.flowData) this.flow = new FlowParticles(this.flowData, this.beat.uniforms);
      this.flowData = null;
    }
    this.setUpSection(model);

    const box = new Box3().setFromObject(model);
    const bounds = box.getBoundingSphere(new Sphere());
    this.bounds = bounds;
    if (this.studio) {
      this.ground = groundShadow(box);
      this.scene.add(this.ground);
    }
    // Added after the bounds are measured: the particles do not change the framing.
    if (this.flow) {
      model.add(this.flow.group);
      this.updateFlowScale();
      this.applyFlow();
    }
    if (this.hiddenCategories.size) this.applyLayers();
    // Selected structures lift by up to liftMm; leave room for that in the shadow frustum.
    const maxLift = Math.max(0, ...this.options.structures.map((s) => s.liftMm)) / 1000;
    this.shadowBox = box.clone().expandByScalar(maxLift);
    this.keyLight!.shadow.normalBias = bounds.radius * LOOK.shadow.normalBiasPerRadius;
    this.camera.near = bounds.radius * 0.02;
    this.camera.far = bounds.radius * 20;
    this.camera.updateProjectionMatrix();
    const controls = this.controls!;
    this.homeMinDistance = bounds.radius * 0.9;
    controls.minDistance = this.homeMinDistance;
    controls.maxDistance = bounds.radius * 12;
    this.applyPose(this.homePose()!);
  }

  /**
   * The left ventricle's cross-section (section.ts). Only set up when the ventricle's mesh is the one the long axis was
   * measured on (lvSection.ts); otherwise the section is simply not offered by the engine.
   */
  private setUpSection(model: Group) {
    const part = this.parts.get(LV_SECTION.structureId);
    if (!part) return;
    if (this.options.variant === "realism") {
      // The whole realism heart is cut (section.ts): every structure is clipped, and each tissue's closed surfaces are
      // counted and capped in that tissue's colour (myocardium, fat, coronary arteries, cardiac veins, valves, chordae).
      const parts = [...this.parts.values()];
			// On the light page the surface vessels are not capped: they begin a little behind the cut (SectionCut.recessed).
			const set = new Set(parts.filter((p) => this.recedes(p)));
			const flat = (list: Part[]) => list.flatMap((p) => (p.fadeGone ? [p.idMaterial, p.xrayDepth![0].material as Material] : [p.idMaterial]));
			const kept = parts.filter((p) => !set.has(p));
      const sphere = new Box3().setFromObject(model).getBoundingSphere(new Sphere());
      const tissueOf = (p: Part) => {
        const { category, tissue } = p.structure;
        if (tissue === "chorda") return "chorda";
        // anatomy v3: fibrous skeleton with the valves (ivory); conduction and pericardium in their own colours
        if (tissue === "fibrous") return "valve";
        if (category === "conduction" || category === "pericardium") return category;
        if (category === "fat" || category === "valve" || category === "coronary-artery" || category === "cardiac-vein") return category;
        if (this.studio && category === "great-vessel") return "vessel-wall";
        return "myocardium";
      };
      const detail = { myocardium: this.tissueTextures.muscle, fat: this.tissueTextures.fat } as Partial<Record<string, Texture>>;
      const capGroups = CUT_TISSUES.map(({ name, colour }) => ({
        name,
        colour: name === "myocardium" ? (this.studio ? STUDIO.cutMuscle : REALISM_CUT_FACE_COLOUR) : ((this.studio && STUDIO.cutFaces[name]) || colour),
        meshes: kept.filter((p) => tissueOf(p) === name).flatMap((p) => p.group.children as Mesh[]),
        layers: name === "myocardium" || name === "fat" ? this.wallLayers : undefined,
        studio: this.studio ? (name === "myocardium" ? ("muscle" as const) : name === "fat" ? ("fat" as const) : ("plain" as const)) : undefined,
        detail: detail[name] ? { map: detail[name]!, tile: name === "fat" ? 0.016 : 0.009, strength: name === "fat" ? 0.28 : 0.1 } : undefined,
      })).filter((g) => g.meshes.length);
      this.cut = new SectionCut({
        beat: this.studio ? this.beat?.uniforms : undefined,
        meshes: capGroups.flatMap((g) => g.meshes),
        materials: kept.map((p) => p.material),
        idMaterials: [...flat(kept), ...(this.flow?.materials ?? [])],
				recessedMaterials: [...set].map((p) => p.material),
				recessedIdMaterials: flat([...set]),
				exactClip: this.renderer!.extensions.has("WEBGL_clip_cull_distance"),
        idColour: part.idMaterial.color,
        centre: sphere.center,
        radius: sphere.radius,
        capGroups,
        openPieces: this.options.drawing && new Set(this.options.drawing.openPieces),
      });
      this.cut.syncVisibility();
      this.scene.add(this.cut.group);
      return;
    }
    const meshes = part.group.children as Mesh[];
    if (meshes.length !== 1 || meshes[0].name !== LV_SECTION.mesh) return;
    this.cut = new SectionCut({
      meshes,
      materials: [part.material],
      idMaterials: [part.idMaterial],
      idColour: part.idMaterial.color,
      centre: part.sphere.center,
      radius: part.sphere.radius,
    });
    this.scene.add(this.cut.group);
  }

  /** False for a ray's hit on a stretch of vessel that the cut leaves out. */
	private shownVessel(hit: Intersection): boolean {
		if (!this.cut?.isActive) return true;
		const part = this.parts.get(hit.object.userData.structureId as string);
		return !part || !this.recedes(part) || (hit.object.visible && this.clipOf(part).distanceToPoint(hit.point) >= 0);
	}

	/** A vessel on the heart's surface that a studio cut leaves out near its edge. */
	private recedes(part: Part): boolean {
		return this.studio && (part.structure.category === "coronary-artery" || part.structure.category === "cardiac-vein");
	}

	/** Where a part is clipped: a selected vessel is shown right up to the cut. */
	private clipOf(part: Part): Plane {
		return this.recedes(part) && part.structure.id !== this.selectedId ? this.cut!.recessed : this.cut!.plane;
	}

  /** Looking straight at the cut face: along the long axis from the base side, centred on the ventricle. */
  private sectionPose(part: Part): CameraPose {
    return this.framing(part, this.axisToApex.clone().negate());
  }

  /**
   * Advances the beat (realism heart only) and sets the shared deformation uniforms. Studio sections move on the same clock. True while it is beating (the frame loop keeps running).
   */
  private stepBeat(dt: number): boolean {
    const beat = this.beat;
    if (!beat || !this.animated) return false;
    const sectioned = !this.studio && (this.sectionTarget !== null || !!this.cut?.isActive);
    const running = beat.playing && !sectioned && !document.hidden;
    if (running) {
      // Coming to rest, the heart finishes its beat a little faster and stops where it is relaxed.
      const left = (this.restPhase - beat.phase + 1) % 1;
      let step = (dt / 1000) * (BEAT.bpm / 60) * (beat.settling ? Math.max(beat.speed, SETTLE_SPEED) : beat.speed);
      const arrived = !!beat.settling && step >= left;
      if (arrived) step = left;
      this.flow?.advance(beat.phase, step);
      beat.phase = (beat.phase + step) % 1;
      if (arrived) {
        beat.phase = this.restPhase;
        beat.playing = beat.settling = false;
      }
      this.options.callbacks.onPulse?.(beat.phase);
    }
    const now = cycle(beat.phase);
    beat.uniforms.beatVentricular.value = sectioned ? 0 : now.ventricular;
    beat.uniforms.beatAtrial.value = sectioned ? 0 : now.atrial;
    beat.uniforms.beatPulse.value = now.sl * (1 - .45 * smoothstep(beat.phase, .16, .36));
    this.cut?.followBeat();
    // The valves open and close on the same clock (closed while the heart rests for a section).
    for (const { mesh, opening } of this.valves) {
      mesh.morphTargetInfluences![0] = sectioned ? 0 : this.studio && opening === "av" ? 1 - now.av : now[opening];
    }
    const status = running ? "playing" : sectioned ? "rest-for-section" : beat.phase === (this.studio ? .82 : 0) ? "rest" : "paused";
    const shown = running || (this.studio && status === "paused") ? now.phase : null;
    const key = `${status}:${shown}:${beat.speed}`;
    if (key !== beat.shown) {
      beat.shown = key;
      this.container.dataset.beat = status;
      this.options.callbacks.onBeat?.({ playing: beat.playing, speed: beat.speed, phase: shown, status });
    }
    return running;
  }

  /**
   * Moves the section plane toward its target (or out beyond the base when the section is being removed) and keeps the
   * ghosts off the cut face while it is shown. True while the plane is still moving.
   */
  private stepSection(dt: number): boolean {
    const cut = this.cut;
    const part = this.parts.get(LV_SECTION.structureId);
    if (!cut || !part) return false;
    if (this.fourChamber || this.fourChamberNow < this.cutFrame().offMm) return this.stepFourChamber(dt);
    if (this.sectionTarget === null && !cut.isActive) return false;
    const target = this.sectionTarget ?? this.sectionOffMm;
    const { mm: now, moving } = stepSectionPlane(this.sectionNow, target, dt, this.reducedMotion);
    this.sectionNow = now;
    const showing = !(this.sectionTarget === null && !moving);
    if (showing) {
      // The plane is fixed to the ventricle's own (unlifted) anatomy: apex minus `now` along the long axis.
      const point = new Vector3(...this.modelFrame.apexM).addScaledVector(this.axisToApex, -now / 1000).add(part.group.position);
      cut.set(this.axisToApex, point);
      cut.follow(part.group.position);
    } else {
      cut.set(null);
      this.measured = null;
      delete this.container.dataset.sectionMm;
      delete this.container.dataset.section;
      this.options.callbacks.onSection?.(null);
    }
    // Ghosts are kept off the cut face; the realism heart has no ghosts while sectioned (it is cut whole).
    const realism = this.options.variant === "realism";
    for (const other of this.parts.values()) if (other !== part) maskByCutFace(other.material, showing && !realism);
    return moving;
  }

  /** Sweeps the four-chamber plane in (or out) from the viewer's side; the cut face points at nothing in the ID render. */
  private stepFourChamber(dt: number): boolean {
    const cut = this.cut!;
    const fc = this.cutFrame();
    const target = this.fourChamber ? 0 : fc.offMm;
    const { mm: now, moving } = stepSectionPlane(this.fourChamberNow, target, dt, this.reducedMotion, 140);
    this.fourChamberNow = now;
    const n = new Vector3(...fc.normal);
    const swing = this.swing;
    if (swing && this.bounds) {
      swing.k = this.reducedMotion ? 1 : Math.min(1, swing.k + dt / DIRECTOR.inspectMs);
      const e = easeInOut(swing.k);
      const centre = this.bounds.center;
      const offset = n.dot(new Vector3(...fc.pointM).sub(centre));
      // The same way round as the camera goes (lerpPose), so the open side keeps facing it.
      const pose = (v: Vector3) => ({ target: centre, spherical: new Spherical().setFromVector3(v) });
      const normal = new Vector3().setFromSpherical(lerpPose(pose(swing.normal), pose(n), e).spherical).normalize();
      cut.setIdColour(new Color(0, 0, 0));
      cut.set(normal.clone().negate(), centre.clone().addScaledVector(normal, swing.offset + (offset - swing.offset) * e));
      cut.follow(new Vector3());
      if (swing.k < 1) return true;
      this.swing = undefined;
    }
    if (this.fourChamber || moving) {
      cut.setIdColour(new Color(0, 0, 0));
      cut.set(n.clone().negate(), new Vector3(...fc.pointM).addScaledVector(n, now / 1000));
      cut.follow(new Vector3());
    } else {
      cut.set(null);
      cut.setIdColour(this.parts.get(LV_SECTION.structureId)!.idMaterial.color);
    }
    return moving;
  }

  /**
   * Measures the cut exactly from the ventricle's geometry (slice.ts) once the plane is at rest, for the panel's
   * description and for tests and tooling (data-section). The geometry is only read. Called at every rest: the slice
   * is computed only when the plane has moved, but the probe (a screen point inside the cut wall) is projected again
   * for the current camera each time.
   */
  private measureSection() {
    const cut = this.cut;
    const part = this.parts.get(LV_SECTION.structureId);
    if (!cut?.isActive || !part || this.sectionTarget === null) return;
    if (this.measured?.mm !== this.sectionNow) this.measured = this.sliceSection(cut, part);
    const { record, inside } = this.measured;
    const probe = inside ? this.finder!.project(inside) : null;
    this.container.dataset.section = JSON.stringify({
      ...record,
      probe: probe ? [Number(probe.x.toFixed(2)), Number(probe.y.toFixed(2))] : null,
    });
  }

  /**
   * The closed surface the cut is measured on: the ventricle's own mesh, or for the realism heart its whole wall (the
   * pieces of the one extracted wall surface, welded back together where they were split into structures).
   */
  private sectionGeometry(part: Part): { positions: ArrayLike<number>; index: ArrayLike<number> | null } {
    if (this.sliceSource) return this.sliceSource;
    if (this.options.variant !== "realism") {
      const geometry = (part.group.children[0] as Mesh).geometry;
      return (this.sliceSource = { positions: geometry.getAttribute("position").array, index: geometry.getIndex()?.array ?? null });
    }
    const wall = new Set(["chamber", "great-vessel", "internal", "septum"]);
    const meshes = [...this.parts.values()]
      .filter((p) => wall.has(p.structure.category) && p.structure.tissue !== "chorda")
      .flatMap((p) => p.group.children as Mesh[]);
    const weld = new Map<string, number>();
    const positions: number[] = [];
    const index: number[] = [];
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute("position");
      const local: number[] = [];
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        const y = position.getY(i);
        const z = position.getZ(i);
        const key = `${x},${y},${z}`;
        let k = weld.get(key);
        if (k === undefined) {
          k = positions.length / 3;
          weld.set(key, k);
          positions.push(x, y, z);
        }
        local.push(k);
      }
      const source = mesh.geometry.getIndex();
      const count = source ? source.count : position.count;
      for (let i = 0; i < count; i++) index.push(local[source ? source.getX(i) : i]);
    }
    return (this.sliceSource = { positions: new Float32Array(positions), index: new Uint32Array(index) });
  }

  private sliceSection(cut: SectionCut, part: Part) {
    const geometry = this.sectionGeometry(part);
    const n = cut.plane.normal;
    // The plane in the mesh's own space (its group only ever translates).
    const constant = cut.plane.constant + n.dot(part.group.position);
    const result = sliceMesh(geometry.positions, geometry.index, [n.x, n.y, n.z], constant);
    const mm2 = (area: number) => Math.round(area * 1e6 * 100) / 100;
    const shape = {
      mm: Math.round(this.sectionNow * 100) / 100,
      solids: result.solids,
      holes: result.holes,
      wallAreaMm2: mm2(result.solidArea),
      holeAreaMm2: mm2(result.holeArea),
    };
    const inside = result.insidePoint ? new Vector3(...result.insidePoint).add(part.group.position) : null;
    const point = cut.plane.coplanarPoint(new Vector3());
    this.container.dataset.sectionMm = shape.mm.toFixed(2);
    this.options.callbacks.onSection?.(shape);
    const record = {
      ...shape,
      loops: result.loops,
      openEnds: result.openEnds,
      normal: [n.x, n.y, n.z].map((v) => Number(v.toFixed(6))),
      pointMm: [point.x, point.y, point.z].map((v) => Number((v * 1000).toFixed(3))),
    };
    return { mm: this.sectionNow, record, inside };
  }

  /** The starting view: anterior, slightly from the left and above, sized to the viewport's narrower side. */
  private homePose(): CameraPose | undefined {
    return this.wholeHeartPose(HOME_DIRECTION);
  }

  /** The whole heart framed from `direction` (target toward camera), as the home view frames it. */
  private wholeHeartPose(direction: Vector3): CameraPose | undefined {
    if (!this.bounds) return undefined;
    // The bounding sphere is loose around this elongated shape, so the model fits comfortably inside it.
    return framePose(this.bounds.center, this.bounds.radius, direction, FOV, this.camera.aspect, this.options.stage === "light" && this.camera.aspect > 1 ? HOME_FIT_LIGHT : HOME_FIT);
  }

  /** One structure framed from `direction`, centred on its anatomical position (Inspect). */
  private framing(part: Part, direction: Vector3): CameraPose {
    return framePose(part.sphere.center, part.sphere.radius, direction, FOV, this.camera.aspect, DIRECTOR.inspectFit);
  }

  /** The current viewing direction, from the orbit target toward the camera. */
  private viewDirection(): Vector3 {
    const controls = this.controls!;
    return this.camera.position.clone().sub(controls.target);
  }

  /** Starts a scripted camera move; with reduced motion the camera cuts straight to `to`. */
  private moveCamera(to: CameraPose, duration: number) {
    // Apply any damped motion still pending now, so it cannot nudge the camera after the move ends.
    this.cameraRest?.flush();
    const cut = this.director.start(this.currentPose(), to, performance.now(), duration, this.reducedMotion);
    if (cut) this.applyPose(cut);
  }

  /** The meshes a click, the hover cursor and the label may land on: only the inspected structure while inspecting. */
  private interactivePickables(): Mesh[] {
    const inspected = this.inspectedId;
    const shown = this.hiddenCategories.size ? this.pickables.filter((mesh) => mesh.parent?.visible !== false) : this.pickables;
    if (!inspected && !this.group) return shown;
    return shown.filter((mesh) => this.isActive(mesh.userData.structureId as string));
  }

  // ─── Rendering ───

  private requestRender() {
    if (this.disposed || !this.renderer || !this.warmed || this.frame) return;
    const step = (time: number) => {
      const { beatFps } = this.options;
      // A millisecond early is on time: screens tick at their own pace.
      if (beatFps && this.onlyBeating && time - this.lastTime < 1000 / beatFps - 1) this.frame = requestAnimationFrame(step);
      else this.renderFrame(time);
    };
    this.frame = requestAnimationFrame(step);
  }

  /**
   * One frame: advance the reset animation, the selection animations and the damped camera by the time that actually
   * passed, render, then either keep going or, when nothing moves any more, settle the label anchor and stop.
   */
  private renderFrame(time: number) {
    this.frame = 0;
    this.perf?.begin();
    const frameMs = this.lastTime ? time - this.lastTime : 0;
    const dt = frameMs ? Math.min(frameMs, 100) : 1000 / 60;
    this.lastTime = time;
    const resetting = this.stepCamera(time);
    const beating = this.stepBeat(dt);
    const partsMoving = this.stepParts(dt);
    const camera = this.cameraRest!.step(dt, this.interacting, this.pixelsPerRadian());
    // A page that limits the beat's frames (beatFps) sets their pace itself, so those say nothing about the chip.
    this.paceResolution(resetting || camera === "moving" || (beating && !this.options.beatFps), frameMs);
    this.draw();
    this.perf?.end();
    const resizing = performance.now() < this.resizingUntil;
    this.container.dataset.camera = !resetting && !resizing && camera === "rest" ? "rest" : "moving";
    this.onlyBeating = beating && !resetting && !partsMoving && !resizing && camera === "rest";
    if (resetting || partsMoving || resizing || camera === "moving" || beating) {
      if (!this.viewMoving) {
        this.viewMoving = true;
        this.options.callbacks.onView?.(true);
      }
      this.emitAnchor();
      this.requestRender();
      return;
    }
    // Nothing is animating. While a drag is held still, wait for the next pointer event instead of spinning.
    this.lastTime = 0;
    if (camera === "rest") {
      const part = this.selectedId ? this.parts.get(this.selectedId) : undefined;
      if (part) {
        if (this.anchor!.id !== part.target.id) this.anchor!.select(part.target, null);
        this.anchor!.settle(part.target);
      }
    }
    this.emitAnchor(camera === "rest");
    if (camera === "rest") {
      // Where the orbit is centred and how far away the camera is (mm), for tests and tooling; written at rest only.
      const target = this.controls!.target;
      this.container.dataset.orbitTarget = [target.x, target.y, target.z].map((v) => (v * 1000).toFixed(2)).join(",");
      this.container.dataset.cameraDistance = (this.camera.position.distanceTo(target) * 1000).toFixed(2);
      const p = this.camera.position;
      this.container.dataset.cameraPosition = [p.x, p.y, p.z].map((v) => (v * 1000).toFixed(3)).join(",");
      this.measureSection();
      this.restSeq += 1;
      this.container.dataset.restSeq = String(this.restSeq);
      if (this.viewMoving) {
        this.viewMoving = false;
        this.options.callbacks.onView?.(false);
      }
    }
  }

  locate(ids: string[]): StructureLocation[] {
    if (!this.renderer || this.parts.size === 0 || ids.length === 0) return [];
    const { width, height } = this.viewportSize();
    if (!width || !height) return [];
    // Half the resolution is plenty for a point to pin a name to, and a quarter of the pixels to read back.
    const map = this.coverage({ left: 0, top: 0, right: width, bottom: height }, 2);
    const wanted = new Set(ids);
    const sums = new Map<string, { x: number; y: number; n: number; left: number; right: number; top: number; bottom: number }>();
    for (let row = 0, at = 0; row < map.height; row++) {
      for (let col = 0; col < map.width; col++, at++) {
        const id = map.ids[at];
        if (!id || !wanted.has(id)) continue;
        let s = sums.get(id);
        if (!s) sums.set(id, (s = { x: 0, y: 0, n: 0, left: col, right: col, top: row, bottom: row }));
        s.x += col;
        s.y += row;
        s.n += 1;
        if (col < s.left) s.left = col;
        if (col > s.right) s.right = col;
        s.bottom = row;
      }
    }
    const out: StructureLocation[] = [];
    for (const id of ids) {
      const s = sums.get(id);
      if (!s) continue;
      const cx = s.x / s.n;
      const cy = s.y / s.n;
      // The middle of a curved structure need not show it (a C-shaped vessel), so take its visible pixel nearest there.
      let best = -1;
      let bestD = Infinity;
      for (let row = s.top; row <= s.bottom; row++) {
        for (let col = s.left; col <= s.right; col++) {
          if (map.ids[row * map.width + col] !== id) continue;
          const d = (col - cx) ** 2 + (row - cy) ** 2;
          if (d < bestD) {
            bestD = d;
            best = row * map.width + col;
          }
        }
      }
      const col = best % map.width;
      const row = Math.floor(best / map.width);
      out.push({ id, x: (map.x + col + 0.5) * map.scaleX, y: (map.y + row + 0.5) * map.scaleY, pixels: Math.round(s.n * map.scaleX * map.scaleY) });
    }
    return out;
  }

  /**
   * Points the key light at the heart from its fixed camera-relative direction (LOOK.key) and fits its orthographic
   * shadow frustum to the heart's bounds as seen from the light, so the 1024 shadow map covers the heart and nothing
   * else. Eight corner transforms per frame; the shadow camera is aimed exactly as three.js aims it before rendering.
   */
  private aimKeyLight() {
    const key = this.keyLight;
    const box = this.shadowBox;
    const bounds = this.bounds;
    if (!key || !box || !bounds) return;
    const centre = box.getCenter(new Vector3());
    const direction = KEY_DIRECTION.clone().applyQuaternion(this.camera.quaternion);
    key.target.position.copy(centre);
    key.position.copy(centre).addScaledVector(direction, bounds.radius * 3);
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
    const shadowCamera = key.shadow.camera;
    shadowCamera.position.copy(key.position);
    shadowCamera.lookAt(centre);
    shadowCamera.updateMatrixWorld();
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    const corner = new Vector3();
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .applyMatrix4(shadowCamera.matrixWorldInverse);
      min.min(corner);
      max.max(corner);
    }
    const margin = bounds.radius * LOOK.shadow.marginPerRadius;
    shadowCamera.left = min.x - margin;
    shadowCamera.right = max.x + margin;
    shadowCamera.bottom = min.y - margin;
    shadowCamera.top = max.y + margin;
    // The light looks down its -Z axis: nearer points have larger (less negative) z.
    shadowCamera.near = Math.max(bounds.radius * 0.01, -max.z - margin);
    shadowCamera.far = -min.z + margin;
    shadowCamera.updateProjectionMatrix();
  }

  /**
   * The outline around the selected structure, drawn onto the frame just rendered (outline.ts). While a selection is
   * cleared or changed, the outgoing structure's line fades with its selection; the incoming one fades in.
   */
  private renderOutline() {
    const part = this.outlinedPart();
    const renderer = this.renderer!;
    if (!part) return;
    const ratio = renderer.getPixelRatio();
    const radius = this.options.stage === "light" ? SELECTION.outline.maxRadiusPx : outlineRadiusPx(ratio);
    const { x: width, y: height } = renderer.getDrawingBufferSize(this.bufferSize);
    const bounds = this.projectedBounds(part.group);
    if (bounds === undefined) return;
    const rect = outlineRect(bounds, width, height, radius + 1);
    if (!rect) return;
    this.outline ??= new SelectionOutline();
    if (this.options.stage === "light") this.outline.setColour(SELECTION.lightColour);
    const opacity = SELECTION.outline.opacity * part.selected;
    const tolerance = SELECTION.outline.depthToleranceMm / 1000; // the model is in metres
    const broad = part.structure.category === "chamber" || part.structure.category === "great-vessel" || part.structure.category === "septum";
    const smoothing = this.options.stage === "light" && broad ? SELECTION.lightSmoothing * ratio : 0;
    this.outline.render(renderer, this.camera, part.group, part.idMaterial, rect, outlineWidthPx(ratio) * (this.options.stage === "light" ? SELECTION.lightWidth : 1), radius, opacity, tolerance, smoothing);
  }

  /** The ground shadow belongs to the whole heart seen from about level; it fades out everywhere else. */
  private stepGround() {
    const ground = this.ground;
    if (!ground) return;
    const tilt = Math.abs(this.viewDirection().normalize().y);
    const level = 1 - Math.min(1, Math.max(0, (tilt - 0.3) / 0.35));
    ground.material.uniforms.strength.value = level;
    ground.visible = level > 0 && !this.inspectedId && !this.group && !this.fourChamber;
  }

  /** The selected structure, or while nothing is selected the one whose selection is still fading out. */
  private outlinedPart(): Part | undefined {
    const current = this.selectedId ? this.parts.get(this.selectedId) : undefined;
    if (current) return current.selected > 0.004 ? current : undefined;
    let fading: Part | undefined;
    for (const part of this.parts.values()) {
      if (part.selected > 0.004 && (!fading || part.selected > fading.selected)) fading = part;
    }
    return fading;
  }

  /**
   * The group's bounds projected to normalised device coordinates: null when part of it is behind the camera's near
   * plane (then the whole buffer is covered), undefined when the group has no geometry.
   */
  private projectedBounds(group: Group) {
    const box = this.outlineBox.setFromObject(group);
    if (box.isEmpty()) return undefined;
    if (this.beatDepth) box.expandByScalar(.014);
    const camera = this.camera;
    const corner = this.outlineCorner;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.applyMatrix4(camera.matrixWorldInverse);
      if (corner.z > -camera.near) return null;
      corner.applyMatrix4(camera.projectionMatrix);
      minX = Math.min(minX, corner.x);
      minY = Math.min(minY, corner.y);
      maxX = Math.max(maxX, corner.x);
      maxY = Math.max(maxY, corner.y);
    }
    return { minX, minY, maxX, maxY };
  }

  /** On-screen pixels per radian of view angle, used to judge when camera motion is too small to see. */
  private pixelsPerRadian(): number {
    return this.viewportSize().height / 2 / Math.tan(((FOV / 2) * Math.PI) / 180);
  }

  /**
   * Which structure each pixel in `area` shows, from one flat-colour render of the scene into an off-screen target at
   * one pixel per CSS pixel. Only the requested block is read back. The click ray confirms whatever this suggests.
   */
  private coverage(area: ScreenRect, coarse = 1): CoverageMap {
    const renderer = this.renderer!;
    const { width, height } = this.viewportSize();
    const w = Math.max(1, Math.round(width / coarse));
    const h = Math.max(1, Math.round(height / coarse));
    let target = this.idTargets.get(coarse);
    if (!target || target.width !== w || target.height !== h) {
      target?.dispose();
      // A stencil buffer, so the section's cut face (section.ts) shows in the ID render exactly as on screen.
      target = new WebGLRenderTarget(w, h, { stencilBuffer: true });
      this.idTargets.set(coarse, target);
    }
    const scaleX = width / w;
    const scaleY = height / h;
    const x0 = Math.max(0, Math.floor(area.left / scaleX));
    const y0 = Math.max(0, Math.floor(area.top / scaleY));
    const x1 = Math.min(w, Math.ceil(area.right / scaleX));
    const y1 = Math.min(h, Math.ceil(area.bottom / scaleY));
    const bw = Math.max(0, x1 - x0);
    const bh = Math.max(0, y1 - y0);
    const ids: (string | null)[] = new Array(bw * bh).fill(null);
    if (!bw || !bh) return { x: x0, y: y0, width: bw, height: bh, scaleX, scaleY, ids };

    const parts = [...this.parts.values()];
    for (const part of parts) for (const mesh of part.group.children as Mesh[]) mesh.material = part.idMaterial;
    // While inspecting, ghosts are see-through context: they must not count as covering the inspected structure.
    const hidden = parts.filter((part) => part.group.visible && !this.isActive(part.structure.id));
    for (const part of hidden) part.group.visible = false;
    this.cut?.useIdMaterial(true);
    const flowVisible = this.flow?.group.visible;
    if (this.flow) this.flow.group.visible = false;
    const ground = this.ground?.visible;
    if (this.ground) this.ground.visible = false;
    const copies = parts.flatMap((part) => part.xrayDepth ?? []).filter((mesh) => mesh.visible);
    for (const mesh of copies) mesh.visible = false;
    const previousTarget = renderer.getRenderTarget();
    const previousClear = renderer.getClearColor(new Color());
    const previousAlpha = renderer.getClearAlpha();
    // Flat ID colours ignore lighting, so this pass must not pay for (or disturb) the key light's shadow map.
    const shadowAutoUpdate = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      const pixels = new Uint8Array(bw * bh * 4);
      // Render targets are stored bottom row first.
      renderer.readRenderTargetPixels(target, x0, h - y1, bw, bh, pixels);
      for (let row = 0; row < bh; row++) {
        for (let col = 0; col < bw; col++) {
          const at = ((bh - 1 - row) * bw + col) * 4;
          const k = decodePickId(pixels[at], pixels[at + 1]);
          if (k > 0) ids[row * bw + col] = this.idOrder[k - 1] ?? null;
        }
      }
    } finally {
      for (const part of hidden) part.group.visible = true;
      for (const part of parts) for (const mesh of part.group.children as Mesh[]) mesh.material = part.material;
      this.cut?.useIdMaterial(false);
      if (this.ground) this.ground.visible = !!ground;
      if (this.flow) this.flow.group.visible = !!flowVisible;
      for (const mesh of copies) mesh.visible = true;
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(previousClear, previousAlpha);
      renderer.shadowMap.autoUpdate = shadowAutoUpdate;
    }
    return { x: x0, y: y0, width: bw, height: bh, scaleX, scaleY, ids };
  }

  /** The canvas's CSS size. Picking and label projection both use this one rectangle, so they always agree. */
  private viewportSize() {
    const rect = this.renderer?.domElement.getBoundingClientRect();
    return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
  }

  /** Advances the director's scripted move, if any; true while it is still moving. */
  private stepCamera(time: number): boolean {
    const step = this.director.step(time);
    if (!step) return false;
    this.applyPose(step.pose);
    return !step.done;
  }

  private stepParts(dt: number): boolean {
    const blend = this.reducedMotion ? 1 : 1 - Math.exp(-dt / (SETTLE_MS / 4));
    // Ghosting fades over about the same time as the Inspect camera move, so both arrive together.
    const ghostBlend = this.reducedMotion ? 1 : 1 - Math.exp(-dt / (DIRECTOR.inspectMs / 4));
    const settle = (value: number, want: number, k: number): [number, boolean] => {
      const next = value + (want - value) * k;
      return Math.abs(want - next) < 0.002 ? [want, false] : [next, true];
    };
    let moving = false;
    let ghosted = 0;
    let fading = false;
    // The walls turn see-through while flow is shown on the whole heart (not while inspecting or sectioned).
    const wholeHeart = !this.studio && !!this.flow && !this.inspectedId && this.sectionTarget === null && !this.fourChamber;
    let m0: boolean;
    [this.xray, moving] = settle(this.xray, wholeHeart && this.flow!.isShown("chambers") ? 1 : 0, blend);
    [this.xrayVessels, m0] = settle(this.xrayVessels, wholeHeart && this.flow!.anyShown ? 1 : 0, blend);
    moving ||= m0;
    for (const part of this.parts.values()) {
      const id = part.structure.id;
      const wantSelected = id === this.selectedId ? 1 : 0;
      // The realism heart is sectioned whole: while its section is shown nothing is faded or dimmed (section.ts).
      const wholeCut = this.options.variant === "realism" && (this.sectionTarget !== null || this.fourChamber);
      const wantDimmed = this.selectedId && !wantSelected && !wholeCut && !this.group ? 1 : 0;
      // An inspected structure is shown exactly where it sits in the donor heart: no selection lift.
      // The v3 heart's parts fit together to a fraction of a millimetre: even 1 mm would push a chamber through its vessels.
      const wantLift = wantSelected && !this.studio && !this.inspectedId && !this.group ? 1 : 0;
      const wantGhost = wholeCut ? 0 : this.group && !this.inspectedId ? (this.group.has(id) ? 0 : 1) : ghostTarget(id, this.inspectedId);
      let m: boolean;
      [part.selected, m] = settle(part.selected, wantSelected, blend);
      moving ||= m;
      [part.dimmed, m] = settle(part.dimmed, wantDimmed, blend);
      moving ||= m;
      [part.lift, m] = settle(part.lift, wantLift, blend);
      moving ||= m;
      [part.ghost, m] = settle(part.ghost, wantGhost, ghostBlend);
      moving ||= m;
      if (part.ghost === 1) ghosted += 1;
      fading ||= part.ghost > 0;
      // The selected structure keeps its own colour (no added glow); the others move toward their dimmed colour.
      part.material.color.copy(part.base).lerp(part.muted, part.dimmed);
      // On a light page an ivory outline cannot carry the selection alone: the structure also warms a little. Not while
      // it is isolated, where its own colour is what is being looked at.
      if (this.options.stage === "light") part.material.emissive.setRGB(...SELECTION.lightGlow).multiplyScalar(this.inspectedId ? 0 : part.selected);
      part.group.position.copy(part.outward).multiplyScalar((part.structure.liftMm / 1000) * part.lift);
      this.applyGhost(part);
    }
    if (ghosted !== this.ghostedCount) {
      this.ghostedCount = ghosted;
      this.container.dataset.ghosted = String(ghosted);
    }
    if (this.stepSection(dt)) moving = true;
    // The cavities darken as the plane comes in, and stay dark while it swings from one cut to another.
    if (this.studio) studioOpened.value = this.cut?.isActive ? (this.swing ? 1 : 1 - smoothstep(this.fourChamberNow, 10, 70)) : 0;
    // What a whole-heart cut has removed completely is not drawn at all (applyGhost shows every mesh again each frame).
    if (this.cut?.isActive && this.options.variant === "realism") {
      if (this.studio) {
				// Looking into a room the vessels begin just behind the cut; a whole-heart section is drawn without them.
				const back = this.cutPlane.startsWith("inside-") ? 0 : 1;
				[this.vesselsBack, m0] = settle(this.vesselsBack, back, blend);
				moving ||= m0;
				const recess = ROOM_RECESS_M[this.cutPlane] ?? VESSEL_RECESS_M;
				studioFilm.value = recess;
				this.cut.setRecess(recess + 0.15 * this.vesselsBack ** 2 * studioOpened.value);
				for (const part of this.parts.values()) {
					if (!this.recedes(part)) continue;
					const plane = this.clipOf(part);
					// These run inside the septum; where they leave it they would cross the open cavity as loose sticks.
					if (SEPTAL_VESSELS.has(part.structure.id) && part.structure.id !== this.selectedId) for (const mesh of part.group.children) mesh.visible = false;
for (const material of [part.material, part.idMaterial, ...(part.xrayDepth?.length ? [part.xrayDepth[0].material as Material] : [])]) {
						if (material.clippingPlanes?.[0] !== plane) material.clippingPlanes = [plane];
					}
				}
			}
			for (const mesh of this.pickables) if (this.cut.sideOf(mesh) < 0) mesh.visible = false;
    }
    // Seen whole from outside (no cut, nothing faded or switched off), the heart hides these completely.
    const whole = !this.cut?.isActive && !fading && !this.hiddenCategories.has("fat") && !this.hiddenCategories.has("coronary-artery");
    if (whole) {
      for (const id of this.skipOutside) {
        const part = this.parts.get(id);
        if (part && id !== this.selectedId && part.selected === 0) for (const mesh of part.group.children) mesh.visible = false;
      }
    }
    // Flow particles belong to the whole-heart view: an inspection (and its section) shows the structure alone.
    if (this.flow) {
      this.flow.group.visible = !this.inspectedId && !this.group && (this.studio || !this.cut?.isActive);
      this.flow.section(!!this.cut?.isActive);
    }
    return moving;
  }

  /**
   * Structures whose winding was checked (chambers, great vessels) fade as a single outer shell; every realism surface
   * is closed and wound outward except the valve leaflets.
   */
  private fadesAsShell(part: Part): boolean {
    return this.options.variant === "realism" ? part.structure.category !== "valve" : darkensInnerWalls(part.structure);
  }

  /** Applies a part's ghost amount to its material and shadows (ghost.ts). */
  private applyGhost(part: Part) {
    const realism = this.options.variant === "realism";
    const look = ghostLook(part.ghost, this.fadesAsShell(part));
    const material = part.material;
    const overlay = material.userData.overlay as TissueOverlay | undefined;
    let xray = 0;
    if (realism && overlay) {
      // The realism ghost is a neutral fresnel shell drawn by the tissue shader (realism/tissue.ts); its opacity is
      // computed there. Ghosts are drawn in a fixed order (renderOrder) so they never re-sort and flicker as the camera
      // moves, and the interior (muscles, valves, chordae) drops out once faded: it would only cloud the view.
      overlay.ghost.value = part.ghost;
      if (this.studio) overlay.glow.value = this.inspectedId ? 0 : part.selected;
      const interior = part.structure.category === "internal" || part.structure.category === "valve";
      // While flow is shown the walls (septa included) are a fresnel x-ray shell over the streams; the valves and the
      // muscle inside stay solid, so the valves can be seen opening and closing.
      const vessel = part.structure.category === "coronary-artery" || part.structure.category === "cardiac-vein";
      xray = XRAY_SOLID(part.structure) ? 0 : vessel ? this.xrayVessels : this.xray;
      // While it is still mostly opaque only a fading structure's nearest surface shows; from there the copy dissolves
      // pixel by pixel, so the faint inner walls of the finished ghost come in gradually.
      const fading = !!part.fadeGone && part.ghost > 0 && part.ghost < 1;
      if (part.fadeGone) part.fadeGone.value = smoothstep(part.ghost, 0.8, 1);
      for (const depth of part.xrayDepth ?? []) {
        depth.visible = (xray > 0 || fading) && part.group.visible;
        depth.position.copy(part.group.position);
      }
      overlay.xray.value = xray;
      const order = this.idOrder.indexOf(part.structure.id);
      for (const mesh of part.group.children as Mesh[]) {
        mesh.renderOrder = part.ghost > 0 ? GHOST_RENDER_ORDER + order : xray > 0 ? XRAY_RENDER_ORDER + order : 0;
        mesh.visible = !(interior && part.ghost > 0.98);
      }
    }
    const transparent = look.transparent || xray > 0;
    const side = look.doubleSided ? DoubleSide : FrontSide;
    if (transparent !== part.transparent || material.side !== side) {
      // Opaque/transparent and double/single-sided materials compile to different shader variants; three.js caches
      // them, and warmInteractions() compiles the ghost variants ahead of time so the first inspection does not stall.
      part.transparent = transparent;
      setTransparent(material, transparent);
      material.side = side;
      material.needsUpdate = true;
    }
    material.opacity = realism && overlay ? 1 : look.opacity;
    material.depthWrite = look.depthWrite && xray === 0;
    for (const mesh of part.group.children as Mesh[]) mesh.castShadow = look.castShadow;
  }

  /**
   * Compiles the shader variants the solid heart uses without blocking the page, so the first frame does not freeze it.
   * The loading message stays up meanwhile, and nothing is drawn until `warmed` is set.
   */
  private async warmHeart(): Promise<void> {
    const items: [BufferGeometry, Material][] = [];
    this.scene.traverse((object) => {
      if (object instanceof Mesh) items.push([object.geometry as BufferGeometry, object.material as Material]);
    });
    await Promise.race([this.compileVariants(items, null), new Promise((resolve) => setTimeout(resolve, WARM_LIMIT_MS))]);
  }

  /**
   * Compiles, in the background once the heart is on screen, what is first needed by a click: the faded structures
   * (Inspect), the ID render behind labels and picking, the selection outline and the cut's passes in the ID render.
   */
  private async warmInteractions(): Promise<void> {
    const ghosts: [BufferGeometry, Material][] = [];
    const ids: [BufferGeometry, Material][] = [];
    for (const part of this.parts.values()) {
      const geometry = (part.group.children[0] as Mesh).geometry;
      const look = ghostLook(0.5, this.fadesAsShell(part));
      const material = part.material.clone();
      // clone() leaves these out, and without them the copy compiles a different program.
			Object.assign(material, { extensions: (part.material as Material & { extensions?: object }).extensions });
      material.onBeforeCompile = part.material.onBeforeCompile;
      material.customProgramCacheKey = part.material.customProgramCacheKey;
      material.clippingPlanes = part.material.clippingPlanes;
      setTransparent(material, look.transparent);
      material.side = look.doubleSided ? DoubleSide : FrontSide;
      ghosts.push([geometry, material]);
      // The copies stay alive until dispose(): three.js deletes a program as soon as no material uses it.
      this.warmMaterials.push(material);
      ids.push([geometry, part.idMaterial]);
    }
    const flat = new PlaneGeometry();
    for (const material of this.cut?.materials() ?? []) ids.push([flat, material]);
    this.outline ??= new SelectionOutline();
    const { rows, columns } = this.outline.materials();
    // A render target gets its own programs (no tone mapping, linear output); a 1x1 one stands in for the real ones.
    const standIn = new WebGLRenderTarget(1, 1, { stencilBuffer: true });
    try {
      await Promise.all([
        this.compileVariants(ghosts, null),
        this.compileVariants(ids, standIn),
        // The outline is drawn in a scene of its own, without lights, which also changes the program.
        this.compileVariants([[flat, columns]], null, false),
        this.compileVariants([[flat, rows]], standIn, false),
      ]);
    } finally {
      standIn.dispose();
      flat.dispose();
    }
    if (this.studio && !this.disposed) this.rehearseFrame = requestAnimationFrame(() => this.rehearse());
  }

  /**
   * The graphics driver leaves the rest of its work (uploading the hidden parts, building the pipelines) to the first
   * real draw. So the cut and the fading heart are drawn once, unseen: the normal frame replaces them before the
   * browser paints. Skipped when one of them is already on screen.
   */
  private rehearse() {
    const { cut, bounds } = this;
    const renderer = this.renderer;
    if (this.disposed || !renderer || !cut || !bounds || cut.isActive || this.inspectedId || this.group) return;
    // A heart that only beats is as good as at rest; a moving view is waited for.
    if (this.viewMoving && !this.onlyBeating) {
      this.rehearseFrame = requestAnimationFrame(() => this.rehearse());
      return;
    }
    const parts = [...this.parts.values()];
    for (const mesh of this.pickables) mesh.visible = true;
    const { normal, pointM } = this.cutFrame();
    cut.set(new Vector3(...normal).negate(), new Vector3(...pointM));
    renderer.render(this.scene, this.camera);
    // The ID render behind a press on the heart, and the smaller one behind its labels, opened and closed.
    const pixel = { left: 0, top: 0, right: 1, bottom: 1 };
    this.coverage(pixel);
    cut.set(null);
    this.coverage(pixel);
    this.coverage(pixel, 2);
    parts.forEach((part, i) => {
      for (const mesh of part.group.children as Mesh[]) mesh.material = this.warmMaterials[i];
      for (const depth of part.xrayDepth ?? []) depth.visible = part.group.visible;
    });
    renderer.render(this.scene, this.camera);
    for (const part of parts) for (const mesh of part.group.children as Mesh[]) mesh.material = part.material;
    this.shadowDrawn = "";
    this.stepParts(0);
    this.draw();
  }

  /**
   * Compiles each material as it will be drawn with that geometry (its vertex colours pick the variant) into `target`.
   * Nothing is drawn.
   */
  private compileVariants(items: readonly [BufferGeometry, Material][], target: WebGLRenderTarget | null, lit = true): Promise<unknown> {
    const renderer = this.renderer!;
    const previousTarget = renderer.getRenderTarget();
    const scene = new Scene();
    for (const [geometry, material] of items) scene.add(new Mesh(geometry, material));
    renderer.setRenderTarget(target);
    const job = renderer.compileAsync(scene, this.camera, lit ? this.scene : null);
    renderer.setRenderTarget(previousTarget);
    return job;
  }

  private resize() {
    const renderer = this.renderer;
    if (!renderer) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    const ratio = this.pixelRatio(width, height);
    const aspect = width / height;
    if (renderer.getPixelRatio() === ratio && this.stageSize.x === width && this.stageSize.y === height) return;
    // A narrower or wider view (the side menu, the window) keeps the same part of the heart in it. A change of height
    // alone already scales the heart with the view.
    if (this.warmed && this.stageSize.x !== width) this.scaleDistance(fitDistance(1, FOV, aspect) / fitDistance(1, FOV, this.camera.aspect));
    this.stageSize.set(width, height);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.updateFlowScale();
    if (!this.warmed) return;
    // Setting the size cleared the canvas: draw now. Labels and the anchor follow once the size has settled.
    this.resizingUntil = performance.now() + RESIZE_SETTLE_MS;
    this.draw();
    this.requestRender();
  }

  private pixelRatio(width: number, height: number): number {
    const full = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * height)));
    return full * this.motionScale;
  }

  /** Called before a frame is drawn: picks the resolution for a moving or a resting heart (MOTION_SCALES). */
  private paceResolution(moving: boolean, frameMs: number) {
    if (!this.studio) return;
    this.motionScale = this.pacer.next(moving, frameMs);
    const ratio = this.pixelRatio(this.stageSize.x, this.stageSize.y);
    if (this.renderer!.getPixelRatio() === ratio) return;
    this.renderer!.setPixelRatio(ratio); // clears the canvas; the frame is drawn right after
    this.updateFlowScale();
  }

  /** Moves the camera (and any move under way) along its line of sight, to `factor` times its distance. */
  private scaleDistance(factor: number) {
    if (factor === 1) return;
    this.director.scale(factor);
    const pose = this.currentPose();
    pose.spherical.radius *= factor;
    this.applyPose(pose);
  }

  /** Draws the scene as it stands. */
  private draw() {
    this.aimKeyLight();
    this.stepGround();
    if (this.studio) {
      // A static heart: while only the zoom or colours change, the shadow map of the last frame is still right.
      const key = this.shadowKey();
      this.renderer!.shadowMap.autoUpdate = false;
      // Drawing the shadow map costs a slow chip up to half a frame. While only the heart beats, one a frame late is
      // not seen, so there it is drawn every other frame.
      const late = this.motionScale < 1 && this.onlyBeating && this.shadowAge === 0;
      this.shadowAge = late ? 1 : 0;
      this.renderer!.shadowMap.needsUpdate = !late && (key !== this.shadowDrawn || !!this.beat?.playing);
      if (!late) this.shadowDrawn = key;
    }
    this.renderer!.render(this.scene, this.camera);
    this.renderOutline();
  }

  /** Everything the shadow map depends on: the light (it turns with the camera), the cut, and what casts a shadow. */
  private shadowKey(): string {
    const { x, y, z, w } = this.camera.quaternion;
    const { normal, constant } = this.cut?.plane ?? { normal: new Vector3(), constant: 0 };
    const casting = this.pickables.map((mesh) => (mesh.castShadow && mesh.visible && mesh.parent?.visible !== false ? 1 : 0)).join("");
    return [this.beat?.phase, x, y, z, w, normal.x, normal.y, normal.z, constant, casting].join();
  }

  /** Flow particle sizes are in metres: pixels per metre at unit distance for the current drawing buffer. */
  private updateFlowScale() {
    const renderer = this.renderer;
    if (!this.flow || !renderer) return;
    const ratio = renderer.getPixelRatio();
    const height = this.container.clientHeight * ratio;
    this.flow.setViewport(height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)), this.container.clientWidth * ratio, height);
  }

  // ─── Camera ───

  private currentPose(): CameraPose {
    const target = this.controls!.target.clone();
    return { target, spherical: new Spherical().setFromVector3(this.camera.position.clone().sub(target)) };
  }

  private applyPose(pose: CameraPose) {
    const controls = this.controls!;
    controls.target.copy(pose.target);
    this.camera.position.setFromSpherical(pose.spherical).add(pose.target);
    this.camera.lookAt(pose.target);
    controls.update();
  }

  // ─── Selection and labels ───

  /**
   * Changes the selection. The anchor found here is provisional (the camera or the lift may still be moving); the frame
   * that finds the view at rest re-verifies it and marks it settled. Anchors are kept in the structure's own space so
   * the label follows it while it lifts.
   */
  private applySelection(id: string | null, clickedWorld: Vector3 | null) {
    this.selectedId = id;
    const part = id ? this.parts.get(id) : undefined;
    if (part) {
      // The studio hides labels during the lift. A tree selection can wait for the
      // settled pose instead of blocking its first frame on a redundant ID readback.
      if (this.studio && !clickedWorld) this.anchor!.clear();
      else this.anchor!.select(part.target, clickedWorld);
      this.container.dataset.selectedId = part.structure.id;
    } else {
      this.anchor!.clear();
      delete this.container.dataset.selectedId;
    }
    this.requestRender();
  }

  /** Sends the label its anchor. `atRest`: this frame found the view at rest (so the click target is current). */
  private emitAnchor(atRest = false) {
    const { onAnchor } = this.options.callbacks;
    const anchor = this.anchor!;
    const part = this.selectedId ? this.parts.get(this.selectedId) : undefined;
    if (!part || anchor.id !== part.structure.id) {
      onAnchor(null);
      return;
    }
    const centre = this.finder!.project(this.controls!.target);
    const point = anchor.local ? this.finder!.project(part.group.localToWorld(anchor.local.clone())) : centre;
    const label: LabelAnchor = {
      x: point.x,
      y: point.y,
      centreX: centre.x,
      centreY: centre.y,
      state: anchor.state,
      marginPx: anchor.marginPx,
      settled: anchor.settled,
      home: atRest && anchor.home ? { ...anchor.home } : null,
    };
    onAnchor(label);
  }

  // ─── Input ───

  private listen(
    target: EventTarget,
    type: string,
    handler: (event: Event) => void,
    options?: AddEventListenerOptions
  ) {
    target.addEventListener(type, handler, options);
    this.cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  private listenPicking(canvas: HTMLCanvasElement) {
    let down: { x: number; y: number; id: number } | null = null;
    let pointers = 0;
    this.listen(canvas, "pointerdown", (event) => {
      const e = event as PointerEvent;
      pointers += 1;
      down = pointers === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
    });
    const release = (event: Event) => {
      const e = event as PointerEvent;
      pointers = Math.max(0, pointers - 1);
      const start = down;
      down = null;
      if (event.type !== "pointerup" || !start || start.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_SLOP_PX) return;
      this.pick(e.clientX, e.clientY);
    };
    this.listen(canvas, "pointerup", release);
    this.listen(canvas, "pointercancel", release);
    this.listen(canvas, "pointermove", (event) => {
      const e = event as PointerEvent;
      if (e.buttons !== 0 || e.pointerType !== "mouse") return;
      const hit = this.hit(e.clientX, e.clientY);
      canvas.style.cursor = hit ? "pointer" : "grab";
      const rect = canvas.getBoundingClientRect();
      this.options.callbacks.onHover?.(structureOf(hit), e.clientX - rect.left, e.clientY - rect.top);
    });
    for (const type of ["pointerleave", "pointerdown"]) this.listen(canvas, type, () => this.options.callbacks.onHover?.(null, 0, 0));
  }

  /** What a click at this client position hits, using the same rectangle and ray as the label anchors. */
  private hit(clientX: number, clientY: number) {
    const rect = this.renderer!.domElement.getBoundingClientRect();
    return this.finder!.pickAt(clientX - rect.left, clientY - rect.top);
  }

  private pick(clientX: number, clientY: number) {
    if (!this.warmed) return;
    // A deformed surface can be centimetres away from its rest-space ray tree.
    // Read only the clicked pixel from the current pose, with identical depth and clipping.
    const live = this.studio && this.beat && this.beat.phase !== .82;
    const hit = live ? undefined : this.hit(clientX, clientY);
    let id = structureOf(hit);
    if (live) {
      const rect = this.renderer!.domElement.getBoundingClientRect();
      const x = Math.floor(clientX - rect.left), y = Math.floor(clientY - rect.top);
      id = this.coverage({ left: x, top: y, right: x + 1, bottom: y + 1 }).ids[0] ?? null;
    }
    this.container.dataset.hitMesh = hit ? hit.object.name : "";
    // While inspecting only the inspected structure can be hit; a click on empty space or on a ghost keeps the
    // inspection (leaving is always explicit: Escape, Back, or choosing another structure in the list).
    if (this.inspectedId && id !== this.inspectedId) return;
    this.applySelection(id, hit ? hit.point : null);
    this.options.callbacks.onSelect(id);
  }

  private onKey(event: KeyboardEvent) {
    const controls = this.controls;
    if (!controls || event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowLeft":
        controls.rotateLeft(KEY_ROTATE);
        break;
      case "ArrowRight":
        controls.rotateLeft(-KEY_ROTATE);
        break;
      case "ArrowUp":
        controls.rotateUp(KEY_ROTATE);
        break;
      case "ArrowDown":
        controls.rotateUp(-KEY_ROTATE);
        break;
      case "+":
      case "=":
        this.zoom(1);
        break;
      case "-":
      case "_":
        this.zoom(-1);
        break;
      case "0":
      case "Home":
        this.resetView();
        break;
      case "Enter":
        // Inspect the selected structure; React decides whether it can be inspected.
        if (!this.selectedId || this.inspectedId) return;
        this.options.callbacks.onInspect?.(this.selectedId);
        break;
      case "Escape":
        // While inspecting, Escape steps back to the whole heart; the page handles that (React owns the state), so
        // let the event through.
        if (this.inspectedId || !this.selectedId) return;
        this.applySelection(null, null);
        this.options.callbacks.onSelect(null);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    controls.update();
    // The frame loop runs until the damped rotation is genuinely finished, then re-checks the label anchor.
    this.requestRender();
  }

  private setState(state: "loading" | "ready" | "error" | "unsupported", detail?: string) {
    if (state === "ready") this.container.dataset.camera = "moving";
    this.container.dataset.state = state;
    this.options.callbacks.onState(state, detail);
  }
}

export const createHeartViewer = (container: HTMLElement, options: ViewerOptions): HeartViewer =>
  new HeartViewerEngine(container, options);
