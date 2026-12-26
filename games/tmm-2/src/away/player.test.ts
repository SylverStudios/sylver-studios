import { expect, test } from "vite-plus/test";
import "./set.ts";
import { AS_HE_DID, HAND, HOPELESS, run, SHREWD } from "./player.ts";
import type { Mind, Run } from "./player.ts";
import { PLAYED } from "./balance.ts";
import { works } from "./model.ts";

const SEEDS = [1, 2, 3, 4, 5, 6];

const play = (mind: Mind, buys = HAND.buys): ReadonlyArray<Run> =>
  SEEDS.map((seed) => run(mind, { ...HAND, buys }, seed));
const mean = (all: ReadonlyArray<number>): number =>
  all.reduce((sum, each) => sum + each, 0) / all.length;
const minutes = ({ eras }: Run): number => eras.reduce((sum, each) => sum + each, 0);

/** Answers have to matter, and so does what he buys, and no answer may be the end of him. */
test(
  "whoever minds the odds and the prices comes out ahead, and nobody is stuck",
  { timeout: 180_000 },
  () => {
    const [shrewd, asHeDid, hopeless] = [SHREWD, AS_HE_DID, HOPELESS].map((mind) => play(mind));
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
    const careless = mean(play(SHREWD, "order").map(minutes));
    expect(careless).toBeGreaterThan(mean(shrewd!.map(minutes)) * 1.15);
    const never = play(SHREWD, "new");
    PLAYED.forEach(({ id }, i) => {
      const [slow, well] = [never, shrewd!].map((all) => mean(all.map(({ eras }) => eras[i]!)));
      expect(slow! / well!, id).toBeLessThan(2.1);
    });
  },
);
