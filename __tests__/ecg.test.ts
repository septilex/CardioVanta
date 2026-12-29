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
import { uneven } from "../src/lib/ecg/beats";
import { LEADS, readWeights, runModel } from "../src/lib/ecg/model";
import { unreadable } from "../src/lib/ecg/quality";
import { wallAngle, wallAxes, wallView, WALLS, type HeartWall } from "../src/lib/explorer/lvWalls";
import META from "../public/models/ecg/1.0.0/metadata.json";
import HEARTPY_TEST from "../experiments/results/heartpy_test.json";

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
  it("tells an early beat from an even rhythm", () => {
    expect(uneven([0, 80, 160, 240])).toBe(false);
    expect(uneven([0, 80, 130, 240])).toBe(true);
  });
  it("is HeartPy's code as it was tested against experts, and the page says what came out", () => {
    const text = (file: string) => readFileSync(join(__dirname, "..", file), "utf8").replaceAll("\r\n", "\n");
    expect(createHash("sha256").update(text("backend/app/services/heartpy_beats.py")).digest("hex")).toBe(HEARTPY_TEST.finder_sha256);
    const { pieces, refused, within_5 } = HEARTPY_TEST.ludb.all;
    const given = Math.round(pieces * (1 - refused));
    expect(text("src/app/case/Ecg.tsx").replace(/\s+/g, " ")).toContain(`On ${pieces} ECGs where doctors had marked every beat, it gave a number for ${given}, and ${Math.round(given * within_5)} of those`);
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
