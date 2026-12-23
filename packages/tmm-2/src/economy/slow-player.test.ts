import { describe, expect, it } from "vite-plus/test";
import { CARELESS, mean, runs, SLOW } from "./pace.ts";

/** Apart from the quicker players, so that both can be simulated at once. */
describe("the first run of somebody who plays it badly", { timeout: 240_000 }, () => {
  /** And for about 50 at the most. */
  it("still ends for a slow one who only looks at the shop now and then", () => {
    const all = runs(SLOW);
    expect(mean(all.map(({ minutes }) => minutes))).toBeLessThan(52);
    expect(mean(all.map(({ dull }) => dull))).toBeLessThan(180);
  });

  /** Nobody waits more than about five minutes to buy something, however badly they have played. */
  it("never strands a careless one who lets everybody flip", () => {
    const all = runs(CARELESS);
    expect(Math.max(...all.map(({ broke }) => broke))).toBeLessThan(320);
    expect(mean(all.map(({ minutes }) => minutes))).toBeLessThan(110);
  });
});
