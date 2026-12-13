/**
 * Tissue materials for the realism heart (tools/heart-realism). Colour and ambient occlusion are baked into the
 * model's vertex colours (RGB: tissue colour already darkened in grooves; alpha: occlusion on its own), so these
 * materials only add the wet-tissue response: clearcoat for the moist epicardial sheen, sheen for soft-tissue
 * falloff, and occlusion applied to the reflected environment so grooves and cavities do not glow.
 */
import { BackSide, Color, DoubleSide, MeshPhysicalMaterial, NoColorSpace, RepeatWrapping, ShaderChunk, TextureLoader, type Texture } from "three";

export interface TissueLook {
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenRoughness: number;
  sheenColour: string;
}

const MUSCLE: TissueLook = { roughness: 0.52, clearcoat: 0.55, clearcoatRoughness: 0.3, sheen: 0.4, sheenRoughness: 0.6, sheenColour: "#b5584e" };

export const TISSUE_LOOKS: Record<string, TissueLook> = {
  ventricle: MUSCLE,
  atrium: { ...MUSCLE, roughness: 0.5, sheenColour: "#a24f58" },
  auricle: { ...MUSCLE, roughness: 0.5, sheenColour: "#9c4a55" },
  endocardium: { ...MUSCLE, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.22 },
  papillary: { ...MUSCLE, roughness: 0.42, clearcoat: 0.65 },
  fat: { roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.1, sheenRoughness: 0.5, sheenColour: "#ffe3a0" },
  aorta: { roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, sheen: 0.3, sheenRoughness: 0.5, sheenColour: "#f2d0c4" },
  pulmonaryArtery: { roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, sheen: 0.3, sheenRoughness: 0.5, sheenColour: "#e6cdd0" },
  pulmonaryVein: { roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, sheen: 0.3, sheenRoughness: 0.5, sheenColour: "#c9909a" },
  vena: { roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3, sheen: 0.3, sheenRoughness: 0.5, sheenColour: "#9a8db5" },
  coronaryArtery: { roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.22, sheen: 0.2, sheenRoughness: 0.4, sheenColour: "#ff9a8a" },
  cardiacVein: { roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.22, sheen: 0.2, sheenRoughness: 0.4, sheenColour: "#a89ad6" },
  valve: { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25, sheen: 0.6, sheenRoughness: 0.4, sheenColour: "#fff4ea" },
  chorda: { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, sheen: 0.5, sheenRoughness: 0.35, sheenColour: "#ffffff" },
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
		clearcoatSpecularIndirect *= 1.7 * bakedAO * bakedAO;
	#endif
	#if defined( USE_SHEEN )
		sheenSpecularIndirect *= bakedAO;
	#endif`
    );
};

/**
 * Procedural surface detail (tools/heart-realism/textures.mjs): tileable normal maps generated from periodic noise,
 * nothing scanned. The model has no texture coordinates, so the maps are projected along the three axes of the model's
 * own (rest) space and blended by the surface normal (triplanar), which also keeps the detail fixed to the tissue when
 * the heart moves. Only the tissue's normal is perturbed: the clearcoat keeps the smooth geometric normal, like a wet
 * film over a fibrous surface.
 */
export const TISSUE_TEXTURE_DIR = "/models/explorer/realism-textures/";
export const TISSUE_TEXTURE_FILES = {
  muscle: "muscle-normal.3e49c8c8.png",
  fat: "fat-normal.150a915f.png",
  vessel: "vessel-normal.41c420f7.png",
  valve: "valve-normal.d0c85d04.png",
  endo: "endo-normal.cc56dee4.png",
} as const;
export type TissueTextureName = keyof typeof TISSUE_TEXTURE_FILES;
export type TissueTextures = Partial<Record<TissueTextureName, Texture>>;

/** Which map each tissue uses, its tile size (metres) and strength. */
const DETAIL: Record<string, { map: TissueTextureName; tileM: number; strength: number }> = {
  ventricle: { map: "muscle", tileM: 0.016, strength: 0.22 },
  atrium: { map: "muscle", tileM: 0.014, strength: 0.2 },
  auricle: { map: "muscle", tileM: 0.014, strength: 0.22 },
  papillary: { map: "muscle", tileM: 0.01, strength: 0.3 },
  endocardium: { map: "endo", tileM: 0.02, strength: 0.25 },
  fat: { map: "fat", tileM: 0.022, strength: 0.55 },
  aorta: { map: "vessel", tileM: 0.016, strength: 0.22 },
  pulmonaryArtery: { map: "vessel", tileM: 0.016, strength: 0.22 },
  pulmonaryVein: { map: "vessel", tileM: 0.014, strength: 0.22 },
  vena: { map: "vessel", tileM: 0.016, strength: 0.22 },
  coronaryArtery: { map: "vessel", tileM: 0.006, strength: 0.2 },
  cardiacVein: { map: "vessel", tileM: 0.006, strength: 0.2 },
  valve: { map: "valve", tileM: 0.01, strength: 0.3 },
  chorda: { map: "valve", tileM: 0.004, strength: 0.15 },
};

let loading: Promise<TissueTextures> | null = null;

/** Loads the detail maps once per page (shared by every viewer). A map that fails to load is simply left out. */
export function loadTissueTextures(): Promise<TissueTextures> {
  loading ??= Promise.all(
    (Object.keys(TISSUE_TEXTURE_FILES) as TissueTextureName[]).map(async (name) => {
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

function triplanarDetail(map: Texture, tileM: number, strength: number): ShaderPatch {
  return (shader) => {
    shader.uniforms.tissueDetailMap = { value: map };
    shader.uniforms.tissueDetailScale = { value: 1 / tileM };
    shader.uniforms.tissueDetailStrength = { value: strength };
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

export function tissueMaterial(tissue: string | undefined, patches: ShaderPatch[] = [], textures: TissueTextures = {}): MeshPhysicalMaterial {
  const look = TISSUE_LOOKS[tissue ?? ""] ?? MUSCLE;
  const detail = DETAIL[tissue ?? ""];
  const detailMap = detail ? textures[detail.map] : undefined;
  if (detail && detailMap) patches = [triplanarDetail(detailMap, detail.tileM, detail.strength), ...patches];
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
    side: DoubleSide,
    shadowSide: BackSide,
  });
  const all = [bakedColourPatch, ...patches];
  material.onBeforeCompile = (shader) => {
    for (const patch of all) patch(shader);
  };
  // Materials with the same patches share compiled programs.
  material.customProgramCacheKey = () => `tissue:${all.length}:${detailMap ? "detail" : "plain"}`;
  return material;
}
