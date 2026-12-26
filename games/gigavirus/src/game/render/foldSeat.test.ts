import { describe, expect, it } from "vite-plus/test";
import { FOLD, foldFrame, foldSeat, foldTexelCss } from "./foldSeat.ts";
import type { AlphaMask, BodyPose } from "./foldSeat.ts";

const N = 256;
const C = 128;

function mask(solid: (x: number, y: number) => boolean): AlphaMask {
  const a = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      a[y * N + x] = solid(x + 0.5 - C, y + 0.5 - C) ? 255 : 0;
    }
  }
  return { w: N, h: N, a };
}

const disc = (R: number) => (x: number, y: number) => Math.hypot(x, y) <= R;

function branches(x: number, y: number): boolean {
  return (
    disc(60)(x, y) || (Math.hypot(x, y) <= 110 && Math.abs(Math.sin(Math.atan2(y, x) * 8)) < 0.12)
  );
}

function pose(rotation = 0, scale = 1): BodyPose {
  return { x: 0, y: 0, rotation, scaleX: scale, scaleY: scale, originX: C, originY: C };
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

describe("the feast fold", () => {
  it("sizes the strip at min(.91r, clamp(.82r, 19, 44)) / 48 CSS px per texel", () => {
    expect(foldTexelCss(10)).toBeCloseTo(9.1 / 48);
    expect(foldTexelCss(30)).toBeCloseTo(24.6 / 48);
    expect(foldTexelCss(100)).toBeCloseTo(44 / 48);
  });

  it("opens at 0/55/125 ms, holds the open peak to 235 ms, seals at 295 and is gone at 350", () => {
    expect([0, 0.05, 0.06, 0.13, 0.2, 0.234, 0.24, 0.3, 0.349].map(foldFrame)).toEqual([
      0, 0, 1, 2, 2, 2, 3, 4, 4,
    ]);
    expect(foldFrame(FOLD.life)).toBe(-1);
  });

  it("seats it inset inside solid skin toward the meal", () => {
    const m = mask(disc(96));
    const texel = 0.6;
    const seat = foldSeat(m, pose(), 96, 2.5, 1, texel, 4);
    expect(seat).not.toBeNull();
    expect(seat?.angle).toBeCloseTo(2.5);
    expect(seat?.dist).toBeLessThanOrEqual(96 - 4 + 1);
    expect(seat?.dist).toBeGreaterThan(96 - 4 - 2);
  });

  it("moves off the facing arc to the nearest clear bearing", () => {
    const m = mask(disc(96));
    const seat = foldSeat(m, pose(0.4), 96, 0.4, 1, 0.6, 4);
    expect(seat).not.toBeNull();
    expect(Math.abs(wrap((seat?.angle ?? 0) - 0.4))).toBeGreaterThanOrEqual(1);
    expect(Math.abs(wrap((seat?.angle ?? 0) - 0.4))).toBeLessThan(1 + FOLD.turn + 1e-9);
  });

  it("skips thin branches and sits on the body behind them", () => {
    const m = mask(branches);
    const seat = foldSeat(m, pose(), 100, Math.PI, 0, 0.5, 3);
    expect(seat).not.toBeNull();
    expect(seat?.dist).toBeLessThanOrEqual(60 - 3 + 1);
  });

  it("follows the body's rotation and scale", () => {
    const m = mask(disc(96));
    const seat = foldSeat(m, pose(1.2, 1.5), 144, 3, 0.5, 0.9, 6);
    expect(seat?.dist).toBeLessThanOrEqual(144 - 6 + 1.5);
    expect(seat?.dist).toBeGreaterThan(144 - 6 - 3);
  });

  it("gives up rather than paint off the skin", () => {
    const m = mask(() => false);
    expect(foldSeat(m, pose(), 96, 0, 0, 0.6, 4)).toBeNull();
  });
});
