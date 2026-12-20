/**
 * The studio look: how the v3 heart is shown on the ivory page (ViewerOptions.stage "light"). Materials, light and
 * cut-face colouring only; no vertex is moved and the model file is not changed. The v1 and v2 hearts do not use it.
 *
 * - Each tissue's baked vertex colour is graded to a target colour, keeping the baked variation and occlusion.
 * - One small tiling 3D noise texture, sampled in the model's rest space, varies colour, roughness and wetness.
 * - Muscle has a broken wet film, with lighter atria and warm edges. Fat exists only as its own geometry and is never painted on muscle. Where the
 *   fat itself thins out, the muscle shows through its edge: a distance measured when the model loads
 *   (measureThickness), stored as one extra number per vertex.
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
  RedFormat,
	RepeatWrapping,
	RGBAFormat,
  RGFormat,
  Scene,
  ShaderMaterial,
  type Box3,
  type BufferGeometry,
} from "three";
import { BEAT_GLSL, type BeatUniforms } from "./beat";
import type { ShaderPatch, TissueLook } from "./tissue";

export const STUDIO = {
  /** Freshly cut myocardium: a deep, saturated red. */
  cutMuscle: "#6a1215",
	/** Cut faces of the thin pale parts, in their own colour so they do not read as white bars. */
	cutFaces: { valve: "#cfac88", chorda: "#d3b493" } as Partial<Record<string, string>>,
  exposure: 1.09,
  environmentIntensity: 0.61,
  key: { colour: 0xffefdf, intensity: 2.05 },
  rim: { colour: 0xffd6ca, intensity: 1.9 },
  fill: { sky: 0xfff1ec, ground: 0x8a5654, intensity: 0.8 },
  /** The base layer's own reflection: broad and pale, so kept low; the wet film carries the highlights. */
  specularIntensity: 0.16,
} as const;

interface StudioTissue {
  /** Mean baked colour of this tissue in the v3 model (linear), and the colour it is graded to (sRGB). */
  mean: readonly [number, number, number];
  colour: string;
  /** How strongly the noise darkens and lightens the colour (0–1). */
  mottle: number;
  look: Partial<TissueLook>;
  /** Outer muscle: an even, unbroken gloss. Fat: thins into the muscle. */
  kind?: "muscle" | "fat";
}

const WALL: Partial<TissueLook> = { roughness: 0.56, clearcoat: 0.62, clearcoatRoughness: 0.1, sheen: 0, wrap: 0.3, scatter: [0.92, 0.44, 0.44] };
const VESSEL: Partial<TissueLook> = { roughness: 0.52, clearcoat: 0.5, clearcoatRoughness: 0.11, sheen: 0, wrap: 0.3 };
const LINING: Partial<TissueLook> = { roughness: 0.56, clearcoat: 0.56, clearcoatRoughness: 0.11, sheen: 0, wrap: 0.34, scatter: [0.92, 0.46, 0.46] };

