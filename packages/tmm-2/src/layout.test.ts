import { describe, expect, it } from "vite-plus/test";
import { fitView } from "./display.ts";
import { layout } from "./layout.ts";
import type { Layout, Rect } from "./layout.ts";

const SCREENS = {
  laptop: [1280, 720, 1],
  "full HD": [1920, 1080, 1],
  "wide and short": [1600, 700, 1],
  tablet: [1024, 768, 2],
  "small phone": [375, 667, 2],
  phone: [390, 760, 3],
  "tall phone": [412, 915, 2.6],
  "phone on its side": [844, 390, 3],
} as const;

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Regions that hold something to press or read, so none may cover another. */
const APART = [
  "cash",
  "phone",
  "era",
  "heat",
  "tabs",
  "shop",
  "dock",
  "bankruptcy",
  "ticker",
] as const satisfies ReadonlyArray<keyof Layout>;

describe.each(Object.entries(SCREENS))("on a %s", (_, [width, height, dpr]) => {
  const view = fitView(width, height, dpr);
  const spots = layout(view.width, view.height);

  it("fits every region on the screen", () => {
    for (const [name, spot] of Object.entries<Rect | number>({ ...spots })) {
      if (typeof spot === "number") {
        continue;
      }
      expect(spot.x, name).toBeGreaterThanOrEqual(0);
      expect(spot.y, name).toBeGreaterThanOrEqual(0);
      expect(spot.x + spot.width, name).toBeLessThanOrEqual(view.width);
      expect(spot.y + spot.height, name).toBeLessThanOrEqual(view.height);
      expect(Math.min(spot.width, spot.height), name).toBeGreaterThan(16);
    }
  });

  it("keeps them out of each other's way", () => {
    for (const [i, a] of APART.entries()) {
      for (const b of APART.slice(i + 1)) {
        expect(overlap(spots[a], spots[b]), `${a} over ${b}`).toBe(false);
      }
    }
    expect(overlap(spots.map, spots.shop)).toBe(false);
    expect(overlap(spots.map, spots.cabinet)).toBe(false);
  });

  it("has room for two things to buy", () => {
    expect(spots.shop.height).toBeGreaterThan(104);
  });
});
