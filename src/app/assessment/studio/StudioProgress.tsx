/**
 * Overall progress for the guided assessment: a segmented bar plus one button per step. Any step can be reopened,
 * so earlier answers can always be edited; values are kept while moving between steps.
 */
import { REVIEW_INDEX, REVIEW_STEP, STAGES, TOTAL_STEPS, answeredCount, type FormValues } from "./fields";

interface Props {
  current: number;
  values: FormValues;
  onSelect: (index: number) => void;
}

export function StudioProgress({ current, values, onSelect }: Props) {
  const answered = answeredCount(values);
  const steps = [...STAGES.map((s) => ({ num: s.num, title: s.title, keys: s.fieldKeys })), { num: REVIEW_STEP.num, title: REVIEW_STEP.title, keys: [] }];
  return (
    <nav className="st-progress" aria-label="Assessment steps">
      <div className="st-progress-summary">
        <p className="st-progress-step">
          Step <span className="st-num">{current + 1}</span> of {TOTAL_STEPS}
          <span className="st-progress-sep" aria-hidden="true">·</span>
          <span className="st-progress-title">{current === REVIEW_INDEX ? REVIEW_STEP.title : STAGES[current].title}</span>
        </p>
        <p className="st-progress-count">
          <span className="st-num">{answered}</span> / 13 answered
        </p>
      </div>
      <div className="st-progress-bar" aria-hidden="true">
        {steps.map((step, i) => (
          <span key={step.num} data-state={i < current ? "past" : i === current ? "current" : "next"} />
        ))}
      </div>
      <ol className="st-steps">
        {steps.map((step, i) => {
          const done = step.keys.length > 0 && answeredCount(values, step.keys) === step.keys.length;
          const state = i === current ? "current" : done ? "done" : "todo";
          return (
            <li key={step.num}>
              <button
                type="button"
                className="st-step"
                data-state={state}
                aria-current={i === current ? "step" : undefined}
                aria-label={`${step.num} ${step.title}`}
                onClick={() => onSelect(i)}
              >
                <span className="st-step-mark" aria-hidden="true">
                  {state === "done" ? "✓" : step.num}
                </span>
                <span className="st-step-text" aria-hidden="true">
                  <span className="st-step-title">{step.title}</span>
                  <span className="st-step-sub">
                    {step.keys.length ? `${answeredCount(values, step.keys)} of ${step.keys.length}` : "Check and confirm"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