export const STUDIO_TISSUES: Record<string, StudioTissue> = {
  ventricle: { mean: [0.209, 0.04, 0.033], colour: "#6c1119", mottle: 0.27, look: WALL, kind: "muscle" },
  atrium: { mean: [0.201, 0.038, 0.035], colour: "#8a252e", mottle: 0.23, look: WALL, kind: "muscle" },
  papillary: { mean: [0.191, 0.028, 0.022], colour: "#6c1c1d", mottle: 0.4, look: LINING },
  endocardium: { mean: [0.254, 0.051, 0.04], colour: "#782425", mottle: 0.4, look: LINING },
  aorta: { mean: [0.473, 0.18, 0.137], colour: "#a0302f", mottle: 0.18, look: VESSEL },
  pulmonaryArtery: { mean: [0.445, 0.233, 0.241], colour: "#784875", mottle: 0.18, look: VESSEL },
  vena: { mean: [0.092, 0.067, 0.14], colour: "#3f2f58", mottle: 0.12, look: VESSEL },
  pulmonaryVein: { mean: [0.216, 0.061, 0.082], colour: "#a33839", mottle: 0.18, look: VESSEL },
  coronaryArtery: { mean: [0.414, 0.032, 0.021], colour: "#ce2820", mottle: 0.25, look: { ...VESSEL, clearcoat: 0.42 } },
  cardiacVein: { mean: [0.061, 0.039, 0.132], colour: "#3c2f64", mottle: 0.25, look: { ...VESSEL, clearcoat: 0.42 } },
  fat: { mean: [0.562, 0.361, 0.163], colour: "#edb052", mottle: 0.2, look: { roughness: 0.56, clearcoat: 0.28, clearcoatRoughness: 0.38, sheen: 0, wrap: 0.5, scatter: [1.0, 0.78, 0.56] }, kind: "fat" },
  valve: { mean: [0.676, 0.511, 0.395], colour: "#dcbfa8", mottle: 0.16, look: { roughness: 0.52, clearcoat: 0.34, clearcoatRoughness: 0.3, sheen: 0 } },
  /** Aortic and pulmonary cusps: the valve's tissue, thin enough to see through a little (SHEER_TISSUES in tissue.ts). */
  cusp: { mean: [0.676, 0.511, 0.395], colour: "#d3a791", mottle: 0.2, look: { roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.11, sheen: 0, wrap: 0.55, scatter: [1.0, 0.74, 0.66] } },
  /** Mitral and tricuspid leaflets: warm cream, a little light and a little of what lies behind coming through. */
	leaflet: { mean: [0.676, 0.511, 0.395], colour: "#dcb793", mottle: 0.24, look: { roughness: 0.5, clearcoat: 0.42, clearcoatRoughness: 0.14, sheen: 0, wrap: 0.6, scatter: [1.0, 0.78, 0.6] } },
	chorda: { mean: [0.755, 0.656, 0.537], colour: "#d3b493", mottle: 0.2, look: { roughness: 0.5, clearcoat: 0.36, clearcoatRoughness: 0.3, sheen: 0 } },
  fibrous: { mean: [0.73, 0.658, 0.551], colour: "#d8c0a8", mottle: 0.16, look: { roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.32, sheen: 0 } },
};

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

/**
 * How far the heart is opened (0 whole, 1 cut), shared by every tissue. At 0 the terms that use it change nothing: the
 * outside of the whole heart keeps its approved look.
 */
export const studioOpened = { value: 0 };

/** How far (m) behind a cut the thin film of fat begins. */
export const studioFilm = { value: 0.014 };

/** How much of the cavity shadow a tissue takes: all of it for what lines a cavity, less for pale parts standing in it. */
const CAVITY_SHARE: Record<string, number> = { endocardium: 1, papillary: 0.8, valve: 0.3, cusp: 0.3, leaflet: 0.4, chorda: 0.35, fibrous: 0.5 };

