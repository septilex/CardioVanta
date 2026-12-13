/**
 * The realism heart's flow particles (realism/flow.ts) obey the one clock of the beat (realism/beat.ts): no particle
 * crosses a valve while it is closed.
 */
import { cycle, beatUniforms } from "../src/lib/explorer/engine/realism/beat";
import { FlowParticles, type FlowJson } from "../src/lib/explorer/engine/realism/flow";

/** A straight route 90 mm long: atrium (0-30 mm), ventricle (30-60 mm), great artery (60-90 mm). */
function route(id: string): FlowJson["routes"][number] {
  const points: number[] = [];
  const radii: number[] = [];
  const kinds: number[] = [];
  for (let i = 0; i <= 90; i++) {
    points.push(i / 1000, 0, 0);
    radii.push(0.004);
    kinds.push(i < 30 ? 0 : i < 60 ? 1 : 2);
  }
  return { id, colour: "red", group: "chambers", weight: 1, points, radii, kinds };
}

type Layer = { s: Float32Array; routes: { avAt: number; slAt: number; length: number }[] };

describe("flow particles", () => {
  it("never cross a closed valve over several beats", () => {
    const flow = new FlowParticles({ schemaVersion: 1, routes: [route("a"), route("b")] }, beatUniforms([0, 0, 0], [0, 0, 0], [0, 0, 0]));
    flow.setShown("chambers", true);
    const layer = (flow as unknown as { layers: Map<string, Layer> }).layers.get("chambers")!;
    const { avAt, slAt, length } = layer.routes[0];
    expect(avAt).toBeCloseTo(0.03, 6);
    expect(slAt).toBeCloseTo(0.06, 6);
    let phase = 0;
    const dPhase = 1 / 240;
    let crossings = 0;
    for (let step = 0; step < 240 * 6; step++) {
      const before = Float32Array.from(layer.s);
      const now = cycle(phase);
      flow.advance(phase, dPhase);
      for (let i = 0; i < before.length; i++) {
        const after = layer.s[i];
        if (after < before[i]) continue; // wrapped round to the start of the route
        if (now.av <= 0.5 && before[i] <= avAt && after > avAt) throw new Error(`crossed the closed AV valve at phase ${phase}`);
        if (now.sl <= 0.5 && before[i] <= slAt && after > slAt) throw new Error(`crossed the closed semilunar valve at phase ${phase}`);
        if ((before[i] <= avAt && after > avAt) || (before[i] <= slAt && after > slAt)) crossings++;
        expect(after).toBeLessThanOrEqual(length);
      }
      phase = (phase + dPhase) % 1;
    }
    // Blood does get through while the valves are open.
    expect(crossings).toBeGreaterThan(100);
  });

  it("opens the atrioventricular and semilunar valves at different times", () => {
    for (let p = 0; p < 1; p += 0.01) {
      const c = cycle(p);
      expect(c.av > 0.5 && c.sl > 0.5).toBe(false);
    }
    expect(cycle(0.2).phase).toBe("ejection");
    expect(cycle(0.2).sl).toBeGreaterThan(0.5);
    expect(cycle(0.6).av).toBeGreaterThan(0.5);
    expect(cycle(0.9).phase).toBe("atrial-systole");
    expect(cycle(0.9).av).toBeGreaterThan(0.5);
  });
});
