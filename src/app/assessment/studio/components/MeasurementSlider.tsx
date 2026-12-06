/**
 * MeasurementSlider: adjusts a numeric measurement across the contract's development-data span.
 *
 * Its ends are the minimum and maximum seen in the 242 development rows, labelled as such. It is not a clinical
 * reference or normal range, and it carries no colour bands. While the field is empty the slider shows no position:
 * dragging it is an explicit entry, never a default.
 */
interface Props {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string | null;
  onValue: (value: number) => void;
  onFocus?: () => void;
}

export function MeasurementSlider({ id, label, value, min, max, step, unit, onValue, onFocus }: Props) {
  const empty = !Number.isFinite(value);
  const outside = !empty && (value < min || value > max);
  const position = empty ? min : Math.min(max, Math.max(min, value));
  const pct = ((position - min) / (max - min)) * 100;
  const suffix = unit ? ` ${unit}` : "";
  return (
    <div className="st-slider" data-empty={empty || undefined}>
      <input
        id={id}
        type="range"
        className="st-slider-input"
        min={min}
        max={max}
        step={step}
        value={position}
        onChange={(e) => onValue(parseFloat(e.target.value))}
        onFocus={onFocus}
        aria-label={`${label}, adjust within the development-data span`}
        aria-valuetext={empty ? "No value entered" : `${value}${suffix}`}
        style={{ "--pct": `${pct}%` } as React.CSSProperties}
      />
      <div className="st-slider-scale" aria-hidden="true">
        <span>
          {min}
          {suffix}
        </span>
        <span className="st-slider-caption">Development-data span · not a reference range</span>
        <span>
          {max}
          {suffix}
        </span>
      </div>
      {outside && <p className="st-slider-note">The typed value is outside this span. It is accepted and will be flagged.</p>}
    </div>
  );
}
