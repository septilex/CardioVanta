import type { ReactNode } from "react";

/** The caption that follows a widget's controls; screen readers announce each change. */
export function Callout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="kc-callout" aria-live="polite" aria-atomic="true">
      <p className="kc-callout-title">{title}</p>
      {children}
    </div>
  );
}
