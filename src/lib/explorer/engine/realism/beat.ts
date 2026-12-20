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
 * exaggerated nowhere. Normals are re-derived from the deformation (beatNormal), so the lighting follows the motion.
 *
 * One clock (cycle) drives everything: the deformation, the valves (open or closed, which also swing the leaflets in
 * the viewer) and the blood-flow particles, which never cross a closed valve (flow.ts). Timing at 72 bpm (0.83 s per
 * beat; simplified from textbook Wiggers-diagram values): isovolumic contraction 0.05 s, ejection 0.25 s, isovolumic
 * relaxation 0.07 s, then filling, ending with the atrial contraction just before the next systole.
 */
// Motion reference https://pmc.ncbi.nlm.nih.gov/articles/PMC2929230/
// Phase ordering follows the Wiggers diagram cited in docs/living-heart/AUDIT.md.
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
  speeds: [0.25, 0.5, 1] as const,
} as const;

export type BeatPhase = "isovolumic-contraction" | "ejection" | "isovolumic-relaxation" | "filling" | "atrial-systole";

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Phase boundaries (fractions of the cycle, 0 = onset of ventricular systole, the QRS complex). */
export const CYCLE = {
  ejectionStart: 0.06,
  ejectionEnd: 0.36,
  fillingStart: 0.44,
  atrialStart: 0.84,
} as const;

export interface CycleState {
  /** Ventricular contraction, 0 (relaxed) to 1 (peak systole). */
  ventricular: number;
  /** Atrial contraction, 0 to 1. */
  atrial: number;
  /** Openness of the atrioventricular (mitral, tricuspid) and semilunar (aortic, pulmonary) valves, 0 to 1. */
  av: number;
  sl: number;
  phase: BeatPhase;
}

/** Where the heart is in its cycle at phase p in [0, 1). */
export function cycle(phase: number): CycleState {
  const p = ((phase % 1) + 1) % 1;
  const { ejectionStart, ejectionEnd, fillingStart, atrialStart } = CYCLE;
  const ventricular = smoothstep(0, 0.31, p) * (1 - smoothstep(0.355, 0.625, p));
  const atrial = smoothstep(0.84, 0.955, p) * (1 - smoothstep(0.955, 1, p));
  // Valves: the AV valves close at the start of systole and open at the end of isovolumic relaxation; the semilunar
  // valves are open during ejection only.
  const av = smoothstep(fillingStart, fillingStart + 0.04, p) * (1 - smoothstep(0.975, 1, p));
  const sl = smoothstep(ejectionStart, ejectionStart + 0.03, p) * (1 - smoothstep(ejectionEnd - 0.03, ejectionEnd, p));
  const name: BeatPhase =
    p < ejectionStart ? "isovolumic-contraction" : p < ejectionEnd ? "ejection" : p < fillingStart ? "isovolumic-relaxation" : p < atrialStart ? "filling" : "atrial-systole";
  return { ventricular, atrial, av, sl, phase: name };
}

export const BEAT_PHASE_LABELS: Record<BeatPhase, string> = {
  "isovolumic-contraction": "Systole: all valves closed",
  ejection: "Systole: ejection",
  "isovolumic-relaxation": "Diastole: all valves closed",
  filling: "Diastole: filling",
  "atrial-systole": "Diastole: atrial contraction",
};

export interface BeatUniforms {
  beatPulse: { value: number };
  beatStudio: { value: number };
  beatVentricular: { value: number };
  beatAtrial: { value: number };
  beatApex: { value: [number, number, number] };
  beatBase: { value: [number, number, number] };
  beatAtria: { value: [number, number, number] };
}

export function beatUniforms(apex: [number, number, number], base: [number, number, number], atria: [number, number, number]): BeatUniforms {
  return {
    beatPulse: { value: 0 },
    beatStudio: { value: 0 },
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
uniform float beatPulse;
uniform float beatStudio;
uniform float beatVentricular;
uniform float beatAtrial;
uniform vec3 beatApex;
uniform vec3 beatBase;
uniform vec3 beatAtria;
// Compact spatial fields keep the attached tissue and coronary branches together.
vec3 squeeze(vec3 d) {
	return -d * (1. - smoothstep(.015, .044, length(d)));
}
vec3 pulseRoot(vec3 p, vec3 a, vec3 b) {
	vec3 v = b - a;
	float t = dot(p - a,v) / dot(v,v);
	vec3 d = p - a - v * t;
	return d * (1. - smoothstep(.011,.022,length(d))) * smoothstep(-.18,.15,t) * (1.-smoothstep(.68,1.18,t));
}
vec3 beatOffset( vec3 p ) {
	if (beatVentricular + beatAtrial + beatPulse < .00001) return vec3(0.);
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
	if (beatStudio > .5) {
		vec3 ra = p - vec3(-.033,.002,.005);
		vec3 la = p - vec3(.001,.010,-.017);
		float chambers = min(length(ra),length(la));
		off *= mix(.28,1.,smoothstep(.012,.040,chambers));
		off += (squeeze(ra) + squeeze(la)) * (.133 * beatAtrial);
		off += beatPulse * .095 * (pulseRoot(p, vec3(-.004,.012,-.001),vec3(-.014,.066,.004))
			+ pulseRoot(p,vec3(.006,.019,.025),vec3(.009,.046,-.012)));
	}
	return off;
}
// The normal after deformation: two short tangents through the rest point, deformed, crossed.
vec3 beatNormal( vec3 p, vec3 n ) {
	if ( beatVentricular + beatAtrial + beatPulse < 1e-4 ) return n;
	vec3 t1 = normalize( abs( n.y ) < 0.9 ? cross( n, vec3( 0.0, 1.0, 0.0 ) ) : cross( n, vec3( 1.0, 0.0, 0.0 ) ) );
	vec3 t2 = cross( n, t1 );
	const float e = 0.0006;
	vec3 o = beatOffset( p );
	vec3 d1 = t1 * e + beatOffset( p + t1 * e ) - o;
	vec3 d2 = t2 * e + beatOffset( p + t2 * e ) - o;
	vec3 m = cross( d1, d2 );
	return dot( m, n ) < 0.0 ? -normalize( m ) : normalize( m );
}
`;

/** The deformation as a shader patch, sharing `uniforms` (by reference) with every material it is applied to. */
export function beatPatch(uniforms: BeatUniforms): ShaderPatch {
  return (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${BEAT_GLSL}`)
      .replace("#include <morphtarget_vertex>", "#include <morphtarget_vertex>\n\ttransformed += beatOffset( transformed );")
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n\tobjectNormal = beatNormal( position, objectNormal );");
  };
}
