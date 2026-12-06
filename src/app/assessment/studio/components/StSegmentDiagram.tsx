/**
 * StSegmentDiagram: an educational schematic of one ECG beat that redraws the ST segment from the values entered for
 * "ST depression induced by exercise" and "slope of the peak exercise ST segment".
 *
 * It is a teaching graphic, not an ECG recording, not a monitor and not the person's trace. Its depth is drawn to a
 * fixed visual scale and clamped, and it carries no colour coding of severity.
 */
interface Props {
  /** Exercise ST depression in mm, or NaN when not entered. */
  oldpeak: number;
  /** Contract slope code (0 downsloping, 1 flat, 2 upsloping), or NaN when not chosen. */
  slope: number;
  slopeLabel: string | null;
}

const BASE = 70; // isoelectric line (y)
const MM = 7; // drawing units per mm of depression, clamped below

export function StSegmentDiagram({ oldpeak, slope, slopeLabel }: Props) {
  const hasDepth = Number.isFinite(oldpeak);
  const depth = hasDepth ? Math.max(-2, Math.min(6, oldpeak)) * MM : 0;
  const tilt = slope === 2 ? -12 : slope === 0 ? 12 : 0; // upsloping rises, downsloping falls; flat is level
  const stStart = BASE + depth;
  const stEnd = stStart + tilt;
  // P wave, QRS complex, ST segment, T wave.
  const path = [
    `M 10 ${BASE}`,
    `L 40 ${BASE}`,
    `Q 52 ${BASE - 14} 64 ${BASE}`,
    `L 78 ${BASE}`,
    `L 84 ${BASE + 10}`,
    `L 94 ${BASE - 58}`,
    `L 104 ${BASE + 18}`,
    `L 112 ${stStart}`,
    `L 172 ${stEnd}`,
    `Q 196 ${stEnd - 34} 222 ${BASE}`,
    `L 290 ${BASE}`,
  ].join(" ");
  const described =
    hasDepth || Number.isFinite(slope)
      ? `Schematic beat with ${hasDepth ? `${oldpeak} mm of ST depression` : "no ST depression entered"} and ${slopeLabel ? `a ${slopeLabel.toLowerCase()} ST segment` : "no slope chosen"}.`
      : "Schematic beat. Enter ST depression and choose a slope to see them drawn.";

  return (
    <figure className="st-ecg" aria-labelledby="st-ecg-caption">
      <svg viewBox="0 0 300 130" className="st-ecg-svg" role="img" aria-label={described}>
        <defs>
          <pattern id="st-ecg-grid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="300" height="130" fill="url(#st-ecg-grid)" />
        <line x1="0" x2="300" y1={BASE} y2={BASE} className="st-ecg-baseline" />
        <path d={path} className="st-ecg-trace" fill="none" />
        <path d={`M 112 ${stStart} L 172 ${stEnd}`} className="st-ecg-st" fill="none" />
        {hasDepth && oldpeak !== 0 && (
          <g className="st-ecg-measure">
            <line x1="142" x2="142" y1={BASE} y2={stStart + tilt / 2} />
            <text x="148" y={oldpeak > 0 ? stStart + tilt / 2 + 14 : stStart + tilt / 2 - 6}>
              {oldpeak} mm
            </text>
          </g>
        )}
        <text x="112" y="122" className="st-ecg-label">
          ST segment
        </text>
      </svg>
      <figcaption id="st-ecg-caption">
        Educational diagram drawn from your entries. Not an ECG recording, a monitor, or anyone&apos;s trace.
      </figcaption>
    </figure>
  );
}
