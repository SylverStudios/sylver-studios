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
  const set = (rows: number) => shelve(width, height, rows, zoom);

  it("shows everything new at the top, and cuts off the last row in sight with enough of it left for a finger", () => {
    const { gap, tall: row } = set(19);
    expect(Math.floor((height + gap) / (row + gap))).toBeGreaterThanOrEqual(4);
    const part = (height % (row + gap)) + NEWS;
    expect(part).toBeLessThan(0.8 * row);
    expect(part * (zoom ?? 2)).toBeGreaterThanOrEqual(FINGER.least);
  });

  it("comes to rest with a whole row at the top, and ends with the last one in sight", () => {
    const { gap, tall: row, stops } = set(19);
    const step = row + gap;
    expect(stops.slice(0, 3)).toEqual([0, step, 2 * step]);
    const end = 19 * step - gap;
    expect(end - stops.at(-1)!).toBeLessThanOrEqual(height);
    expect(end - stops.at(-2)!).toBeGreaterThan(height);
  });

  it("stays where it is while all of it fits", () => {
    expect(set(2).stops).toEqual([0]);
    expect(set(0).stops).toEqual([0]);
  });
});
