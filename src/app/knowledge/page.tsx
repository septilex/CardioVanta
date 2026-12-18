import type { Metadata } from "next";
import Link from "next/link";
import { AboutInput } from "../../components/knowledge/AboutInput";
import { Passage } from "../../components/knowledge/Passage";
import { TopicPreview } from "../../components/knowledge/TopicPreview";
import { DocShell } from "../../components/shell/DocShell";
import { hubCards, hubInputs } from "../../content/knowledge/hub";
import { NAV_FORWARD, NAV_LATERAL } from "../../lib/motion";
import { FIELD_GUIDE, STAGES } from "../assessment/studio/fields";
import "./knowledge.css";

export const metadata: Metadata = {
  title: "Heart Health Knowledge Centre | CardioVanta",
  description: "Short, hands-on explainers for each measurement the CardioVanta Assessment asks for, and for the result it gives.",
};

export default function KnowledgeHubPage() {
  return (
    <DocShell>
      <div className="kc kc-hub">
        <header className="kc-hub-hero">
          <div>
            <p className="kc-kicker">Heart Health Knowledge Centre</p>
            <h1>Understand every part of your assessment</h1>
            <p className="kc-lede">
              Short, hands-on explainers for each measurement the Assessment asks for, and for the result it gives. Move the
              controls, compare the cases, then see the anatomy in 3D.
            </p>
          </div>
          <nav className="kc-card kc-path" aria-label="Assess, understand, explore">
            <p>Assess, understand, explore</p>
            <ol>
              <li><Link href="/assessment" transitionTypes={[NAV_LATERAL]}>1 · Take the Assessment</Link></li>
              <li><a href="#inputs">2 · Learn what each input means</a></li>
              <li><Link href="/explorer" transitionTypes={[NAV_LATERAL]}>3 · See the heart in 3D</Link></li>
            </ol>
          </nav>
        </header>

        <section aria-labelledby="start">
          <h2 id="start">Start here</h2>
          <div className="kc-topics">
            {hubCards.map((card) => (
              <Link key={card.slug} href={`/knowledge/${card.slug}`} transitionTypes={[NAV_FORWARD]} className="kc-card kc-topic">
                <div className="kc-preview"><TopicPreview slug={card.slug} /></div>
                <div className="kc-topic-text">
                  <p className="kc-kicker">{card.kicker}</p>
                  <h3>{card.title}</h3>
                  <Passage content={card.body} />
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section id="inputs" aria-labelledby="inputs-title">
          <h2 id="inputs-title">Every Assessment input, explained</h2>
          <p className="kc-sub">
            The 13 inputs in the order the Assessment asks for them. Inputs marked “specialist” come from specialist investigations.
          </p>
          <div className="kc-stages">
            {STAGES.map((stage) => (
              <section key={stage.id} className="kc-card" aria-labelledby={`stage-${stage.id}`}>
                <h3 id={`stage-${stage.id}`}>{stage.title}</h3>
                <ul>
                  {stage.fieldKeys.map((id) => {
                    const { label, href } = hubInputs[id];
                    const guide = FIELD_GUIDE[id];
                    const name = <>{label}{guide.specialist && <span> · specialist</span>}</>;
                    return (
                      <li key={id}>
                        {href ? (
                          <Link href={href} transitionTypes={[NAV_FORWARD]}>{name}</Link>
                        ) : (
                          <AboutInput id={`input-${id}`} label={name}>
                            <p>{guide.help}</p>
                            <p>Comes from: {guide.source}.</p>
                          </AboutInput>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </section>

        <section className="kc-band" aria-labelledby="band">
          <div>
            <h2 id="band">See it in 3D</h2>
            <p>Every topic links to the part of the heart it is about, in the 3D Heart Explorer.</p>
          </div>
          <Link href="/explorer" transitionTypes={[NAV_LATERAL]} className="cv-btn kc-band-btn">Open the Explorer</Link>
        </section>

        <p className="kc-disclaimer">
          Educational, not medical advice. CardioVanta cannot confirm or rule out heart disease. If you have symptoms now, call your
          local emergency number.
        </p>
      </div>
    </DocShell>
  );
}
