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
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  BackSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Sphere,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Object3D,
  type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { AnatomyStructure, HeartViewer, LabelAnchor, ViewerOptions } from "../types";
import {
  AnchorFinder,
  SelectionAnchor,
  structureOf,
  type AnchorTarget,
  type CoverageMap,
  type ScreenRect,
} from "./anchors";
import { CameraRestTracker } from "./cameraRest";
import { structureColour } from "./palette";
import { decodePickId, encodePickId } from "./pickId";
import { LOOK, darkensInnerWalls, keyLightDirection, materialSettings } from "./look";
import { SelectionOutline } from "./outline";
import { SELECTION, dimmedLinear, outlineRadiusPx, outlineRect, outlineWidthPx } from "./selection";

const FOV = 30;
const CLICK_SLOP_PX = 5;
const SETTLE_MS = 280;
const RESET_MS = 600;
const KEY_ROTATE = Math.PI / 18;
const ZOOM_STEP = 0.8;
const MAX_PIXELS = 2_600_000;
const DAMPING = 0.12;
const HOME_DIRECTION = new Vector3(0.12, 0.1, 1).normalize();
const KEY_DIRECTION = new Vector3(...keyLightDirection());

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
}

interface CameraPose {
  target: Vector3;
  spherical: Spherical;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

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
  /** Off-screen target for the ID render; one pixel per CSS pixel. */
  private idTarget?: WebGLRenderTarget;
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
  private reset?: { from: CameraPose; to: CameraPose; start: number };
  private selectedId: string | null = null;
  /** A selection requested before the model finished loading. */
  private pendingId: string | null = null;
  /** A pointer or wheel gesture is in progress on the controls. */
  private interacting = false;
  /** Incremented every time the view comes to rest; exposed as data-rest-seq for tests and tooling. */
  private restSeq = 0;
  private reducedMotion: boolean;
  private frame = 0;
  private lastTime = 0;
  private resizeFrame = 0;
  private disposed = false;

  constructor(container: HTMLElement, options: ViewerOptions) {
    this.container = container;
    this.options = options;
    this.reducedMotion = options.reducedMotion;
    this.setState("loading");
    if (!supportsWebGL2()) {
      this.setState("unsupported");
      return;
    }
    try {
      this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      this.setState("unsupported");
      return;
    }
    this.setUpScene();
    void this.load();
  }

  // ─── Public API ───

  select(id: string | null): void {
    if (this.parts.size === 0) {
      this.pendingId = id;
      return;
    }
    if (id === this.selectedId) return;
    this.applySelection(id && this.parts.has(id) ? id : null, null);
  }

  resetView(): void {
    const home = this.homePose();
    if (!this.controls || !home) return;
    // Apply any damped motion still pending now, so it cannot nudge the camera after it reaches home.
    this.cameraRest?.flush();
    if (this.reducedMotion) {
      this.applyPose(home);
    } else {
      this.reset = { from: this.currentPose(), to: home, start: performance.now() };
    }
    this.requestRender();
  }

  zoom(direction: 1 | -1): void {
    if (!this.controls) return;
    if (direction > 0) this.controls.dollyIn(ZOOM_STEP);
    else this.controls.dollyOut(ZOOM_STEP);
    this.controls.update();
    this.requestRender();
  }

