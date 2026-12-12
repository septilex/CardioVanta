/**
 * FieldDetails: the optional explanation for one measurement, closed until the person opens it.
 *
 * "why" (Guided Assessment): what the measurement is, where it comes from and why it is needed.
 * "technical" (Research / Advanced Assessment): the same, plus the model input name, unit and accepted options.
 * Everything shown comes from the contract or from fields.ts; no reference ranges or risk bands are added.
 */
import { CATEGORICAL_OPTIONS, type CategoricalFeatureId } from "../../../../types/generated-features";
import { FIELD_GUIDE, rangeNote, unitOf, type FieldId } from "../fields";
import type { ChoiceOption } from "./ClinicalChoiceCard";

interface Props {
  id: FieldId;
  variant: "why" | "technical";
  options?: ChoiceOption[];
}

export function FieldDetails({ id, variant, options }: Props) {
  const guide = FIELD_GUIDE[id];
  const range = rangeNote(id);
  const unit = unitOf(id);
  const withheld = options && id in CATEGORICAL_OPTIONS ? CATEGORICAL_OPTIONS[id as CategoricalFeatureId].length - options.length : 0;
  return (
    <details className="as-details">
      <summary>{variant === "why" ? "Why do we ask?" : "Details"}</summary>
      <div className="as-details-body">
        <p>{guide.help}</p>
        <p>
          <span className="as-details-key">Comes from:</span> {guide.source}
          {guide.specialist && " (a specialist investigation)"}.
        </p>
        {variant === "why" ? (
          <p>The research model uses all 13 measurements together and cannot produce an estimate without this one.</p>
        ) : (
          <>
            <p>
              <span className="as-details-key">Model input:</span> <code>{id}</code>
              {unit ? ` · ${unit}` : options ? " · coded" : ""}
            </p>
            {options && (
              <p>
                <span className="as-details-key">Accepted options:</span> {options.map((o) => `${o.label} (code ${o.code})`).join(", ")}.
                {withheld > 0 && " The contract's code for a value missing in the source data is not offered."}
              </p>
            )}
          </>
        )}
        {range && <p>{range}</p>}
      </div>
    </details>
  );
}
