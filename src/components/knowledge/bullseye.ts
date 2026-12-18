/** Geometry of the 17-segment map: two rings of six, one ring of four and the tip, drawn in a 320-unit square. */
const CENTRE = 160;
const point = (radius: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return `${(CENTRE + radius * Math.cos(a)).toFixed(2)} ${(CENTRE + radius * Math.sin(a)).toFixed(2)}`;
};

const wedge = (inner: number, outer: number, from: number, to: number) =>
  `M${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 0 0 ${point(inner, from)}Z`;

export interface Segment {
  id: number;
  path: string;
  /** In the example defect: part of the front wall, the septum and the tip. */
  defect: boolean;
  /** 0 to 2: a slight change of tone between lit segments, so their edges stay visible. */
  shade: number;
}

/** A ring's segments run clockwise from the one at the top (the front wall). */
function ring(firstId: number, count: number, inner: number, outer: number): Segment[] {
  const step = 360 / count;
  return Array.from({ length: count }, (_, i) => {
    const middle = -90 + i * step;
    // The top segment, and the one before it (upper left for a ring of six, left for a ring of four).
    return { id: firstId + i, path: wedge(inner, outer, middle - step / 2, middle + step / 2), defect: i === 0 || i === count - 1, shade: i % 3 };
  });
}

export const SEGMENTS: Segment[] = [
  ...ring(1, 6, 116, 158),
  ...ring(7, 6, 76, 116),
  ...ring(13, 4, 40, 76),
  { id: 17, path: `M${CENTRE - 40} ${CENTRE}a40 40 0 1 0 80 0a40 40 0 1 0 -80 0Z`, defect: true, shade: 0 },
];
