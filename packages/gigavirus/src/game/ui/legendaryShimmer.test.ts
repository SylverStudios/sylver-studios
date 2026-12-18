import { describe, expect, it } from "vite-plus/test";
import { CHIP_DROP, SHIMMER_BAND, SHIMMER_SIZE, shimmerPoint } from "./legendaryShimmer.ts";

/** The smallest inset of any card's icon and text from its edge, in ui pixels (the grid card's pad). */
const CONTENT_INSET = 5;

describe("Legendary shimmer", () => {
  it("keeps every sparkle pixel on the frame: short of the content inset and under the top-edge chips", () => {
    expect(SHIMMER_BAND).toBeLessThan(CONTENT_INSET);
    const half = SHIMMER_SIZE / 2;
    for (const [w, h] of [
      [180, 60],
      [96, 150],
      [300, 90],
    ]) {
      for (let i = 0; i <= 200; i++) {
        const p = shimmerPoint(w, h, i / 200);
        const at = JSON.stringify({ w, h, p });
        const reachFromLeft = p.x + half + w / 2;
        const reachFromRight = w / 2 - (p.x - half);
        const reachFromBottom = h / 2 - (p.y - half);
        expect(Math.min(reachFromLeft, reachFromRight, reachFromBottom), at).toBeLessThanOrEqual(
          SHIMMER_BAND + 1e-9,
        );
        expect(p.y - half, at).toBeGreaterThanOrEqual(-h / 2 + CHIP_DROP - 1e-9);
      }
    }
  });
});
