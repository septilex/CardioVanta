/**
 * The ECG model in the browser: the same answers as onnxruntime, unusable recordings refused, and wall regions that
 * agree with where this heart's own arteries run.
 *
 * @jest-environment node
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import MANIFEST from "../src/content/anatomy/heart-anatomy-v3.json";
import { SAMPLES, RECORD_OF } from "../src/content/ecg";
import { findBeats, uneven } from "../src/lib/ecg/beats";
import { LEADS, readWeights, runModel } from "../src/lib/ecg/model";
import { unreadable } from "../src/lib/ecg/quality";
import { wallAngle, wallAxes, wallView, WALLS, type HeartWall } from "../src/lib/explorer/lvWalls";
import META from "../public/models/ecg/1.0.0/metadata.json";
import HEARTBEAT_TEST from "../experiments/results/heartbeat_test.json";

const file = readFileSync(join(__dirname, "../public/models/ecg/1.0.0/model.onnx"));
const signal = (id: string) => new Int16Array(new Uint8Array(readFileSync(join(__dirname, `../public/ecg/${id}.bin`))).buffer);
const weights = readWeights(new Uint8Array(file));

describe("the model", () => {
  it("is the file that was tested, with every weight read", () => {
    expect(createHash("sha256").update(file).digest("hex")).toBe(META.model_sha256);
    const names = [...weights].filter(([name]) => name.startsWith("net."));
    expect(names).toHaveLength(34);
    for (const [, t] of names) expect(t.data.length).toBe(t.dims.reduce((a, b) => a * b, 1));
  });
  it.each(SAMPLES.map((s) => s.id))("answers like onnxruntime for %s", (id) => {
    runModel(weights, signal(id)).forEach((p, i) => expect(Math.abs(p - RECORD_OF[id].reference[i])).toBeLessThan(2e-5));
  });
  it("flags what each sample's title promises", () => {
    const cut = META.outputs.map((o) => META.cutoffs[o as keyof typeof META.cutoffs]);
    const flags = (id: string) => runModel(weights, signal(id)).map((p, i) => p >= cut[i]);
    expect(flags("normal")).toEqual([false, false, false, false]);
    expect(flags("inferior")).toEqual([true, true, false, false]);
    expect(flags("front")).toEqual([true, false, true, false]);
    expect(flags("two-walls")).toEqual([true, true, false, true]);
    expect(flags("false-alarm")[1]).toBe(true);
    expect(flags("missed")).toEqual([false, false, false, false]);
  });
});

describe("unusable recordings", () => {
  it("only the disconnected sample is refused, and its lead is named", () => {
    for (const { id } of SAMPLES) expect([id, unreadable(signal(id))]).toEqual([id, id === "loose-lead" ? "Lead V3 has no signal." : null]);
  });
  it("refuses a flat line, a lead that goes dead part-way, missing values and a short recording", () => {
    expect(unreadable(new Int16Array(12000))).toMatch(/^These leads have no signal: I, II/);
    const dead = signal("normal");
    dead.fill(dead[1500], 1500, 1650); // lead II
    expect(unreadable(dead)).toBe("Lead II has no signal.");
    const gap = Float32Array.from(signal("normal"));
    gap[11 * 1000 + 3] = NaN;
    expect(unreadable(gap)).toBe("Lead V6 has missing values.");
    expect(unreadable(signal("normal").subarray(0, 11000))).toMatch(/10-second/);
    expect(LEADS).toHaveLength(12);
  });
});

describe("counting heartbeats", () => {
  const leads = (id: string) => LEADS.map((_, i) => signal(id).subarray(i * 1000, (i + 1) * 1000));
  /** Beats at these seconds: a sharp spike, then a round T wave, more than half as tall. */
  const drawn = (at: number[], hz: number, size = 1) =>
    Float64Array.from({ length: 10 * hz }, (_, i) => at.reduce((v, s) => v + size * (1000 * Math.exp(-(((i / hz - s) / 0.02) ** 2)) + 600 * Math.exp(-(((i / hz - s - 0.3) / 0.07) ** 2))), 0));
  const every = (gap: number) => Array.from({ length: Math.ceil(9.7 / gap) }, (_, i) => 0.3 + i * gap);

  it.each([[40, 100], [72, 100], [72, 360], [150, 100]])("counts %d beats a minute at %d readings a second, not the T waves", (rate, hz) => {
    const at = every(60 / rate);
    const found = findBeats([drawn(at, hz), drawn(at, hz, -0.5)], hz)!;
    expect(Math.abs(found.rate - rate)).toBeLessThan(1);
    expect(found.at).toHaveLength(at.length);
    found.at.forEach((t, i) => expect(Math.abs(t / hz - at[i])).toBeLessThan(0.05));
    expect(uneven(found.at)).toBe(false);
  });
  it("stays silent when leads disagree, when nothing moves, and on noise", () => {
    expect(findBeats([drawn(every(1), 100), drawn(every(0.6), 100)], 100)).toBeNull();
    expect(findBeats([new Float64Array(1000)], 100)).toBeNull();
    expect(findBeats([], 100)).toBeNull();
    let seed = 1;
    const noise = () => Float64Array.from({ length: 1000 }, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 20; i++) expect(findBeats(Array.from({ length: 12 }, noise), 100)).toBeNull();
  });
  it("tells an early beat from an even rhythm", () => {
    expect(uneven([0, 80, 160, 240])).toBe(false);
    expect(uneven([0, 80, 130, 240])).toBe(true);
  });
  it("is the program that was tested against experts, and the page says what came out", () => {
    const text = (file: string) => readFileSync(join(__dirname, "..", file), "utf8").replaceAll("\r\n", "\n");
    expect(createHash("sha256").update(text("src/lib/ecg/beats.ts")).digest("hex")).toBe(HEARTBEAT_TEST.finder_sha256);
    const { pieces, refused, within_5 } = HEARTBEAT_TEST.ludb.all;
    const given = Math.round(pieces * (1 - refused));
    expect(text("src/app/case/Ecg.tsx")).toContain(`On ${pieces} ECGs where doctors had marked every beat, it gave a number for ${given}, and ${Math.round(given * within_5)} of those`);
  });
  // Not a proof: only that a change to the code does not quietly change what the samples show.
  it("keeps the samples' heart rates", () => {
    const rates = SAMPLES.map(({ id }) => [id, Math.round(findBeats(leads(id), 100)!.rate)]);
    expect(Object.fromEntries(rates)).toEqual({ normal: 73, inferior: 70, front: 75, "two-walls": 109, "false-alarm": 93, missed: 81, "loose-lead": 73 });
  });
});

