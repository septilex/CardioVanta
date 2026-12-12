/**
 * Step 5, Review: every entered value, grouped by stage, with a way back into each group. Nothing is sent from
 * here; the confirmation button belongs to the surrounding form, which validates everything first.
 */
import { STAGES, type FieldId, type FormValues } from "./fields";

interface Props {
  values: FormValues;
  labels: Record<FieldId, string>;
  format: (id: FieldId, value: number) => string;
  outsideRange: (id: FieldId) => boolean;
  onEdit: (stage: number) => void;
}

export function ReviewScreen({ values, labels, format, outsideRange, onEdit }: Props) {
  return (
    <div className="st-review">
      <p className="st-review-intro">
        Submitting runs the existing CardioVanta research model on these 13 values. The values are sent once to the
        prediction service and are not stored.
      </p>
      {STAGES.map((stage, index) => (
        <section key={stage.id} className="st-review-group" aria-labelledby={`st-review-${stage.id}`}>
          <div className="st-review-head">
            <h3 id={`st-review-${stage.id}`}>
              <span className="st-review-num" aria-hidden="true">
                {stage.num}
              </span>
              {stage.title}
            </h3>
            <button type="button" className="st-btn st-btn--ghost st-btn--sm" onClick={() => onEdit(index)}>
              Edit<span className="sr-only"> {stage.title}</span>
            </button>
          </div>
          <dl className="st-review-list">
            {stage.fieldKeys.map((id) => {
              const missing = !Number.isFinite(values[id]);
              return (
                <div key={id} data-missing={missing || undefined}>
                  <dt>{labels[id]}</dt>
                  <dd>
                    <span className="st-num">{format(id, values[id])}</span>
                    {!missing && outsideRange(id) && (
                      <span className="st-chip st-chip--caution">Outside development data</span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
