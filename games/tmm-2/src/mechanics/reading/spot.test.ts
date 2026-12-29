import { describe, expect, it } from "vite-plus/test";
import { overlap } from "../../layout.ts";
import type { Rect } from "../../layout.ts";
import { spotFor } from "./spot.ts";

describe("where a moment goes", () => {
  const map = { x: 7, y: 81, width: 298, height: 119 };
  const size = { width: 140, height: 36 };
  const thing = { x: 150, y: 150, width: 30, height: 30 };

  it("is over the thing, and three at once on the smallest phone leave each other alone", () => {
    const up: Array<Rect> = [];
    for (let i = 0; i < 3; i++) {
      const shy = up.map((rect) => ({ rect, matters: 50 }));
      const spot = spotFor(map, size, thing, shy);
      expect(up.some((each) => overlap(spot, each))).toBe(false);
      expect([spot.x >= map.x, spot.x + spot.width <= map.x + map.width]).toEqual([true, true]);
      expect([spot.y >= map.y, spot.y + spot.height <= map.y + map.height]).toEqual([true, true]);
      up.push(spot);
    }
    expect(up[0]!.y + size.height).toBeLessThan(thing.y);
  });

  it("is never over his hand, however near that is", () => {
    const hand = { x: 7, y: 81, width: 170, height: 80 };
    expect(overlap(spotFor(map, size, thing, [{ rect: hand, matters: 50 }]), hand)).toBe(false);
  });
});
