import { expect, test } from "vite-plus/test";
import { AS_HE_DID, HAND, HOPELESS, run, SHREWD } from "./player.ts";
import type { Habits, Mind, Run } from "./player.ts";
import { PLAYED } from "../mechanics/works/balance.ts";
import { works } from "../mechanics/works/model.ts";

const SEEDS = [1, 2, 3, 4];

const play = (mind: Mind, habits: Partial<Habits> = {}): ReadonlyArray<Run> =>
  SEEDS.map((seed) => run(mind, { ...HAND, ...habits }, seed));
const mean = (all: ReadonlyArray<number>): number =>
  all.reduce((sum, each) => sum + each, 0) / all.length;
const minutes = ({ eras }: Run): number => eras.reduce((sum, each) => sum + each, 0);

/** Answers have to matter, and so does what he buys, and no answer may be the end of him. */
test(
  "whoever minds the odds and the prices comes out ahead, and nobody is stuck",
  { timeout: 600_000 },
  () => {
    const [shrewd, asHeDid] = [play(SHREWD), play(AS_HE_DID)];
    // He never makes room for anybody either.
    const hopeless = play(HOPELESS, { fires: false });
    for (const each of [...shrewd, ...asHeDid, ...hopeless]) {
      expect(works.of(each.state).won).not.toBeNull();
      // In the red there is nothing he can buy.
      expect(each.dull).toBeLessThan(150);
      each.eras.forEach((era) => {
        expect(era).toBeGreaterThan(2.5);
        expect(era).toBeLessThan(hopeless.includes(each) ? 22 : 15);
      });
    }
    expect(mean(shrewd.map(minutes))).toBeLessThan(mean(hopeless.map(minutes)));
    expect(mean(shrewd.map(minutes))).toBeLessThan(mean(asHeDid.map(minutes)));
    const careless = mean(play(SHREWD, { buys: "order" }).map(minutes));
    // It is about 17% over ten games.
    expect(careless / mean(shrewd.map(minutes))).toBeGreaterThan(1.08);
    const never = play(SHREWD, { buys: "new" });
    PLAYED.forEach(({ id }, i) => {
      const [slow, well] = [never, shrewd].map((all) => mean(all.map(({ eras }) => eras[i]!)));
      expect(slow! / well!, id).toBeLessThan(2.1);
    });
  },
);
