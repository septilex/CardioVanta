/**
 * The left ventricle's cross-section (Phase B5): one clipping plane across the long axis, with the cut face capped.
 *
 * How the cap is drawn (stencil capping): the ventricle's mesh is one closed, consistently wound surface (checked by
 * scripts/explorer/lv_section_axis.py and __tests__/heartLvSection.test.ts). Along any view ray, the part of it that
 * survives the clipping plane has one more back face than front face exactly where the ray crosses the plane inside the
 * wall's material. So, for every pixel:
 *   1. the clipped mesh's back faces add 1 to the stencil buffer and its front faces subtract 1 (no colour, no depth);
 *   2. a flat plane is drawn only where the count is not 0: that is the cut face, in one neutral colour.
 * Where the plane passes through the cavity or outside the heart the count is 0 and nothing is drawn, so the cavity
 * stays open. Nothing is added to the mesh: the cap is the plane itself, made visible only inside the donor surface.
 *
 * Scope: only the left ventricle is clipped and capped. Its own materials (shaded and ID) carry the plane all the time,
 * parked where it cuts nothing while no section is shown, so turning the section on never recompiles a shader. Other
 * structures are never clipped; while the section is shown they are kept from drawing over the cut face (they only
 * appear as faded context while the ventricle is inspected).
 *
 * The cut face does not distinguish tissue layers: the model has one surface for the whole wall, so the face is one
 * colour and says nothing about myocardium, endocardium or epicardium.
 *
 * The realism heart (variant "realism") is cut whole, with a cut face per tissue (capGroups). Its surfaces are split
 * into structures but each tissue's set is closed (the walls are one extracted surface; the fat, every vessel, every
 * valve leaflet and every chorda are closed surfaces of their own; tools/heart-realism/review/closure.mjs checks this),
 * so the count works per set. The sets are capped one after another: count a set, draw its face in its own colour
 * where the count is not 0, and clear the count as the face is drawn, so the next set starts from 0. Later sets are
 * drawn over earlier ones where they overlap (vessels and fat over the wall they sit in).
 */
import {
  AlwaysStencilFunc,
  BackSide,
  Color,
  DecrementWrapStencilOp,
  DoubleSide,
  EqualStencilFunc,
  FrontSide,
  Group,
  IncrementWrapStencilOp,
  KeepStencilOp,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NotEqualStencilFunc,
  Plane,
  PlaneGeometry,
  Quaternion,
  Vector3,
	Vector4,
  ZeroStencilOp,
  type BufferGeometry,
  type Intersection,
  type Material,
  type Ray,
  MeshStandardMaterial,
  type Texture,
} from "three";
import { cutFacePatch, type CutKind, type WallLayers } from "./realism/studio";

/** The cut face's colour: a neutral warm stone, distinct from every structure colour and from the selection outline. */
export const CUT_FACE_COLOUR = "#c8bdb2";
/** The realism heart's cut face: cut myocardium, a little paler and flatter than the wet outer surface. */
export const REALISM_CUT_FACE_COLOUR = "#7c3731";

/** How far the studio cut face leads in depth (units of the depth buffer; about 1 mm at viewing distance). */
const STUDIO_FACE_LEAD = 2000;

/** WEBGL_clip_cull_distance: CLIP_DISTANCE0_WEBGL. */
const CLIP_DISTANCE0 = 0x3000;

/**
 * Lets the GPU clip a surface's triangles at its material's plane, instead of discarding the pixels beyond it. Edge pixels
 * of a discarded surface leave a stepped outline along the cut, and specks where a removed surface is seen edge on.
 * Add the patch to the material and call clipExactly for its meshes.
 */
const allowClipDistance = (material: Material) => Object.assign(material, { extensions: { clipCullDistance: true } });

