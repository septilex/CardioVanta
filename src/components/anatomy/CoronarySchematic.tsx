/**
 * Schematic front view of the heart and its main coronary arteries, for orientation only.
 *
 * It is drawn by hand, not to scale, and not derived from any person or dataset. It is the static precursor of the
 * planned interactive anatomy module (docs/v2/07-future-3d-heart.md): labels are data, so the same names can later
 * drive a 3D model's hotspots.
 */
export const CORONARY_LABELS = [
  { id: "aorta", name: "Aorta", x: 392, y: 34, to: [356, 52] },
  { id: "pulmonary", name: "Pulmonary trunk", x: 118, y: 46, to: [226, 66] },
  { id: "rca", name: "Right coronary artery", x: 24, y: 236, to: [160, 236] },
  { id: "lm", name: "Left main", x: 398, y: 118, to: [304, 138] },
  { id: "lcx", name: "Circumflex", x: 430, y: 198, to: [398, 206] },
  { id: "lad", name: "Left anterior descending", x: 352, y: 352, to: [298, 318] },
] as const;

export function CoronarySchematic({ titleId = "coronary-title", descId = "coronary-desc" }: { titleId?: string; descId?: string }) {
  return (
    <svg className="cv-schematic" viewBox="0 0 560 420" role="img" aria-labelledby={`${titleId} ${descId}`} focusable="false">
      <title id={titleId}>Schematic of the heart and coronary arteries, front view</title>
      <desc id={descId}>
        The aorta rises from the top of the heart. Two coronary arteries leave it at its base: the right coronary artery
        runs around the right side of the heart, and the left main artery divides into the left anterior descending artery,
        which runs down the front, and the circumflex artery, which wraps around the left side. A narrowing is marked on the
        left anterior descending artery.
      </desc>
      <defs>
        <pattern id="cv-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#b0122c" strokeOpacity="0.12" strokeWidth="2" />
        </pattern>
      </defs>
      {/* great vessels */}
      <path d="M262 114 C 256 70, 272 40, 312 36 C 352 32, 374 52, 372 86" fill="none" stroke="#d8c6b4" strokeWidth="24" strokeLinecap="round" />
      <path d="M300 118 C 282 92, 256 72, 228 62" fill="none" stroke="#c9b3a0" strokeWidth="20" strokeLinecap="round" />
      {/* heart body */}
      <path
        d="M262 108 C 202 80, 124 112, 122 192 C 120 282, 200 342, 288 394 C 362 334, 424 272, 414 190 C 404 118, 330 88, 262 108 Z"
        fill="url(#cv-hatch)"
        stroke="#7a2a30"
        strokeWidth="2"
      />
      <path
        d="M262 108 C 202 80, 124 112, 122 192 C 120 282, 200 342, 288 394 C 362 334, 424 272, 414 190 C 404 118, 330 88, 262 108 Z"
        fill="#f3dcd6"
        fillOpacity="0.55"
      />
      {/* coronary arteries */}
      <g fill="none" stroke="#b0122c" strokeLinecap="round" strokeLinejoin="round">
        <path d="M256 124 C 212 130, 166 166, 160 232 C 156 282, 190 322, 242 356" strokeWidth="6" />
        <path d="M276 126 C 288 130, 296 134, 304 138" strokeWidth="7" />
        <path d="M304 138 C 300 200, 302 268, 290 384" strokeWidth="6" />
        <path d="M304 138 C 344 138, 386 164, 400 210 C 408 236, 404 262, 394 280" strokeWidth="5.5" />
        <path d="M302 196 C 326 210, 346 236, 356 262" strokeWidth="3" />
        <path d="M300 250 C 316 262, 328 282, 332 300" strokeWidth="2.5" />
        <path d="M382 176 C 394 196, 398 216, 396 236" strokeWidth="2.5" />
        <path d="M168 196 C 186 204, 200 220, 206 238" strokeWidth="2.5" />
      </g>
      {/* narrowing marker on the LAD */}
      <g>
        <circle cx="300" cy="226" r="15" fill="none" stroke="#15171c" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d="M296 226h8" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
      </g>
      {/* labels */}
      <g fontFamily="var(--cv-font-sans), system-ui, sans-serif" fontSize="13" fill="#15171c">
        {CORONARY_LABELS.map((label) => (
          <g key={label.id}>
            <line
              x1={label.to[0]}
              y1={label.to[1]}
              x2={label.x < label.to[0] ? label.x + label.name.length * 6.4 + 6 : label.x - 6}
              y2={label.y - 4}
              stroke="#5a606b"
              strokeWidth="1"
            />
            <text x={label.x} y={label.y}>
              {label.name}
            </text>
          </g>
        ))}
        <text x="318" y="246" fontSize="12" fill="#5a606b">
          narrowing
        </text>
      </g>
    </svg>
  );
}
