import { expect, test } from "vite-plus/test";
import "./set.ts";
import { AS_HE_DID, HAND, HOPELESS, run, SHREWD } from "./player.ts";
import type { Mind, Run } from "./player.ts";
import { works } from "./model.ts";

const SEEDS = [1, 2, 3, 4, 5, 6];

const play = (mind: Mind): ReadonlyArray<Run> => SEEDS.map((seed) => run(mind, HAND, seed));
const mean = (all: ReadonlyArray<number>): number =>
  all.reduce((sum, each) => sum + each, 0) / all.length;
const minutes = ({ eras }: Run): number => eras.reduce((sum, each) => sum + each, 0);

/** Answers have to matter, and no answer may be the end of him. */
test("whoever minds the odds comes out ahead, and nobody is stuck", { timeout: 120_000 }, () => {
  const [shrewd, asHeDid, hopeless] = [SHREWD, AS_HE_DID, HOPELESS].map(play);
  for (const each of [...shrewd!, ...asHeDid!, ...hopeless!]) {
    expect(works.of(each.state).won).not.toBeNull();
    expect(each.dull).toBeLessThan(75);
    each.eras.forEach((era) => {
      expect(era).toBeGreaterThan(4);
      expect(era).toBeLessThan(12);
    });
  }
  expect(mean(shrewd!.map(minutes))).toBeLessThan(mean(hopeless!.map(minutes)));
  expect(mean(shrewd!.map(minutes))).toBeLessThan(mean(asHeDid!.map(minutes)));
});
