import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { holdPop } from "./popPlace.ts";

const AREA: Box = { x: 20, y: 200, w: 746, h: 1100 };
const DASH: Box = { x: 600, y: 1100, w: 150, h: 180 };
const pop = (x: number, y: number): Box => ({ x, y, w: 120, h: 40 });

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
