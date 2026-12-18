import { describe, expect, it } from "vite-plus/test";
import { WARDEN } from "../../sim/cortex/warden.ts";
import { crossCueLook, rippleAt, slitAt } from "./wardenCues.ts";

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
});
