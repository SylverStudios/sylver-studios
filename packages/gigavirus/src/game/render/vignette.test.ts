import { describe, expect, it } from "vite-plus/test";
import { ringCrops } from "./vignette.ts";

const SIZE = 64;

function ring(x: number, y: number): number {
  const d = Math.hypot(x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2);
  return d < 20 ? 0 : Math.min(255, Math.round((d - 20) * 9));
}

function covered(crops: ReturnType<typeof ringCrops>, x: number, y: number): number {
  return crops.filter((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h).length;
}

describe("vignette ring", () => {
  it("covers every tinted texel once and leaves out only clear texels a texel away from any tint", () => {
    const crops = ringCrops(ring, SIZE);
    let skipped = 0;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const n = covered(crops, x, y);
        expect(n).toBeLessThanOrEqual(1);
        if (n === 0) {
          skipped++;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              expect(ring(x + dx, y + dy)).toBe(0);
            }
          }
        }
      }
    }
    expect(skipped).toBeGreaterThan(SIZE * SIZE * 0.12);
  });

  it("keeps the whole texture when nothing is clear", () => {
    expect(ringCrops(() => 10, SIZE)).toEqual(
      Array.from({ length: SIZE / 16 }, (_, i) => ({ x: 0, y: i * 16, w: SIZE, h: 16 })),
    );
  });
});
