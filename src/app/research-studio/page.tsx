import Link from "next/link";
import type { Metadata } from "next";
import { DocShell } from "../../components/shell/DocShell";
import { NAV_LATERAL } from "../../lib/motion";
import "./research-studio.css";

export const metadata: Metadata = {
  title: "Research Studio | CardioVanta",
  description: "The entry point to CardioVanta's research: how the model was built, how it was tested, and its limits.",
};

interface Module {
  label: string;
  summary: string;
  href: string;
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
];

export default function ResearchStudioPage() {
  return (
    <DocShell>
      <div className="rs-page">
        <header className="rs-intro">
          <p className="rs-eyebrow">Research Studio</p>
          <h1>Research Studio</h1>
          <p>
            How the CAD model was built and tested, and every evaluation on record.
          </p>
        </header>

        <section aria-labelledby="rs-available">
          <h2 id="rs-available" className="rs-heading">Research pages</h2>
          <ul className="rs-grid">
            {MODULES.map((m) => (
              <li key={m.label}>
                <Link href={m.href} transitionTypes={[NAV_LATERAL]} className="rs-card rs-card--link">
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
      </div>
    </DocShell>
  );
}
