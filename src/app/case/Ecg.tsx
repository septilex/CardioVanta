"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { RECORD_OF, SAMPLES, WALL_INFO } from "../../content/ecg";
import { ECG_CUTOFFS, faceWall, flaggedWalls, openEcg, type CaseRecord } from "../../lib/caseRecord";
import { uneven } from "../../lib/ecg/beats";
import { HZ, LEADS, SAMPLES as LENGTH } from "../../lib/ecg/model";
import type { HeartWall } from "../../lib/explorer/lvWalls";

/** From the one-time test (experiments/results/ecg_infarct_test.json). */
export type EcgTest = Record<"any" | HeartWall, { roc_auc: number; precision: number }>;

const WALL_IDS: readonly HeartWall[] = ["inferior", "front_septal", "lateral"];
const percent = (p: number) => (p < 0.01 ? "under 1%" : p > 0.99 ? "over 99%" : `${Math.round(p * 100)}%`);
const cutText = (p: number) => `${(p * 100).toFixed(p < 0.05 ? 1 : 0)}%`;
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function EcgPanel({ record, test }: { record: CaseRecord; test: EcgTest }) {
  const { ecg } = record;
  const sample = SAMPLES.find((s) => s.id === ecg?.sampleId);
  const flagged = flaggedWalls(record);
  const p = ecg?.probabilities;
  const person = ecg && RECORD_OF[ecg.sampleId];
  // The list steps aside once an ECG is chosen.
  const [choosing, setChoosing] = useState(false);
  const listed = !ecg || choosing;
  return (
    <>
      {listed ? (
        <div>
          <p className="ux-summary">Pick one and the model looks for signs of a heart attack.</p>
          <ul className="cs-cards" aria-label="Sample ECGs">
            {SAMPLES.map((s) => (
              <li key={s.id}>
                <button type="button" aria-current={s.id === ecg?.sampleId || undefined} onClick={() => { setChoosing(false); void openEcg(s.id); }}>
                  <b>{s.title}</b>
                  <ChevronRight aria-hidden="true" size={18} />
                </button>
              </li>
            ))}
          </ul>
          <p className="cs-note">Real ECGs from other people, not from this patient.</p>
        </div>
      ) : (
        <p className="cs-chosen">
          <b>{sample?.title}</b>
          <button type="button" className="ux-link" onClick={() => setChoosing(true)}>
            Pick another
          </button>
        </p>
      )}
      <div aria-live="polite" className="cs-live">
        {ecg?.pending && <p className="cs-note">Reading the ECG…</p>}
        {ecg?.error && <p className="cs-error">{ecg.error}</p>}
        {ecg?.refused && (
          <div className="cs-refused">
            <b>Not read</b>
            <p>{ecg.refused} The model would still give an answer, but it could not be trusted. Check the electrodes and record again.</p>
          </div>
        )}
        {p && (
          <p className="cs-finding">
            {flagged.length
              ? `Signs of a heart attack: ${list(flagged.map((w) => WALL_INFO[w].name.toLowerCase()))}.`
              : p.any >= ECG_CUTOFFS.any
                ? "Signs of a heart attack, but no wall stands out."
                : "No signs of a heart attack found. The model can miss one."}
          </p>
        )}
        {p && (
          <p className="cs-rate">
            {ecg.beats ? (
              <>
                Heart rate: <b>{Math.round(ecg.beats.rate)} beats a minute</b>, {uneven(ecg.beats.at) ? "unevenly spaced" : "evenly spaced"}
              </>
            ) : ecg.counting === "busy" ? (
              "Counting the beats…"
            ) : ecg.counting === "failed" ? (
              "The heart rate could not be loaded."
            ) : (
              "Could not count the beats."
            )}
          </p>
        )}
      </div>

      {flagged.length > 0 && p && (
        <ul className="cs-flags" aria-label="Walls the model flagged">
          {flagged.map((id) => (
            <li key={id}>
              <button type="button" aria-pressed={record.wall === id} onClick={() => faceWall(id)}>
                <b>Show the {WALL_INFO[id].name.toLowerCase()}</b>
                <small>A flag here is right about {Math.round(test[id].precision * 10)} times in 10.</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sample && person && !ecg?.pending && (
        <p className="cs-note">
          <b>The doctor&rsquo;s reading:</b> {sample.doctor} The patient was {person.sex}, aged {person.age}, and is not the patient in this case.
        </p>
      )}

      {p && (
        <details className="ux-about cs-about">
          <summary>Show the model&rsquo;s numbers</summary>
          <ul className="cs-walls">
            {(["any", ...WALL_IDS] as const).map((id) => {
              const hit = p[id] >= ECG_CUTOFFS[id];
              return (
                <li key={id} data-flagged={hit}>
                  <div>
                    <b>{id === "any" ? "Anywhere" : WALL_INFO[id].name}</b>
                    <strong>{percent(p[id])}</strong>
                    <span className="cs-bar" aria-hidden="true">
                      <i style={{ width: `${p[id] * 100}%` }} />
                    </span>
                    <small>{hit ? `Flagged. Right about ${Math.round(test[id].precision * 10)} times in 10.` : `Not flagged (its line is ${cutText(ECG_CUTOFFS[id])}).`}</small>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <details className="ux-about cs-about">
        <summary>Can I trust this?</summary>
        <p>This is not a diagnosis. It looks for signs of a new or old heart attack, and it is separate from the artery result: the two are never added together.</p>
        <p>
          On 2,198 ECGs it had never seen, it scored {test.inferior.roc_auc.toFixed(2)} for the inferior wall, {test.front_septal.roc_auc.toFixed(2)} for the front wall and septum, and{" "}
          {test.lateral.roc_auc.toFixed(2)} for the lateral wall (ROC-AUC: 1 is perfect, 0.5 is guessing). All came from one German archive.
        </p>
        <p>The lines for flagging a wall are set low so that fewer heart attacks are missed. The price is more false alarms.</p>
        <p>
          The heart rate is counted on our server by the code of <a href="https://github.com/paulvangentcom/heartrate_analysis_python">HeartPy</a> (Paul van Gent, MIT). The ECG is not saved there. On
          200 ECGs where doctors had marked every beat, it gave a number for 191, and 187 of those were within 5 beats a minute. It is silent or wrong more often when the beats are uneven or the
          recording is noisy. The 3D heart is an animation at that speed: it does not show how this
          person&rsquo;s heart moves.
        </p>
        <p>These samples were picked to show right and wrong answers. They do not show how often the model is right.</p>
        <p>
          ECGs: <a href="https://physionet.org/content/ptb-xl/1.0.3/">PTB-XL 1.0.3</a> (Wagner and others, PhysioNet),{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Record {ecg && person ? person.record : "numbers appear here"}.
        </p>
      </details>
    </>
  );
}

const TALL_UV = 1300;
const COLUMN = LENGTH / 4;
const MM_PER_SAMPLE = 25 / HZ;
const WIDTH = COLUMN * MM_PER_SAMPLE;

/** One lead's quarter of the recording, as on paper: 25 mm a second, `gain` mm a millivolt. */
function trace(signal: Int16Array, lead: number, gain: number): string {
  const all = signal.subarray(lead * LENGTH, (lead + 1) * LENGTH);
  const middle = all.reduce((sum, v) => sum + v, 0) / LENGTH;
  const from = Math.floor(lead / 3) * COLUMN;
  let d = "";
  for (let t = 0; t < COLUMN; t++) d += `${t ? "L" : "M"}${(t * MM_PER_SAMPLE).toFixed(2)} ${(((middle - all[from + t]) / 1000) * gain).toFixed(2)}`;
  return d;
}

/** A small mark below each beat in this lead's quarter of the recording. */
const beatMarks = (at: readonly number[], lead: number) => {
  const from = Math.floor(lead / 3) * COLUMN;
  return at.filter((t) => t >= from && t < from + COLUMN).map((t) => `M${((t - from) * MM_PER_SAMPLE).toFixed(2)} 9.6V7.4`).join("");
};

/** The 12 leads in the usual layout. The leads that look at the wall on show are drawn in its colour. */
export function EcgStrip({ record }: { record: CaseRecord }) {
  const { signal, beats } = record.ecg ?? {};
  if (!signal) return null;
  const wall = record.wall;
  // Tall beats are drawn at half height, as on paper, so they stay inside the strip.
  const gain = signal.some((v) => Math.abs(v) > TALL_UV) ? 5 : 10;
  const looking: readonly string[] = wall ? WALL_INFO[wall].leads : [];
  return (
    <figure className="cs-strip" aria-label="12-lead ECG">
      <div className="cs-leads">
        {LEADS.map((name, i) => (
          <svg key={name} viewBox={`0 -10 ${WIDTH} 20`} role="img" aria-label={`Lead ${name}`} data-looking={looking.includes(name)}>
            <path className="cs-grid" d={gridLines} />
            <path className="cs-trace" d={trace(signal, i, gain)} />
            {i % 3 === 2 && beats && <path className="cs-beats" d={beatMarks(beats.at, i)} />}
            <text x="1.5" y="-6">
              {name}
            </text>
          </svg>
        ))}
      </div>
      <figcaption>
        One box is 0.2 seconds across and {5 / gain} mV high.{beats ? " Each red mark is a heartbeat." : ""}{wall ? ` The blue leads look at the ${WALL_INFO[wall].name.toLowerCase()}.` : ""}
      </figcaption>
    </figure>
  );
}
const gridLines = [
  ...Array.from({ length: Math.floor(WIDTH / 5) + 1 }, (_, i) => `M${i * 5} -10V10`),
  ...Array.from({ length: 5 }, (_, i) => `M0 ${i * 5 - 10}H${WIDTH}`),
].join("");
