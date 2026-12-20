/**
 * Tissue materials for the realism heart (tools/heart-realism). Colour and ambient occlusion are baked into the
 * model's vertex colours (RGB: tissue colour already darkened in grooves; alpha: occlusion on its own), so these
 * materials only add the wet-tissue response:
 * - a smooth, low-roughness clearcoat over a medium-roughness base: the thin moist film of the epicardium (no fibre
 *   texture: muscle fibres are not visible through a healthy epicardium);
 * - wrapped diffuse light tinted toward the tissue's scattering colour near the terminator, a cheap stand-in for light
 *   scattering under the surface (no transmission);
 * - occlusion applied to the reflected environment so grooves and cavities do not glow.
 * Ghosting (Inspect) and the see-through shell used while blood flow is shown are shader terms too (ghostPatch).
 */
import { AddEquation, BackSide, Color, CustomBlending, DoubleSide, OneFactor, ZeroFactor, NormalBlending, MeshPhysicalMaterial, NoColorSpace, RepeatWrapping, ShaderChunk, TextureLoader, Vector4, type Data3DTexture, type Material, type Texture } from "three";

import { STUDIO, STUDIO_TISSUES, studioPatch } from "./studio";

export interface TissueLook {
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenRoughness: number;
  sheenColour: string;
  /** Wrapped diffuse: how far (0–1) light reaches past the terminator. */
  wrap: number;
  /** Colour light takes on after scattering under the surface (linear RGB multiplier near the terminator). */
  scatter: [number, number, number];
}

// Walls share one wet-serosa response (only their baked colour differs), so neighbouring structures meet without a
// change in sheen or gloss.
const MUSCLE: TissueLook = {
  roughness: 0.64,
  clearcoat: 0.28,
  clearcoatRoughness: 0.11,
  sheen: 0.2,
  sheenRoughness: 0.7,
  sheenColour: "#b86a62",
  wrap: 0.26,
  scatter: [0.92, 0.5, 0.46],
};
const VESSEL_WALL: TissueLook = { ...MUSCLE, roughness: 0.58, clearcoat: 0.55, sheenColour: "#d8b2aa", wrap: 0.3, scatter: [1.0, 0.62, 0.58] };

export const TISSUE_LOOKS: Record<string, TissueLook> = {
  ventricle: MUSCLE,
  atrium: MUSCLE,
  auricle: MUSCLE,
  endocardium: { ...MUSCLE, roughness: 0.46, clearcoat: 0.7, clearcoatRoughness: 0.14 },
  papillary: { ...MUSCLE, roughness: 0.5, clearcoat: 0.66 },
  fat: { roughness: 0.66, clearcoat: 0.32, clearcoatRoughness: 0.32, sheen: 0.12, sheenRoughness: 0.6, sheenColour: "#ffe6b0", wrap: 0.45, scatter: [1.0, 0.78, 0.45] },
  aorta: VESSEL_WALL,
  pulmonaryArtery: VESSEL_WALL,
  pulmonaryVein: VESSEL_WALL,
  vena: { ...VESSEL_WALL, scatter: [0.78, 0.6, 0.95] },
  coronaryArtery: { ...VESSEL_WALL, roughness: 0.5, clearcoat: 0.62, scatter: [1.0, 0.45, 0.4] },
  cardiacVein: { ...VESSEL_WALL, roughness: 0.48, clearcoat: 0.62, scatter: [0.72, 0.58, 0.95] },
  valve: { roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.2, sheen: 0.45, sheenRoughness: 0.45, sheenColour: "#fff4ea", wrap: 0.55, scatter: [1.0, 0.85, 0.72] },
  chorda: { roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.15, sheen: 0.4, sheenRoughness: 0.4, sheenColour: "#ffffff", wrap: 0.5, scatter: [1.0, 0.88, 0.8] },
};

/** A shader edit applied in onBeforeCompile; tissue materials chain several (colour, surface detail, motion). */
export type ShaderPatch = (shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }) => void;

