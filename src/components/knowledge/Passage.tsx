import type { Cited } from "../../content/knowledge/types";

/** One paragraph of sourced prose. A paragraph without a source is not shown. */
export function Passage({ content, className }: { content: Cited; className?: string }) {
  if (content.sources.length < 1) return null;
  return <p className={className}>{content.text}</p>;
}
