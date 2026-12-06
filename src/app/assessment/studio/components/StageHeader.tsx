/** StageHeader: the step number, title and purpose of the stage in view. The title receives focus on step change. */
import type { Ref } from "react";

interface Props {
  step: number;
  total: number;
  title: string;
  desc: string;
  answered?: { done: number; total: number };
  headingRef: Ref<HTMLHeadingElement>;
}

export function StageHeader({ step, total, title, desc, answered, headingRef }: Props) {
  return (
    <header className="st-stage-head">
      <p className="st-eyebrow ax-card-step-eyebrow">
        STEP {String(step).padStart(2, "0")} OF {String(total).padStart(2, "0")}
      </p>
      <div className="st-stage-head-row">
        <h1 id="st-stage-title" ref={headingRef} tabIndex={-1} className="st-stage-title">
          {title}
        </h1>
        {answered && (
          <p className="st-stage-count">
            <span className="st-num">{answered.done}</span> of {answered.total} entered
          </p>
        )}
      </div>
      <p className="st-stage-desc">{desc}</p>
    </header>
  );
}
