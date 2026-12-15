/**
 * The studio look: how the v3 heart is shown on the ivory page (ViewerOptions.stage "light"). Materials, light and
 * cut-face colouring only; no vertex is moved and the model file is not changed. The v1 and v2 hearts do not use it.
 *
 * - Each tissue's baked vertex colour is graded to a target colour, keeping the baked variation and occlusion.
 * - One small tiling 3D noise texture, sampled in the model's rest space, varies colour, roughness and wetness.
 * - Where fat lies thin over the muscle it takes on the muscle's colour, and the muscle beside fat and surface vessels
 *   carries a faint fatty film, so fat does not read as a separate rope. Both use distances measured when the model
 *   loads (measureNearness), stored as one extra number per vertex.
 */
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  Color,
  Data3DTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  type Box3,
  type BufferGeometry,
} from "three";
import type { ShaderPatch, TissueLook } from "./tissue";

export const STUDIO = {
  /** Freshly cut myocardium: darker and redder than the lit outer surface. */
  cutMuscle: "#7d2a28",
  exposure: 1.12,
  environmentIntensity: 0.5,
  key: { colour: 0xffe9d6, intensity: 2.3 },
  rim: { colour: 0xffd9c8, intensity: 1.5 },
  fill: { sky: 0xfff3ea, ground: 0x8a5a50, intensity: 0.45 },
} as const;

interface StudioTissue {
  /** Mean baked colour of this tissue in the v3 model (linear), and the colour it is graded to (sRGB). */
  mean: readonly [number, number, number];
  colour: string;
  /** How strongly the noise darkens and lightens the colour (0–1). */
  mottle: number;
  look: Partial<TissueLook>;
  /** 1: muscle that can carry a fatty film; 2: fat that thins into the muscle. */
  kind?: 1 | 2;
}

const WALL: Partial<TissueLook> = { roughness: 0.6, clearcoat: 0.34, clearcoatRoughness: 0.34, sheen: 0, wrap: 0.3, scatter: [0.92, 0.5, 0.48] };
const VESSEL: Partial<TissueLook> = { roughness: 0.52, clearcoat: 0.36, clearcoatRoughness: 0.3, sheen: 0, wrap: 0.3 };
const LINING: Partial<TissueLook> = { roughness: 0.5, clearcoat: 0.42, clearcoatRoughness: 0.28, sheen: 0, wrap: 0.34, scatter: [0.92, 0.54, 0.52] };

export const STUDIO_TISSUES: Record<string, StudioTissue> = {
  ventricle: { mean: [0.209, 0.04, 0.033], colour: "#862a29", mottle: 0.5, look: WALL, kind: 1 },
  atrium: { mean: [0.201, 0.038, 0.035], colour: "#80272c", mottle: 0.5, look: WALL, kind: 1 },
  papillary: { mean: [0.191, 0.028, 0.022], colour: "#7a2a24", mottle: 0.4, look: LINING },
  endocardium: { mean: [0.254, 0.051, 0.04], colour: "#88372f", mottle: 0.4, look: LINING },
  aorta: { mean: [0.473, 0.18, 0.137], colour: "#8e3230", mottle: 0.32, look: VESSEL },
  pulmonaryArtery: { mean: [0.445, 0.233, 0.241], colour: "#7c4557", mottle: 0.32, look: VESSEL },
  vena: { mean: [0.092, 0.067, 0.14], colour: "#5a3650", mottle: 0.32, look: VESSEL },
  pulmonaryVein: { mean: [0.216, 0.061, 0.082], colour: "#8c3a35", mottle: 0.32, look: VESSEL },
  coronaryArtery: { mean: [0.414, 0.032, 0.021], colour: "#92211e", mottle: 0.25, look: { ...VESSEL, clearcoat: 0.42 } },
  cardiacVein: { mean: [0.061, 0.039, 0.132], colour: "#563258", mottle: 0.25, look: { ...VESSEL, clearcoat: 0.42 } },
  fat: { mean: [0.562, 0.361, 0.163], colour: "#d0ae7c", mottle: 0.34, look: { roughness: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.42, sheen: 0, wrap: 0.5, scatter: [1.0, 0.78, 0.56] }, kind: 2 },
  valve: { mean: [0.676, 0.511, 0.395], colour: "#dcbfa8", mottle: 0.16, look: { roughness: 0.52, clearcoat: 0.34, clearcoatRoughness: 0.3, sheen: 0 } },
  chorda: { mean: [0.755, 0.656, 0.537], colour: "#dcc7b0", mottle: 0.12, look: { roughness: 0.5, clearcoat: 0.36, clearcoatRoughness: 0.3, sheen: 0 } },
  fibrous: { mean: [0.73, 0.658, 0.551], colour: "#d8c0a8", mottle: 0.16, look: { roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.32, sheen: 0 } },
};