/** Grades and varies one tissue (see the file comment). Applied after the tissue's own detail maps. */
export function studioPatch(tissue: StudioTissue, layers?: WallLayers): ShaderPatch {
  const name = Object.keys(STUDIO_TISSUES).find((key) => STUDIO_TISSUES[key] === tissue) ?? "";
  // The walls' own inner surface is told from the outer one by the distance map.
  const lined = tissue.kind === "muscle" && !!layers;
	const film = tissue.kind === "fat" && !!layers;
  const target = linear(tissue.colour);
  return (shader) => {
    shader.uniforms.studioNoise = { value: studioNoise() };
    shader.uniforms.studioOpened = studioOpened;
    shader.uniforms.studioShare = { value: CAVITY_SHARE[name] ?? 0 };
    if (lined) shader.uniforms.wallLayers = { value: layers!.walls };
		if (film) {
			shader.uniforms.fatDeposits = { value: layers!.fat };
			shader.uniforms.studioFilm = studioFilm;
		}
    shader.uniforms.studioGrade = { value: target.map((c, i) => c / tissue.mean[i]) };
    shader.uniforms.studioMottle = { value: tissue.mottle };
    shader.uniforms.studioKind = { value: tissue.kind === "fat" ? 2 : tissue.kind === "muscle" ? 1 : tissue === STUDIO_TISSUES.valve ? 3 : tissue === STUDIO_TISSUES.pulmonaryVein ? 4 : tissue === STUDIO_TISSUES.cusp ? 5 : tissue === STUDIO_TISSUES.leaflet ? 6 : 0 };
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
uniform float studioOpened;
uniform float studioShare;
${lined ? "uniform highp sampler3D wallLayers;" : ""}
${film ? "uniform highp sampler3D fatDeposits;\nuniform float studioFilm;" : ""}
uniform vec3 studioMuscle;`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
${film ? `
	#if NUM_CLIPPING_PLANES > 0
		// Beside a cut only the solid deposits stay: the thin film of fat would show as loose yellow fragments along the edge.
		if ( studioOpened > 0.0 ) {
			float beside = clippingPlanes[ 0 ].w - dot( vClipPosition, clippingPlanes[ 0 ].xyz );
			if ( texture( fatDeposits, vec3( vStudio.x, -vStudio.z, vStudio.y ) / .128 + .5 ).r < .5 - .5 * smoothstep( .55 * studioFilm, 1.15 * studioFilm, beside ) ) discard;
		}
	#endif` : ""}
// Broad patches (about 12 mm), tissue grain (about 3 mm) and fine grain (about 1 mm).
	vec4 sBroad = texture( studioNoise, vStudio * 4.0 );
	vec4 sGrain = texture( studioNoise, vStudio * 17.0 + sBroad.xyz * 0.06 );
	vec4 sFine = texture( studioNoise, vStudio * 61.0 );
	float sTone = sBroad.r * 0.5 + sGrain.r * 0.32 + sFine.r * 0.18;
	diffuseColor.rgb *= studioGrade;
	diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.42, 0.34, 0.4 ), vec3( 1.5, 1.62, 1.5 ), smoothstep( 0.28, 0.72, sTone ) ), studioMottle );
	if ( studioKind == 4.0 ) {
		diffuseColor.rgb = mix( studioMuscle, diffuseColor.rgb, smoothstep( 0., 1., vStudioNear ) );
	} else if ( studioKind == 3.0 ) {
		// Approximate transmission at grazing angles without alpha sorting in cut and ID passes.
		float rim = pow( 1.0 - abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) ), 2.0 );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3(.69,.32,.235), rim * .4 );
	} else if ( studioKind == 5.0 ) {
			// A thin membrane: what lies behind shows through where it is seen face on, less where it is seen along itself.
			float along = 1.0 - abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .62, .2, .16 ), .16 + .3 * along * along );
			diffuseColor.a *= clamp( .6 + .16 * ( sBroad.g * .5 + sGrain.g * .5 - .5 ) + .45 * along * along, 0.0, 1.0 );
		} else if ( studioKind == 6.0 ) {
			// Thicker than a cusp: cloudy bands with clearer tissue between them, denser where it is seen along itself.
			float along = 1.0 - abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) );
			float cloud = smoothstep( .3, .7, sBroad.g * .45 + sGrain.g * .55 );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .6, .24, .15 ), .04 + .3 * ( 1.0 - cloud ) + .16 * along * along );
			// One even share of the samples: steps between shares would show as hard-edged patches.
			diffuseColor.a *= mix( .75, 1.0, smoothstep( .7, .95, along ) );
		} else if ( studioKind == 2.0 ) {
		// Fat: thin margins show the muscle through them.
		float thick = smoothstep( 0.12, 0.95, vStudioNear + ( sGrain.g - 0.5 ) * 0.3 + ( sFine.g - 0.5 ) * 0.12 );
		diffuseColor.rgb = mix( mix( studioMuscle * 1.05, diffuseColor.rgb, 0.06 ), diffuseColor.rgb, thick * 0.82 );
	}
	diffuseColor.rgb *= mix( 0.72, 1.0, smoothstep( 0.46, 0.95, bakedAO ) );
	roughnessFactor = clamp( roughnessFactor + ( ( sGrain.b - 0.5 ) * 0.34 + ( sFine.b - 0.5 ) * 0.16 ) * ( studioKind == 1.0 ? 0.65 : 1.0 ), 0.3, 0.95 );
	// Outer muscle: wetter and drier areas a few centimetres across, so it does not shine evenly like moulded plastic.
	float sWet = texture( studioNoise, vStudio * 1.5 ).b * 0.65 + sBroad.b * 0.35 - 0.5;
	if ( studioKind == 1.0 ) roughnessFactor = clamp( roughnessFactor + sWet * 0.4, 0.35, 0.9 );`
      )
      .replace(
        "#include <clearcoat_normal_fragment_maps>",
        `#include <clearcoat_normal_fragment_maps>
	#ifdef USE_CLEARCOAT
		// The moist film follows the tissue's relief, so highlights break up instead of reading as varnish.
		vec3 film = (texture( studioNoise, vStudio * vec3( 50., 24., 50. ) ).xyz - .5) * .2 + (sGrain.yzx - .5) * .17;
		clearcoatNormal = normalize( mix( clearcoatNormal, normal, .82 ) + film );
	#endif`
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
	#ifdef USE_CLEARCOAT
		// The film beads and breaks over about a millimetre: sharp glints with dry tissue between them, never a pale patch.
		material.clearcoatRoughness = clamp( material.clearcoatRoughness + sWet * .06, .07, .18 );
		material.clearcoat *= mix( 0.1, 1.25, smoothstep( 0.4, 0.56, sFine.a * 0.34 + sGrain.a * 0.5 + sBroad.a * 0.16 ) );
	#endif`
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
	// Light carried through thin, edge-on tissue.
	float sEdge = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 );
	reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( .83, .34, .22 ) * sEdge;
	if (studioKind == 1.0 || studioKind == 2.0) {
		float thin = studioKind == 2.0 ? 1.0 - vStudioNear : saturate(studioGrade.r - .32);
		reflectedLight.indirectDiffuse += vec3(.145, .012, .003) * sEdge * (.45 + thin) * bakedAO;
		}
		if ( studioOpened > 0.0 ) {
			// An opened cavity lies in its own shade, deeper the further its lining is behind the cut.
			float share = studioShare;
			${lined ? "vec2 sWall = texture( wallLayers, vec3( vStudio.x, -vStudio.z, vStudio.y ) / .128 + .5 ).rg; share = smoothstep( -.04, .1, sWall.r - sWall.g );" : ""}
			float behind = 0.0;
			#if NUM_CLIPPING_PLANES > 0
				behind = smoothstep( 0.0, 0.034, clippingPlanes[ 0 ].w - dot( vClipPosition, clippingPlanes[ 0 ].xyz ) );
			#endif
			float shade = 1.0 - studioOpened * share * ( .2 + .3 * behind );
			reflectedLight.directDiffuse *= shade;
			reflectedLight.indirectDiffuse *= shade;
			#ifdef USE_CLEARCOAT
				clearcoatSpecularDirect *= mix( 1.0, shade, .6 );
				clearcoatSpecularIndirect *= shade;
			#endif
		}`
      );
  };
}

/** Cut-face kinds: what a tissue's section looks like. */
export type CutKind = "muscle" | "fat" | "plain";

/** Maps of the heart's rest space, baked by exterior/layers.py. */
export interface WallLayers {
	/** Distance from the outer (red) and the inner (green) surface of the heart wall; 1 = 4 mm. */
	walls: Data3DTexture;
	/** 1 in the solid deposits of epicardial fat, 0 in its thin film and crumbs. */
	fat: Data3DTexture;
	dispose(): void;
}

export async function loadWallLayers(signal: AbortSignal): Promise<WallLayers | undefined> {
  try {
    const res = await fetch("/models/explorer/heart-layers-v3.bin", { signal });
    if (!res.ok || !res.body) return;
    const bytes = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const split = 128 ** 3 * 2;
		if (bytes.byteLength !== split + 64 ** 3 || signal.aborted) return;
		const walls = new Data3DTexture(new Uint8Array(bytes, 0, split), 128, 128, 128);
		walls.format = RGFormat;
		const fat = new Data3DTexture(new Uint8Array(bytes, split), 64, 64, 64);
		fat.format = RedFormat;
		for (const map of [walls, fat]) {
			map.magFilter = map.minFilter = LinearFilter;
			map.needsUpdate = true;
		}
		return {
			walls,
			fat,
			dispose() {
				walls.dispose();
				fat.dispose();
			},
		};
  } catch {
    return undefined; // Retain the base muscle material if the optional map cannot load.
  }
}

/** Cut tissue: fibre bundles and pale connective tissue in muscle, lobules in fat, slight unevenness elsewhere. */
export function cutFacePatch(kind: CutKind, layers?: WallLayers, beat?: BeatUniforms): ShaderPatch {
  const body = {
    muscle: `
	// Short bundles whose direction wanders, broad darker and paler areas, and a fine moist grain.
	vec3 bend = texture( studioNoise, vCut * 1.6 ).xyz - 0.5;
	vec3 q = vCut + bend * 0.02;
	float bundles = texture( studioNoise, q * vec3( 22.0, 52.0, 40.0 ) ).r;
	float grain = texture( studioNoise, vCut * 120.0 ).g;
	float broad = texture( studioNoise, vCut * 4.5 ).b * 0.6 + texture( studioNoise, vCut * 12.0 ).a * 0.4;
	float tone = bundles * 0.34 + grain * 0.22 + broad * 0.44;
	diffuseColor.rgb *= mix( vec3( 0.6, 0.5, 0.52 ), vec3( 1.3, 1.22, 1.2 ), smoothstep( 0.3, 0.7, tone ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.3, 0.06, 0.05 ), smoothstep( 0.6, 0.86, bundles ) * 0.22 );
	${layers ? `
	vec2 lining = texture( wallLayers, vec3(vCut.x, -vCut.z, vCut.y) / .128 + .5 ).rg;
	// Plain bands: the muscle's bundles and flecks stop at their edge instead of showing through them.
	float lit = 0.94 + 0.12 * broad;
	vec2 mm = lining * 4.0;
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3(.4,.195,.08) * lit, (1. - smoothstep(.4,.85,mm.r)) * .85 );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3(.42,.135,.105) * lit, (1. - smoothstep(.45,.9,mm.g)) * .85 );` : ""}`,
    fat: `
