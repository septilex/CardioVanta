import Image from "next/image";
import Link from "next/link";
import { ArrowLink, ButtonLink, Callout, Container, EcgRule, Icon, Section, SectionHead, StatusTag, type IconName } from "../components/ui";
import { CAPABILITIES, ROADMAP } from "../domain/platform";
import { ESTIMATE_IS, ESTIMATE_IS_NOT, SERVED_MODEL } from "../domain/model";
import { METRICS } from "../domain/research";
import { PREDICTION_AVAILABILITY } from "../lib/predictionAvailability";

const CAPABILITY_ICON: Record<string, IconName> = {
  assessment: "pulse",
  model: "model",
  research: "flask",
  learn: "book",
  workspace: "database",
  "anatomy-3d": "cube",
  global: "globe",
  assistant: "chat",
};

const STEPS = [
  {
    title: "Measure",
    body: "Thirteen inputs from a clinical work-up: history, resting tests, an exercise test and two imaging results.",
  },
  {
    title: "Validate",
    body: "Every value is checked against the feature contract before anything is sent. Out-of-range values are flagged, not hidden.",
  },
  {
    title: "Estimate",
    body: "A calibrated logistic model returns the probability that significant obstructive CAD is present now.",
  },
  {
    title: "Explain",
    body: "Each input's push towards or away from CAD present is shown, with the limits of what that means.",
  },
];

const metric = (name: string) => METRICS.find((m) => m.name === name)!;

