import { describe, expect, it } from "vite-plus/test";
import { bodyFloor, CAP_PX, minCapPx } from "./bodyFloor.ts";

describe("draft body floor, in glyph height", () => {
  for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4]) {
    it(`never draws body capitals shorter than the floor at DPR ${dpr}`, () => {
      const scale = bodyFloor(dpr);
      expect(scale * CAP_PX).toBeGreaterThanOrEqual(minCapPx(dpr));
      expect((scale - 1) * CAP_PX).toBeLessThan(minCapPx(dpr));
    });
  }

  it("keeps capitals at least 10 CSS px tall", () => {
    for (const dpr of [1, 1.5, 2, 2.5, 3, 4]) {
      expect((bodyFloor(dpr) * CAP_PX) / dpr).toBeGreaterThanOrEqual(10);
    }
  });

  it("draws Jersey 20 at scale 1 on DPR 1 and 2 and scale 2 on DPR 3", () => {
    expect(minCapPx(2)).toBe(20);
    expect(bodyFloor(1)).toBe(1);
    expect(bodyFloor(2)).toBe(1);
    expect(bodyFloor(3)).toBe(2);
  });
});