/** See allowClipDistance; needs WEBGL_clip_cull_distance. */
export function exactClipPatch(plane: { value: Vector4 }): ShaderPatch {
	return (shader) => {
		shader.uniforms.sectionPlane = plane;
		shader.vertexShader = shader.vertexShader
			.replace("#include <common>", "#include <common>\nuniform vec4 sectionPlane;")
			.replace("#include <project_vertex>", "#include <project_vertex>\n\tgl_ClipDistance[ 0 ] = dot( sectionPlane, vec4( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz, 1.0 ) );");
		shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_fragment>", "");
	};
}

export function clipExactly(mesh: Mesh, shaded: Material, value: Vector4): void {
	allowClipDistance(shaded);
	mesh.onBeforeRender = (renderer, _scene, _camera, _geometry, material) => {
		const plane = material === shaded ? material.clippingPlanes?.[0] : undefined;
		if (!plane || plane.constant === PARKED) return;
		value.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
		renderer.getContext().enable(CLIP_DISTANCE0);
	};
	mesh.onAfterRender = (renderer) => renderer.getContext().disable(CLIP_DISTANCE0);
}

/** Plane constant that keeps everything (the plane sits far beyond the model). */
const PARKED = 1e6;

/**
 * Draw order: the ventricle first (0), then the stencil count (1), then the cut face (2). Ghosts are transparent. With
 * several cap groups, group k counts at 1 + 2k and caps at 2 + 2k.
 */
export const SECTION_RENDER_ORDER = { count: 1, cap: 2 } as const;

/** One closed set of surfaces capped in its own colour (the realism heart's tissues). */
export interface CapGroup {
  name: string;
  meshes: Mesh[];
  colour: string;
  /** Optional cut texture: a tileable normal map, the size (model units) one tile covers, and its strength. */
  detail?: { map: Texture; tile: number; strength?: number };
  /** Studio look (realism/studio.ts): the cut tissue's own structure, shaded a little moist. */
  studio?: CutKind;
  layers?: WallLayers;
}

/** Time constant (ms) of the plane's movement; it settles in about four times this. */
export const SECTION_TAU_MS = 90;
/** Below this distance (mm) from its target the plane snaps there and counts as at rest. */
const SECTION_SNAP_MM = 0.02;

/**
 * One frame of the plane's movement toward `target` (both in mm from the apex): an exponential ease that can be
 * redirected at any time (so a section that is being removed can be brought straight back), or an immediate jump with
 * reduced motion.
 */
export function stepSectionPlane(
  now: number,
  target: number,
  dtMs: number,
  reducedMotion: boolean,
  tauMs = SECTION_TAU_MS
): { mm: number; moving: boolean } {
  const k = reducedMotion ? 1 : 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
  const next = now + (target - now) * k;
  return Math.abs(target - next) < SECTION_SNAP_MM ? { mm: target, moving: false } : { mm: next, moving: true };
}

/** Configures a material to draw only where the stencil holds 0, without changing it (ghosts while sectioning). */
export function maskByCutFace(material: Material, on: boolean): void {
  material.stencilWrite = on; // in three.js this switches the stencil test on for the material
  material.stencilFunc = EqualStencilFunc;
  material.stencilRef = 0;
  material.stencilFuncMask = 0xff;
  material.stencilWriteMask = 0x00;
  material.stencilFail = KeepStencilOp;
  material.stencilZFail = KeepStencilOp;
  material.stencilZPass = KeepStencilOp;
}

import { beatPatch, type BeatUniforms } from "./realism/beat";
import type { ShaderPatch } from "./realism/tissue";

