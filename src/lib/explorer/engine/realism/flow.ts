/**
 * The realism heart's blood flow: a simplified educational animation, not a haemodynamic simulation. Particles move
 * along constructed centrelines (tools/heart-realism/flow.mjs) in the direction of flow, coloured by oxygenation (red:
 * oxygenated, blue: deoxygenated), drawn as short streaks along their direction of travel, fading in where a route
 * starts and out where it ends.
 *
 * One clock drives them and the heart (beat.ts: cycle): speeds follow the cycle, and no particle ever crosses a closed
 * valve. Blood waiting behind a closed atrioventricular valve gathers in the atrium (and behind a closed semilunar
 * valve in the ventricle) until it opens:
 * - into the atria and through the atrioventricular valves in diastole (early filling, then the atrial kick);
 * - out through the semilunar valves into the great arteries during ejection;
 * - in the coronary arteries mostly in diastole (the contracting wall squeezes them in systole), and out of the
 *   cardiac veins mostly in systole.
 * Particles deform with the heart (the same field as the tissue) and are depth-tested like everything else; while flow
 * is shown the walls become a see-through shell (realism/tissue.ts, x-ray) so the streams inside can be followed.
 */
import { Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, NormalBlending, ShaderMaterial } from "three";
import { BEAT_GLSL, cycle, type BeatUniforms } from "./beat";

/** Flow routes for the v1 realism heart (kept with the v1 asset). */
export const FLOW_ROUTES_URL = "/models/explorer/heart-male-realism-flow.a853a071bc.json";
/** Flow routes for the v2 heart (written by tools/heart-realism/flow.mjs, which updates this name). */
export const FLOW_ROUTES_URL_V2 = "/models/explorer/heart-male-realism-v2-flow.0c0fa624c3.json";
export const flowRoutesUrl = (modelUrl: string) => (modelUrl.includes("heart-anatomy-v3") ? "/models/explorer/heart-flow-v3.json" : modelUrl.includes("heart-male-realism-v2") ? FLOW_ROUTES_URL_V2 : FLOW_ROUTES_URL);

export type FlowGroup = "chambers" | "coronary";

export const FLOW = {
  /** Particles per group. */
  count: { chambers: 1400, coronary: 1100 } as Record<FlowGroup, number>,
  /** Mean distance a particle moves per beat (m). */
  perBeatM: { chambers: 0.085, coronary: 0.045 } as Record<FlowGroup, number>,
  /** Streak width (m). */
  sizeM: { chambers: 0.0011, coronary: 0.0011 } as Record<FlowGroup, number>,
  /** Share of the lumen radius particles spread over. */
  spread: { chambers: 0.6, coronary: 0.4 } as Record<FlowGroup, number>,
  /** Streak length: per unit of relative speed, and its limits (m). */
  streakM: { per: 0.0042, min: 0.0018, max: 0.01 },
  /** Distance over which particles fade in and out at the ends of a route (m). */
  fadeM: 0.006,
  red: "#e23a4c",
  blue: "#4a78ec",
  /** Coronary streams are lightened so they read inside the (red and blue) vessel walls. */
  coronaryLift: 0.38,
};

interface RouteJson {
  id: string;
  colour: "red" | "blue";
  group: FlowGroup;
  weight: number;
  points: number[];
  radii: number[];
  kinds: number[];
}

export interface FlowJson {
  schemaVersion: number;
  routes: RouteJson[];
}

interface Route {
  colour: Color;
  points: Float32Array;
  radii: Float32Array;
  kinds: Uint8Array;
  /** Fraction along the ventricle segment it belongs to (kind ventricle only). */
  through: Float32Array;
  cum: Float32Array;
  length: number;
  /** Where the route crosses an atrioventricular and a semilunar valve (m along it), or -1. */
  avAt: number;
  slAt: number;
  /** Parallel-transported frame per point (two unit normals). */
  n1: Float32Array;
  n2: Float32Array;
}

export async function loadFlowRoutes(url = FLOW_ROUTES_URL): Promise<FlowJson | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return (await response.json()) as FlowJson;
  } catch {
    return null;
  }
}

