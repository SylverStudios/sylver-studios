import { describe, expect, it } from "vite-plus/test";
import type { Box } from "./fitPlan.ts";
import { join, joins, POP_GROUP_MS, popSize } from "./popGroup.ts";
import type { PopGroup } from "./popGroup.ts";

const SHOWN: Box = { x: 500, y: 900, w: 90, h: 45 };
/** The shown pop's width plus the swimmer's diameter on screen. */
const REACH = 90 + 2 * 100;
const first = (score: number, pounce = false): PopGroup => ({
  score,
  frenzy: 4,
  pounce,
  at: 1000,
  wx: 0,
  wy: 0,
  weight: score,
});

describe("score pops from one event read as one number", () => {
  it("a Singularity pull: meals landing on the same spot within the window join one pop showing the sum", () => {
    let g = first(8);
    for (let k = 1; k <= 14; k++) {
      const now = 1000 + k * 20;
      expect(
        joins(g, now, SHOWN, { ...SHOWN, x: SHOWN.x + (k % 3) * 60, y: SHOWN.y - 40 }, REACH),
      ).toBe(true);
      g = join(g, now, { wx: k, wy: 0, score: 8, frenzy: 5, pounce: false });
    }
    expect(g.score).toBe(120);
    expect(popSize(g.score)).toBe(2);
    expect(g.frenzy).toBe(5);
  });

  it("a Chain burst of pounce meals keeps the pounce mark on the total", () => {
    const g = join(first(43, true), 1050, { wx: 10, wy: 0, score: 44, frenzy: 4, pounce: true });
    expect(g).toMatchObject({ score: 87, pounce: true });
    expect(g.wx).toBeCloseTo((10 * 44) / 87);
  });

  it("a meal after the window, or elsewhere on screen, keeps its own pop; a single meal is untouched", () => {
    const g = first(20);
    expect(joins(g, 1000 + POP_GROUP_MS + 1, SHOWN, { ...SHOWN, x: SHOWN.x + 120 }, REACH)).toBe(
      false,
    );
    expect(joins(g, 1000 + POP_GROUP_MS + 1, SHOWN, { ...SHOWN, x: SHOWN.x + 40 }, REACH)).toBe(
      true,
    );
    expect(joins(g, 1100, SHOWN, { ...SHOWN, x: SHOWN.x + 400 }, REACH)).toBe(false);
    expect(joins(null, 1100, null, SHOWN, REACH)).toBe(false);
    expect(popSize(59)).toBe(1);
    expect(popSize(60)).toBe(2);
  });
});
