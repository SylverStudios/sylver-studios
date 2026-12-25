import { describe, expect, it } from "vite-plus/test";
import { coverZones } from "./coverZones.ts";

describe("covered screen zones for a prompt box", () => {
  const W = 780;
  const H = 1688;
  const inside = (zones: ReturnType<typeof coverZones>, x: number, y: number): boolean =>
    zones.some((z) => Math.hypot(x - z.x * W, y - z.y * H) <= z.r * W + 1e-6);

  it("covers every point of the 390x844 first-run DASH prompt plate", () => {
    const box = { x: 210, y: 1155, w: 360, h: 48 };
    const zones = coverZones(box, W, H);
    for (let i = 0; i <= 40; i++) {
      for (let j = 0; j <= 8; j++) {
        expect(inside(zones, box.x + (box.w * i) / 40, box.y + (box.h * j) / 8)).toBe(true);
      }
    }
  });

  it("stays close to the plate instead of covering the screen around it", () => {
    const box = { x: 210, y: 1155, w: 360, h: 48 };
    const zones = coverZones(box, W, H);
    expect(inside(zones, box.x + box.w / 2, box.y - box.h * 0.4)).toBe(false);
    expect(inside(zones, box.x + box.w / 2, box.y + box.h * 1.4)).toBe(false);
    expect(inside(zones, box.x - box.h * 0.4, box.y + box.h / 2)).toBe(false);
    expect(coverZones({ x: 0, y: 0, w: 0, h: 10 }, W, H)).toEqual([]);
  });
});