export interface SectionTargets {
  beat?: BeatUniforms;
  /** The closed meshes counted for the cap (sharing their geometry with the stencil passes; nothing is copied). */
  meshes: Mesh[];
  /** Shaded materials and flat ID materials (label anchors, outline) that get the clipping plane. */
  materials: Material[];
  idMaterials: Material[];
  /** Materials of vessels on the heart's surface: cut a little further back, so no stumps of them line the cut edge. */
	recessedMaterials?: Material[];
	recessedIdMaterials?: Material[];
	/** The GPU clips triangles itself (WEBGL_clip_cull_distance): the count is then exact at every sample. */
	exactClip?: boolean;
  /** The ID colour (linear RGB) the cut face uses in the ID render, so a label can point at the cut face. */
  idColour: Color;
  /** Centre and radius of what is cut (model space), used to size the cap so it always covers the cut. */
  centre: Vector3;
  radius: number;
  /** The cut face's colour (CUT_FACE_COLOUR unless given). */
  capColour?: string;
  /** Optional surface detail for the cut face: a tileable normal map, and the size (model units) one tile covers. */
  capDetail?: { map: Texture; tile: number };
  /**
   * Several closed sets capped one after another, each in its own colour (in drawing order, later over earlier). When
   * given, `meshes`, `capColour` and `capDetail` are not used.
   */
  capGroups?: CapGroup[];
  /** Structures (userData.structureId) whose surface is closed only with its neighbours; when not given, all of them. */
  openPieces?: ReadonlySet<string>;
}

export class SectionCut {
  /** World-space clipping plane; the kept side is where distanceToPoint >= 0 (the apical part). */
  readonly plane = new Plane(new Vector3(1, 0, 0), PARKED);
  /** The same plane moved back by the recess (recessedMaterials). */
	readonly recessed = new Plane(new Vector3(1, 0, 0), PARKED);
	private readonly exactPlane = { value: new Vector4(1, 0, 0, PARKED) };
	private wipeMaterial?: MeshBasicMaterial;
  /** The stencil passes and the cap; kept apart from the structure groups so the ID and outline passes see neither. */
  readonly group = new Group();
  private readonly caps: { mesh: Mesh<PlaneGeometry, Material>; material: MeshLambertMaterial | MeshStandardMaterial }[] = [];
  private readonly capIdMaterial: MeshBasicMaterial;
  private readonly countMaterials: MeshBasicMaterial[];
  /** Each stencil pass with the mesh it counts, so a hidden structure (a layer switched off) leaves no cut face. */
  private readonly passes: { pass: Mesh; source: Mesh; group: number }[] = [];
  private readonly targets: SectionTargets;
  private readonly capOrientation = new Quaternion();
  private active = false;
  private readonly half = new Vector3();
  private readonly middle = new Vector3();

