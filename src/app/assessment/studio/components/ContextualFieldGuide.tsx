/**
 * ContextualFieldGuide: what the selected measurement represents, where it comes from, whether it needs a specialist
 * test, and what the contract records about it. Everything shown comes from the generated contract or the studio's
 * field guidance; it never adds normal ranges, thresholds or clinical advice.
 */
import { CATEGORICAL_OPTIONS, FEATURE_METADATA, type CategoricalFeatureId, type MappingVerification } from "../../../../types/generated-features";
import { FIELD_GUIDE, developmentRange, meaningText, unitOf, type FieldId } from "../fields";

const VERIFICATION: Record<MappingVerification, string> = {
  verified_patient_matched: "Verified by one-to-one patient matching",
  codebook_and_project_contract: "From the UCI codebook and project contract",
  undefined_in_codebook: "Not defined in the UCI codebook",
  unverified: "Not verified",
};

export function ContextualFieldGuide({ field, label }: { field: FieldId; label: string }) {
  const guide = FIELD_GUIDE[field];
  const unit = unitOf(field);
  const range = developmentRange(field);
  const options = field in CATEGORICAL_OPTIONS ? CATEGORICAL_OPTIONS[field as CategoricalFeatureId] : null;
  const verifications = options ? [...new Set(options.map((o) => o.verification))] : [];
  const notOffered = options?.filter((o) => o.clinical_meaning?.startsWith("missing in the source data")) ?? [];

  return (
    <aside className="st-guide" aria-label="Field guide">
      <p className="st-guide-kicker">Field guide</p>
      <h2 id="st-guide-title" className="st-guide-title">
        {label}
      </h2>
      <p className="st-guide-body">{guide.help}</p>

      <dl className="st-guide-facts">
        <div>
          <dt>Comes from</dt>
          <dd>
            {guide.source}
            {guide.specialist && <span className="st-specialist">Specialist test</span>}
          </dd>
        </div>
        {unit && (
          <div>
            <dt>Unit</dt>
            <dd>{unit}</dd>
          </div>
        )}
        {range && (
          <div>
            <dt>Development data</dt>
            <dd>
              {range.min}–{range.max}
              {unit ? ` ${unit}` : ""}
              <span className="st-guide-note">
                The span of values in the 242 patients the model learned from. It is not a clinical reference range.
                Values outside it are accepted and flagged.
              </span>
            </dd>
          </div>
        )}
        {options && (
          <div>
            <dt>Accepted codes</dt>
            <dd>
              <ul className="st-guide-codes">
                {options
                  .filter((o) => !notOffered.includes(o))
                  .map((o) => (
                    <li key={o.code}>
                      <span className="st-guide-code">{o.code}</span> {o.display_label}
                      {meaningText(o.clinical_meaning) && meaningText(o.clinical_meaning)!.toLowerCase() !== o.display_label.toLowerCase() && (
                        <span className="st-guide-meaning"> · {meaningText(o.clinical_meaning)}</span>
                      )}
                    </li>
                  ))}
              </ul>
              {notOffered.length > 0 && (
                <span className="st-guide-note">
                  Code {notOffered.map((o) => o.code).join(", ")} marks a value missing in the source data, not a finding,
                  so it is not offered.
                </span>
              )}
            </dd>
          </div>
        )}
        {verifications.length > 0 && (
          <div>
            <dt>Meaning of codes</dt>
            <dd>{verifications.map((v) => VERIFICATION[v]).join("; ")}</dd>
          </div>
        )}
        <div>
          <dt>Model input</dt>
          <dd>
            <code>{field}</code> · {FEATURE_METADATA[field].type}
          </dd>
        </div>
      </dl>
    </aside>
  );
}
