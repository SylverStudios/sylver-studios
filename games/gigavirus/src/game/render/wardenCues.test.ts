import { describe, expect, it } from "vite-plus/test";
import { WARDEN } from "../../sim/cortex/warden.ts";
import {
  crossCueLook,
  payFlashLook,
  rippleAt,
  SLIT_MIN_CSS,
  slitAt,
  slitSize,
} from "./wardenCues.ts";

describe("the Warden's crossing cues", () => {
  it("are stronger on the fight's first crossing and ordinary after, on the same timing", () => {
    const first = crossCueLook(true);
    const later = crossCueLook(false);
    expect(first.halo).toBeGreaterThan(0);
    expect(later.halo).toBe(0);
    expect(first.slit).toBeLessThan(later.slit);
    expect(first.width).toBeGreaterThan(later.width);
    expect(first.alpha).toBeGreaterThan(later.alpha);
    expect(first.close).toBe(later.close);
    expect(first.ripple).toBe(later.ripple);
    expect(WARDEN.crossTrack).toBe(0.2);
    expect(WARDEN.crossLock).toBe(0.55);
    expect(first.ripple).toBeLessThan(WARDEN.crossLock);
  });

  it("close the pupil and run the ripple from the line's centre out to its ends", () => {
    const look = crossCueLook(false);
    expect(slitAt(0, look)).toBe(0);
    expect(slitAt(look.close, look)).toBe(1);
    expect(rippleAt(-0.01, look)).toBeNull();
    expect(rippleAt(0, look)).toBe(0);
    expect(rippleAt(look.ripple * 0.5, look)).toBeGreaterThan(0.5);
    expect(rippleAt(look.ripple, look)).toBeNull();
  });

  it("keep the slit a readable bar on a 12-20 CSS px eye, never wider than the round pupil", () => {
    for (const first of [true, false]) {
      const look = crossCueLook(first);
      for (const eyeCss of [12, 16, 20]) {
        for (const css of [0.5, 1, 2]) {
          const r = (eyeCss / 2) * css;
          const shut = slitSize(r, 1, look, css);
          const open = slitSize(r, 0, look, css);
          expect((shut.half * 2) / css).toBeGreaterThanOrEqual(SLIT_MIN_CSS - 1e-9);
          expect(shut.half).toBeLessThanOrEqual(open.half);
          expect(shut.long / shut.half).toBeGreaterThan(1.7);
        }
      }
    }
  });

  it("soften the payment flash's white core under reduced flashing", () => {
    const full = payFlashLook(false);
    const soft = payFlashLook(true);
    expect(full.core).toBe(0xff_ff_ff);
    expect(soft.core).not.toBe(0xff_ff_ff);
    expect(soft.coreAlpha).toBeLessThan(full.coreAlpha / 2);
    expect(soft.glow).toBeLessThan(full.glow);
  });
});