  constructor(targets: SectionTargets) {
    this.targets = targets;
    this.group.name = "lv-section";
    this.group.visible = false;
    const planes = [this.plane];
    for (const material of targets.materials) {
      material.clippingPlanes = planes;
      // Shadows follow the cut: the removed part casts none.
      material.clipShadows = true;
    }
    for (const material of targets.idMaterials) material.clippingPlanes = planes;
		for (const material of targets.recessedMaterials ?? []) {
			material.clippingPlanes = [this.recessed];
			material.clipShadows = true;
		}
		for (const material of targets.recessedIdMaterials ?? []) material.clippingPlanes = [this.recessed];
		const exactClip = !!targets.beat && !!targets.exactClip;

    const counter = (side: typeof FrontSide | typeof BackSide, op: typeof IncrementWrapStencilOp | typeof DecrementWrapStencilOp) =>
      new MeshBasicMaterial({
        side,
        colorWrite: false,
        depthWrite: false,
        depthTest: false,
        clippingPlanes: exactClip ? null : planes,
        stencilWrite: true,
        stencilFunc: AlwaysStencilFunc,
        stencilFail: op,
        stencilZFail: op,
        stencilZPass: op,
      });
    const counters = () => [counter(BackSide, IncrementWrapStencilOp), counter(FrontSide, DecrementWrapStencilOp)];
    const exact = counters();
    // Closed muscle pieces (the atria against the ventricles) are counted a hair larger, so where two of them only touch
    // the cut face shows no row of pinholes. Pieces that share a border must keep it exactly.
    const snug = targets.beat ? counters() : exact;
    this.countMaterials = targets.beat ? [...exact, ...snug] : exact;
    const several = !!targets.capGroups?.length;
    if (targets.beat) {
      const patch = beatPatch(targets.beat);
      for (const material of this.countMaterials) {
        const larger = snug.includes(material);
        material.onBeforeCompile = (shader) => {
          patch(shader);
          if (larger) shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n\ttransformed += normal * 0.00018;");
					if (exactClip) {
						// Clipped per pixel, a surface ends at a different place for each of its faces, and the count leaves specks
						// and a stepped outline. Clipped as triangles, every sample agrees.
						exactClipPatch(this.exactPlane)(shader);
					}
        };
				if (exactClip) allowClipDistance(material);
        material.customProgramCacheKey = () => `section:beat${larger ? ":snug" : ""}${exactClip ? ":exact" : ""}`;
      }
    }
    const groups: CapGroup[] = several
      ? targets.capGroups!
      : [{ name: "", meshes: targets.meshes, colour: targets.capColour ?? CUT_FACE_COLOUR, detail: targets.capDetail }];
    groups.forEach((group, k) => {
      for (const mesh of group.meshes) {
        const closed = group.studio === "muscle" && !!targets.openPieces && !targets.openPieces.has(mesh.userData.structureId as string);
        for (const material of closed ? snug : exact) {
          const pass = new Mesh(mesh.geometry as BufferGeometry, material);
          pass.morphTargetInfluences = mesh.morphTargetInfluences;
          pass.name = `${mesh.name}:section-count`;
          pass.renderOrder = SECTION_RENDER_ORDER.count + 2 * k;
          pass.matrixAutoUpdate = false;
          pass.matrix.copy(mesh.matrix);
          pass.frustumCulled = false;
          pass.raycast = () => {}; // never picked
					if (exactClip) {
						pass.onBeforeRender = (renderer) => renderer.getContext().enable(CLIP_DISTANCE0);
						pass.onAfterRender = (renderer) => renderer.getContext().disable(CLIP_DISTANCE0);
					}
          this.group.add(pass);
          this.passes.push({ pass, source: mesh, group: k });
        }
      }
    });

    // The cut face: drawn where the count is not 0. Where the ventricle's own surface is in front of it (the depth test
    // fails) the count is cleared, so afterwards a non-zero stencil marks exactly the visible cut face, which the
    // ghosts are then kept off (maskByCutFace).
    // With several groups each face also clears the count where it is drawn, so the next group starts from 0.
    const capStencil = {
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: NotEqualStencilFunc,
      stencilFail: KeepStencilOp,
      stencilZFail: ZeroStencilOp,
      stencilZPass: several ? ZeroStencilOp : KeepStencilOp,
    } as const;
    this.capIdMaterial = new MeshBasicMaterial({
      side: DoubleSide,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      ...capStencil,
    });
    this.capIdMaterial.color.setRGB(targets.idColour.r, targets.idColour.g, targets.idColour.b, LinearSRGBColorSpace);
    const size = targets.radius * 3;
    const geometry = new PlaneGeometry(size, size);
    groups.forEach((group, k) => {
      const settings = {
        color: group.colour,
        side: DoubleSide,
        // Wins exact depth ties with the wall where they meet, so the edge of the cut cannot flicker.
        // The studio face also covers the edge pixels of surfaces that end on it, which left dotted lines.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: group.studio ? -STUDIO_FACE_LEAD : -1,
        ...capStencil,
      } as const;
      const material = group.studio ? new MeshStandardMaterial({ ...settings, roughness: 0.58, metalness: 0 }) : new MeshLambertMaterial(settings);
      if (group.studio) {
        const patch = cutFacePatch(group.studio, group.layers, targets.beat);
        material.onBeforeCompile = (shader) => patch(shader);
        material.customProgramCacheKey = () => `cut:${group.studio}`;
				if (group.studio === "fat" && group.layers) {
					// The fat left out of the face keeps its count; clear it before the next group is counted.
					this.wipeMaterial = new MeshBasicMaterial({
						side: DoubleSide,
						colorWrite: false,
						depthWrite: false,
						depthTest: false,
						stencilWrite: true,
						stencilFunc: AlwaysStencilFunc,
						stencilFail: ZeroStencilOp,
						stencilZFail: ZeroStencilOp,
						stencilZPass: ZeroStencilOp,
					});
				}
      }
      if (group.detail) {
        const map = group.detail.map.clone();
        map.repeat.set(size / group.detail.tile, size / group.detail.tile);
        material.normalMap = map;
        material.normalScale.set(group.detail.strength ?? 0.14, group.detail.strength ?? 0.14);
      }
      const cap = new Mesh(geometry, material as Material);
      cap.name = group.name ? `lv-section:cut-face:${group.name}` : "lv-section:cut-face";
      cap.renderOrder = SECTION_RENDER_ORDER.cap + 2 * k;
      cap.castShadow = false;
      cap.receiveShadow = false;
      cap.frustumCulled = false;
      cap.raycast = () => {}; // picking uses sectionHit() instead
      this.group.add(cap);
      this.caps.push({ mesh: cap, material });
			if (this.wipeMaterial && group.studio === "fat") {
				const wipe = new Mesh(geometry, this.wipeMaterial);
				wipe.name = "lv-section:wipe";
				wipe.renderOrder = cap.renderOrder + 0.5;
				wipe.frustumCulled = false;
				wipe.raycast = () => {};
				cap.add(wipe); // shown, placed and hidden with its face
			}
    });
  }

