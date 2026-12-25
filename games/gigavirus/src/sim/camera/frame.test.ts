import { describe, expect, it } from "vite-plus/test";
import { belowBand } from "./frame.ts";
import type { BandBias } from "./frame.ts";

const BOX = { left: 0, right: 1, top: 0.16, bottom: 0.8 };
const VW = 400;
const VH = 700;

function bias(x: number, y: number, r: number): BandBias {
  return { boss: { x, y, r }, box: BOX, pad: 0.015, inner: 0.1 };
}

describe("the free camera's band bias", () => {
  it("lifts the view the least distance that brings her whole disk below the HUD band", () => {
    const at = belowBand(0, 0, VW, VH, bias(0, -260, 60), 20, 20);
    const top = at.y + (BOX.top - 0.5) * VH;
    expect(at.y).toBeLessThan(0);
    expect(-260 - 60 - 0.015 * VW).toBeCloseTo(top, 9);
  });

  it("never lifts it at the cost of the swimmer's spare, nor for her when wholly above the view", () => {
    expect(belowBand(0, 0, VW, VH, bias(0, -260, 60), 100, 20)).toEqual({ x: 0, y: 0 });
    expect(belowBand(0, 0, VW, VH, bias(0, -500, 60), 0, 20)).toEqual({ x: 0, y: 0 });
    expect(belowBand(0, 0, VW, VH, bias(0, -100, 60), 0, 20)).toEqual({ x: 0, y: 0 });
  });
});
