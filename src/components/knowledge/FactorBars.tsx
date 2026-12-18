import type { FeatureId } from "../../types/generated-features";
import { FEATURE_METADATA } from "../../types/generated-features";

const signed = (v: number) => {
  const digits = Math.abs(v).toFixed(2);
  return digits === "0.00" ? digits : `${v > 0 ? "+" : "−"}${digits}`;
};

/** A model response's factor contributions, largest first: right of the line raises the estimate, left lowers it. */
export function FactorBars({ contributions, changed }: { contributions: Record<FeatureId, number>; changed?: FeatureId }) {
  const rows = (Object.entries(contributions) as [FeatureId, number][]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  // One fixed scale for every patient, so bars can be compared when the patient changes.
  const FULL = 0.7;
  return (
    <ol className="kc-bars">
      {rows.map(([id, v]) => {
        const width = Math.min(50, (Math.abs(v) / FULL) * 50);
        return (
          <li key={id} className={id === changed ? "is-changed" : undefined}>
            <span>{FEATURE_METADATA[id].label}</span>
            <span className="kc-bar-track" aria-hidden="true">
              <i className={v > 0 ? "is-up" : "is-down"} style={{ width: `${width}%`, left: v > 0 ? "50%" : `${50 - width}%` }} />
            </span>
            <span className="kc-bar-value">{signed(v)}</span>
          </li>
        );
      })}
    </ol>
  );
}
