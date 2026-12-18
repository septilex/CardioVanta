import saved from "../../content/knowledge/sample-results.json";
import { SEGMENTS } from "./bullseye";
import { beat } from "./ecg";

// Three bars from a saved model answer (Patient B of "Reading your result"), not invented lengths.
const BARS = (["ca", "cp", "thal"] as const).map((id) => ({
  label: { ca: "Major vessels", cp: "Chest pain", thal: "Thallium" }[id],
  value: saved.patients[1].response.shap_equivalent_explanation.contributions[id],
}));

/** The small moving picture at the top of a topic card. Decorative: the card's text says what the topic is. */
export function TopicPreview({ slug }: { slug: string }) {
  if (slug === "exercise-stress-test") {
    return (
      <svg viewBox="0 0 434 270" className="kc-preview-ecg" aria-hidden="true">
        <path d="M0 154H434" className="kc-baseline" />
        <path d={beat(1.5, "flat").path} className="kc-trace" pathLength={1} />
      </svg>
    );
  }
  if (slug === "thallium-stress-test") {
    return (
      <svg viewBox="0 0 320 320" className="kc-preview-map" aria-hidden="true">
        {SEGMENTS.map((s) => (
          <path key={s.id} d={s.path} className={s.defect ? "kc-seg-lit kc-seg-cycles" : "kc-seg-lit"} data-shade={s.shade} />
        ))}
      </svg>
    );
  }
  return (
    <div className="kc-preview-bars" aria-hidden="true">
      {BARS.map((b) => (
        <p key={b.label}>
          <span>{b.label}</span>
          <i className={b.value > 0 ? "is-up" : "is-down"} style={{ width: `${Math.abs(b.value) * 9}rem` }} />
        </p>
      ))}
    </div>
  );
}
