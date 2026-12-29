/** What is taken from one camera picture: a few average colours. The picture itself is not kept. */
import type { Colour } from "./read";

/** Parts of the square picture, as shares of its side: left, top, right, bottom. The page draws its outline to match. */
export const FACE = [0.27, 0.16, 0.73, 0.84] as const;
export const FOREHEAD = [0.39, 0.24, 0.61, 0.34] as const;
const BEHIND = [[0.02, 0.03, 0.16, 0.2], [0.84, 0.03, 0.98, 0.2]] as const;

const CELLS = 16;
const DARKEST_ROOM = 60; // the brightest tenth of the picture; not the skin, which is naturally dark for many people
const DARKEST_SKIN = 15; // below this a camera's steps are larger than the change a pulse makes
const BRIGHTEST = 250;
const MOVED = 0.07; // change of the face area since about half a second ago, as a share of its brightness
const DRIFTED = 0.16; // the same, since the reading began

export interface Look {
  t: number;
  skin: Colour;
  behind: Colour;
  /** Brightness of the face area in 16 x 16 cells, to notice movement. */
  face: Float64Array;
  /** Brightness of the brightest tenth of the picture. */
  room: number;
}

function colour(pixels: Uint8ClampedArray, side: number, boxes: readonly (readonly [number, number, number, number])[]): Colour {
  const sum = [0, 0, 0];
  let count = 0;
  for (const [left, top, right, bottom] of boxes) {
    for (let y = Math.floor(top * side); y < bottom * side; y++) {
      for (let x = Math.floor(left * side); x < right * side; x++, count++) for (let c = 0; c < 3; c++) sum[c] += pixels[(y * side + x) * 4 + c];
    }
  }
  return [sum[0] / count, sum[1] / count, sum[2] / count];
}

const bright = ([r, g, b]: Colour) => 0.3 * r + 0.59 * g + 0.11 * b;

export function lookAt(pixels: Uint8ClampedArray, side: number, t: number): Look {
  const cells = (left: number, top: number, right: number, bottom: number) =>
    Float64Array.from({ length: CELLS * CELLS }, (_, i) => {
      const w = (right - left) / CELLS;
      const h = (bottom - top) / CELLS;
      const x = left + (i % CELLS) * w;
      const y = top + Math.floor(i / CELLS) * h;
      return bright(colour(pixels, side, [[x, y, x + w, y + h]]));
    });
  const all = cells(0, 0, 1, 1).sort();
  return { t, skin: colour(pixels, side, [FOREHEAD]), behind: colour(pixels, side, BEHIND), face: cells(...FACE), room: all[Math.floor(all.length * 0.9)] };
}

const change = (a: Float64Array, b: Float64Array) => {
  let moved = 0;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    moved += Math.abs(a[i] - b[i]);
    total += b[i];
  }
  return total > 0 ? moved / total : 0;
};

export type Trouble = "dark" | "bright" | "moved";

/** Why the reading cannot go on, if it cannot. `looks` are the pictures of this reading so far. */
export function troubleWith(now: Look, looks: readonly Look[]): Trouble | null {
  if (now.room < DARKEST_ROOM || Math.max(...now.skin) < DARKEST_SKIN) return "dark";
  if (now.skin[0] > BRIGHTEST) return "bright";
  if (!looks.length) return null;
  let i = looks.length - 1;
  while (i > 0 && now.t - looks[i].t < 0.5) i--;
  return change(now.face, looks[i].face) > MOVED || change(now.face, looks[0].face) > DRIFTED ? "moved" : null;
}
