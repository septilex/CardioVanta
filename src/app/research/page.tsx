import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLink, Callout, Icon, PageHeader, PageToc, Section, SectionHead, SourceList, Tag } from "../../components/ui";
import { DatabaseEvaluations } from "../../components/research/DatabaseEvaluations";
import { SERVED_MODEL } from "../../domain/model";
import { COHORTS, ERAS, METRICS, MILESTONE_LABEL, SOURCES, sourceLink, type MilestoneStatus } from "../../domain/research";

export const metadata: Metadata = {
  title: "Research & Evidence",
  description:
    "Pre-registered studies, development-cohort evaluation, cohorts and sources for a research model estimating existing significant obstructive CAD.",
};

const STATUS_TONE: Record<MilestoneStatus, string> = {
  adopted: "live",
  resolved: "live",
  rejected: "planned",
  finding: "conditional",
};

const TOC = [
  { id: "overview", label: "Overview" },
  { id: "evaluation", label: "Evaluation" },
  { id: "cohorts", label: "Cohorts" },
  { id: "milestones", label: "Milestones" },
  { id: "database", label: "Database" },
  { id: "limits", label: "Limits" },
  { id: "sources", label: "Sources" },
];

export default function ResearchPage() {
  return (
    <>
      <PageHeader
        eyebrow={`Research · ${SERVED_MODEL.id} ${SERVED_MODEL.version}`}
        title="Research & Evidence"
        lede="What CardioVanta has investigated, measured and established about its model, and where the evidence stops. Every figure links back to a report in the repository."
        meta={[
          `${SERVED_MODEL.developmentRows} development patients`,
          "13 clinical inputs",
          "Pre-registered studies R4–R7, H2, H2.1",
          "No external validation of the served model",
        ]}
      />
      <PageToc label="On this page" items={TOC} />

      <Section id="overview" labelledBy="overview-title">
        <SectionHead id="overview-title" eyebrow="Research overview" title="An auditable model, not a black box" />
        <div className="cv-grid">
          <article className="cv-card">
            <h3>Objective</h3>
            <p>
              Estimate the probability of significant obstructive coronary artery disease from 13 structured measurements,
              as an auditable reference for calibrated and interpretable cardiovascular machine learning.
            </p>
          </article>
          <article className="cv-card">
            <h3>Modelling approach</h3>
            <p>
              L2-regularised, class-balanced logistic regression with scaled continuous and one-hot categorical inputs,
              calibrated by one sigmoid fitted on pooled out-of-fold predictions. Fitted on 242 development rows of the
              Kaggle redistribution of the UCI Cleveland data.
            </p>
          </article>
          <article className="cv-card">
            <h3>Evaluation philosophy</h3>
            <p>
              Designs are written and hashed before any code runs, failures are recorded as carefully as successes, and
              splits keep duplicate patients together. The 61 locked rows are never read by these studies.
            </p>
          </article>
        </div>
        <div className="cv-grid cv-grid--4 cv-mt">
          <Link href="/model" className="cv-card">
            <Icon name="model" />
            <h3>The served model</h3>
            <p>Identity, inputs, calibration and explanation method.</p>
          </Link>
          <Link href="/research/evaluations" className="cv-card">
            <Icon name="database" />
            <h3>Recorded evaluations</h3>
            <p>The research database, rendered on the server for every request.</p>
          </Link>
          <Link href="/research/workspace" className="cv-card">
            <Icon name="lock" />
            <h3>Researcher workspace</h3>
            <p>Imports and feedback review. Needs research accounts to be switched on.</p>
          </Link>
          <Link href="/learn" className="cv-card">
            <Icon name="book" />
            <h3>Clinical background</h3>
            <p>Coronary anatomy and what each measurement records.</p>
          </Link>
        </div>
      </Section>

      <Section id="evaluation" tone="surface" labelledBy="evaluation-title">
        <SectionHead id="evaluation-title" eyebrow="Model evaluation" title="How the training recipe performs on its own data">
          The served model uses the pooled-calibration recipe (right-hand column), adopted after study H2.1.
        </SectionHead>
        <div className="cv-table-wrap">
          <table className="cv-table">
            <caption>
              Mean over 20 repeats of 5-fold nested, duplicate-aware cross-validation on the 242-patient development cohort
              (H2.1). Ranges are the 2.5–97.5th percentiles across repeats.
            </caption>
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col" className="num">
                  Original recipe (1.0.0)
                </th>
                <th scope="col" className="num">
                  Pooled calibration (served since 1.1.0)
                </th>
                <th scope="col">What it tells you, and its limit</th>
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => (
                <tr key={m.name}>
                  <th scope="row">{m.name}</th>
                  <td className="num">
                    {m.original}
                    {m.range && <span className="range">{m.range}</span>}
                  </td>
                  <td className="num">{m.pooled}</td>
                  <td>
                    {m.meaning} <strong>Limit:</strong> {m.limit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Callout tone="caution" role="note" className="cv-mt">
          <strong>These are development-cohort results, not external validation.</strong> They describe how the training
          recipe behaves on the same 242 historical patients it learns from, re-split many times. They are not evidence of
          clinical accuracy for any other population.
        </Callout>
      </Section>

      <Section id="cohorts" labelledBy="cohorts-title">
        <SectionHead id="cohorts-title" eyebrow="Datasets" title="The cohorts behind the research">
          Public, de-identified UCI heart-disease cohorts. Only the Cleveland data trains the served model.
        </SectionHead>
        <div className="cv-cohorts">
          {COHORTS.map((c) => (
            <article className="cv-card" key={c.name}>
              <Tag tone={c.role === "Development cohort" ? "live" : "conditional"} plain>
                {c.role}
              </Tag>
              <h3>{c.name}</h3>
              <dl className="cv-kv">
                <dt>Location</dt>
                <dd>{c.place}</dd>
                <dt>Patients</dt>
                <dd>{c.patients}</dd>
              </dl>
              <p>{c.use}</p>
            </article>
          ))}
        </div>
      </Section>

      <Section id="milestones" tone="tint" labelledBy="milestones-title">
        <SectionHead id="milestones-title" eyebrow="Research milestones" title="What has been done, in order" />
        <div className="cv-eras">
          {ERAS.map((era, e) => (
            <div key={era.name} className="cv-era">
              <h3 className="cv-era-title" id={`era-${e}`}>
                {era.name}
              </h3>
              <ol className="cv-timeline" aria-labelledby={`era-${e}`}>
                {era.items.map((m) => (
                  <li key={m.title}>
                    <div className="cv-timeline-head">
                      <span className="cv-plate">{m.when}</span>
                      <Tag tone={STATUS_TONE[m.status]}>{MILESTONE_LABEL[m.status]}</Tag>
                    </div>
                    <h4>{m.title}</h4>
                    <p>{m.body}</p>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </Section>

      <Section id="database" labelledBy="database-title">
        <SectionHead id="database-title" eyebrow="Research database" title="Every recorded evaluation, by model and cohort">
          Loaded in your browser from the research database. If the database is not connected in this environment, the
          table says so rather than showing old numbers.
        </SectionHead>
        <DatabaseEvaluations />
        <div className="cv-actions cv-mt">
          <ArrowLink href="/research/evaluations">The same table, rendered on the server</ArrowLink>
          <ArrowLink href="/research/workspace">Researcher workspace</ArrowLink>
        </div>
      </Section>

      <Section id="limits" tone="surface" labelledBy="limits-title">
        <SectionHead id="limits-title" eyebrow="Research limitations" title="Where the evidence stops" />
        <div className="cv-grid cv-grid--4">
          <article className="cv-card">
            <Tag tone="caution" plain>
              Cohort
            </Tag>
            <h3>A small historical cohort</h3>
            <p>242 development rows from a public redistribution of 1980s Cleveland records, with duplicate patients.</p>
          </article>
          <article className="cv-card">
            <Tag tone="caution" plain>
              Validation
            </Tag>
            <h3>No external clinical validation</h3>
            <p>
              The served model has not been validated on an independent population. The locked test rows are no longer
              independent of earlier work.
            </p>
          </article>
          <article className="cv-card">
            <Tag tone="caution" plain>
              Features
            </Tag>
            <h3>Missing values in two inputs</h3>
            <p>
              In the training data <code>ca = 4</code> and <code>thal = 0</code> stand for a missing measurement (R6). The
              model learned from only six such rows, so the assessment does not offer them.
            </p>
          </article>
          <article className="cv-card">
            <Tag tone="caution" plain>
              Calibration
            </Tag>
            <h3>Calibration elsewhere is unknown</h3>
            <p>
              The served recipe is well calibrated on the development cohort (slope 1.003). How it calibrates on other
              populations has not been measured.
            </p>
          </article>
        </div>
        <Callout tone="neutral" role="note" className="cv-mt">
          <strong>Not a diagnostic tool.</strong> CardioVanta must not be used to diagnose, treat or triage anyone.
        </Callout>
      </Section>

      <Section id="sources" labelledBy="sources-title">
        <SectionHead id="sources-title" eyebrow="Research documentation" title="Read the sources">
          Reports open on GitHub in a new tab.
        </SectionHead>
        <SourceList items={SOURCES.map((doc) => ({ href: sourceLink(doc), title: doc.title, note: doc.note }))} />
      </Section>
    </>
  );
}