/**
 * The section's clipping test, evaluated at the centroid of the covered samples. With multisampling a fragment at a
 * triangle's edge is otherwise shaded at the pixel centre, outside the triangle, where the extrapolated position can
 * land on the kept side of the plane: a few removed-side edge pixels survived the cut as bright specks (the wet
 * highlights made them visible).
 */
const centroidClipPatch: ShaderPatch = (shader) => {
  const centroid = (chunk: string) => chunk.replace("varying vec3 vClipPosition;", "centroid varying vec3 vClipPosition;");
  shader.vertexShader = shader.vertexShader.replace("#include <clipping_planes_pars_vertex>", centroid(ShaderChunk.clipping_planes_pars_vertex));
  shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_pars_fragment>", centroid(ShaderChunk.clipping_planes_pars_fragment));
};

/** Vertex colour RGB as albedo; vertex alpha as baked occlusion of the reflected environment (never as opacity). */
export const bakedColourPatch: ShaderPatch = (shader) => {
  centroidClipPatch(shader);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <color_fragment>",
      `#if defined( USE_COLOR_ALPHA )
	diffuseColor.rgb *= vColor.rgb;
	float bakedAO = vColor.a;
#elif defined( USE_COLOR )
	diffuseColor.rgb *= vColor;
	float bakedAO = 1.0;
#else
	float bakedAO = 1.0;
#endif`
    )
    .replace(
      "#include <aomap_fragment>",
      `#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= mix( 0.35, 1.0, bakedAO );
	// Wet tissue: the reflection sits in the smooth clearcoat; the rough tissue underneath stays saturated.
	reflectedLight.indirectSpecular *= 0.85 * bakedAO * bakedAO;
	#if defined( USE_CLEARCOAT )
		clearcoatSpecularIndirect *= bakedAO * bakedAO;
	#endif
	#if defined( USE_SHEEN )
		sheenSpecularIndirect *= bakedAO;
	#endif`
    );
};

/**
 * Procedural surface detail (tools/heart-realism/textures.mjs): tileable normal and tint maps generated from periodic noise,
 * nothing scanned. The model has no texture coordinates, so the maps are projected along the three axes of the model's
 * own (rest) space and blended by the surface normal (triplanar), which also keeps the detail fixed to the tissue when
 * the heart moves. Only the tissue's normal is perturbed: the clearcoat keeps the smooth geometric normal, like a wet
 * film over a fibrous surface.
 */
export const TISSUE_TEXTURE_DIR = "/models/explorer/realism-textures/";
export const TISSUE_TEXTURE_FILES = {
  muscle: "muscle-normal.3e49c8c8.png",
  fat: "fat-normal.e8d65bb2.png",
  vessel: "vessel-normal.41c420f7.png",
  valve: "valve-normal.d0c85d04.png",
  endo: "endo-normal.cc56dee4.png",
  // Colour variation, from the same generator.
  muscleTint: "muscle-tint.20102fb8.png",
  fatTint: "fat-tint.1d8a2a8d.png",
  vesselTint: "vessel-tint.ec1b8c07.png",
} as const;
export type TissueTextureName = keyof typeof TISSUE_TEXTURE_FILES;
export type TissueTextures = Partial<Record<TissueTextureName, Texture>>;

/**
 * Which maps each tissue uses, the tile size (metres) and strengths. `tint` is colour relative to the tissue's own
 * (mid grey = unchanged). Walls, great vessels and fat take both; valves keep only a faint undulation.
 */
interface Detail {
  map: TissueTextureName;
  tileM: number;
  strength: number;
  tint?: TissueTextureName;
  tintStrength?: number;
}
const WALL: Detail = { map: "endo", tileM: 0.024, strength: 0.21, tint: "muscleTint", tintStrength: 0.6 };
const GREAT_VESSEL: Detail = { map: "endo", tileM: 0.024, strength: 0.12, tint: "vesselTint", tintStrength: 0.8 };
const DETAIL: Record<string, Detail> = {
  ventricle: WALL,
  atrium: WALL,
  papillary: { ...WALL, tileM: 0.026, strength: 0.12 },
  aorta: GREAT_VESSEL,
  pulmonaryArtery: GREAT_VESSEL,
  pulmonaryVein: GREAT_VESSEL,
  vena: GREAT_VESSEL,
  endocardium: { map: "endo", tileM: 0.03, strength: 0.1, tint: "muscleTint", tintStrength: 0.5 },
  fat: { map: "fat", tileM: 0.026, strength: 0.4, tint: "fatTint", tintStrength: 0.8 },
  valve: { map: "endo", tileM: 0.012, strength: 0.08 },
};
/**
 * The studio look's own choices: its muscle and caval veins use only a faint undulation, untinted, so nothing on them
 * reads as painted fat or as stripes.
 */