// ─── Cycle-synced speed ───

const bump = (p: number, c: number, w: number) => {
  let d = Math.abs(p - c);
  d = Math.min(d, 1 - d);
  return Math.exp(-((d / w) ** 2));
};

/** Relative speed profiles over the cycle (phase 0..1, ventricular systole first), each normalised to mean 1. */
const RAW: Record<string, (p: number) => number> = {
  // veins and atria: venous return in ventricular systole (S wave) and early diastole (D wave)
  inflow: (p) => 0.3 + 0.8 * bump(p, 0.22, 0.08) + 1.2 * bump(p, 0.5, 0.06) + 0.6 * bump(p, 0.89, 0.035),
  // ventricular filling (E wave, then the atrial kick)
  filling: (p) => 0.12 + 1.5 * bump(p, 0.52, 0.06) + 0.9 * bump(p, 0.9, 0.035),
  // ejection, with a little diastolic run-off in the arteries
  ejection: (p) => 0.05 + 2.4 * bump(p, 0.18, 0.07),
  outflow: (p) => 0.12 + 2.2 * bump(p, 0.18, 0.07),
  // coronary arteries fill mainly in diastole (the left especially); veins empty mainly in systole
  coronaryArtery: (p) => 0.2 + 1.1 * bump(p, 0.62, 0.16),
  coronaryVein: (p) => 0.4 + 1.0 * bump(p, 0.2, 0.08),
};
const PROFILE: Record<string, (p: number) => number> = {};
for (const [name, fn] of Object.entries(RAW)) {
  let mean = 0;
  for (let i = 0; i < 400; i++) mean += fn(i / 400) / 400;
  PROFILE[name] = (p) => fn(p) / mean;
}

/** Speed factor at phase p for a point of `kind` (`through`: fraction along the ventricle, inflow to outflow). */
export function flowSpeed(kind: number, through: number, p: number): number {
  switch (kind) {
    case 0:
      return PROFILE.inflow(p);
    case 1:
      return PROFILE.filling(p) * (1 - through) + PROFILE.ejection(p) * through;
    case 2:
      return PROFILE.outflow(p);
    case 3:
      return PROFILE.coronaryArtery(p);
    default:
      return PROFILE.coronaryVein(p);
  }
}

// ─── Particles ───

/**
 * One streak per particle: a quad from its tail to its head, built in screen space so its width stays the same at any
 * angle, with round, soft ends and the head brighter than the tail.
 */
const VERTEX = /* glsl */ `
#include <common>
${BEAT_GLSL}
#include <clipping_planes_pars_vertex>
attribute vec2 corner;
attribute vec3 head;
attribute vec3 tail;
attribute vec3 tint;
attribute float size;
attribute float fade;
uniform float pointScale;
uniform float sizeM;
uniform float tailWidth;
uniform vec2 resolution;
varying vec3 vTint;
varying vec2 vLocal;
varying float vLength;
varying float vFade;
void main() {
	vec4 mh = modelViewMatrix * vec4( head + beatOffset( head ), 1.0 );
	vec4 mt = modelViewMatrix * vec4( tail + beatOffset( tail ), 1.0 );
	vec4 ch = projectionMatrix * mh;
	vec4 ct = projectionMatrix * mt;
	vec2 sh = ch.xy / ch.w * resolution * 0.5;
	vec2 st = ct.xy / ct.w * resolution * 0.5;
	vec2 d = sh - st;
	float len = length( d );
	vec2 dir = len > 1e-3 ? d / len : vec2( 1.0, 0.0 );
	float width = max( 1.3, sizeM * size * pointScale / max( 1e-4, -mh.z ) );
	vec4 mvPosition = mix( mt, mh, corner.x );
	vec4 clip = mix( ct, ch, corner.x );
	vec2 offset = vec2( -dir.y, dir.x ) * corner.y * width * 0.5 * mix( tailWidth, 1.0, corner.x ) + dir * ( corner.x * 2.0 - 1.0 ) * width * 0.5;
	clip.xy += offset / ( resolution * 0.5 ) * clip.w;
	gl_Position = clip;
	vTint = tint;
	vFade = fade;
	vLength = len / width;
	vLocal = vec2( mix( -0.5, vLength + 0.5, corner.x ), corner.y * 0.5 );
	#include <clipping_planes_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform float opacity;
uniform float lift;
uniform float tailWidth;
varying vec3 vTint;
varying vec2 vLocal;
varying float vLength;
varying float vFade;
void main() {
	#include <clipping_planes_fragment>
	float dx = max( 0.0, max( -vLocal.x, vLocal.x - vLength ) );
	float r = length( vec2( dx, vLocal.y ) ) * 2.0;
	if ( r > 1.0 ) discard;
	float along = vLength > 0.0 ? clamp( vLocal.x / vLength, 0.0, 1.0 ) : 1.0;
	bool comet = tailWidth < 1.0;
	float alpha = ( 1.0 - smoothstep( comet ? 0.3 : 0.56, 1.0, r ) ) * ( comet ? along * ( 2.0 - along ) : mix( 0.48, 1.0, along ) ) * mix( vFade, 1.0, lift );
	// Lighter than the shaded walls of an opened cavity, so the stream stands out from them.
	vec3 colour = min( vTint + lift * vec3( .45, .5, .25 ), 1.0 );
	colour = mix( colour, vec3( 1.0 ), ( comet ? 0.14 : 0.29 ) * along * ( 1.0 - r ) );
	gl_FragColor = vec4( colour, opacity * alpha );
	#include <colorspace_fragment>
}
`;

