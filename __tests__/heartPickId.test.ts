/**
 * @jest-environment node
 *
 * The coverage render draws each structure in one flat colour and reads the pixels back as 8-bit values. Every
 * structure must get its own colour that survives that round trip, for the 32 mapped structures and beyond.
 */
import { ANATOMY_V3_MANIFEST } from '../src/lib/explorer/manifest';
import { MAX_PICK_ID, decodePickId, encodePickId } from '../src/lib/explorer/engine/pickId';

const toByte = (v: number) => Math.round(v * 255);

describe('pick colour ids', () => {
  it('round-trips every id through 8-bit storage', () => {
    for (let k = 1; k <= MAX_PICK_ID; k++) {
      const [r, g, b] = encodePickId(k).map(toByte);
      expect(b).toBe(0);
      expect(r).toBeLessThanOrEqual(255);
      expect(g).toBeLessThanOrEqual(255);
      expect(decodePickId(r, g)).toBe(k);
    }
    expect(decodePickId(0, 0)).toBe(0);
  });

  it('gives each of the mapped structures its own colour, with room for read-back error', () => {
    const n = ANATOMY_V3_MANIFEST.structures.length;
    expect(n).toBe(103);
    const colours = new Set<string>();
    for (let k = 1; k <= n; k++) {
      const [r, g] = encodePickId(k).map(toByte);
      colours.add(`${r},${g}`);
      // A read-back that is off by up to 3 in either channel still decodes to the same structure.
      for (const dr of [-3, 3]) for (const dg of [-3, 3]) {
        expect(decodePickId(Math.max(0, r + dr), Math.max(0, g + dg))).toBe(k);
      }
    }
    expect(colours.size).toBe(n);
  });

  it('rejects ids outside the encodable range', () => {
    expect(() => encodePickId(0)).toThrow(RangeError);
    expect(() => encodePickId(MAX_PICK_ID + 1)).toThrow(RangeError);
    expect(() => encodePickId(1.5)).toThrow(RangeError);
  });
});
