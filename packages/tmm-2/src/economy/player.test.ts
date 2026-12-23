import { describe, expect, it, test } from "vite-plus/test";
import { createGame, restart } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { ERAS } from "./eras.ts";
import { play } from "./player.ts";
import type { Habits } from "./player.ts";
import { gildedShare } from "./territory.ts";
import { bankruptcy, declare } from "../mechanics/bankruptcy/model.ts";
import { events } from "../mechanics/events/slot.ts";
import { goldenAge } from "../mechanics/golden-age/model.ts";
import { grift } from "../mechanics/grift/model.ts";

const secondsTo = (tier: number, firesAfter: number): number => {
  for (const { seconds, state } of play({ clicksPerSecond: 5, firesAfter })) {
    if (state.mintTier >= tier || seconds > 3600) {
      return seconds;
    }
  }
  return Infinity;
};

const DOLLAR = 4;
const HUNDRED = 9;

/** The slice before seats and loyalty got the same player to the $100 bill in 467 seconds. */
test("the first run keeps its pace", () => {
  expect(secondsTo(DOLLAR, 3)).toBeLessThan(180);
  expect(secondsTo(HUNDRED, 3)).toBeGreaterThan(330);
  expect(secondsTo(HUNDRED, 3)).toBeLessThan(520);
});

test("firing people when they turn beats letting them flip", () => {
  expect(secondsTo(HUNDRED, 3)).toBeLessThan(secondsTo(HUNDRED, Infinity) * 0.9);
});

interface Run {
  state: GameState;
  /** How many minutes each era lasted, in order. */
  eras: Array<number>;
  /** Minutes until America was gold. */
  minutes: number;
  /** The longest the player went without buying, hiring or gilding something new, in seconds. */
  dull: number;
  /** The longest the player went without buying anything at all, in seconds. */
  broke: number;
  /** The share of America gilded as each era ended. */
  gilded: Array<number>;
}

const TOO_LONG = 3 * 60 * 60;

/** Notes the longest stretch in which what it is shown stays the same. */
function stopwatch() {
  let had = "";
  let since = 0;
  let longest = 0;
  return (seconds: number, ...things: ReadonlyArray<unknown>): number => {
    const has = JSON.stringify(things);
    longest = Math.max(longest, seconds - since);
    if (has !== had) {
      had = has;
      since = seconds;
    }
    return longest;
  };
}

/** Plays until all of America is gold. */
function run(habits: Habits): Run {
  const something = stopwatch();
  const anything = stopwatch();
  const starts = [0];
  const gilded: Array<number> = [];
  let era = ERAS[0]!.id;
  let share = 0;
  for (const { seconds, state } of play(habits)) {
    const { mintTier, properties, cabinet } = state;
    const levels = Object.values(cabinet).map(({ level }) => level);
    const { named, won } = goldenAge.of(state);
    const steps = Object.values(properties).map(({ owned, upgrades }) => [owned > 0, upgrades]);
    const news = [mintTier, steps, levels, state.gilded.length, state.era, named.length];
    /** Events and cases come by themselves, so they are left out. Every wait here ends in a choice. */
    const dull = something(seconds, ...news);
    const owned = Object.values(properties).map((property) => property.owned);
    const broke = anything(seconds, ...news, owned, grift.of(state).launches);
    if (state.era !== era) {
      era = state.era;
      starts.push(seconds);
      gilded.push(share);
    }
    share = gildedShare(state.gilded);
    if (won !== null) {
      const eras = starts.map((start, i) => ((starts[i + 1] ?? seconds) - start) / 60);
      return { state, eras, minutes: seconds / 60, dull, broke, gilded };
    }
    if (seconds > TOO_LONG) {
      break;
    }
  }
  throw new Error("The run never ends");
}

/** What comes across the screen, and when, is different in every game, so no one run says much. */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const mean = (values: ReadonlyArray<number>): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const averages = new Map<Habits, ReadonlyArray<Run>>();

/** Every seed, played once however many tests ask. */
function runs(habits: Habits): ReadonlyArray<Run> {
  const all =
    averages.get(habits) ??
    SEEDS.map((seed) => run({ ...habits, start: events.put(createGame(), { seed }) }));
  averages.set(habits, all);
  return all;
}

const STEADY: Habits = { clicksPerSecond: 5, firesAfter: 3 };
const FAST: Habits = { clicksPerSecond: 8, firesAfter: 1 };
const SLOW: Habits = { clicksPerSecond: 3, firesAfter: 20, shopsEvery: 20 };
const CARELESS: Habits = { clicksPerSecond: 2, firesAfter: Infinity, shopsEvery: 20 };

/**
 * A first run should take somebody who stops to read 30 to 45 minutes. These players never do, so
 * they are a little quicker.
 */
describe("the first run, from the trust fund to a gilded America", { timeout: 240_000 }, () => {
  it("takes a steady player about half an hour, whatever crosses the screen", () => {
    const minutes = runs(STEADY).map((each) => each.minutes);
    expect(mean(minutes)).toBeGreaterThan(30);
    expect(mean(minutes)).toBeLessThan(36);
    expect(Math.min(...minutes)).toBeGreaterThan(27);
    expect(Math.max(...minutes)).toBeLessThan(40);
  });

  it("gives every era time to be seen, and none time to drag", () => {
    const lengths = ERAS.map((_, i) => mean(runs(STEADY).map(({ eras }) => eras[i]!)));
    lengths.forEach((length, i) => {
      expect(length, ERAS[i]!.name).toBeGreaterThan(2.5);
      expect(length, ERAS[i]!.name).toBeLessThan(8);
    });
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeGreaterThan(1.5);
  });

  it("always has something new to buy before long", () => {
    const waits = runs(STEADY).map(({ dull }) => dull);
    expect(mean(waits)).toBeLessThan(100);
    expect(Math.max(...waits)).toBeLessThan(150);
  });

  it("gilds the map all the way, a tenth or so of America an era", () => {
    const targets = [0.1, 0.2, 0.35, 0.5, 0.6, 0.7];
    targets.forEach((target, i) => {
      const share = mean(runs(STEADY).map(({ gilded }) => gilded[i]!));
      expect(Math.abs(share - target), ERAS[i]!.name).toBeLessThanOrEqual(0.021);
    });
  });

  /** The Captain asked for about 24 at the least. The mean moves by half a minute from one set of seeds to another. */
  it("is quicker for a fast player, but no sprint", () => {
    const minutes = mean(runs(FAST).map((each) => each.minutes));
    expect(minutes).toBeGreaterThan(23);
    expect(minutes).toBeLessThan(mean(runs(STEADY).map((each) => each.minutes)));
  });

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

describe("the run after bankruptcy", { timeout: 240_000 }, () => {
  it("takes half to two thirds as long, and still passes through every era", () => {
    const pairs = runs(STEADY)
      .slice(0, 6)
      .map((first) => ({
        first,
        second: run({ ...STEADY, start: restart(declare(first.state)!) }),
      }));
    const share = mean(pairs.map(({ first, second }) => second.minutes / first.minutes));
    expect(share).toBeGreaterThan(0.47);
    expect(share).toBeLessThan(0.67);
    expect(pairs.every(({ second }) => second.eras.length === ERAS.length)).toBe(true);
  });

  /** Fifteen finished runs' worth of contractors, which is more than twice his six. */
  it("never becomes a formality", () => {
    const start = bankruptcy.put(createGame(), { stiffed: 800 });
    expect(run({ ...STEADY, start }).minutes).toBeGreaterThan(5.5);
  });
});
