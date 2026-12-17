import { describe, expect, it } from "vite-plus/test";
import { Sim } from "../../sim/sim.ts";
import { RetapDetector } from "./gesture.ts";
import { grabsBase, stickOrigin, stickVector } from "./stickMath.ts";
import type { StickSpot } from "./stickMath.ts";
import {
  FIXED_CATCH,
  STICK_CURVE,
  STICK_DEAD,
  STICK_R,
  TOUCH_RETAP,
  TOUCH_RETAP_FIXED,
} from "./touchVariant.ts";

const BASE = { x: 100, y: 600 };
const LAST = { x: 0, y: 0 };

function vec(x: number, y: number) {
  const o = stickOrigin(BASE, x, y, false, LAST);
  return stickVector(x - o.x, y - o.y, STICK_R, STICK_DEAD, STICK_CURVE);
}

describe("fixed stick", () => {
  it("grabs a touch a little outside the base, not one across the screen", () => {
    expect(FIXED_CATCH).toBeGreaterThan(STICK_R * 1.5);
    expect(grabsBase(BASE, BASE.x + STICK_R + 20, BASE.y, FIXED_CATCH)).toBe(true);
    expect(grabsBase(BASE, BASE.x, BASE.y - FIXED_CATCH, FIXED_CATCH)).toBe(true);
    expect(grabsBase(BASE, BASE.x + FIXED_CATCH + 1, BASE.y, FIXED_CATCH)).toBe(false);
    expect(grabsBase(null, 9999, 9999, FIXED_CATCH)).toBe(true);
  });

  it("keeps its origin on the base wherever the thumb lands, re-tap or not", () => {
    expect(stickOrigin(BASE, 130, 570, false, LAST)).toEqual(BASE);
    expect(stickOrigin(BASE, 60, 640, true, { x: 30, y: -30 })).toEqual(BASE);
    expect(stickOrigin(null, 130, 570, false, LAST)).toEqual({ x: 130, y: 570 });
    expect(stickOrigin(null, 130, 570, true, { x: 30, y: -30 })).toEqual({ x: 100, y: 600 });
  });

  it("reads the touch against the base: same dead zone and curve, full throw past the rim", () => {
    expect(vec(BASE.x + STICK_DEAD - 1, BASE.y)).toEqual({ x: 0, y: 0 });
    const half = vec(BASE.x + (STICK_R + STICK_DEAD) / 2, BASE.y);
    expect(half.x).toBeCloseTo(0.5, 5);
    expect(vec(BASE.x - STICK_R, BASE.y).x).toBeCloseTo(-1, 5);
    const past = vec(BASE.x, BASE.y + STICK_R * 1.7);
    expect(past.y).toBeCloseTo(1, 5);
    expect(past.x).toBeCloseTo(0, 5);
  });

  it("lift + tap fires anywhere on the base inside the window; the floating stick still needs the same spot", () => {
    const fixed = new RetapDetector(TOUCH_RETAP_FIXED);
    fixed.retouch(0, 144, 600);
    fixed.lift(400, 144, 600);
    expect(fixed.retouch(400 + TOUCH_RETAP_FIXED.windowMs, 56, 600)).toBe(true);
    fixed.lift(900, 56, 600);
    expect(fixed.retouch(900 + TOUCH_RETAP_FIXED.windowMs + 1, 56, 600)).toBe(false);
    fixed.lift(1000 + TOUCH_RETAP_FIXED.minHoldMs - 1, 56, 600);
    expect(fixed.retouch(1000 + TOUCH_RETAP_FIXED.minHoldMs + 20, 56, 600)).toBe(false);
    const floating = new RetapDetector(TOUCH_RETAP);
    floating.retouch(0, 144, 600);
    floating.lift(400, 144, 600);
    expect(floating.retouch(500, 56, 600)).toBe(false);
  });
});

function lungeAfterRetap(touchX: number, touchY: number): StickSpot {
  const sim = new Sim({ seed: 5, stageId: "dish" });
  const right = vec(BASE.x + STICK_R, BASE.y);
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60, { moveX: right.x, moveY: right.y, lunge: false });
  }
  sim.step(4 / 60, { moveX: 0, moveY: 0, lunge: false });
  sim.drainEvents();
  const v = vec(touchX, touchY);
  sim.step(1 / 60, { moveX: v.x, moveY: v.y, lunge: true });
  const e = sim.drainEvents().find((x) => x.type === "lunge");
  if (!e || e.type !== "lunge") {
    throw new Error("no lunge");
  }
  return { x: e.dirX, y: e.dirY };
}

describe("fixed stick lift + tap direction", () => {
  it("dashes toward the touched side of the base, or the old heading from its centre", () => {
    const other = lungeAfterRetap(BASE.x - STICK_R, BASE.y);
    expect(other.x).toBeCloseTo(-1, 3);
    const up = lungeAfterRetap(BASE.x, BASE.y - STICK_R * 0.8);
    expect(up.y).toBeLessThan(-0.99);
    const same = lungeAfterRetap(BASE.x + STICK_R, BASE.y);
    expect(same.x).toBeCloseTo(1, 3);
    const centre = lungeAfterRetap(BASE.x + 1, BASE.y);
    expect(centre.x).toBeGreaterThan(0.99);
  });
});
