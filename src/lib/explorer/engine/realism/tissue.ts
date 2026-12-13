/**
 * Tissue materials for the realism heart (tools/heart-realism). Colour and ambient occlusion are baked into the
 * model's vertex colours (RGB: tissue colour already darkened in grooves; alpha: occlusion on its own), so these
 * materials only add the wet-tissue response: clearcoat for the moist epicardial sheen, sheen for soft-tissue
 * falloff, and occlusion applied to the reflected environment so grooves and cavities do not glow.
 */
import { BackSide, Color, DoubleSide, MeshPhysicalMaterial } from "three";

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
  fat: { roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.25, sheenRoughness: 0.5, sheenColour: "#fff1c8" },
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

/** Vertex colour RGB as albedo; vertex alpha as baked occlusion of the reflected environment (never as opacity). */
export const bakedColourPatch: ShaderPatch = (shader) => {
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
	reflectedLight.indirectSpecular *= bakedAO * bakedAO;
	#if defined( USE_CLEARCOAT )
		clearcoatSpecularIndirect *= bakedAO * bakedAO;
	#endif
	#if defined( USE_SHEEN )
		sheenSpecularIndirect *= bakedAO;
	#endif`
    );
};

export function tissueMaterial(tissue: string | undefined, patches: ShaderPatch[] = []): MeshPhysicalMaterial {
  const look = TISSUE_LOOKS[tissue ?? ""] ?? MUSCLE;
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
  material.customProgramCacheKey = () => `tissue:${all.length}`;
  return material;
}
