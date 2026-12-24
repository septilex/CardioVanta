import { Vector3 } from "three";
import { WALLS, type WallAxes } from "../../lvWalls";
import type { ShaderPatch } from "./tissue";

/** How strongly each wall is lit (WALL_ORDER), shared by the left ventricle and the septum. */
export type WallAmounts = { value: Vector3 };

const glsl = (v: readonly number[]) => `vec3( ${v.map((n) => n.toFixed(6)).join(", ")} )`;

/**
 * Lights regions of the left ventricle's wall. Colours the finished, shaded tissue, so its relief stays visible; with
 * every amount at 0 the pixel is left exactly as it was. Needs the studio look (it reads the rest position vStudio).
 */
export function wallPatch(amounts: WallAmounts, axes: WallAxes): ShaderPatch {
  // The three edges between the walls; the circle closes at the septum's lower edge.
  const [low, front, side] = [WALLS.front_septal.from, WALLS.lateral.from, WALLS.inferior.from].map((d) => d.toFixed(1));
  return (shader) => {
    shader.uniforms.wallLit = amounts;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 wallLit;").replace(
      "#include <opaque_fragment>",
      `if ( wallLit.x + wallLit.y + wallLit.z > 0.0 ) {
		vec3 wp = vStudio - ${glsl(axes.apex)};
		float wa = degrees( atan( dot( wp, ${glsl(axes.ninety)} ), dot( wp, ${glsl(axes.zero)} ) ) );
		if ( wa < ${low} ) wa += 360.0;
		const float soft = 4.0;
		float toLateral = smoothstep( ${front} - soft, ${front} + soft, wa );
		float toInferior = smoothstep( ${side} - soft, ${side} + soft, wa );
		float toSeptum = smoothstep( ${low} + 360.0 - soft, ${low} + 360.0, wa ); // all the way round, back at the septum
		vec3 share = vec3( toInferior * ( 1.0 - toSeptum ), 1.0 - toLateral + toSeptum, toLateral * ( 1.0 - toInferior ) );
		float lit = clamp( dot( share, wallLit ), 0.0, 1.0 );
		float light = dot( outgoingLight, vec3( 0.35, 0.45, 0.2 ) );
		outgoingLight = mix( outgoingLight, vec3( 0.06, 0.2, 0.62 ) * ( 0.35 + 3.2 * light ), lit * 0.72 );
	}
	#include <opaque_fragment>`
    );
  };
}