  /**
   * Which stencil passes and cut faces are drawn: those of shown structures (a hidden layer is not capped) that the
   * plane really crosses. A closed surface that lies wholly on one side counts to zero everywhere, so drawing it costs
   * time and adds nothing, except stray pixels where its edges do not cancel exactly: specks floating on the plane. An
   * open piece on the kept side still has to be counted as long as the plane touches the surface it is a piece of.
   */
  syncVisibility(): void {
    const { openPieces } = this.targets;
    const isOpen = (mesh: Mesh) => !openPieces || openPieces.has(mesh.userData.structureId as string);
    const sides = new Map<Mesh, -1 | 0 | 1>();
    const openCut = new Set<number>();
    for (const { source, group } of this.passes) {
      if (sides.has(source)) continue;
      const side = this.sideOf(source);
      sides.set(source, side);
      if (side <= 0 && isOpen(source)) openCut.add(group);
    }
    const drawn = new Set<number>();
    for (const { pass, source, group } of this.passes) {
      const side = sides.get(source)!;
      pass.visible = source.parent?.visible !== false && (side === 0 || (side > 0 && isOpen(source) && openCut.has(group)));
      if (pass.visible) drawn.add(group);
    }
    this.caps.forEach(({ mesh }, k) => (mesh.visible = drawn.has(k)));
  }

  private get beating(): boolean {
    const beat = this.targets.beat;
    return !!beat && beat.beatVentricular.value + beat.beatAtrial.value + beat.beatPulse.value > 0;
  }

  private wasBeating = false;
  /** Called every frame: which surfaces the plane can cross changes when the heart starts or stops moving. */
  followBeat(): void {
    if (this.beating === this.wasBeating) return;
    this.wasBeating = this.beating;
    this.syncVisibility();
  }

  /** Where a mesh lies: 1 wholly on the kept side, -1 wholly on the removed side (nothing of it is drawn), 0 crossed. */
  sideOf(mesh: Mesh): -1 | 0 | 1 {
    const box = mesh.geometry.boundingBox;
    if (!this.active || !box) return 0;
    const { normal } = this.plane;
    const half = box.getSize(this.half).multiplyScalar(0.5);
    const centre = box.getCenter(this.middle);
    if (mesh.parent) centre.add(mesh.parent.position); // a structure's group only ever translates
    // At rest only what the plane really crosses is counted; a beating heart or a moving leaflet may reach a little further.
    const reach = (this.beating || mesh.morphTargetInfluences?.length ? 0.014 : 0) + Math.abs(normal.x) * half.x + Math.abs(normal.y) * half.y + Math.abs(normal.z) * half.z;
    const distance = this.plane.distanceToPoint(centre);
    return distance > reach ? 1 : distance < -reach ? -1 : 0;
  }