/** 1 while the fat is on show; 0 when it is hidden or faded, so muscle shown without it carries no fatty film. Shared. */
export const studioFilm = { value: 1 };

/** Four independent channels of smooth tiling noise, 0–1. Deterministic, made once per page. */
let noise: Data3DTexture | null = null;
function studioNoise(): Data3DTexture {
  if (noise) return noise;
  const n = 32;
  const data = new Uint8Array(n * n * n * 4);
  let seed = 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = seed & 255;
  }
  noise = new Data3DTexture(data, n, n, n);
  noise.format = RGBAFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = RepeatWrapping;
  noise.magFilter = LinearFilter;
  noise.minFilter = LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

const linear = (hex: string): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** Grades and varies one tissue (see the file comment). Applied after the tissue's own detail maps. */
export function studioPatch(tissue: StudioTissue): ShaderPatch {
  const target = linear(tissue.colour);
  return (shader) => {
    shader.uniforms.studioNoise = { value: studioNoise() };
    shader.uniforms.studioGrade = { value: target.map((c, i) => c / tissue.mean[i]) };
    shader.uniforms.studioMottle = { value: tissue.mottle };
    shader.uniforms.studioKind = { value: tissue.kind ?? 0 };
    shader.uniforms.studioFilm = studioFilm;
    shader.uniforms.studioFat = { value: linear(STUDIO_TISSUES.fat.colour) };
    shader.uniforms.studioMuscle = { value: linear(STUDIO_TISSUES.ventricle.colour) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float studioNear;\nvarying vec3 vStudio;\nvarying float vStudioNear;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvStudio = position;\n\tvStudioNear = studioNear;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vStudio;
varying float vStudioNear;
uniform highp sampler3D studioNoise;
uniform vec3 studioGrade;
uniform float studioMottle;
uniform float studioKind;
uniform float studioFilm;
uniform vec3 studioFat;
uniform vec3 studioMuscle;`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
	// Broad patches (about 12 mm), tissue grain (about 3 mm) and fine grain (about 1 mm).
	vec4 sBroad = texture( studioNoise, vStudio * 4.0 );
	vec4 sGrain = texture( studioNoise, vStudio * 17.0 + sBroad.xyz * 0.06 );
	vec4 sFine = texture( studioNoise, vStudio * 61.0 );
	float sTone = sBroad.r * 0.5 + sGrain.r * 0.32 + sFine.r * 0.18;
	diffuseColor.rgb *= studioGrade;
	diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.42, 0.34, 0.4 ), vec3( 1.5, 1.62, 1.5 ), smoothstep( 0.28, 0.72, sTone ) ), studioMottle );
	float sFilm = 0.0;
	if ( studioKind > 1.5 ) {
		// Fat: thin margins show the muscle through them.
		float thick = smoothstep( 0.12, 0.8, vStudioNear + ( sGrain.g - 0.5 ) * 0.5 + ( sFine.g - 0.5 ) * 0.25 );
		diffuseColor.rgb = mix( mix( studioMuscle * 1.25, diffuseColor.rgb, 0.3 ), diffuseColor.rgb, thick );
	} else if ( studioKind > 0.5 ) {
		sFilm = smoothstep( 0.3, 1.15, vStudioNear + ( sGrain.g - 0.5 ) * 0.4 + ( sFine.g - 0.5 ) * 0.3 );
		diffuseColor.rgb = mix( diffuseColor.rgb, studioFat * vec3( 0.62, 0.48, 0.36 ), sFilm * 0.62 * studioFilm );
	}
	diffuseColor.rgb *= mix( 0.72, 1.0, smoothstep( 0.46, 0.95, bakedAO ) );
	roughnessFactor = clamp( roughnessFactor + ( sGrain.b - 0.5 ) * 0.34 + ( sFine.b - 0.5 ) * 0.16, 0.3, 0.95 );`
      )
      .replace(
        "#include <clearcoat_normal_fragment_maps>",
        `#include <clearcoat_normal_fragment_maps>
	#ifdef USE_CLEARCOAT
		// The moist film follows the tissue's relief, so highlights break up instead of reading as varnish.
		clearcoatNormal = normalize( mix( clearcoatNormal, normal, 0.7 ) );
	#endif`
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
	#ifdef USE_CLEARCOAT
		material.clearcoat *= mix( 0.25, 1.15, smoothstep( 0.3, 0.7, sBroad.a * 0.45 + sGrain.a * 0.55 ) );
	#endif`
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
	// Light carried through thin, edge-on tissue.
	float sEdge = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 );
	reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 0.75, 0.3, 0.24 ) * sEdge;`
      );
  };
}

/** Cut-face kinds: what a tissue's section looks like. */
export type CutKind = "muscle" | "fat" | "plain";

/** Cut tissue: fibre bundles and pale connective tissue in muscle, lobules in fat, slight unevenness elsewhere. */
export function cutFacePatch(kind: CutKind): ShaderPatch {
  const body = {
    muscle: `
	// Short bundles whose direction wanders, broad darker and paler areas, and a fine moist grain.
	vec3 bend = texture( studioNoise, vCut * 1.6 ).xyz - 0.5;
	vec3 q = vCut + bend * 0.02;
	float bundles = texture( studioNoise, q * vec3( 22.0, 52.0, 40.0 ) ).r;
	float grain = texture( studioNoise, vCut * 120.0 ).g;
	float broad = texture( studioNoise, vCut * 4.5 ).b * 0.6 + texture( studioNoise, vCut * 12.0 ).a * 0.4;
	float tone = bundles * 0.34 + grain * 0.22 + broad * 0.44;
	diffuseColor.rgb *= mix( vec3( 0.62, 0.5, 0.52 ), vec3( 1.32, 1.4, 1.34 ), smoothstep( 0.3, 0.7, tone ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.15, 0.11 ), smoothstep( 0.66, 0.8, bundles ) * 0.25 );`,
    fat: `
	float lobes = texture( studioNoise, vCut * 13.0 ).r * 0.6 + texture( studioNoise, vCut * 38.0 ).g * 0.4;
	diffuseColor.rgb *= mix( vec3( 0.74, 0.6, 0.5 ), vec3( 1.16, 1.18, 1.3 ), smoothstep( 0.3, 0.7, lobes ) );`,
    plain: `
	diffuseColor.rgb *= 0.8 + 0.4 * texture( studioNoise, vCut * 30.0 ).r;`,
  }[kind];
  return (shader) => {
    shader.uniforms.studioNoise = { value: studioNoise() };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCut;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvCut = ( modelMatrix * vec4( position, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCut;\nuniform highp sampler3D studioNoise;")
      .replace("#include <color_fragment>", `#include <color_fragment>${body}`);
  };
}

