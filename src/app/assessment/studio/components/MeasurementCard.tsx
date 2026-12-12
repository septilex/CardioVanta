/**
 * MeasurementCard: one measurement's panel in the workspace. It names the measurement, shows where it comes from,
 * marks specialist tests, and reports its state (missing, entered, needs attention). The control goes inside.
 */
import type { ReactNode } from "react";
import { FIELD_GUIDE, type FieldId } from "../fields";

interface Props {
  id: FieldId;
  label: string;
  /** "Value entered" status text, or null when empty. */
  readout: string | null;
  active: boolean;
  invalid: boolean;
  /** The control's own <label>, or an id for a group heading that labels a radio group. */
  labelMode: "for" | "heading";
  error: ReactNode;
  help: string;
  wide?: boolean;
  children: ReactNode;
}

export function MeasurementCard({ id, label, readout, active, invalid, labelMode, error, help, wide, children }: Props) {
  const guide = FIELD_GUIDE[id];
  const state = invalid ? "invalid" : readout ? "complete" : "empty";
  return (
    // Not a named region: thirteen extra landmarks would bury the stage for screen-reader users. The control inside
    // is labelled by the card's label or heading instead.
    <section className={wide ? "st-mcard st-mcard--wide" : "st-mcard"} data-state={state} data-active={active || undefined}>
      <header className="st-mcard-head">
        <div className="st-mcard-titles">
          {labelMode === "for" ? (
            <label id={`${id}-label`} className="st-mcard-label" htmlFor={id}>
              {label}
            </label>
          ) : (
            <h3 id={`${id}-label`} className="st-mcard-label">
              {label}
            </h3>
          )}
          <p className="st-mcard-source">
            {guide.source}
            {guide.specialist && <span className="st-specialist">Specialist test</span>}
          </p>
        </div>
        <span className="st-mcard-status" aria-hidden="true">
          {state === "complete" ? "✓" : state === "invalid" ? "!" : ""}
        </span>
      </header>
      <div className="st-mcard-body">{children}</div>
      {error}
      <p className="st-mcard-help" id={`${id}-help`}>
        {help}
      </p>
    </section>
  );
}
