import { describe, expect, it } from "vite-plus/test";
import { clipWindow } from "./audio.ts";

describe("clip alignment", () => {
  it("plays from the top with no target end", () => {
    expect(clipWindow(1, 1)).toEqual({ delay: 0, offset: 0 });
  });

  it("starts a 1.00 s clip on time for a 1.0 s charge so it ends at the zap", () => {
    expect(clipWindow(1, 1, 1)).toEqual({ delay: 0, offset: 0 });
  });

  it("delays the clip for a longer charge instead of slowing it", () => {
    const w = clipWindow(1, 1, 1.3);
    expect(w.delay).toBeCloseTo(0.3, 9);
    expect(w.offset).toBe(0);
  });

  it("skips into the clip when the charge has less time left than the clip", () => {
    const w = clipWindow(1, 1, 0.75);
    expect(w.delay).toBe(0);
    expect(w.offset).toBeCloseTo(0.25, 9);
  });

  it("measures the lead in buffer time at other rates", () => {
    const w = clipWindow(1, 2, 0.25);
    expect(w.delay).toBe(0);
    expect(w.offset).toBeCloseTo(0.5, 9);
  });
});