describe("the walls on the heart", () => {
  const centre = (id: string) => MANIFEST.structures.find((s) => s.id === id)!.centroid as [number, number, number];
  const axes = wallAxes(MANIFEST.frame.apexM as [number, number, number], MANIFEST.frame.baseCentreM as [number, number, number], centre("interventricular-septum"));
  const wallOf = (id: string) => {
    const angle = wallAngle(centre(id), axes);
    return (Object.keys(WALLS) as HeartWall[]).find((w) => angle >= WALLS[w].from && angle < WALLS[w].to);
  };
  it("go once round without a gap", () => {
    expect([WALLS.front_septal.to, WALLS.lateral.to, WALLS.inferior.to - 360]).toEqual([WALLS.lateral.from, WALLS.inferior.from, WALLS.front_septal.from]);
  });
  it("hold the structures that anatomy puts there", () => {
    for (const id of ["interventricular-septum", "left-anterior-descending-artery", "diagonal-branches", "septal-perforators"]) expect([id, wallOf(id)]).toEqual([id, "front_septal"]);
    for (const id of ["obtuse-marginal-branches", "left-marginal-vein"]) expect([id, wallOf(id)]).toEqual([id, "lateral"]);
    expect(wallOf("posterolateral-branches")).toBe("inferior");
  });
  it("are looked at from their own side: below, in front, and from the left", () => {
    expect(wallView("inferior", axes)[1]).toBeLessThan(-0.7);
    expect(wallView("front_septal", axes)[2]).toBeGreaterThan(0.1);
    expect(wallView("lateral", axes)[0]).toBeGreaterThan(0.7);
  });
});