const STUDIO_DETAIL: Record<string, Detail> = {
  ventricle: { map: "endo", tileM: 0.024, strength: 0.21 },
  atrium: { map: "endo", tileM: 0.024, strength: 0.21 },
  vena: { map: "endo", tileM: 0.03, strength: 0.1 },
};
/** The detail maps in use, plus the muscle map the cut face uses (section.ts). */
const USED_MAPS = new Set<string>([...Object.values(DETAIL).flatMap((d) => (d.tint ? [d.map, d.tint] : [d.map])), "muscle"]);

let loading: Promise<TissueTextures> | null = null;

/** Loads the detail maps once per page (shared by every viewer). A map that fails to load is simply left out. */
export function loadTissueTextures(): Promise<TissueTextures> {
  loading ??= Promise.all(
    (Object.keys(TISSUE_TEXTURE_FILES) as TissueTextureName[]).filter((name) => USED_MAPS.has(name)).map(async (name) => {
      try {
        const texture = await new TextureLoader().loadAsync(TISSUE_TEXTURE_DIR + TISSUE_TEXTURE_FILES[name]);
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
        texture.colorSpace = NoColorSpace;
        texture.anisotropy = 4;
        return [name, texture] as const;
      } catch {
        return [name, null] as const;
      }
    })
  ).then((entries) => Object.fromEntries(entries.filter(([, t]) => t)) as TissueTextures);
  return loading;
}

