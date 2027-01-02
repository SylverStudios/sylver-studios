import { expect, test } from "vite-plus/test";
import { simulate } from "../../tools/simulate/simulate.ts";
import type { Game } from "../../tools/simulate/simulate.ts";
import type { PlayerId } from "../../tools/simulate/roster.ts";
import { PLAYED } from "../mechanics/works/balance.ts";

const SEEDS = [1, 2, 3, 4];
const PLAYERS = [
  "good",
  "as-he-did",
  "hopeless",
  "in-order",
  "only-new",
  "ignores",
  "reads-clicks-three",
  "never-clicks",
] as const;

const mean = (all: ReadonlyArray<number>): number =>
  all.reduce((sum, each) => sum + each, 0) / all.length;
const minutes = (all: ReadonlyArray<Game>): number =>
  mean(all.map((each) => each.minutes ?? Infinity));
const era = (all: ReadonlyArray<Game>, i: number): number =>
  mean(all.map(({ eras }) => eras[i]?.minutes ?? Infinity));

/** Answers have to matter, and so does what he buys, and no answer may be the end of him. */
test(
  "whoever minds the odds and the prices comes out ahead, and nobody is stuck",
  { timeout: 600_000 },
  async () => {
    const games = await simulate({ players: PLAYERS, seeds: SEEDS });
    const by = (id: PlayerId): ReadonlyArray<Game> => games.filter(({ player }) => player === id);
    const [shrewd, asHeDid, hopeless] = [by("good"), by("as-he-did"), by("hopeless")];
    for (const each of [...shrewd, ...asHeDid, ...hopeless]) {
      expect(each.won).toBe(true);
      // In the red there is nothing he can buy.
      expect(each.dull).toBeLessThan(150);
      each.eras.forEach((one) => {
        expect(one.minutes).toBeGreaterThan(4);
        expect(one.minutes).toBeLessThan(hopeless.includes(each) ? 45 : 27);
      });
    }
    // He never stops clicking, and reads nothing. Fifty minutes, or thereabouts.
    expect(minutes(shrewd)).toBeGreaterThan(44);
    expect(minutes(shrewd)).toBeLessThan(65);
    // Whoever reads everything and clicks in between has a game of two hours and a half or so, and clicking is what carries it.
    const reads = minutes(by("reads-clicks-three"));
    expect(reads).toBeGreaterThan(140);
    expect(reads).toBeLessThan(180);
    expect(minutes(by("never-clicks")) / reads).toBeGreaterThan(2);
    expect(minutes(shrewd)).toBeLessThan(minutes(hopeless));
    expect(minutes(shrewd)).toBeLessThan(minutes(asHeDid));
    const careless = minutes(by("in-order"));
    // It is about 25% over ten games.
    expect(careless / minutes(shrewd)).toBeGreaterThan(1.12);
    // Cronies are worth having, and whoever never hires one is not left behind.
    const alone = minutes(by("ignores")) / minutes(shrewd);
    expect(alone).toBeGreaterThan(1.1);
    expect(alone).toBeLessThan(1.5);
    const never = by("only-new");
    PLAYED.forEach(({ id }, i) => {
      // Putting more into what he has is most of what there is to do late in an era, so without it that takes twice as long.
      expect(era(never, i) / era(shrewd, i), id).toBeLessThan(2.3);
    });
  },
);
