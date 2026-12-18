import Link from "next/link";
import type { Topic } from "../../content/knowledge/types";
import { NAV_LATERAL } from "../../lib/motion";
import { Passage } from "./Passage";

/** Where the topic appears in the Assessment, with a way back to it. */
export function InAssessment({ content }: { content: Topic["inAssessment"] }) {
  return (
    <aside className="kc-card kc-in-assessment" aria-label="In the Assessment">
      <p className="kc-kicker">In the Assessment</p>
      <p className="kc-in-assessment-title">{content.title}</p>
      <Passage content={content.body} />
      <Link href="/assessment" transitionTypes={[NAV_LATERAL]}>Back to the Assessment</Link>
    </aside>
  );
}