function triplanarDetail(map: Texture, { tileM, strength, tintStrength = 0 }: Detail, tint?: Texture): ShaderPatch {
  return (shader) => {
    shader.uniforms.tissueDetailMap = { value: map };
    shader.uniforms.tissueDetailScale = { value: 1 / tileM };
    shader.uniforms.tissueDetailStrength = { value: strength };
    if (tint) {
      shader.uniforms.tissueTintMap = { value: tint };
      shader.uniforms.tissueTintStrength = { value: tintStrength };
      // Runs right after the baked vertex colour has been applied, on the tissue's own colour.
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tissueTintMap;\nuniform float tissueTintStrength;")
        .replace(
          "#include <roughnessmap_fragment>",
          `{
		vec3 tw = pow( abs( normalize( vRestNormal ) ), vec3( 4.0 ) );
		tw /= ( tw.x + tw.y + tw.z );
		vec3 tp = vRestPosition * tissueDetailScale;
		vec3 ratio = 2.0 * ( texture2D( tissueTintMap, tp.yz ).rgb * tw.x + texture2D( tissueTintMap, tp.zx ).rgb * tw.y + texture2D( tissueTintMap, tp.xy ).rgb * tw.z );
		diffuseColor.rgb *= mix( vec3( 1.0 ), ratio, tissueTintStrength );
	}
	#include <roughnessmap_fragment>`
        );
    }
    const varyings = "varying vec3 vRestPosition;\nvarying vec3 vRestNormal;\nvarying mat3 vRestToView;\n";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${varyings}`)
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n\tvRestPosition = position;\n\tvRestNormal = normal;\n\tvRestToView = normalMatrix;"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${varyings}uniform sampler2D tissueDetailMap;\nuniform float tissueDetailScale;\nuniform float tissueDetailStrength;\n`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
	{
		vec3 rn = normalize( vRestNormal );
		vec3 w = pow( abs( rn ), vec3( 4.0 ) );
		w /= ( w.x + w.y + w.z );
		vec3 p = vRestPosition * tissueDetailScale;
		vec2 tx = texture2D( tissueDetailMap, p.yz ).xy * 2.0 - 1.0;
		vec2 ty = texture2D( tissueDetailMap, p.zx ).xy * 2.0 - 1.0;
		vec2 tz = texture2D( tissueDetailMap, p.xy ).xy * 2.0 - 1.0;
		vec3 delta = vec3( 0.0, tx.x, tx.y ) * w.x + vec3( ty.y, 0.0, ty.x ) * w.y + vec3( tz.x, tz.y, 0.0 ) * w.z;
		delta -= rn * dot( delta, rn );
		normal = normalize( normal + vRestToView * delta * tissueDetailStrength * faceDirection );
	}`
      );
  };
}

/** Wrapped, scatter-tinted diffuse for the direct lights (see the file comment). */
function scatterPatch(look: TissueLook): ShaderPatch {
  const v3 = (c: readonly number[]) => `vec3( ${c.map((x) => x.toFixed(3)).join(", ")} )`;
  const chunk = ShaderChunk.lights_physical_pars_fragment.replace(
    "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );",
    `{
		float nlRaw = dot( geometryNormal, directLight.direction );
		float wrapped = saturate( ( nlRaw + ${look.wrap.toFixed(3)} ) / ${(1 + look.wrap).toFixed(3)} );
		vec3 scatterTint = mix( ${v3(look.scatter)}, vec3( 1.0 ), smoothstep( -0.1, 0.55, nlRaw ) );
		reflectedLight.directDiffuse += wrapped * directLight.color * scatterTint * diffuseBRDF * ( 1.0 - F );
	}`
  );
  return (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_pars_fragment>", chunk);
  };
}

/** Per-material amounts for the ghost (Inspect) and x-ray (blood flow shown) looks, 0–1. */
export interface TissueOverlay {
  ghost: { value: number };
  xray: { value: number };
  /** The selected structure's glow (studio look only). */
  glow: { value: number };
}

/**
 * The ghost's colour (linear RGB): a neutral grey-ivory on the dark stage, so faded structures never look muddy; a soft
 * rose-brown on a light page, where ivory would vanish, and much thinner there so pale valves still stand out (last
 * number: opacity). One uniform shared by every tissue material.
 */
const GHOST_TONES = { dark: [0.62, 0.58, 0.52, 1], light: [0.3, 0.13, 0.12, 0.42] } as const;
const ghostTone = { value: new Vector4().fromArray(GHOST_TONES.dark) };
export function setGhostStage(stage: keyof typeof GHOST_TONES): void {
  ghostTone.value.fromArray(GHOST_TONES[stage]);
}

/**
 * Ghost: the colour goes to a neutral grey-ivory and the opacity follows a fresnel term (faces seen edge-on stay
 * visible, faces seen straight on almost vanish), so the faded heart reads as a clean outline of itself.
 * X-ray (while blood flow is shown): the tissue keeps its colour but becomes a see-through shell the same way, so the
 * flow inside the chambers and vessels can be seen through the walls.
 */
function overlayPatch(overlay: TissueOverlay): ShaderPatch {
  return (shader) => {
    shader.uniforms.tissueGhost = overlay.ghost;
    shader.uniforms.tissueXray = overlay.xray;
    shader.uniforms.tissueGhostTone = ghostTone;
    shader.uniforms.tissueGlow = overlay.glow;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float tissueGhost;\nuniform float tissueXray;\nuniform float tissueGlow;\nuniform vec4 tissueGhostTone;")
      .replace(
        "#include <opaque_fragment>",
        `if ( tissueGlow > 0.0 ) {
		// Selected: rosy light over the whole part, strongest along its edges, so it shows on red muscle and on veins.
		float edge = pow( 1.0 - abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 2.0 );
		outgoingLight += vec3( 1.0, 0.34, 0.27 ) * ( 0.045 + 0.2 * edge ) * tissueGlow;
	}
	if ( tissueGhost > 0.0 || tissueXray > 0.0 ) {
		float facing = abs( dot( normalize( normal ), normalize( vViewPosition ) ) );
		float fres = pow( 1.0 - facing, 2.0 );
		outgoingLight = mix( outgoingLight, tissueGhostTone.rgb * ( 0.3 + 0.9 * fres ), tissueGhost );
		outgoingLight += outgoingLight * 0.35 * fres * tissueXray;
		float alpha = mix( ( 0.05 + 0.4 * fres ) * mix( 1.0, tissueGhostTone.a, tissueGhost ), 0.16 + 0.62 * fres, tissueXray * ( 1.0 - tissueGhost ) );
		diffuseColor.a *= mix( 1.0, alpha, max( tissueGhost, tissueXray ) );
	}
	#include <opaque_fragment>`
      );
  };
}

