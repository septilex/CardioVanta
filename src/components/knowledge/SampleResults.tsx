"use client";

import { useEffect, useRef, useState } from "react";
import saved from "../../content/knowledge/sample-results.json";
import type { SampleResultsContent } from "../../content/knowledge/types";
import { predict } from "../../lib/api";
import { describeEstimate } from "../../lib/clinicalFormat";
import type { FeatureId, PredictRequest, PredictResponse } from "../../types";
import { CATEGORICAL_OPTIONS, FEATURE_METADATA, type CategoricalFeatureId } from "../../types/generated-features";
import { Callout } from "./Callout";
import { FactorBars } from "./FactorBars";
import { Passage } from "./Passage";
import { SegmentedControl } from "./SegmentedControl";
import { longDate } from "./longDate";

type PatientId = "A" | "B" | "C";
interface Patient {
  id: PatientId;
  request: PredictRequest;
  response: PredictResponse;
}

// Responses the real API gave, saved whole. Nothing here recalculates a probability or a bar.
const PATIENTS = saved.patients as unknown as Patient[];
const OPTIONS = PATIENTS.map((p) => ({ value: p.id, label: `Patient ${p.id}` }));

const changedInput = (before: Patient, after: Patient) =>
  (Object.keys(after.request) as FeatureId[]).find((id) => before.request[id] !== after.request[id]) as CategoricalFeatureId;

const choice = (id: CategoricalFeatureId, code: number) => CATEGORICAL_OPTIONS[id].find((o) => o.code === code)!.display_label;
const bars = (r: PredictResponse) => (r.shap_equivalent_explanation ?? r.explanation).contributions;
const signed = (v: number, digits: number) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(digits)}`;

/** Synthetic patients with the model's own answers: live from the prediction API, or the saved copy if it can't be reached. */
export function SampleResults({ content }: { content: SampleResultsContent }) {
  const [id, setId] = useState<PatientId>("A");
  const [live, setLive] = useState<Partial<Record<PatientId, PredictResponse>>>({});
  const asked = useRef(false);

  // Ask once for all three, so every comparison on screen comes from the same model.
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    Promise.all(PATIENTS.map((p) => predict(p.request)))
      .then((responses) => setLive(Object.fromEntries(PATIENTS.map((p, i) => [p.id, responses[i]]))))
      .catch(() => {}); // The saved answers stay on screen, labelled as saved.
  }, []);

  const index = PATIENTS.findIndex((p) => p.id === id);
  const patient = PATIENTS[index];
  const before = index > 0 ? PATIENTS[index - 1] : null;
  const answer = (p: Patient) => live[p.id] ?? p.response;
  const response = answer(patient);
  const probability = response.prediction.probability;
  const changed = before ? changedInput(before, patient) : undefined;

  return (
    <>
      <div className="kc-result">
        <SegmentedControl label="Made-up patient" options={OPTIONS} value={id} onChange={setId} />
        <p className="kc-result-label">Modelled probability of significant obstructive CAD</p>
        <p className="kc-result-value">{describeEstimate(probability).percentText}%</p>
        <div className="kc-result-scale" aria-hidden="true"><i style={{ width: `${probability * 100}%` }} /></div>
        {before && changed ? (
          <Callout title={`One change from Patient ${before.id}`}>
            <p>
              {FEATURE_METADATA[changed].label}: {choice(changed, before.request[changed])} → {choice(changed, patient.request[changed])}.
              Its bar moved by {signed(bars(response)[changed] - bars(answer(before))[changed], 2)}, and the percentage moved
              by {signed((probability - answer(before).prediction.probability) * 100, 1)} points.
            </p>
          </Callout>
        ) : (
          <Callout title={content.sample.title}><Passage content={content.sample} /></Callout>
        )}
        <p className="kc-fine">
          {live[id]
            ? `Answer from the live model, version ${response.metadata.package_version}.`
            : `Answer from the real model, version ${saved.modelVersion}, saved on ${longDate(saved.savedOn)}.`}
        </p>
      </div>
      <div className="kc-result-bars">
        <p className="kc-control-label">What moved this estimate</p>
        <p className="kc-bars-key"><span>← Lower</span><span>Higher →</span></p>
        <FactorBars contributions={bars(response)} changed={changed} />
        <Passage content={content.note} className="kc-fine" />
        <p className="kc-tag">Simplified illustration: synthetic patients, real model output</p>
      </div>
    </>
  );
}