/** Soft boxes around the heart in a warm, evenly lit room: broad highlights with soft edges. */
export function studioEnvironment(): { scene: Scene; dispose(): void } {
  const scene = new Scene();
  const room = new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: new Color(0.42, 0.37, 0.34), side: BackSide }));
  scene.add(room);
  const panels: [number, number, number, number, number, [number, number, number]][] = [
    // x, y, z, width, height, light
    [-7, 5, 6, 7, 6, [7, 6.3, 5.6]],
    [8, 3, 2, 3, 8, [4.2, 3.7, 3.5]],
    [0, 9.5, 0, 9, 9, [4.6, 4.3, 4.0]],
    [3, 2, -9, 10, 5, [2.6, 2.2, 2.0]],
  ];
  const meshes: Mesh[] = [room];
  for (const [x, y, z, w, h, light] of panels) {
    const panel = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(...light), side: DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    scene.add(panel);
    meshes.push(panel);
  }
  return {
    scene,
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        (mesh.material as MeshBasicMaterial).dispose();
      }
    },
  };
}

/**
 * The shadow on the ivory page under the heart: a soft ellipse just below the model, sized to it, so it turns and zooms
 * with the heart. It fades as the view tilts away from level, where a floor would look wrong. Never picked or labelled.
 */
export function groundShadow(box: Box3): Mesh<PlaneGeometry, ShaderMaterial> {
  const sx = box.max.x - box.min.x;
  const sy = box.max.y - box.min.y;
  const sz = box.max.z - box.min.z;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { strength: { value: 1 } },
    vertexShader: "varying vec2 vAt;\nvoid main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: `uniform float strength;
varying vec2 vAt;
void main() {
	float r = length( vAt );
	float wide = exp( - r * r * 5.0 );
	float core = exp( - r * r * 22.0 );
	float a = ( 0.17 * wide + 0.28 * core ) * smoothstep( 1.0, 0.7, r ) * strength;
	gl_FragColor = vec4( 0.36, 0.17, 0.14, a );
}`,
  });
  const mesh = new Mesh(new PlaneGeometry(sx * 1.55, sz * 1.35), material);
  mesh.name = "ground-shadow";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((box.min.x + box.max.x) / 2, box.min.y - sy * 0.008, (box.min.z + box.max.z) / 2);
  mesh.renderOrder = -1;
  mesh.raycast = () => {};
  return mesh;
}

interface Surface {
  tissue: string | undefined;
  category: string;
  geometry: BufferGeometry;
}

/** Vertices in a hash grid, for nearest-vertex lookups within one cell size. */
class Grid {
  private readonly cells = new Map<number, number[]>();
  private readonly at: number[] = [];
  private readonly normals: number[] = [];
  constructor(surfaces: Surface[], private readonly size: number) {
    for (const { geometry } of surfaces) {
      const p = geometry.getAttribute("position");
      const n = geometry.getAttribute("normal");
      for (let i = 0; i < p.count; i++) {
        const k = this.at.length / 3;
        this.at.push(p.getX(i), p.getY(i), p.getZ(i));
        this.normals.push(n.getX(i), n.getY(i), n.getZ(i));
        const key = this.key(p.getX(i), p.getY(i), p.getZ(i));
        const cell = this.cells.get(key);
        if (cell) cell.push(k);
        else this.cells.set(key, [k]);
      }
    }
  }
  private key(x: number, y: number, z: number, dx = 0, dy = 0, dz = 0): number {
    return ((Math.floor(x / this.size) + dx + 512) * 1024 + Math.floor(y / this.size) + dy + 512) * 1024 + Math.floor(z / this.size) + dz + 512;
  }
  /** The nearest vertex: the offset to it, its distance, and how far (x, y, z) stands above its surface. */
  nearest(x: number, y: number, z: number): { dx: number; dy: number; dz: number; distance: number; above: number } | null {
    let best = this.size * this.size;
    let found = -1;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          for (const v of this.cells.get(this.key(x, y, z, i, j, k)) ?? []) {
            const d = (this.at[v * 3] - x) ** 2 + (this.at[v * 3 + 1] - y) ** 2 + (this.at[v * 3 + 2] - z) ** 2;
            if (d < best) {
              best = d;
              found = v;
            }
          }
        }
    if (found < 0) return null;
    const dx = this.at[found * 3] - x;
    const dy = this.at[found * 3 + 1] - y;
    const dz = this.at[found * 3 + 2] - z;
    const above = -(dx * this.normals[found * 3] + dy * this.normals[found * 3 + 1] + dz * this.normals[found * 3 + 2]);
    return { dx, dy, dz, distance: Math.sqrt(best), above };
  }
}

/** Fat this thick (m) over the muscle is fully fat-coloured. */
const FAT_FULL_M = 0.0035;

/**
 * Adds `studioNear` (0–1) to the muscle and fat surfaces. Fat: how thick it lies over the nearest muscle. Muscle: how
 * close fat or a surface vessel lies on its outer side. Positions and normals are only read.
 */
export function measureNearness(surfaces: Surface[]): void {
  const muscle = surfaces.filter((s) => STUDIO_TISSUES[s.tissue ?? ""]?.kind === 1);
  const fat = surfaces.filter((s) => s.category === "fat");
  const vessels = surfaces.filter((s) => s.category === "coronary-artery" || s.category === "cardiac-vein");
  const write = (geometry: BufferGeometry, value: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number) => {
    const p = geometry.getAttribute("position");
    const n = geometry.getAttribute("normal");
    const out = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) out[i] = value(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    geometry.setAttribute("studioNear", new BufferAttribute(out, 1));
  };
  const muscleGrid = new Grid(muscle, 0.008);
  for (const s of fat) write(s.geometry, (x, y, z) => Math.min(1, Math.max(0, (muscleGrid.nearest(x, y, z)?.above ?? FAT_FULL_M) / FAT_FULL_M)));
  const fatGrid = new Grid(fat, 0.009);
  const vesselGrid = new Grid(vessels, 0.006);
  for (const s of muscle) {
    write(s.geometry, (x, y, z, nx, ny, nz) => {
      const reach = (grid: Grid, metres: number) => {
        const hit = grid.nearest(x, y, z);
        // Only what lies on this side of the wall: the inner surface of a thin wall stays muscle.
        if (!hit || (hit.dx * nx + hit.dy * ny + hit.dz * nz) < -0.35 * hit.distance) return 0;
        return Math.exp(-((hit.distance / metres) ** 2));
      };
      return Math.max(reach(fatGrid, 0.0055), 0.85 * reach(vesselGrid, 0.003));
    });
  }
}