/** Tissues so thin that they are drawn partly see-through (studio look only): outflow cusps, mitral and tricuspid leaflets. */
const SHEER_TISSUES = new Set(["cusp", "leaflet"]);

/** The look of a valve part that is a sheer membrane, or undefined. */
export const sheerTissue = (id: string): string | undefined =>
	/^(aortic|pulmonary)-cusp-/.test(id) ? "cusp" : /^(mitral|tricuspid)-\w+-leaflet$/.test(id) ? "leaflet" : undefined;

/**
 * Switches a material between the solid heart and the transparent pass (ghosts, x-ray). A sheer material covers only some
 * of each pixel's samples while it is solid: no sorting, and the depth and section passes stay as they are. Its alpha
 * must not reach the canvas, or the page would show through the heart.
 */
export function setTransparent(material: Material, transparent: boolean): void {
  material.transparent = transparent;
  if (!material.userData.sheer) return;
  material.alphaToCoverage = !transparent;
  material.blending = transparent ? NormalBlending : CustomBlending;
  material.blendEquation = AddEquation;
  material.blendSrc = material.blendSrcAlpha = material.blendDstAlpha = OneFactor;
  material.blendDst = ZeroFactor;
}

/** `studio`: the v3 heart's look on the light page (realism/studio.ts). */
export function tissueMaterial(tissue: string | undefined, patches: ShaderPatch[] = [], textures: TissueTextures = {}, studio = false, layers?: Data3DTexture): MeshPhysicalMaterial {
  const graded = studio ? STUDIO_TISSUES[tissue ?? ""] : undefined;
  const look = { ...(TISSUE_LOOKS[tissue ?? ""] ?? MUSCLE), ...graded?.look };
  const detail = (graded && STUDIO_DETAIL[tissue ?? ""]) || DETAIL[tissue ?? ""];
  const detailMap = detail ? textures[detail.map] : undefined;
  const tintMap = detail?.tint ? textures[detail.tint] : undefined;
  const overlay: TissueOverlay = { ghost: { value: 0 }, xray: { value: 0 }, glow: { value: 0 } };
  patches = [scatterPatch(look), overlayPatch(overlay), ...patches];
  if (graded) patches = [studioPatch(graded, layers), ...patches];
  if (detail && detailMap) patches = [triplanarDetail(detailMap, detail, tintMap), ...patches];
  const material = new MeshPhysicalMaterial({
    color: new Color(1, 1, 1),
    vertexColors: true,
    metalness: 0,
    roughness: look.roughness,
    clearcoat: look.clearcoat,
    clearcoatRoughness: look.clearcoatRoughness,
    sheen: look.sheen,
    sheenRoughness: look.sheenRoughness,
    sheenColor: new Color(look.sheenColour),
    // The base layer reflects little; the wet film (clearcoat) carries the highlights.
    specularIntensity: graded ? STUDIO.specularIntensity : 0.45,
    side: DoubleSide,
    shadowSide: BackSide,
  });
  const all = [bakedColourPatch, ...patches];
  material.onBeforeCompile = (shader) => {
    for (const patch of all) patch(shader);
  };
  material.userData.overlay = overlay;
  if (graded && tissue && SHEER_TISSUES.has(tissue)) {
    material.userData.sheer = true;
    setTransparent(material, false);
  }
  // Materials with the same patches share compiled programs (the scatter terms differ per tissue look).
  material.customProgramCacheKey = () => `tissue:${graded ? `studio:${layers && graded.kind === "muscle" ? "lined:" : ""}` : ""}${all.length}:${detailMap ? detail?.map : "plain"}:${tintMap ? "tint" : ""}:${look.wrap}:${look.scatter.join(",")}`;
  return material;
}
