/**
 * Scores the heartbeat finder against beats marked by experts (rules: scripts/research/ecg/BEATS-PROTOCOL.md).
 *
 *     node scripts/score-beats.ts --practice   # made-up heartbeats, to check this script
 *     node scripts/score-beats.ts --final      # MIT-BIH and LUDB: once only
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { load } from "./lib/load-app.ts";
const { findBeats, uneven } = await load<typeof import("../src/lib/ecg/beats")>("lib/ecg/beats.ts");

const HZ = 100;
const LENGTH = 1000;
const CLOSE = 5;
const RESULT = new URL("../experiments/results/heartbeat_test.json", import.meta.url);
const final = process.argv.includes("--final");
if (final && existsSync(RESULT)) throw new Error("Already scored once. The test recordings are not used again.");

type Row = { record: string; group: string; beats: number[] };
type Scored = Row & { off: number | null; sameSpacing: boolean };
type Set = { leads: number; left_out: object; rows: Row[]; signal: Int16Array };

function read(name: string): Set {
  const file = readFileSync(new URL(`../data/${name}/pieces.bin`, import.meta.url));
  return { ...JSON.parse(readFileSync(new URL(`../data/${name}/pieces.json`, import.meta.url), "utf8")), signal: new Int16Array(file.buffer, file.byteOffset, file.length / 2) };
}
function madeUp(): Set {
  const rows = Array.from({ length: 60 }, (_, r): Row => ({ record: String(r % 6), group: r % 2 ? "clean" : "uneven", beats: Array.from({ length: 11 }, (_, i) => 30 + i * 85 + (r % 2 ? 0 : (i % 3) * 12)) }));
  const wave = (r: number, t: number) => rows[r].beats.reduce((v, b) => v + 1000 * Math.exp(-(((t - b) / 2) ** 2)), 0);
  return { leads: 2, left_out: {}, rows, signal: Int16Array.from({ length: 60 * 2 * LENGTH }, (_, i) => wave(Math.floor(i / 2 / LENGTH), i % LENGTH)) };
}

const share = (part: number, all: number) => (all ? Math.round((part / all) * 10000) / 10000 : null);
const summary = (rows: Scored[]) => {
  const taken = rows.filter((r) => r.off !== null);
  const errors = taken.map((r) => Math.abs(r.off!)).sort((a, b) => a - b);
  return {
    pieces: rows.length,
    refused: share(rows.length - taken.length, rows.length),
    within_5: share(errors.filter((e) => e <= CLOSE).length, taken.length),
    average_error: errors.length ? Math.round((errors.reduce((a, b) => a + b, 0) / errors.length) * 100) / 100 : null,
    largest_error: errors.length ? Math.round(errors.at(-1)! * 10) / 10 : null,
    counted_too_many: taken.filter((r) => r.off! > CLOSE).length,
    counted_too_few: taken.filter((r) => r.off! < -CLOSE).length,
    spacing_same_as_experts: share(taken.filter((r) => r.sameSpacing).length, taken.length),
  };
};
/** The middle 95% when whole recordings are drawn again, as pieces of one person are alike. */
function range(rows: Scored[]) {
  const people = [...Map.groupBy(rows, (r) => r.record).values()];
  let seed = 1;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const draws = Array.from({ length: 1000 }, () => {
    let all = 0, taken = 0, close = 0;
    for (let i = 0; i < people.length; i++) for (const r of people[Math.floor(next() * people.length)]) {
      all++;
      if (r.off !== null) taken++;
      if (r.off !== null && Math.abs(r.off) <= CLOSE) close++;
    }
    return { refused: 1 - taken / all, within_5: close / taken };
  });
  const middle = (key: "refused" | "within_5") => { const v = draws.map((d) => d[key]).sort((a, b) => a - b); return [v[25], v[974]].map((x) => Math.round(x * 10000) / 10000); };
  return { recordings: people.length, refused_95: middle("refused"), within_5_95: middle("within_5") };
}

function score({ leads, left_out, rows, signal }: Set) {
  const scored = rows.map((row, r): Scored => {
    const found = findBeats(Array.from({ length: leads }, (_, l) => signal.subarray((r * leads + l) * LENGTH, (r * leads + l + 1) * LENGTH)), HZ);
    const truth = (60 * HZ * (row.beats.length - 1)) / (row.beats.at(-1)! - row.beats[0]);
    return { ...row, off: found ? found.rate - truth : null, sameSpacing: !!found && uneven(found.at) === uneven(row.beats) };
  });
  return { left_out, groups: Object.fromEntries([...Map.groupBy(scored, (r) => r.group)].map(([name, g]) => [name, { ...summary(g), ...range(g) }])), all: summary(scored) };
}

if (final) {
  const mitdb = score(read("mitdb"));
  const { within_5, refused } = mitdb.groups.clean;
  const result = {
    scored: new Date().toISOString().slice(0, 10),
    rules: "scripts/research/ecg/BEATS-PROTOCOL.md",
    finder_sha256: createHash("sha256").update(readFileSync(new URL("../src/lib/ecg/beats.ts", import.meta.url), "utf8").replaceAll("\r\n", "\n")).digest("hex"),
    passed: within_5! >= 0.95 && refused! <= 0.1,
    mitdb,
    ludb: score(read("ludb")),
  };
  writeFileSync(RESULT, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 1));
} else console.log(JSON.stringify(score(madeUp()), null, 1));
