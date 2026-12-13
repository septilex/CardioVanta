/**
 * The realism heart's beat (M5): a simplified illustration of the cardiac cycle, not a simulation.
 *
 * One deformation field, evaluated in the vertex shader from each vertex's rest position, moves every structure the
 * same way (walls, fat, vessels and the constructed interior), so nothing separates while the heart moves:
 * - ventricular systole: the atrioventricular plane descends toward the (almost still) apex, the ventricular walls
 *   move inward with the inner wall moving more than the outer (so the wall thickens), and the ventricles twist (apex
 *   one way, base the other);
 * - atrial systole, just before the next ventricular systole: the atria contract a little toward their centre;
 * - the great vessels follow the base only near it; the arch and its branches stay still.
 * The frame (apex, base centre, atrial centre) is measured on the model; amplitudes are textbook orders of magnitude,
 * exaggerated nowhere. Normals are not recomputed (the motion is small).
 */
import type { ShaderPatch } from "./tissue";

export const BEAT = {
  bpm: 72,
  /** Base-to-apex shortening at peak systole (metres). Textbook mitral annular excursion is about 12–15 mm. */
  descentM: 0.01,
  /** Inward motion of the outer wall and extra inward motion of the inner wall at peak systole (metres). */
  outerInwardM: 0.0016,
  innerInwardM: 0.0034,
  /** Twist at peak systole (radians): apex one way, base the other. */
  apexTwistRad: 0.1,
  baseTwistRad: -0.04,
  /** Fraction of the distance to the atrial centre the atrial walls move at peak atrial systole. */
  atrialContraction: 0.06,
  speeds: [0.5, 1, 1.5] as const,
} as const;

export type BeatPhase = "ventricular-systole" | "diastole" | "atrial-systole";

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Activation curves over one cycle, phase in [0, 1) starting at the onset of ventricular systole (the QRS complex):
 * ventricular contraction rises over the first fifth and relaxes by about half the cycle; the atria contract in the
 * last part of diastole.
 */
export function cycle(phase: number): { ventricular: number; atrial: number; phase: BeatPhase } {
  const p = ((phase % 1) + 1) % 1;
  const ventricular = smoothstep(0, 0.18, p) * (1 - smoothstep(0.3, 0.5, p));
  const atrial = smoothstep(0.8, 0.88, p) * (1 - smoothstep(0.92, 1, p));
  const name: BeatPhase = p < 0.4 ? "ventricular-systole" : p >= 0.8 ? "atrial-systole" : "diastole";
  return { ventricular, atrial, phase: name };
}

export const BEAT_PHASE_LABELS: Record<BeatPhase, string> = {
  "ventricular-systole": "Ventricular systole",
  diastole: "Diastole",
  "atrial-systole": "Atrial systole",
};

export interface BeatUniforms {
  beatVentricular: { value: number };
  beatAtrial: { value: number };
  beatApex: { value: [number, number, number] };
  beatBase: { value: [number, number, number] };
  beatAtria: { value: [number, number, number] };
}

export function beatUniforms(apex: [number, number, number], base: [number, number, number], atria: [number, number, number]): BeatUniforms {
  return {
    beatVentricular: { value: 0 },
    beatAtrial: { value: 0 },
    beatApex: { value: apex },
    beatBase: { value: base },
    beatAtria: { value: atria },
  };
}

const f = (x: number) => x.toFixed(5);

/** GLSL for the deformation: the offset (model space) of a vertex at rest position p. */
export const BEAT_GLSL = `
uniform float beatVentricular;
uniform float beatAtrial;
uniform vec3 beatApex;
uniform vec3 beatBase;
uniform vec3 beatAtria;
vec3 beatOffset( vec3 p ) {
	vec3 axis = beatBase - beatApex;
	float len = length( axis );
	vec3 u = axis / len;
	vec3 d = p - beatApex;
	float along = dot( d, u );
	float z = along / len;
	vec3 radial = d - u * along;
	float r = length( radial );
	float below = 1.0 - smoothstep( 0.95, 1.15, z );
	// The atrioventricular plane descends toward the apex; above it the motion fades within a few centimetres.
	float follow = z <= 1.0 ? clamp( z, 0.0, 1.0 ) : exp( -( z - 1.0 ) * len / 0.025 );
	vec3 off = -u * ( ${f(BEAT.descentM)} * beatVentricular * follow );
	// Inward motion, larger near the cavity than at the outer wall: the wall thickens.
	float inward = ( ${f(BEAT.outerInwardM)} + ${f(BEAT.innerInwardM)} * ( 1.0 - smoothstep( 0.012, 0.032, r ) ) )
		* beatVentricular * below * smoothstep( 0.0, 0.25, z ) * min( 1.0, r / 0.004 );
	if ( r > 1e-6 ) off -= radial / r * inward;
	// Twist about the long axis.
	float angle = beatVentricular * below * ( ${f(BEAT.apexTwistRad)} * ( 1.0 - clamp( z, 0.0, 1.0 ) ) + ${f(BEAT.baseTwistRad)} * clamp( z, 0.0, 1.0 ) );
	off += radial * ( cos( angle ) - 1.0 ) + cross( u, radial ) * sin( angle );
	// Atrial systole: the atria draw in toward their centre.
	vec3 toAtria = beatAtria - p;
	float atrium = smoothstep( 0.95, 1.1, z ) * ( 1.0 - smoothstep( 0.03, 0.05, length( toAtria ) ) );
	off += toAtria * ( ${f(BEAT.atrialContraction)} * beatAtrial * atrium );
	return off;
}
`;

/** The deformation as a shader patch, sharing `uniforms` (by reference) with every material it is applied to. */
export function beatPatch(uniforms: BeatUniforms): ShaderPatch {
  return (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${BEAT_GLSL}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\ttransformed += beatOffset( position );");
  };
}