/** The v3 heart's stream: how it is spaced, in beats of blood volume (one beat's worth is 1) and metres. */
const STREAM = {
  /** Parcels, on a wide screen and on a phone. */
  count: 5200,
  countSmall: 2600,
  /** Beats of blood on the way through an atrium, left in a ventricle after it has emptied, and on the way out. */
  atrium: 1.35,
  residual: 1.13,
  artery: 0.95,
  /** How strongly parcels gather into one bolus per beat (0 to 1), and the part of the beat's inflow it centres on. */
  bunch: 0.62,
  bolus: 0.63,
  /** Share of the lumen the stream fills. */
  spread: 0.86,
  /** A streak spans this much of a beat, within these lengths. */
  trailBeats: 0.02,
  minM: 0.0019,
  maxM: 0.0085,
} as const;

interface StreamTime {
  /** Beats of blood that have entered the ventricles so far, and what they hold now. */
  filled: number;
  volume: number;
  sin: number;
  cos: number;
  turnSin: number;
  turnCos: number;
}

/** The stream at `time` (beats). Repeats every four beats, like the eddies, so the loop has no seam. */
function streamAt(time: number): StreamTime {
  const beat = Math.floor(time);
  const p = time - beat;
  const ramp = (a: number, b: number) => {
    const t = Math.max(0, Math.min(1, (p - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const incoming = 0.74 * ramp(0.485, 0.706) + 0.26 * ramp(0.84, 0.968);
  const outgoing = ramp(0.094, 0.326);
  const around = time * Math.PI * 2;
  return {
    filled: beat + incoming,
    volume: STREAM.residual + 1 + (incoming - outgoing),
    sin: Math.sin(around / 2),
    cos: Math.cos(around / 2),
    turnSin: Math.sin(around / 4),
    turnCos: Math.cos(around / 4),
  };
}

interface Layer {
  routes: Route[];
  /** Per particle: route, position along it (m), cached segment, lateral offset (unit disc). */
  route: Uint16Array;
  s: Float32Array;
  seg: Uint32Array;
  ox: Float32Array;
  oy: Float32Array;
  /** The parcel's place in the repeating stream (beats; v3 only). */
  stream: Float32Array;
  geometry: InstancedBufferGeometry;
  head: InstancedBufferAttribute;
  tail: InstancedBufferAttribute;
  fade: InstancedBufferAttribute;
  mesh: Mesh;
  material: ShaderMaterial;
}

export class FlowParticles {
  readonly group = new Group();
  private readonly layers = new Map<FlowGroup, Layer>();
  private readonly shown: Record<FlowGroup, boolean> = { chambers: false, coronary: false };

  private readonly studio: boolean;
  private turns = 0;

  constructor(data: FlowJson, beat: BeatUniforms) {
    this.studio = data.schemaVersion === 3;
    this.group.name = "realism-flow";
    for (const group of ["chambers", "coronary"] as FlowGroup[]) {
      const mine = data.routes.filter((r) => r.group === group);
      if (mine.length) this.layers.set(group, makeLayer(group, mine, beat));
    }
    for (const layer of this.layers.values()) {
      layer.mesh.visible = false;
      this.group.add(layer.mesh);
    }
    // Place every particle (and its streak) for the resting pose.
    if (this.studio) this.pose(.82);
    else for (const group of this.layers.keys()) this.update(group, 0, 0);
  }

  /** Every particle material (they take the section's clipping plane). */
  get materials(): ShaderMaterial[] {
    return [...this.layers.values()].map((l) => l.material);
  }

  isShown(group: FlowGroup): boolean {
    return this.shown[group];
  }

  setShown(group: FlowGroup, on: boolean) {
    this.shown[group] = on;
    const layer = this.layers.get(group);
    if (layer) layer.mesh.visible = on;
  }

  get anyShown(): boolean {
    return this.shown.chambers || this.shown.coronary;
  }

  /** Pixels per metre at unit distance (streak width), and the drawing buffer's size in pixels. */
  setViewport(pointScale: number, width: number, height: number) {
    for (const m of this.materials) {
      m.uniforms.pointScale.value = pointScale;
      (m.uniforms.resolution.value as [number, number])[0] = width;
      (m.uniforms.resolution.value as [number, number])[1] = height;
    }
  }

  // Outside, only a hint shines through the walls. In a section, the real cut
  // plane and depth buffer hide the removed stream and everything behind tissue.
  section(inside: boolean) {
    if (!this.studio) return;
    for (const layer of this.layers.values()) {
      layer.material.depthTest = inside;
      layer.material.uniforms.opacity.value = inside ? 0.95 : 0.11;
			layer.material.uniforms.lift.value = inside ? 0.25 : 0;
      layer.material.uniforms.sizeM.value = inside ? 0.0006 : 0.00045;
    }
  }

  /**
   * Each seed is a parcel in a repeating stream of four beats. Two cumulative volume curves place it upstream, between
   * the valves or downstream; each is flat for the whole time its valve is closed, so nothing crosses a shut valve and
   * nothing piles up. Parcels are bunched into one bolus per beat that passes each valve while it is widest open. With
   * the valves shut only a slow eddy remains. A streak runs from where its parcel was a moment ago to where it is.
   */
  pose(phase: number) {
    const layer = this.layers.get("chambers");
    if (!this.studio || !layer) return;
    const { route, routes, ox, oy, stream, seg } = layer;
    const head = layer.head.array as Float32Array;
    const tail = layer.tail.array as Float32Array;
    const fade = layer.fade.array as Float32Array;
    const time = this.turns + phase;
    const now = streamAt(time);
    const then = streamAt(time - STREAM.trailBeats);
    const moved = now.filled - then.filled;
    const { av, sl } = cycle(phase);
    const at = (r: Route, u: number, t: StreamTime, i: number) => {
      const eddy = t.sin * ox[i] + t.cos * oy[i];
      if (u < 0) {
        const part = Math.max(0, 1 + u / STREAM.atrium);
        return r.avAt * Math.min(1, part + 0.09 * eddy * part * (1 - part));
      }
      if (u > t.volume) return Math.min(r.length, r.slAt + ((r.length - r.slAt) * (u - t.volume)) / STREAM.artery);
      const part = u / t.volume;
      return r.avAt + (r.slAt - r.avAt) * (part + 0.16 * eddy * part * (1 - part));
    };
    const put = (r: Route, k: number, s: number, t: StreamTime, i: number, out: Float32Array) => {
      // Alternate parcels turn opposite ways, so the stream does not read as one rigid spinning rod.
      const sin = i & 1 ? t.turnSin : -t.turnSin;
      place(r, k, s, STREAM.spread * (ox[i] * t.turnCos - oy[i] * sin), STREAM.spread * (ox[i] * sin + oy[i] * t.turnCos), out, i);
    };
    for (let i = 0; i < route.length; i++) {
      const r = routes[route[i]];
      const u = ((((stream[i] + now.filled + STREAM.atrium) % 4) + 4) % 4) - STREAM.atrium;
      const s = at(r, u, now, i);
      let k = seg[i];
      while (k < r.cum.length - 2 && r.cum[k + 1] < s) k++;
      while (k && r.cum[k] > s) k--;
      seg[i] = k;
      const trail = at(r, u - moved, then, i);
      let j = k;
      while (j && r.cum[j] > trail) j--;
      while (j < r.cum.length - 2 && r.cum[j + 1] < trail) j++;
      put(r, k, s, now, i, head);
      put(r, j, trail, then, i, tail);
      // Always a streak, never a dot: a slow parcel keeps a short one along its way, and shows fainter.
      const h = 3 * i;
      const dx = head[h] - tail[h];
      const dy = head[h + 1] - tail[h + 1];
      const dz = head[h + 2] - tail[h + 2];
      const length = Math.hypot(dx, dy, dz);
      const scale = length > 1e-7 ? Math.min(STREAM.maxM, Math.max(STREAM.minM, length)) / length : 0;
      tail[h] = head[h] - dx * scale;
      tail[h + 1] = head[h + 1] - dy * scale;
      tail[h + 2] = head[h + 2] - dz * scale;
      const gate = Math.min(1, av + Math.abs(s - r.avAt) / 0.006, sl + Math.abs(s - r.slAt) / 0.005);
      fade[i] = Math.max(0, Math.min(1, s / 0.008, (r.length - s) / 0.01)) * gate * (0.42 + 0.58 * Math.min(1, length / 0.004));
    }
    layer.head.needsUpdate = layer.tail.needsUpdate = layer.fade.needsUpdate = true;
  }

  /** Moves the shown particles on by `dPhase` of a beat, at phase `phase`. */
  advance(phase: number, dPhase: number) {
    if (dPhase <= 0) return;
    if (this.studio) {
      if (phase+dPhase>=1) this.turns = (this.turns+1)%4;
      if (this.anyShown) this.pose((phase+dPhase)%1);
      return;
    }
    for (const group of this.layers.keys()) if (this.shown[group]) this.update(group, phase, dPhase);
  }

  private update(group: FlowGroup, phase: number, dPhase: number) {
    const layer = this.layers.get(group)!;
    const perBeat = FLOW.perBeatM[group];
    const spread = FLOW.spread[group];
    const { route, s, seg, ox, oy, routes } = layer;
    const head = layer.head.array as Float32Array;
    const tail = layer.tail.array as Float32Array;
    const fade = layer.fade.array as Float32Array;
    const now = cycle(phase);
    const avOpen = now.av > 0.5;
    const slOpen = now.sl > 0.5;
    for (let i = 0; i < s.length; i++) {
      const r = routes[route[i]];
      let k = seg[i];
      const speed = flowSpeed(r.kinds[k], r.through[k], phase);
      let next = s[i] + perBeat * dPhase * speed;
      // Never across a closed valve: wait just short of it (a little scatter, so waiting blood does not stack exactly).
      const hold = 0.0008 + 0.0025 * ((i * 0.618) % 1);
      if (!avOpen && r.avAt > 0 && s[i] <= r.avAt && next > r.avAt - hold) next = Math.max(s[i], r.avAt - hold);
      if (!slOpen && r.slAt > 0 && s[i] <= r.slAt && next > r.slAt - hold) next = Math.max(s[i], r.slAt - hold);
      // a waiting particle shows as a dot; a moving one as a streak in proportion to its speed
      const moving = next - s[i] < perBeat * dPhase * speed * 0.5 ? 0 : speed;
      s[i] = next;
      if (s[i] >= r.length) {
        s[i] -= r.length;
        k = 0;
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random());
        ox[i] = Math.cos(a) * d;
        oy[i] = Math.sin(a) * d;
      }
      while (k < r.cum.length - 2 && r.cum[k + 1] < s[i]) k++;
      while (k > 0 && r.cum[k] > s[i]) k--;
      seg[i] = k;
      place(r, k, s[i], ox[i] * spread, oy[i] * spread, head, i);
      const length = Math.min(FLOW.streakM.max, Math.max(FLOW.streakM.min, FLOW.streakM.per * moving));
      const st = Math.max(0, s[i] - length);
      let kt = k;
      while (kt > 0 && r.cum[kt] > st) kt--;
      place(r, kt, st, ox[i] * spread, oy[i] * spread, tail, i);
      fade[i] = Math.min(1, s[i] / FLOW.fadeM, (r.length - s[i]) / FLOW.fadeM);
    }
    layer.head.needsUpdate = true;
    layer.tail.needsUpdate = true;
    layer.fade.needsUpdate = true;
  }

  dispose() {
    for (const layer of this.layers.values()) {
      layer.geometry.dispose();
      layer.material.dispose();
    }
  }
}

function toRoute(json: RouteJson): Route {
  const n = json.radii.length;
  const points = Float32Array.from(json.points);
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const dx = points[3 * i] - points[3 * i - 3];
    const dy = points[3 * i + 1] - points[3 * i - 2];
    const dz = points[3 * i + 2] - points[3 * i - 1];
    cum[i] = cum[i - 1] + Math.hypot(dx, dy, dz);
  }
  const kinds = Uint8Array.from(json.kinds);
  // fraction along each run of ventricle points
  const through = new Float32Array(n);
  for (let i = 0; i < n; ) {
    if (kinds[i] !== 1) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && kinds[j + 1] === 1) j++;
    for (let k = i; k <= j; k++) through[k] = j > i ? (cum[k] - cum[i]) / (cum[j] - cum[i]) : 0;
    i = j + 1;
  }
  // The valves: where the route passes from atrium to ventricle (inflow -> ventricle) and from ventricle to great
  // artery (ventricle -> outflow).
  let avAt = -1;
  let slAt = -1;
  for (let i = 1; i < n; i++) {
    if (kinds[i - 1] === 0 && kinds[i] === 1 && avAt < 0) avAt = cum[i];
    if (kinds[i - 1] === 1 && kinds[i] === 2 && slAt < 0) slAt = cum[i];
  }
  // parallel transport
  const n1 = new Float32Array(3 * n);
  const n2 = new Float32Array(3 * n);
  let prev: V3 | null = null;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const t = unit([points[3 * b] - points[3 * a], points[3 * b + 1] - points[3 * a + 1], points[3 * b + 2] - points[3 * a + 2]]);
    let u: V3;
    if (!prev) u = Math.abs(t[1]) < 0.9 ? cross(t, [0, 1, 0]) : cross(t, [1, 0, 0]);
    else u = sub(prev, scale(t, dot(prev, t)));
    u = unit(u);
    n1.set(u, 3 * i);
    n2.set(cross(t, u), 3 * i);
    prev = u;
  }
  return {
    colour: new Color(json.colour === "red" ? FLOW.red : FLOW.blue),
    points,
    radii: Float32Array.from(json.radii),
    kinds,
    through,
    cum,
    length: cum[n - 1],
    avAt,
    slAt,
    n1,
    n2,
  };
}

