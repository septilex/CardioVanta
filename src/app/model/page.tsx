import type { Metadata } from "next";
import { ArrowLink, Callout, PageHeader, PageToc, Section, SectionHead, SourceList, Tag } from "../../components/ui";
import { ESTIMATE_IS, ESTIMATE_IS_NOT, SERVED_MODEL, sourceUrl } from "../../domain/model";
import { FIELD_GUIDE, INPUT_STAGES, SOURCE_LABEL, SPECIALIST_SOURCES, developmentRangeText } from "../../features/assessment/fields";
import { CATEGORICAL_OPTIONS, FEATURE_METADATA, OUTCOME, type CategoricalFeatureId, type MappingVerification } from "../../types/generated-features";

export const metadata: Metadata = {
  title: "Model",
  description:
    "The served CardioVanta model: what it estimates, its 13 inputs, calibration, explanation method and limits, generated from the registered artifact and the feature contract.",
};

const VERIFICATION_LABEL: Record<MappingVerification, string> = {
  verified_patient_matched: "Verified by patient matching",
  codebook_and_project_contract: "UCI codebook",
  undefined_in_codebook: "Not in codebook",
  unverified: "Unverified",
};

const PIPELINE = [
  {
    title: "Validate against the contract",
    body: `The API accepts exactly the 13 inputs of feature contract ${SERVED_MODEL.contractVersion}, as finite numbers or listed codes. Anything else is rejected before the model runs.`,
  },
  {
    title: "Transform",
    body: "Five continuous inputs are standardised, three binary inputs pass through and five categorical inputs are one-hot encoded, in contract order.",
  },
  {
    title: "Score and calibrate",
    body: "An L2-regularised, class-balanced logistic regression scores the profile, and one sigmoid calibrator, fitted on pooled out-of-fold predictions, turns the score into a probability.",
  },
  {
    title: "Explain and flag",
    body: "A separate, uncalibrated explanation model gives linear and SHAP-equivalent contributions, and any input outside the development range is flagged.",
  },
];

const TOC = [
  { id: "estimate", label: "What it estimates" },
  { id: "identity", label: "Identity" },
  { id: "inputs", label: "Inputs" },
  { id: "pipeline", label: "How it works" },
  { id: "explanations", label: "Explanations" },
  { id: "limits", label: "Limits" },
];