${layers ? `
	// Only solid deposits are drawn as cut fat.
	vec2 lining = texture( wallLayers, vec3(vCut.x, -vCut.z, vCut.y) / .128 + .5 ).rr;
	if ( lining.r < .5 ) discard;` : ""}
float lobes = texture( studioNoise, vCut * 13.0 ).r * 0.6 + texture( studioNoise, vCut * 38.0 ).g * 0.4;
	diffuseColor.rgb *= mix( vec3( 0.74, 0.6, 0.5 ), vec3( 1.16, 1.18, 1.3 ), smoothstep( 0.3, 0.7, lobes ) );`,
    plain: `
	diffuseColor.rgb *= 0.8 + 0.4 * texture( studioNoise, vCut * 30.0 ).r;`,
  }[kind];
  return (shader) => {
    shader.uniforms.studioNoise = { value: studioNoise() };
    if (beat && layers) Object.assign(shader.uniforms, beat);
    if (layers) shader.uniforms.wallLayers = { value: kind === "fat" ? layers.fat : layers.walls };
		shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCut;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvCut = ( modelMatrix * vec4( position, 1.0 ) ).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCut;\nuniform highp sampler3D studioNoise;\nuniform highp sampler3D wallLayers;")
      .replace("#include <color_fragment>", `#include <color_fragment>${body}`);
    if (beat && layers) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\n" + BEAT_GLSL)
        .replace("vec2 lining =", "vec3 restCut = vCut - beatOffset(vCut - beatOffset(vCut)); vec2 lining =")
        .replace("vec3(vCut.x, -vCut.z, vCut.y)", "vec3(restCut.x, -restCut.z, restCut.y)");
    }
  };
}

