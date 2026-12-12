import Link from "next/link";
import type { Metadata } from "next";
import { DocShell } from "../../components/shell/DocShell";
import { NAV_LATERAL } from "../../lib/motion";
import "./research-studio.css";

export const metadata: Metadata = {
  title: "Research Studio | CardioVanta",
  description: "The entry point to CardioVanta's research modules, showing which are available and which are planned.",
};

interface Module {
  label: string;
  summary: string;
  href?: string;
}

const MODULES: Module[] = [
  {
    label: "Research & Evidence",
    href: "/research",
    summary: "How the model was built, how it performs on its development cohort, and where the evidence stops.",
  },
  {
    label: "Model Evaluations",
    href: "/research/evaluations",
    summary: "Every evaluation recorded in the research database, by model version and cohort.",
  },
  { label: "Dataset Explorer", summary: "Browse the datasets behind the model." },
  { label: "Model Laboratory", summary: "Work with model configurations and experiments." },
  { label: "Research Projects", summary: "Organise research work into projects." },
  { label: "Literature Library", summary: "A reference library of cardiovascular literature." },
  { label: "Publications", summary: "Outputs from CardioVanta research." },
];

export default function ResearchStudioPage() {
  const available = MODULES.filter((m) => m.href);
  const planned = MODULES.filter((m) => !m.href);
  return (
    <DocShell>
      <div className="rs-page">
        <header className="rs-intro">
          <p className="rs-eyebrow">Research Studio</p>
          <h1>Research Studio</h1>
          <p>
            One place for CardioVanta&apos;s research work. The modules below are either available now or planned;
            planned modules are not yet built and show no data.
          </p>
        </header>

        <section aria-labelledby="rs-available">
          <h2 id="rs-available" className="rs-heading">Available now</h2>
          <ul className="rs-grid">
            {available.map((m) => (
              <li key={m.label}>
                <Link href={m.href!} transitionTypes={[NAV_LATERAL]} className="rs-card rs-card--link">
                  <span className="rs-card-title">{m.label}</span>
                  <span className="rs-card-text">{m.summary}</span>
                  <span className="rs-card-cta">
                    Open <span aria-hidden="true">→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="rs-planned">
          <h2 id="rs-planned" className="rs-heading">Planned</h2>
          <ul className="rs-grid">
            {planned.map((m) => (
              <li key={m.label}>
                <div className="rs-card rs-card--planned">
                  <span className="rs-card-title">
                    {m.label}
                    <span className="cv-soon-tag">Coming Soon</span>
                  </span>
                  <span className="rs-card-text">{m.summary}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </DocShell>
  );
}
