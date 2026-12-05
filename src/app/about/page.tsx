import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLink, Callout, PageHeader, PageToc, Section, SectionHead, StatusTag } from "../../components/ui";
import { CAPABILITIES, ROADMAP } from "../../domain/platform";
import { SERVED_MODEL, sourceUrl } from "../../domain/model";

export const metadata: Metadata = {
  title: "About",
  description:
    "What CardioVanta is, why it exists, the principles it is built on, and where the platform is going, with every planned capability clearly marked as not yet built.",
};

const PRINCIPLES = [
  {
    title: "Say exactly what is estimated",
    body: "Every result names its outcome (existing significant obstructive CAD), its population and its model version. No number appears without its meaning.",
  },
  {
    title: "Calibrate before you explain",
    body: "A probability is only useful if its size means something. Calibration is measured openly, and the served recipe was changed when a study showed it was under-confident.",
  },
  {
    title: "Explanations are not causes",
    body: "Contributions show how the model reacted. They are never presented as what causes disease, or as advice to change anything.",
  },
  {
    title: "No threshold without validation",
    body: "There is no validated cut-off, so the platform shows a probability on a continuous scale and nothing that looks like a risk band.",
  },
  {
    title: "Only claim what works",
    body: "Features are labelled live, switched on per deployment, or planned. Nothing planned is presented as available, and nothing disabled pretends to work.",
  },
  {
    title: "Store as little as possible",
    body: "Assessment inputs and results are not saved, and operational logs carry no health values. Optional features store only what they need, on a schedule.",
  },
];

const TECH = [
  { group: "Web application", items: ["Next.js 16 App Router", "React 19 server components", "TypeScript", "Plain CSS design tokens"] },
  { group: "Prediction API", items: ["FastAPI and Pydantic 2", "Python 3.12", "NumPy-only model serving", "Vercel Python function"] },
  { group: "Model and contract", items: ["cardiovanta_ml package", "SHA-256 verified registry", "Generated feature contract", "Pre-registered studies"] },
  { group: "Quality", items: ["GitHub Actions on every change", "pytest and Jest", "Research-data quarantine in CI", "Privacy-minimal logging"] },
];

const TOC = [
  { id: "purpose", label: "Purpose" },
  { id: "principles", label: "Principles" },
  { id: "platform", label: "Platform" },
  { id: "roadmap", label: "Roadmap" },
  { id: "use", label: "Intended use" },
];

export default function AboutPage() {
  return (
    <>
      <PageHeader
        eyebrow="About"
        title="About CardioVanta"
        lede="Understand the CAD estimate, its explanation and its limits. CardioVanta is a cardiovascular machine-learning research platform: it starts with one auditable instrument and is built to grow, honestly."
      />
      <PageToc label="On this page" items={TOC} />

      <Section id="purpose" labelledBy="purpose-title">
        <div className="cv-split">
          <SectionHead id="purpose-title" eyebrow="Purpose" title="Making cardiovascular machine learning understandable" />
          <div className="cv-prose">
            <p>
              Many heart-disease models publish a single accuracy figure and a yes-or-no answer. Behind it there is often
              an uncalibrated score, no explanation, and sometimes an outcome pointing the wrong way. CardioVanta was
              itself one of those: its first model scored disease backwards until a study caught it.
            </p>
            <p>
              The platform exists to do the opposite in the open: say what is estimated, measure how well, show what moved
              each estimate, and publish where the evidence stops. Today it serves{" "}
              <span className="cv-mono">
                {SERVED_MODEL.id} {SERVED_MODEL.version}
              </span>
              ; every page that describes the model reads its facts from the registered artifact.
            </p>
            <p>
              It is meant for people studying calibrated and explainable machine learning: researchers, reviewers,
              students and curious readers.
            </p>
          </div>
        </div>
      </Section>

      <Section id="principles" tone="surface" labelledBy="principles-title">
        <SectionHead id="principles-title" eyebrow="Principles" title="Built to be checked, not just believed" />
        <ol className="cv-principles">
          {PRINCIPLES.map((p) => (
            <li key={p.title}>
              <h3>{p.title}</h3>
              <p>{p.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="platform" labelledBy="platform-title">
        <SectionHead id="platform-title" eyebrow="Platform" title="What exists today">
          Live areas work on the public deployment. Areas marked &ldquo;When enabled&rdquo; are built and tested, and turn
          on only where their services are configured.
        </SectionHead>
        <div className="cv-table-wrap">
          <table className="cv-table">
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col">Status</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {CAPABILITIES.map((c) => (
                <tr key={c.id}>
                  <th scope="row">{c.href ? <Link href={c.href}>{c.name}</Link> : c.name}</th>
                  <td>
                    <StatusTag status={c.status} />
                  </td>
                  <td>
                    {c.summary}
                    {c.requires && <span className="range">Needs {c.requires}.</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="cv-mt">What it is built with</h3>
        <div className="cv-tech cv-mt">
          {TECH.map((t) => (
            <div key={t.group} className="cv-card cv-card--flat">
              <h4>{t.group}</h4>
              <ul>
                {t.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section id="roadmap" tone="tint" labelledBy="roadmap-title">
        <SectionHead id="roadmap-title" eyebrow="Roadmap" title="Planned, and not built yet">
          Three larger capabilities shape today&apos;s architecture. Each one has prerequisites that must be met before any
          of it is shown as working. Architecture notes are public.
        </SectionHead>
        <div className="cv-roadmap-detail">
          {ROADMAP.map((item) => (
            <article key={item.id} aria-labelledby={`road-${item.id}`}>
              <div>
                <StatusTag status="planned" />
                <h3 id={`road-${item.id}`} className="cv-mt-sm">
                  {item.name}
                </h3>
                <p>{item.why}</p>
              </div>
              <div>
                <h4>Before it can ship</h4>
                <ul>
                  {item.prerequisites.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <p className="cv-mt-sm">
                  <ArrowLink href={sourceUrl(item.doc)} external>
                    Architecture note
                  </ArrowLink>
                </p>
              </div>
            </article>
          ))}
        </div>
      </Section>

      <Section id="use" labelledBy="use-title">
        <SectionHead id="use-title" eyebrow="Intended use" title="A research prototype, not a medical device" />
        <Callout tone="critical" role="note">
          <strong>
            CardioVanta is an educational and research prototype. It is not clinically validated and must not be used for
            diagnosis, treatment decisions or emergency medical decisions.
          </strong>{" "}
          If you are worried about your heart, speak to a doctor or call your local emergency number.
        </Callout>
        <nav className="cv-actions cv-mt" aria-label="Continue">
          <ArrowLink href="/research">Research &amp; Evidence</ArrowLink>
          <ArrowLink href="/assessment">The assessment</ArrowLink>
          <ArrowLink href="/privacy">Privacy</ArrowLink>
        </nav>
      </Section>
    </>
  );
}