/** Home: what CardioVanta is, what is live, how the instrument works, and where the platform is going. */
export default function HomePage() {
  const live = PREDICTION_AVAILABILITY.enabled;
  return (
    <>
      <section className="cv-hero" aria-labelledby="hero-title">
        <Container>
          <div className="cv-hero-grid">
            <div className="cv-hero-copy">
              <p className="cv-eyebrow cv-enter">Cardiovascular research platform</p>
              <h1 id="hero-title">
                Cardiovascular intelligence, built to be checked.
              </h1>
              <p className="cv-lede cv-enter" style={{ "--cv-i": 2 } as React.CSSProperties}>
                Understand a research estimate of existing coronary artery disease: CardioVanta turns 13 clinical
                measurements into a calibrated probability, shows which inputs moved it, and says plainly how far it
                can be trusted.
              </p>
              <div className="cv-actions cv-enter" style={{ "--cv-i": 3 } as React.CSSProperties}>
                <ButtonLink href="/assessment" icon="arrowRight">
                  Start the assessment
                </ButtonLink>
                <ButtonLink href="/model" variant="secondary">
                  How the model works
                </ButtonLink>
              </div>
              <p className="cv-hero-note cv-enter" style={{ "--cv-i": 4 } as React.CSSProperties}>
                <Icon name="shield" width={16} height={16} />
                Research and education only. Not a diagnosis, not a prediction of future events.
              </p>
            </div>
            <figure className="cv-hero-figure">
              <div className="cv-hero-plate">
                <Image
                  src="/images/anatomical-heart.webp"
                  alt="Engraving-style illustration of the human heart with its great vessels and surface coronary arteries."
                  width={576}
                  height={1024}
                  priority
                  sizes="(min-width: 64rem) 420px, 80vw"
                />
              </div>
              <figcaption>
                <span className="cv-plate">Fig. 1</span>
                <span>Anatomical illustration for orientation. It is not a model of any person&apos;s heart.</span>
              </figcaption>
            </figure>
          </div>
        </Container>
        <div className="cv-instrument" aria-label="Served model">
          <Container>
            <dl className="cv-instrument-grid">
              <div>
                <dt>Served model</dt>
                <dd className="cv-mono">
                  {SERVED_MODEL.id} {SERVED_MODEL.version}
                </dd>
              </div>
              <div>
                <dt>Inputs</dt>
                <dd>13 · contract {SERVED_MODEL.contractVersion}</dd>
              </div>
              <div>
                <dt>Calibration slope</dt>
                <dd>
                  {metric("Calibration slope").pooled} <span>development cohort</span>
                </dd>
              </div>
              <div>
                <dt>Assessment</dt>
                <dd>
                  <span className={live ? "cv-dot is-live" : "cv-dot"} aria-hidden="true" />
                  {live ? "Enabled" : "Paused"}
                  <Link href="/platform-status" className="cv-instrument-link">
                    Live status
                  </Link>
                </dd>
              </div>
            </dl>
          </Container>
          <EcgRule />
        </div>
      </section>

      <Section labelledBy="platform-title">
        <SectionHead id="platform-title" eyebrow="The platform" title="One instrument, done properly. More to come, honestly labelled.">
          CardioVanta starts with a single, auditable model and builds outward. Every area says whether it is live or
          switched on only where configured; planned areas are listed separately under the roadmap.
        </SectionHead>
        <ul className="cv-capabilities">
          {CAPABILITIES.filter((c) => c.status !== "planned").map((c) => {
            const body = (
              <>
                <span className="cv-capability-icon">
                  <Icon name={CAPABILITY_ICON[c.id] ?? "layers"} />
                </span>
                <div className="cv-capability-top">
                  <h3>{c.name}</h3>
                  <StatusTag status={c.status} />
                </div>
                <p>{c.summary}</p>
                {c.requires && <p className="cv-fine">Needs {c.requires}.</p>}
              </>
            );
            return (
              <li key={c.id} className={`cv-capability is-${c.status}`}>
                {c.href ? (
                  <Link href={c.href} className="cv-capability-link">
                    {body}
                  </Link>
                ) : (
                  <div className="cv-capability-link">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section tone="tint" labelledBy="how-title">
        <SectionHead id="how-title" eyebrow="How the assessment works" title="From measurements to an explained probability">
          Four steps, each one inspectable. The model is a calibrated logistic regression chosen because every part of
          it can be read.
        </SectionHead>
        <ol className="cv-steps">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="cv-steps-num" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="cv-actions cv-mt">
          <ArrowLink href="/model">Read the model in full</ArrowLink>
          <ArrowLink href="/learn">What the 13 measurements are</ArrowLink>
        </div>
      </Section>

      <Section tone="night" labelledBy="meaning-title">
        <SectionHead id="meaning-title" eyebrow="Read it correctly" title="What the number is, and what it is not">
          The estimate concerns disease that may already be present, in people like those the model learned from. It
          carries no validated decision threshold.
        </SectionHead>
        <div className="cv-isnot">
          <div>
            <h3>
              <Icon name="check" /> It is
            </h3>
            <ul>
              {ESTIMATE_IS.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>
              <Icon name="close" /> It is not
            </h3>
            <ul>
              {ESTIMATE_IS_NOT.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section labelledBy="evidence-title">
        <div className="cv-split cv-split--even">
          <SectionHead id="evidence-title" eyebrow="Evidence" title="Measured openly, including where it falls short">
            Figures come from pre-registered study H2.1: 20 repeats of nested, duplicate-aware cross-validation on the
            242-patient development cohort. They are internal results, not external validation.
          </SectionHead>
          <dl className="cv-evidence">
            <div>
              <dt>ROC-AUC</dt>
              <dd className="cv-num">{metric("ROC-AUC").pooled}</dd>
              <p>Ranks a patient with disease above one without about 91 times in 100.</p>
            </div>
            <div>
              <dt>Calibration slope</dt>
              <dd className="cv-num">{metric("Calibration slope").pooled}</dd>
              <p>Up from {metric("Calibration slope").original}; 1 means probabilities are the right size.</p>
            </div>
            <div>
              <dt>Development patients</dt>
              <dd className="cv-num">{SERVED_MODEL.developmentRows}</dd>
              <p>One historical US referral cohort. No independent population has validated this model.</p>
            </div>
          </dl>
        </div>
        <Callout tone="caution" role="note" className="cv-mt">
          <strong>Development-cohort results only.</strong> They describe how the recipe behaves on the patients it
          learned from, re-split many times. <Link href="/research">See every study and its limits</Link>.
        </Callout>
      </Section>

      <Section tone="tint" labelledBy="roadmap-title">
        <SectionHead id="roadmap-title" eyebrow="Roadmap" title="Where CardioVanta is going">
          Three larger capabilities shape the platform&apos;s architecture today. None of them is built yet, and none
          will be presented as working until it is.
        </SectionHead>
        <ul className="cv-roadmap">
          {ROADMAP.map((item) => (
            <li key={item.id}>
              <span className="cv-capability-icon">
                <Icon name={CAPABILITY_ICON[item.id]} />
              </span>
              <StatusTag status="planned" />
              <h3>{item.name}</h3>
              <p>{item.why}</p>
            </li>
          ))}
        </ul>
        <div className="cv-actions cv-mt">
          <ArrowLink href="/about#roadmap">Read the roadmap and its prerequisites</ArrowLink>
        </div>
      </Section>

      <section className="cv-cta" aria-labelledby="cta-title">
        <Container>
          <h2 id="cta-title">See the estimate, its explanation and its limits.</h2>
          <p>
            Bring real measurements, or explore with a clearly labelled synthetic sample. Nothing you enter is stored.
          </p>
          <div className="cv-actions">
            <ButtonLink href="/assessment" icon="arrowRight">
              Start the assessment
            </ButtonLink>
            <ButtonLink href="/privacy" variant="secondary">
              How your data is handled
            </ButtonLink>
          </div>
        </Container>
      </section>
    </>
  );
}
