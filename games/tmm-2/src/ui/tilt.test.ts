import { describe, expect, it } from "vite-plus/test";
import { PINS } from "../content/sites.ts";
import { lay, lift, TABLE } from "./tilt.ts";

const { tall, back, front } = TABLE.land;

describe("the table", () => {
  it("is wider at the front than at the back", () => {
    expect(lay({ x: 0, y: 0 })).toEqual({ x: -back / 2, y: 0 });
    expect(lay({ x: 256, y: 160 })).toEqual({ x: front / 2, y: tall });
  });

  it("finds its way back to the flat map", () => {
    for (const point of [
      { x: 38, y: 93 },
      { x: 233, y: 54 },
      { x: 128, y: 80 },
    ]) {
      const { x, y } = lift(lay(point));
      expect(Math.abs(x - point.x)).toBeLessThan(1);
      expect(Math.abs(y - point.y)).toBeLessThan(1);
    }
  });

  it("keeps the buildings on it, and out of each other's way", () => {
    const spots = Object.values(PINS).map(lay);
    for (const [i, a] of spots.entries()) {
      expect(a.y).toBeLessThan(tall + 4);
      expect(Math.abs(a.x)).toBeLessThan(front / 2);
      for (const b of spots.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) > 15 || Math.abs(a.y - b.y) > 15).toBe(true);
      }
    }
  });
});
