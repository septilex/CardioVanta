import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLink, Callout, Figure, PageHeader, PageToc, Section, SectionHead, Tag } from "../../components/ui";
import { CoronarySchematic } from "../../components/anatomy/CoronarySchematic";
import { FIELD_GUIDE, INPUT_STAGES, SOURCE_LABEL, SPECIALIST_SOURCES, developmentRangeText } from "../../features/assessment/fields";
import { OUTCOME } from "../../types/generated-features";

export const metadata: Metadata = {
  title: "Learn",
  description:
    "Heart and coronary artery disease basics: the coronary arteries, what obstructive CAD is, how it is confirmed, and what each of CardioVanta's 13 measurements records.",
};

const TOC = [
  { id: "arteries", label: "Coronary arteries" },
  { id: "cad", label: "Obstructive CAD" },
  { id: "confirm", label: "How it is confirmed" },
  { id: "measurements", label: "The 13 measurements" },
  { id: "limits", label: "What a model cannot see" },
];

export default function LearnPage() {
  return (
    <>
      <PageHeader
        eyebrow="Learn"
        title="Heart and coronary artery disease, the basics"
        lede="The background you need to read a CardioVanta estimate: where the coronary arteries run, what it means for one to be obstructed, and what each measurement records. General education, not medical advice."
      />
      <PageToc label="On this page" items={TOC} />

      <Section id="arteries" labelledBy="arteries-title">
        <div className="cv-split cv-split--even">
          <div>
            <SectionHead id="arteries-title" eyebrow="Anatomy" title="The heart feeds itself through the coronary arteries">
              The heart muscle pumps blood to the whole body, and needs its own supply to do it. That supply comes from the
              coronary arteries, which leave the aorta just above the heart and run over its surface.
            </SectionHead>
            <div className="cv-prose">
              <ul>
                <li>
                  The <strong>left main</strong> artery is short and divides into the <strong>left anterior descending</strong>{" "}
                  artery, down the front of the heart, and the <strong>circumflex</strong> artery, around its left side.
                </li>
                <li>
                  The <strong>right coronary artery</strong> runs around the right side and usually supplies the back and
                  underside.
                </li>
                <li>Smaller branches spread from these into the muscle. Their exact pattern varies from person to person.</li>
              </ul>
            </div>
          </div>
          <Figure plate="Fig. 2" caption="Schematic front view, not to scale. The patient's left is on the right of the drawing.">
            <CoronarySchematic />
          </Figure>
        </div>
      </Section>

      <Section id="cad" tone="tint" labelledBy="cad-title">
        <div className="cv-split">
          <SectionHead id="cad-title" eyebrow="Disease" title="What obstructive coronary artery disease is">
            In coronary artery disease, fatty deposits (plaque) build up in the artery wall and narrow the channel blood flows
            through.
          </SectionHead>
          <div className="cv-prose">
            <p>
              A narrowed artery may deliver enough blood at rest but not during effort, which can cause chest pain on
              exertion (angina). Some people have significant narrowing with no symptoms at all.
            </p>
            <h3>&ldquo;Significant&rdquo; and &ldquo;obstructive&rdquo;</h3>
            <p>
              CardioVanta&apos;s outcome uses a precise definition: <em>{OUTCOME.clinical_definition}</em> A smaller
              narrowing is still disease, but it is not what this model estimates.
            </p>
            <h3>Present now, not in the future</h3>
            <p>
              The estimate concerns narrowing that may already be there. It is not the chance of a heart attack, which
              depends on other things, such as whether a plaque ruptures.
            </p>
          </div>
        </div>
      </Section>

      <Section id="confirm" labelledBy="confirm-title">
        <SectionHead id="confirm-title" eyebrow="Diagnosis" title="How it is confirmed">
          Only a clinician can diagnose coronary artery disease, using tests chosen for the person in front of them.
        </SectionHead>
        <div className="cv-grid">
          <article className="cv-card">
            <Tag tone="conditional" plain>
              Shows the arteries
            </Tag>
            <h3>Coronary angiography</h3>
            <p>
              Dye is injected into the coronary arteries through a thin tube and filmed with X-rays, showing where and how
              much they are narrowed. The model&apos;s outcome is what angiography found in the development cohort.
            </p>
          </article>
          <article className="cv-card">
            <Tag tone="conditional" plain>
              Shows the arteries
            </Tag>
            <h3>CT coronary angiography</h3>
            <p>A CT scan after a contrast injection gives a non-invasive picture of the arteries and any plaque.</p>
          </article>
          <article className="cv-card">
            <Tag plain>Shows the effects</Tag>
            <h3>Stress tests</h3>
            <p>
              An exercise ECG or a perfusion scan looks for signs that the heart muscle is short of blood under stress. Four
              of CardioVanta&apos;s inputs come from an exercise ECG and one from a thallium perfusion scan.
            </p>
          </article>
        </div>
      </Section>

      <Section id="measurements" tone="surface" labelledBy="measurements-title">
        <SectionHead id="measurements-title" eyebrow="The 13 measurements" title="What each input records">
          Grouped as the assessment asks for them. Inputs marked as specialist tests come from an exercise ECG, coronary
          fluoroscopy or a thallium scan, not a routine visit.
        </SectionHead>
        <div className="cv-measure-groups">
          {INPUT_STAGES.map((stage) => (
            <section key={stage.id} className="cv-card" aria-labelledby={`m-${stage.id}`}>
              <p className="cv-card-index">{stage.num}</p>
              <h3 id={`m-${stage.id}`}>{stage.title}</h3>
              <dl>
                {stage.fieldKeys.map((id) => {
                  const guide = FIELD_GUIDE[id];
                  const range = developmentRangeText(id);
                  return (
                    <div key={id}>
                      <dt>
                        {guide.label} <code>{id}</code>
                      </dt>
                      <dd>
                        {guide.help} <span className="cv-muted">Source: {SOURCE_LABEL[guide.source]}{SPECIALIST_SOURCES.has(guide.source) ? " (specialist test)" : ""}.</span>
                        {range && <span className="cv-muted"> {range}.</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ))}
        </div>
        <div className="cv-actions cv-mt">
          <ArrowLink href="/assessment">Use them in the assessment</ArrowLink>
          <ArrowLink href="/model#inputs">See every code and how it was verified</ArrowLink>
        </div>
      </Section>

      <Section id="limits" labelledBy="limits-title">
        <div className="cv-split">
          <SectionHead id="limits-title" eyebrow="Honest limits" title="What a model of 13 numbers cannot see">
            The assessment never sees an image of anyone&apos;s heart. It cannot say which artery might be narrowed, or how
            badly.
          </SectionHead>
          <div className="cv-prose">
            <p>
              The schematic above is the same for everyone. A personalised picture of a heart would need imaging data, such
              as a CT scan, and validated methods to build it. CardioVanta plans an interactive, educational 3D heart, but
              it will be a generic model, clearly labelled, unless and until validated personalisation exists.{" "}
              <Link href="/about#roadmap">Read the roadmap</Link>.
            </p>
          </div>
        </div>
        <Callout tone="critical" role="note" className="cv-mt">
          <strong>If you have chest pain or pressure now</strong>, especially with breathlessness, sweating, nausea, or pain
          spreading to the arm, jaw or back, do not use this site. Call your local emergency number.
        </Callout>
      </Section>
    </>
  );
}
