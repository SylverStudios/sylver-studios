import { describe, expect, it } from "vite-plus/test";
import { layout } from "../layout.ts";
import { FINGER, NEWS, shelve } from "./shelves.ts";

/** What is left of the shop under its tabs: on phones of 390 by 760, 390 by 664 and 320 by 568, and at 1280 by 720. */
const SCREENS = [
  [293, 571, 4 / 3, 19],
  [293, 498, 4 / 3, 19],
  [320, 568, 1, 25],
  [640, 360, null, 19],
] as const;

describe.each(SCREENS)("the list for sale on %i by %i", (across, down, zoom, tabs) => {
  const { width, height: tall } = layout(across, down).shop;
  const height = tall - tabs;
  const set = (build: number, more: number) => shelve(width, height, { build, more }, zoom);

  it("cuts off the last row in sight, with enough of it left for a finger", () => {
    for (const build of [1, 2, 3, 4]) {
      const { head, gap, tall: row, moreAt } = set(build, 19);
      const free = height - (moreAt + head + gap - build * (row + gap));
      const part = (free % (row + gap)) + NEWS;
      expect(part).toBeLessThan(0.8 * row);
      expect(part * (zoom ?? 2)).toBeGreaterThanOrEqual(FINGER.least);
    }
  });

  it("comes to rest with a whole row under the name, and ends with the last one in sight", () => {
    const { head, gap, tall: row, moreAt, stops } = set(3, 19);
    const step = row + gap;
    expect(stops.slice(0, 5)).toEqual([0, step, 2 * step, moreAt, moreAt + step]);
    const end = moreAt + head + gap + 19 * step - gap;
    expect(end - stops.at(-1)!).toBeLessThanOrEqual(height);
    expect(end - stops.at(-2)!).toBeGreaterThan(height);
  });

  it("stays where it is while all of it fits, with no name over nothing", () => {
    expect(set(1, 1).stops).toEqual([0]);
    expect(set(0, 1)).toMatchObject({ moreAt: 0, stops: [0] });
    expect(set(0, 0).stops).toEqual([0]);
  });
});
