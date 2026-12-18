import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InAssessment } from "../../../components/knowledge/InAssessment";
import { LazyWidget } from "../../../components/knowledge/LazyWidget";
import { Passage } from "../../../components/knowledge/Passage";
import { Quiz } from "../../../components/knowledge/Quiz";
import { SeeIn3D } from "../../../components/knowledge/SeeIn3D";
import { SourcesList } from "../../../components/knowledge/SourcesList";
import { DocShell } from "../../../components/shell/DocShell";
import { TOPICS, topicBySlug } from "../../../content/knowledge";
import type { TopicSection } from "../../../content/knowledge/types";
import { NAV_BACK, NAV_LATERAL } from "../../../lib/motion";
import "../knowledge.css";

interface Props {
  params: Promise<{ slug: string }>;
}

/** Only the topics that exist are built; any other address is a 404. */
export const dynamicParams = false;
export const generateStaticParams = () => TOPICS.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const topic = topicBySlug((await params).slug);
  return topic ? { title: `${topic.title} | CardioVanta Knowledge Centre`, description: topic.summary.text } : {};
}

function Section({ section }: { section: TopicSection }) {
  const Tag = section.layout === "steps" ? "ol" : "div";
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`}>
      <h2 id={`${section.id}-title`}>{section.heading}</h2>
      <Tag className={`kc-${section.layout}`}>
        {section.items.map((item, i) => {
          const Item = section.layout === "steps" ? "li" : "div";
          return (
            <Item key={item.title ?? i} className={section.layout === "steps" ? "kc-card" : undefined}>
              {section.layout === "steps" && <span className="kc-step-num" aria-hidden="true">{i + 1}</span>}
              {item.title && <h3>{item.title}</h3>}
              <div>{item.paragraphs.map((p) => <Passage key={p.text} content={p} />)}</div>
            </Item>
          );
        })}
      </Tag>
      {section.note && <Passage content={section.note} className="kc-note" />}
    </section>
  );
}

export default async function KnowledgeTopicPage({ params }: Props) {
  const topic = topicBySlug((await params).slug);
  if (!topic) notFound();
  return (
    <DocShell>
      <article className="kc kc-topic-page">
        <header className="kc-topic-hero">
          <div>
            <p className="kc-breadcrumb">
              <Link href="/knowledge" transitionTypes={[NAV_BACK]}>Knowledge Centre</Link> / {topic.category} / {topic.title}
            </p>
            <h1>{topic.title}</h1>
            <Passage content={topic.summary} className="kc-lede" />
          </div>
          <InAssessment content={topic.inAssessment} />
        </header>

        <LazyWidget content={topic.widget} />

        {topic.sections.map((section) => <Section key={section.id} section={section} />)}

        <div className="kc-pair">
          <section className="kc-card kc-model" aria-labelledby="model">
            <p className="kc-kicker">In CardioVanta’s model</p>
            <h2 id="model">{topic.model.title}</h2>
            {topic.model.paragraphs.map((p) => <Passage key={p.text} content={p} />)}
            <Passage content={topic.model.caution} className="kc-fine" />
          </section>
          <SeeIn3D heading={topic.explorerHeading} structures={topic.explorerStructures} />
        </div>

        <Quiz quiz={topic.quiz} />

        <footer className="kc-foot">
          <nav aria-labelledby="related">
            <h2 id="related">Related</h2>
            <ul>
              {topic.related.map((r) => (
                <li key={r.href}><Link href={r.href} transitionTypes={[NAV_LATERAL]}>{r.label}</Link></li>
              ))}
            </ul>
          </nav>
          <div>
            <SourcesList ids={topic.sources} lastChecked={topic.lastChecked} />
            <p className="kc-disclaimer">Educational, not medical advice.</p>
          </div>
        </footer>
      </article>
    </DocShell>
  );
}
