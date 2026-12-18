/**
 * Review, shared by Guided and Research / Advanced Assessment: every value grouped by stage, each with its unit, any
 * missing or invalid value marked, and an Edit action per group. Nothing is sent from here; the confirmation button
 * belongs to the surrounding form, which validates all 13 values first.
 */
import type { FieldErrors } from "../../../lib/assessmentValidation";
import { STAGES, type FieldId, type FormValues } from "./fields";

interface Props {
  values: FormValues;
  labels: Record<FieldId, string>;
  format: (id: FieldId, value: number) => string;
  problems: FieldErrors;
  outsideRange: (id: FieldId) => boolean;
  onEdit: (stage: number) => void;
  /** In an edited sample scenario: whether each value is still the synthetic one or was changed. */
  valueState?: (id: FieldId) => "sample" | "edited" | null;
}

export function ReviewScreen({ values, labels, format, problems, outsideRange, onEdit, valueState }: Props) {
  return (
    <div className="st-review">
      <p className="st-review-intro">
        Submitting sends these 13 values to the CardioVanta prediction service to calculate the estimate. They are sent
        again each time you submit or retry. CardioVanta&apos;s own code does not save them to a database or write them to
        its logs; request handling by the hosting platform is outside that code. Do not enter real patient information.
      </p>
      {STAGES.map((stage, index) => {
        const open = stage.fieldKeys.filter((id) => problems[id]).length;
        return (
          <section key={stage.id} className="st-review-group" aria-labelledby={`st-review-${stage.id}`} data-incomplete={open > 0 || undefined}>
            <div className="st-review-head">
              <h3 id={`st-review-${stage.id}`}>
                <span className="st-review-num" aria-hidden="true">
                  {stage.num}
                </span>
                {stage.title}
              </h3>
              <span className="st-review-state">{open === 0 ? "Complete" : `${open} to fix`}</span>
              <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={() => onEdit(index)}>
                Edit<span className="sr-only"> {stage.title}</span>
              </button>
            </div>
            <dl className="st-review-list">
              {stage.fieldKeys.map((id) => {
                const missing = !Number.isFinite(values[id]);
                const invalid = !missing && problems[id];
                const state = valueState ? valueState(id) : null;
                return (
                  <div key={id} data-missing={missing || undefined} data-invalid={invalid ? true : undefined}>
                    <dt>{labels[id]}</dt>
                    <dd>
                      <span className="st-num">{format(id, values[id])}</span>
                      {invalid && <span className="st-chip st-chip--problem">{problems[id]}</span>}
                      {!missing && !invalid && outsideRange(id) && <span className="st-chip st-chip--caution">Outside development data</span>}
                      {state === "edited" && <span className="st-chip st-chip--edited">Edited</span>}
                      {state === "sample" && <span className="st-chip st-chip--sample">Synthetic sample value</span>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