function place(r: Route, k: number, s: number, ox: number, oy: number, out: Float32Array, i: number) {
  const seg = r.cum[k + 1] - r.cum[k] || 1;
  const f = Math.min(1, Math.max(0, (s - r.cum[k]) / seg));
  const rad = r.radii[k] + (r.radii[k + 1] - r.radii[k]) * f;
  for (let c = 0; c < 3; c++) {
    const p = r.points[3 * k + c] + (r.points[3 * k + 3 + c] - r.points[3 * k + c]) * f;
    out[3 * i + c] = p + rad * (ox * r.n1[3 * k + c] + oy * r.n2[3 * k + c]);
  }
}

function makeLayer(group: FlowGroup, json: RouteJson[], beat: BeatUniforms): Layer {
  const routes = json.map(toRoute);
  const studio = beat.beatStudio.value > 0;
  const total = studio ? (window.innerWidth < 600 ? STREAM.countSmall : STREAM.count) : FLOW.count[group];
  // particles in proportion to each route's share of the flow times its length (chambers), or its weight (coronary,
  // where the weight already holds length and calibre)
  const share = json.map((j, i) => (group === "chambers" ? j.weight * routes[i].length : j.weight));
  const sum = share.reduce((a, b) => a + b, 0);
  const counts = share.map((w) => Math.max(4, Math.round((total * w) / sum)));
  const count = counts.reduce((a, b) => a + b, 0);
  const route = new Uint16Array(count);
  const s = new Float32Array(count);
  const seg = new Uint32Array(count);
  const ox = new Float32Array(count);
  const oy = new Float32Array(count);
  const stream = Float32Array.from({ length: count }, (_, n) => {
    const x = ((n * 0.61803399) % 1) * 4;
    return x - (STREAM.bunch / (2 * Math.PI)) * Math.sin(2 * Math.PI * (x - STREAM.bolus));
  });
  const tints = new Float32Array(3 * count);
  const sizes = new Float32Array(count);
  let i = 0;
  counts.forEach((c, ri) => {
    const r = routes[ri];
    if (studio) r.colour.set(json[ri].colour === "blue" ? "#5a5fe0" : "#ff3527");
    for (let n = 0; n < c; n++, i++) {
      route[i] = ri;
      s[i] = Math.random() * r.length;
      let k = 0;
      while (k < r.cum.length - 2 && r.cum[k + 1] < s[i]) k++;
      seg[i] = k;
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random());
      ox[i] = Math.cos(a) * d;
      oy[i] = Math.sin(a) * d;
      // a little variation in shade and size so the stream does not look like beads on a string
      const shade = 0.85 + Math.random() * 0.25;
      const lift = group === "coronary" ? FLOW.coronaryLift : 0;
      tints[3 * i] = Math.min(1, r.colour.r * shade * (1 - lift) + lift);
      tints[3 * i + 1] = Math.min(1, r.colour.g * shade * (1 - lift) + lift);
      tints[3 * i + 2] = Math.min(1, r.colour.b * shade * (1 - lift) + lift);
      sizes[i] = studio ? 0.6 + Math.random() * 0.8 : 0.75 + Math.random() * 0.5;
    }
  });
  const geometry = new InstancedBufferGeometry();
  // corner.x: 0 at the tail, 1 at the head; corner.y: -1 / 1 across the streak. (position is unused but expected.)
  geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  geometry.setAttribute("corner", new Float32BufferAttribute([0, -1, 1, -1, 0, 1, 1, 1], 2));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const head = new InstancedBufferAttribute(new Float32Array(3 * count), 3);
  const tail = new InstancedBufferAttribute(new Float32Array(3 * count), 3);
  const fade = new InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute("head", head);
  geometry.setAttribute("tail", tail);
  geometry.setAttribute("fade", fade);
  geometry.setAttribute("tint", new InstancedBufferAttribute(tints, 3));
  geometry.setAttribute("size", new InstancedBufferAttribute(sizes, 1));
  geometry.instanceCount = count;
  const material = new ShaderMaterial({
    name: `flow:${group}`,
    uniforms: {
      ...beat,
      pointScale: { value: 800 },
      sizeM: { value: FLOW.sizeM[group] },
      // The v3 streaks taper to a point.
      lift: { value: 0 },
      tailWidth: { value: studio ? 0.35 : 1 },
      resolution: { value: [1000, 1000] },
      opacity: { value: 0.95 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: NormalBlending,
    clipping: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.name = `flow-${group}`;
  // Drawn before the see-through walls, which are blended over them (the streams read as inside the heart).
  mesh.renderOrder = -10;
  return { routes, route, s, seg, ox, oy, stream, geometry, head, tail, fade, mesh, material };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