  setReducedMotion(reduce: boolean): void {
    this.reducedMotion = reduce;
    if (this.controls) this.controls.enableDamping = !reduce;
    this.requestRender();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.resizeFrame);
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.controls?.dispose();
    this.scene.traverse((object: Object3D) => {
      if (object instanceof Mesh) object.geometry.dispose();
    });
    for (const part of this.parts.values()) {
      part.material.dispose();
      part.idMaterial.dispose();
    }
    this.idTarget?.dispose();
    this.outline?.dispose(); // its render targets, shaders and quad
    this.keyLight?.dispose(); // frees its shadow map
    this.environment?.dispose();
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
  }

  // ─── Set-up ───

  private setUpScene() {
    const renderer = this.renderer!;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = LOOK.exposure;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const canvas = renderer.domElement;
    canvas.className = "hx-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "3D model of the heart. Drag to rotate, scroll or pinch to zoom. With the keyboard: arrow keys rotate, " +
        "plus and minus zoom, 0 resets the view and Escape clears the selection."
    );
    this.container.prepend(canvas);

    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = LOOK.environmentIntensity;

    // The key and rim lights ride with the camera so every side of the heart is lit the same way. The key light is the
    // only one that casts shadows; it lives in the scene and is re-aimed every frame (aimKeyLight) so its shadow frustum
    // can be fitted to the heart rather than to the camera.
    const key = new DirectionalLight(LOOK.key.colour, LOOK.key.intensity);
    key.castShadow = true;
    key.shadow.mapSize.set(LOOK.shadow.mapSize, LOOK.shadow.mapSize);
    key.shadow.radius = LOOK.shadow.radius;
    key.shadow.bias = LOOK.shadow.bias;
    key.shadow.intensity = LOOK.shadow.intensity;
    key.shadow.autoUpdate = true;
    this.keyLight = key;
    const rim = new DirectionalLight(LOOK.rim.colour, LOOK.rim.intensity);
    rim.position.set(...LOOK.rim.position);
    const fill = new HemisphereLight(LOOK.fill.sky, LOOK.fill.ground, LOOK.fill.intensity);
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
      this.reset = undefined;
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
      () => this.pickables,
      () => this.viewportSize(),
      (area) => this.coverage(area)
    );
    this.anchor = new SelectionAnchor(this.finder);

    this.listen(canvas, "wheel", (event) => event.preventDefault(), { passive: false });
    this.listenPicking(canvas);
    this.listen(canvas, "keydown", (event) => this.onKey(event as KeyboardEvent));
    this.listen(canvas, "webglcontextlost", (event) => {
      event.preventDefault();
      this.setState("error", "The 3D view lost its graphics context.");
    });

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = requestAnimationFrame(() => this.resize());
    });
    observer.observe(this.container);
    this.cleanups.push(() => observer.disconnect());
    this.resize();
  }

  private async load() {
    const { modelUrl, callbacks } = this.options;
    try {
      const response = await fetch(modelUrl, { signal: this.abort.signal });
      if (!response.ok) throw new Error(`The model could not be downloaded (HTTP ${response.status}).`);
      const buffer = await this.readWithProgress(response);
      const gltf = await new GLTFLoader().parseAsync(buffer, "");
      if (this.disposed) return;
      this.buildParts(gltf.scene);
      callbacks.onProgress(1);
      this.setState("ready");
      if (this.pendingId) this.select(this.pendingId);
      this.requestRender();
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
      const base = new Color(structureColour(structure));
      // Color components are linear-light, which is what dimmedLinear works in.
      const muted = new Color().setRGB(...dimmedLinear([base.r, base.g, base.b]), LinearSRGBColorSpace);
      const material = new MeshPhysicalMaterial({
        color: base.clone(),
        ...materialSettings(structure.category),
        metalness: 0,
        side: DoubleSide,
        // Only back faces go into the shadow map, which keeps lit outer surfaces free of shadow acne.
        shadowSide: BackSide,
      });
      if (darkensInnerWalls(structure)) material.onBeforeCompile = darkenInnerWalls;
      const group = new Group();
      group.name = structure.id;
      const samples: Vector3[] = [];
      for (const mesh of meshes as Mesh[]) {
        mesh.removeFromParent();
        mesh.material = material;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.structureId = structure.id;
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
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
      model.add(group);
      // The group sits at the origin while not selected; stepParts() lifts it along `outward` while selected.
      const target: AnchorTarget = { id: structure.id, group, samples, home: new Vector3() };
      // Index k gets one exact 8-bit colour (pickId.ts); red alone held only 31 structures.
      this.idOrder.push(structure.id);
      const idMaterial = new MeshBasicMaterial({ side: DoubleSide, toneMapped: false });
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
      });
    }
    this.scene.add(model);

    const box = new Box3().setFromObject(model);
    const bounds = box.getBoundingSphere(new Sphere());
    this.bounds = bounds;
    // Selected structures lift by up to liftMm; leave room for that in the shadow frustum.
    const maxLift = Math.max(0, ...this.options.structures.map((s) => s.liftMm)) / 1000;
    this.shadowBox = box.clone().expandByScalar(maxLift);
    this.keyLight!.shadow.normalBias = bounds.radius * LOOK.shadow.normalBiasPerRadius;
    this.camera.near = bounds.radius * 0.02;
    this.camera.far = bounds.radius * 20;
    this.camera.updateProjectionMatrix();
    const controls = this.controls!;
    controls.minDistance = bounds.radius * 0.9;
    controls.maxDistance = bounds.radius * 12;
    this.applyPose(this.homePose()!);
  }

  /** The starting view: anterior, slightly from the left and above, sized to the viewport's narrower side. */
  private homePose(): CameraPose | undefined {
    if (!this.bounds) return undefined;
    const halfV = ((FOV / 2) * Math.PI) / 180;
    const halfH = Math.atan(Math.tan(halfV) * Math.max(this.camera.aspect, 0.1));
    // The bounding sphere is loose around this elongated shape, so the model fits comfortably inside it.
    const distance = (this.bounds.radius / Math.sin(Math.min(halfV, halfH))) * 0.86;
    return {
      target: this.bounds.center.clone(),
      spherical: new Spherical().setFromVector3(HOME_DIRECTION.clone().multiplyScalar(distance)),
    };
  }

  // ─── Rendering ───

  private requestRender() {
    if (this.disposed || !this.renderer || this.frame) return;
    this.frame = requestAnimationFrame((time) => this.renderFrame(time));
  }

  /**
   * One frame: advance the reset animation, the selection animations and the damped camera by the time that actually
   * passed, render, then either keep going or, when nothing moves any more, settle the label anchor and stop.
   */
  private renderFrame(time: number) {
    this.frame = 0;
    const dt = this.lastTime ? Math.min(time - this.lastTime, 100) : 1000 / 60;
    this.lastTime = time;
    const resetting = this.stepReset(time);
    const partsMoving = this.stepParts(dt);
    const camera = this.cameraRest!.step(dt, this.interacting, this.pixelsPerRadian());
    this.aimKeyLight();
    this.renderer!.render(this.scene, this.camera);
    this.renderOutline();
    this.container.dataset.camera = !resetting && camera === "rest" ? "rest" : "moving";
    if (resetting || partsMoving || camera === "moving") {
      this.emitAnchor();
      this.requestRender();
      return;
    }
    // Nothing is animating. While a drag is held still, wait for the next pointer event instead of spinning.
    this.lastTime = 0;
    if (camera === "rest") {
      const part = this.selectedId ? this.parts.get(this.selectedId) : undefined;
      if (part) this.anchor!.settle(part.target);
    }
    this.emitAnchor(camera === "rest");
    if (camera === "rest") {
      this.restSeq += 1;
      this.container.dataset.restSeq = String(this.restSeq);
    }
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
    const radius = outlineRadiusPx(ratio);
    const { x: width, y: height } = renderer.getDrawingBufferSize(this.bufferSize);
    const bounds = this.projectedBounds(part.group);
    if (bounds === undefined) return;
    const rect = outlineRect(bounds, width, height, radius + 1);
    if (!rect) return;
    this.outline ??= new SelectionOutline();
    const opacity = SELECTION.outline.opacity * part.selected;
    const tolerance = SELECTION.outline.depthToleranceMm / 1000; // the model is in metres
    this.outline.render(renderer, this.camera, part.group, part.idMaterial, rect, outlineWidthPx(ratio), radius, opacity, tolerance);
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
  private coverage(area: ScreenRect): CoverageMap {
    const renderer = this.renderer!;
    const { width, height } = this.viewportSize();
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (!this.idTarget || this.idTarget.width !== w || this.idTarget.height !== h) {
      this.idTarget?.dispose();
      this.idTarget = new WebGLRenderTarget(w, h);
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
    const previousTarget = renderer.getRenderTarget();
    const previousClear = renderer.getClearColor(new Color());
    const previousAlpha = renderer.getClearAlpha();
    // Flat ID colours ignore lighting, so this pass must not pay for (or disturb) the key light's shadow map.
    const shadowAutoUpdate = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    try {
      renderer.setRenderTarget(this.idTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      const pixels = new Uint8Array(bw * bh * 4);
      // Render targets are stored bottom row first.
      renderer.readRenderTargetPixels(this.idTarget, x0, h - y1, bw, bh, pixels);
      for (let row = 0; row < bh; row++) {
        for (let col = 0; col < bw; col++) {
          const at = ((bh - 1 - row) * bw + col) * 4;
          const k = decodePickId(pixels[at], pixels[at + 1]);
          if (k > 0) ids[row * bw + col] = this.idOrder[k - 1] ?? null;
        }
      }
    } finally {
      for (const part of parts) for (const mesh of part.group.children as Mesh[]) mesh.material = part.material;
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

  private stepReset(time: number): boolean {
    if (!this.reset) return false;
    const t = Math.min((time - this.reset.start) / RESET_MS, 1);
    const k = easeInOut(t);
    const { from } = this.reset;
    const to = this.reset.to.spherical;
    let dTheta = to.theta - from.spherical.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    this.applyPose({
      target: from.target.clone().lerp(this.reset.to.target, k),
      spherical: new Spherical(
        from.spherical.radius + (to.radius - from.spherical.radius) * k,
        from.spherical.phi + (to.phi - from.spherical.phi) * k,
        from.spherical.theta + dTheta * k
      ),
    });
    if (t >= 1) this.reset = undefined;
    return t < 1;
  }

  private stepParts(dt: number): boolean {
    const blend = this.reducedMotion ? 1 : 1 - Math.exp(-dt / (SETTLE_MS / 4));
    let moving = false;
    for (const part of this.parts.values()) {
      const wantSelected = part.structure.id === this.selectedId ? 1 : 0;
      const wantDimmed = this.selectedId && !wantSelected ? 1 : 0;
      part.selected += (wantSelected - part.selected) * blend;
      part.dimmed += (wantDimmed - part.dimmed) * blend;
      if (Math.abs(wantSelected - part.selected) < 0.002) part.selected = wantSelected;
      else moving = true;
      if (Math.abs(wantDimmed - part.dimmed) < 0.002) part.dimmed = wantDimmed;
      else moving = true;
      // The selected structure keeps its own colour (no added glow); the others move toward their dimmed colour.
      part.material.color.copy(part.base).lerp(part.muted, part.dimmed);
      part.group.position.copy(part.outward).multiplyScalar((part.structure.liftMm / 1000) * part.selected);
    }
    return moving;
  }

  private resize() {
    const renderer = this.renderer;
    if (!renderer) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (width * height)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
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
      this.anchor!.select(part.target, clickedWorld);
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
    let hoverAt = 0;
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
      if (e.buttons !== 0 || e.pointerType !== "mouse" || e.timeStamp - hoverAt < 50) return;
      hoverAt = e.timeStamp;
      canvas.style.cursor = this.hit(e.clientX, e.clientY) ? "pointer" : "grab";
    });
  }

  /** What a click at this client position hits, using the same rectangle and ray as the label anchors. */
  private hit(clientX: number, clientY: number) {
    const rect = this.renderer!.domElement.getBoundingClientRect();
    return this.finder!.pickAt(clientX - rect.left, clientY - rect.top);
  }

  private pick(clientX: number, clientY: number) {
    if (this.parts.size === 0) return;
    const hit = this.hit(clientX, clientY);
    const id = structureOf(hit);
    this.container.dataset.hitMesh = hit ? hit.object.name : "";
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
      case "Escape":
        if (!this.selectedId) return;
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