  /** The ID colour the cut faces use in the ID render (linear RGB), e.g. none for a whole-heart cut. */
  setIdColour(colour: Color): void {
    this.capIdMaterial.color.copy(colour);
  }

  get isActive(): boolean {
    return this.active;
  }

  /**
   * Puts the plane through `point` (world space) with `normal` pointing to the kept side, or parks it (null): nothing
   * clipped and no passes drawn.
   */
  set(normal: Vector3 | null, point?: Vector3): void {
    if (!normal || !point) {
      this.active = false;
      this.plane.set(new Vector3(1, 0, 0), PARKED);
			this.recessed.copy(this.plane);
      this.group.visible = false;
      return;
    }
    this.active = true;
    this.plane.setFromNormalAndCoplanarPoint(normal, point);
		this.recessed.copy(this.plane).constant -= this.recess;
		this.exactPlane.value.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    this.group.visible = true;
    // The cap faces the removed side (toward a viewer looking at the cut), centred on the ventricle's projection.
    const centre = this.plane.projectPoint(this.targets.centre, new Vector3());
    this.capOrientation.setFromUnitVectors(new Vector3(0, 0, 1), normal.clone().negate());
    for (const { mesh } of this.caps) {
      mesh.position.copy(centre);
      mesh.quaternion.copy(this.capOrientation);
      mesh.updateMatrix();
    }
    this.syncVisibility();
  }

  private recess = 0;
	/** How far (m) behind the cut the surface vessels begin. */
	setRecess(distance: number): void {
		if (distance === this.recess) return;
		this.recess = distance;
		if (this.active) this.recessed.copy(this.plane).constant -= distance;
	}

  /** Moves the stencil passes with the ventricle's group (it lifts a little while selected outside Inspect). */
  follow(groupPosition: Vector3): void {
    this.group.position.copy(groupPosition);
  }

  /** The ID render uses the flat ID colour for the cut face. */
  useIdMaterial(on: boolean): void {
    for (const cap of this.caps) cap.mesh.material = on ? this.capIdMaterial : cap.material;
  }

  /** The materials to compile ahead of the first section (they are never disposed until dispose()). */
  materials(): Material[] {
    return [...this.countMaterials, ...this.caps.map((c) => c.material), this.capIdMaterial, ...(this.wipeMaterial ? [this.wipeMaterial] : [])];
  }

  dispose(): void {
    this.caps[0]?.mesh.geometry.dispose();
    for (const material of this.materials()) material.dispose();
    this.group.removeFromParent();
  }
}

/**
 * What a view ray really shows while the section is on, from three.js's raycast hits (which ignore clipping):
 * - hits on the removed side of the plane are dropped (that geometry is not drawn);
 * - if the first remaining hit is a back face reached after the ray crossed the plane from the removed side, the ray
 *   crossed the plane inside the wall's material, so what is seen there is the cut face: the hit is moved to the plane,
 *   with the plane's normal facing the viewer. (On a closed, outward-wound surface, the first surface met from inside
 *   the material is always a back face.)
 * Hits on other objects are returned unchanged.
 */
export function sectionHit(
  hits: readonly Intersection[],
  ray: Ray,
  plane: Plane | null,
  clipped: (hit: Intersection) => boolean
): Intersection | undefined {
  if (!plane) return hits[0];
  const normal = new Vector3();
  for (const hit of hits) {
    if (!clipped(hit)) return hit;
    if (plane.distanceToPoint(hit.point) < -1e-7) continue;
    if (!hit.face) return hit;
    normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    const backFace = normal.dot(ray.direction) > 0;
    const crossing = ray.distanceToPlane(plane);
    if (backFace && plane.distanceToPoint(ray.origin) < 0 && crossing !== null && crossing <= hit.distance) {
      const point = ray.at(crossing, new Vector3());
      const faceNormal = plane.normal.clone().negate();
      const local = faceNormal.clone().transformDirection(hit.object.matrixWorld.clone().invert());
      return { ...hit, distance: crossing, point, face: { ...hit.face, normal: local } };
    }
    return hit;
  }
  return undefined;
}
