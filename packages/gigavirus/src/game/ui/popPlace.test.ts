import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { holdPop, placePops } from "./popPlace.ts";
import type { PopSpot } from "./popPlace.ts";

const AREA: Box = { x: 20, y: 200, w: 746, h: 1100 };
const DASH: Box = { x: 600, y: 1100, w: 150, h: 180 };
const pop = (x: number, y: number): Box => ({ x, y, w: 120, h: 40 });
const word = (x: number, y: number): PopSpot => ({ box: pop(x, y), word: true });
const score = (x: number, y: number): PopSpot => ({ box: pop(x, y), word: false });

describe("a pop that is showing is always wholly on screen", () => {
  it("stays on its world point while that point is clear", () => {
    expect(holdPop(pop(300, 600), AREA, [DASH], 8)).toEqual({ dx: 0, dy: 0 });
  });

  it("is held inside the edges when its world point drifts off the side or bottom", () => {
    expect(holdPop(pop(-200, 600), AREA, [], 8)).toEqual({ dx: 220, dy: 0 });
    expect(holdPop(pop(900, 1400), AREA, [], 8)).toEqual({
      dx: 766 - 120 - 900,
      dy: 1300 - 40 - 1400,
    });
  });

  it("never sits over the top HUD rows", () => {
    expect(holdPop(pop(300, 50), AREA, [], 8)).toEqual({ dx: 0, dy: 150 });
  });

  it("is lifted clear above the controls it would cover", () => {
    const d = holdPop(pop(620, 1150), AREA, [DASH], 8);
    expect(d).toEqual({ dx: 0, dy: 1100 - 8 - 40 - 1150 });
  });

  it("ignores controls that are not shown", () => {
    expect(holdPop(pop(620, 1150), AREA, [{ x: 0, y: 0, w: 0, h: 0 }], 8)).toEqual({
      dx: 0,
      dy: 0,
    });
  });
});

describe("pops held onto one line never print over each other", () => {
  it("a score held onto an action word's top line steps one free line inward; the words keep theirs", () => {
    const [w, s] = placePops([word(300, 120), score(320, 90)], AREA, [], 8);
    expect(w).toEqual({ dx: 0, dy: 80, show: true });
    expect(s).toEqual({ dx: 0, dy: 200 + 40 + 8 - 90, show: true });
  });

  it("the words keep their line whichever pop came first", () => {
    const [s, w] = placePops([score(320, 90), word(300, 120)], AREA, [], 8);
    expect(w.dy).toBe(80);
    expect(s.dy).toBe(200 + 40 + 8 - 90);
  });

  it("a held pop near the bottom steps up, not down", () => {
    const [w, s] = placePops([word(300, 1400), score(320, 1420)], AREA, [], 8);
    expect(w).toEqual({ dx: 0, dy: 1260 - 1400, show: true });
    expect(s).toEqual({ dx: 0, dy: 1260 - 8 - 40 - 1420, show: true });
  });

  it("a score that cannot find a free line yields this frame", () => {
    const tight: Box = { x: 20, y: 200, w: 746, h: 40 };
    const [w, s] = placePops([word(300, 100), score(320, 100)], tight, [], 8);
    expect(w.show).toBe(true);
    expect(s.show).toBe(false);
  });

  it("pops that meet on their own world points are left as they were", () => {
    const out = placePops([word(300, 600), score(320, 610)], AREA, [], 8);
    expect(out).toEqual([
      { dx: 0, dy: 0, show: true },
      { dx: 0, dy: 0, show: true },
    ]);
  });
});
