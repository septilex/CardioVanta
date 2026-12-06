/**
 * AssessmentJourney: the four stages and the review, each showing completed, current or upcoming state and how many
 * of its measurements are entered. Every step can be reopened, so earlier answers can always be edited.
 */
import { REVIEW_INDEX, REVIEW_STEP, STAGES, TOTAL_STEPS, answeredCount, type FormValues } from "../fields";

interface Props {
  current: number;
  values: FormValues;
  onSelect: (index: number) => void;
}

export function AssessmentJourney({ current, values, onSelect }: Props) {
  const answered = answeredCount(values);
  const steps = [...STAGES.map((s) => ({ num: s.num, title: s.title, keys: s.fieldKeys })), { num: REVIEW_STEP.num, title: REVIEW_STEP.title, keys: [] }];
  return (
    <nav className="st-journey" aria-label="Assessment steps">
      <div className="st-journey-summary">
        <p className="st-journey-step">
          Step <span className="st-num">{current + 1}</span> of {TOTAL_STEPS}
          <span className="st-journey-sep" aria-hidden="true">·</span>
          <span className="st-journey-title">{current === REVIEW_INDEX ? REVIEW_STEP.title : STAGES[current].title}</span>
        </p>
        <p className="st-journey-count">
          <span className="st-num">{answered}</span> / 13 entered
        </p>
      </div>
      <div className="st-journey-meter" aria-hidden="true">
        <span style={{ width: `${(answered / 13) * 100}%` }} />
      </div>
      <ol className="st-journey-list">
        {steps.map((step, i) => {
          const count = answeredCount(values, step.keys);
          const done = step.keys.length > 0 && count === step.keys.length;
          const state = i === current ? "current" : done ? "complete" : i < current ? "incomplete" : "upcoming";
          return (
            <li key={step.num}>
              <button
                type="button"
                className="st-journey-item"
                data-state={state}
                aria-current={i === current ? "step" : undefined}
                aria-label={`${step.num} ${step.title}`}
                onClick={() => onSelect(i)}
              >
                <span className="st-journey-mark" aria-hidden="true">
                  {done ? "✓" : step.num}
                </span>
                <span className="st-journey-text" aria-hidden="true">
                  <span className="st-journey-name">{step.title}</span>
                  <span className="st-journey-sub">
                    {step.keys.length ? `${count} of ${step.keys.length} entered` : "Check and confirm"}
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
