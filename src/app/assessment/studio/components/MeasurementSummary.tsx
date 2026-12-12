/**
 * MeasurementSummary: every entered value, live, grouped by stage. Missing values are marked, and each row opens its
 * stage with that field focused.
 */
import { STAGES, answeredCount, type FieldId, type FormValues } from "../fields";

interface Props {
  values: FormValues;
  labels: Record<FieldId, string>;
  format: (id: FieldId, value: number) => string;
  sample: boolean;
  onOpen: (id: FieldId) => void;
}

export function MeasurementSummary({ values, labels, format, sample, onOpen }: Props) {
  return (
    <section className="st-summary" aria-labelledby="st-summary-title">
      <div className="st-summary-head">
        <h2 id="st-summary-title">Your measurements</h2>
        <span className="st-num">{answeredCount(values)} / 13</span>
      </div>
      {sample && <p className="st-summary-sample">Synthetic sample values</p>}
      {STAGES.map((stage) => (
        <div key={stage.id} className="st-summary-group">
          <h3>{stage.title}</h3>
          <ul>
            {stage.fieldKeys.map((id) => {
              const entered = Number.isFinite(values[id]);
              return (
                <li key={id}>
                  <button type="button" className="st-summary-row" data-missing={!entered || undefined} onClick={() => onOpen(id)}>
                    <span className="st-summary-name">{labels[id]}</span>
                    <span className="st-summary-value st-num">{entered ? format(id, values[id]) : "Missing"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