export default function ModelPage() {
  return (
    <>
      <PageHeader
        eyebrow="Model intelligence"
        title="The model behind the estimate"
        lede="Everything on this page is generated from the registered model artifact and the clinical feature contract, so it always describes the model the API actually serves."
        meta={[
          <span key="m" className="cv-mono">
            {SERVED_MODEL.id} {SERVED_MODEL.version}
          </span>,
          `Contract ${SERVED_MODEL.contractVersion}`,
          `${SERVED_MODEL.developmentRows} development patients`,
          "No validated decision threshold",
        ]}
      />
      <PageToc label="On this page" items={TOC} />

      <Section id="estimate" labelledBy="estimate-title">
        <div className="cv-split">
          <SectionHead id="estimate-title" eyebrow="What it estimates" title={OUTCOME.label}>
            {OUTCOME.clinical_definition}
          </SectionHead>
          <div className="cv-grid cv-grid--2">
            <div className="cv-card">
              <h3>It is</h3>
              <ul>
                {ESTIMATE_IS.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div className="cv-card">
              <h3>It is not</h3>
              <ul>
                {ESTIMATE_IS_NOT.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </Section>

      <Section id="identity" tone="surface" labelledBy="identity-title">
        <div className="cv-split">
          <SectionHead id="identity-title" eyebrow="Identity" title="A versioned, verified package">
            The registry checks every artifact file&apos;s SHA-256 before loading it, and the service refuses to start on
            any mismatch.
          </SectionHead>
          <dl className="cv-kv">
            <dt>Model</dt>
            <dd className="cv-mono">{SERVED_MODEL.id}</dd>
            <dt>Served version</dt>
            <dd className="cv-mono">{SERVED_MODEL.version}</dd>
            <dt>Parameters from</dt>
            <dd>
              <span className="cv-mono">{SERVED_MODEL.exportedFrom}</span>, exported unchanged to a NumPy-only form
            </dd>
            <dt>Serialization</dt>
            <dd className="cv-mono">{SERVED_MODEL.serialization}</dd>
            <dt>Calibration</dt>
            <dd>
              {SERVED_MODEL.calibrationMethod}, {SERVED_MODEL.calibratedMembers} calibrator fitted on pooled out-of-fold
              predictions
            </dd>
            <dt>Feature contract</dt>
            <dd>{SERVED_MODEL.contractVersion}</dd>
            <dt>Development data</dt>
            <dd>
              {SERVED_MODEL.developmentRows} rows ({SERVED_MODEL.lockedRows} further rows locked for provenance only)
            </dd>
            <dt>Model cards</dt>
            <dd>
              <ArrowLink href={SERVED_MODEL.modelCard} external>
                {SERVED_MODEL.version}
              </ArrowLink>{" "}
              ·{" "}
              <ArrowLink href={SERVED_MODEL.evaluatedModelCard} external>
                {SERVED_MODEL.exportedFrom.split("@")[1]} (evaluation)
              </ArrowLink>
            </dd>
          </dl>
        </div>
      </Section>

      <Section id="inputs" labelledBy="inputs-title">
        <SectionHead id="inputs-title" eyebrow="Inputs" title="Thirteen inputs, defined by one contract">
          Codes, units and ranges are generated from the contract; the verification column records how each code&apos;s
          meaning was established.
        </SectionHead>
        <div className="cv-table-wrap">
          <table className="cv-table cv-input-table">
            <caption>
              Development range: the span of values in the 242 development rows. Values outside it are accepted and
              flagged.
            </caption>
            <thead>
              <tr>
                <th scope="col">Input</th>
                <th scope="col">Code</th>
                <th scope="col">Source</th>
                <th scope="col">Values</th>
                <th scope="col">Verification</th>
              </tr>
            </thead>
            <tbody>
              {INPUT_STAGES.flatMap((s) => s.fieldKeys).map((id) => {
                const meta = FEATURE_METADATA[id];
                const guide = FIELD_GUIDE[id];
                const options = id in CATEGORICAL_OPTIONS ? CATEGORICAL_OPTIONS[id as CategoricalFeatureId] : null;
                const verifications = options ? [...new Set(options.map((o) => o.verification))] : [];
                return (
                  <tr key={id}>
                    <th scope="row">{guide.label}</th>
                    <td>
                      <code>{id}</code>
                    </td>
                    <td>
                      {SOURCE_LABEL[guide.source]}
                      {SPECIALIST_SOURCES.has(guide.source) && <span className="range">Specialist test</span>}
                    </td>
                    <td>
                      {options ? (
                        <ul className="cv-codes">
                          {options.map((o) => (
                            <li key={o.code}>
                              <code>{o.code}</code> {o.display_label}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <>
                          Number{meta.unit ? `, ${meta.unit}` : ""}
                          <span className="range">{developmentRangeText(id)}</span>
                        </>
                      )}
                    </td>
                    <td>{options ? verifications.map((v) => VERIFICATION_LABEL[v]).join("; ") : "Continuous"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Callout tone="neutral" role="note" className="cv-mt">
          <strong>Two codes are missing values, not findings.</strong> In the training data <code>ca = 4</code> and{" "}
          <code>thal = 0</code> stand for a measurement that was not recorded (study R6). The API accepts them; the
          assessment does not offer them.
        </Callout>
      </Section>

      <Section id="pipeline" tone="tint" labelledBy="pipeline-title">
        <div className="cv-split">
          <SectionHead id="pipeline-title" eyebrow="How it works" title="Four steps from a request to a probability">
            The model was chosen because every step can be read: no hidden layers, no unexplained ensembles.
          </SectionHead>
          <ol className="cv-pipeline">
            {PIPELINE.map((step, i) => (
              <li key={step.title}>
                <span className="cv-pipeline-num">{i + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section id="explanations" labelledBy="explanations-title">
        <SectionHead id="explanations-title" eyebrow="Explanations" title="Reading a probability and its explanation" />
        <div className="cv-grid cv-grid--4">
          <article className="cv-card">
            <h3>Why calibration matters</h3>
            <p>
              A calibrated 30% should mean that about 30 in 100 similar patients in the development data had the disease.
              Without calibration a model can rank patients well and still give wrong-sized probabilities.
            </p>
          </article>
          <article className="cv-card">
            <h3>Two views of the same model</h3>
            <p>
              Linear contributions and a SHAP-equivalent view both come from a separate, uncalibrated explanation model.
              They show direction and relative weight, not an exact split of the calibrated probability.
            </p>
          </article>
          <article className="cv-card">
            <h3>Why they are not causes</h3>
            <p>
              Contributions describe statistical association in historical records. An input that pushes the estimate up
              is not shown to cause disease, and changing it would not necessarily change anyone&apos;s risk.
            </p>
          </article>
          <article className="cv-card">
            <h3>Why there is no threshold</h3>
            <p>
              Turning a probability into a yes or no needs a cut-off validated for a purpose and a population. None has
              been, so the assessment shows the probability only.{" "}
              <a href={sourceUrl("docs/threshold-policy.md")} target="_blank" rel="noopener noreferrer">
                Threshold policy
              </a>
            </p>
          </article>
        </div>
      </Section>

      <Section id="limits" tone="surface" labelledBy="limits-title">
        <SectionHead id="limits-title" eyebrow="Limits" title="Where the model stops">
          These limits apply to every estimate the assessment shows.
        </SectionHead>
        <div className="cv-grid cv-grid--4">
          {[
            ["Cohort", "One small historical cohort", "242 patients referred for angiography at one US centre in the 1980s, with a disease prevalence far above the general population."],
            ["Validation", "No external validation", "The served model has not been validated on an independent population. Development-cohort results do not show clinical accuracy."],
            ["Population", "Unknown transportability", "Calibration and accuracy on other populations, eras and health systems are unknown."],
            ["Use", "Not for clinical decisions", "It must not be used to diagnose, treat, triage or reassure anyone."],
          ].map(([tag, title, body]) => (
            <article className="cv-card" key={title}>
              <Tag tone="caution" plain>
                {tag}
              </Tag>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
        <div className="cv-mt">
          <SourceList
            items={[
              { href: SERVED_MODEL.modelCard, title: `Model card: ${SERVED_MODEL.id} ${SERVED_MODEL.version}`, note: "Identity, equivalence and integrity" },
              { href: SERVED_MODEL.evaluatedModelCard, title: "Model card: evaluation (1.1.0)", note: "Performance, intended use and limitations" },
              { href: sourceUrl("cardiovanta_ml/contracts/feature_schema.v2.json"), title: "Clinical feature contract", note: `Version ${SERVED_MODEL.contractVersion}` },
            ]}
          />
        </div>
      </Section>
    </>
  );
}