/** Narrow light strips around the heart in a warm, evenly lit room: the wet film picks up thin glints, not pale patches. */
export function studioEnvironment(): { scene: Scene; dispose(): void } {
  const scene = new Scene();
  const room = new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: new Color(0.5, 0.44, 0.42), side: BackSide }));
  scene.add(room);
  const panels: [number, number, number, number, number, [number, number, number]][] = [
    // x, y, z, width, height, light
    [-7, 5, 6, 5, 0.7, [26, 24, 22.5]],
    [8, 3, 2, 0.6, 6, [17, 18, 19.5]],
    [-2, 9.5, 2, 7, 0.7, [20, 19, 18]],
    [3, 9.5, -2, 7, 0.7, [14, 13, 12.5]],
    [3, 2, -9, 7, 0.8, [12, 10.5, 10]],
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
const FAT_FULL_M = 0.0018;

/** Adds `studioNear` (0–1) to the fat: how thick it lies over the nearest muscle. Positions and normals are only read. */
export function measureThickness(surfaces: Surface[]): void {
  const muscle = new Grid(surfaces.filter((s) => STUDIO_TISSUES[s.tissue ?? ""]?.kind === "muscle"), 0.008);
  const atria = new Grid(surfaces.filter((s) => s.tissue === "atrium"), 0.006);
  for (const { geometry, tissue } of surfaces.filter((s) => s.category === "fat" || s.tissue === "pulmonaryVein")) {
    const p = geometry.getAttribute("position");
    const out = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const vein = tissue === "pulmonaryVein";
      const hit = (vein ? atria : muscle).nearest(p.getX(i), p.getY(i), p.getZ(i));
      out[i] = hit ? Math.min(1, Math.max(0, vein ? (hit.distance - 0.001) / 0.004 : hit.above / FAT_FULL_M)) : 1;
    }
    geometry.setAttribute("studioNear", new BufferAttribute(out, 1));
  }
}
