import { describe, expect, it, test } from "vite-plus/test";
import { createGame } from "./economy.ts";
import { ERAS } from "./eras.ts";
import { play } from "./player.ts";
import type { Habits } from "./player.ts";
import { gildedShare } from "./territory.ts";
import { events } from "../mechanics/events/slot.ts";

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
  /** Minutes to the Golden Age. */
  door: number;
  /** Seconds between one new thing and the next. */
  gaps: Array<number>;
  /** The share of America gilded as each era ended. */
  gilded: Array<number>;
}

/** Plays to the Golden Age's door, noting when each era began and how gold the map was by then. */
function run(habits: Habits): Run {
  const gaps: Array<number> = [];
  const gilded: Array<number> = [];
  let before: ReadonlyArray<string> = [];
  let last = 0;
  let had = "";
  let era = ERAS[0]!.id;
  for (const { seconds, state } of play(habits)) {
    const { mintTier, properties, cabinet } = state;
    const things = Object.values(properties).map(({ owned, upgrades }) => [owned > 0, upgrades]);
    const has = JSON.stringify([
      mintTier,
      things,
      Object.keys(cabinet),
      state.gilded.length,
      state.era,
    ]);
    if (has !== had) {
      gaps.push(seconds - last);
      last = seconds;
      had = has;
    }
    if (state.era !== era) {
      era = state.era;
      gilded.push(gildedShare(before));
    }
    before = state.gilded;
    if (era === "golden-age" || seconds > 7200) {
      return { door: seconds / 60, gaps, gilded };
    }
  }
  throw new Error("The run never ends");
}

/** What comes across the screen, and when, is different in every game, so no one run says much. */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const mean = (values: ReadonlyArray<number>): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function runs(habits: Habits) {
  const all = SEEDS.map((seed) => run({ ...habits, start: events.put(createGame(), { seed }) }));
  return {
    door: mean(all.map(({ door }) => door)),
    longest: mean(all.map(({ gaps }) => Math.max(...gaps))),
    all,
  };
}

/** Each mechanic adds income of its own, so the door comes a little sooner with every one. */
describe("the run to the Golden Age's door, on average", () => {
  const steady = runs({ clicksPerSecond: 5, firesAfter: 3 });

  /**
   * The real target is 25 to 35 minutes, which SYL-113 restores when it balances the whole game.
   * Until then the floor is only here to catch runaway income.
   */
  it("does not run away from a steady player", () => {
    expect(steady.door).toBeGreaterThan(18);
    expect(steady.door).toBeLessThan(35);
  });

  /**
   * An average too. The 130 is an interim limit: SYL-113 restores the real one, 100 seconds. It
   * swings by 20 seconds on changes that move the door by seconds, so do not tune to defend it.
   */
  it("brings a steady player something new every half minute or so", () => {
    expect(mean(steady.all.flatMap(({ gaps }) => gaps))).toBeLessThan(30);
    expect(steady.longest).toBeLessThan(130);
  });

  it("gilds the map all the way, a tenth or so of America an era", () => {
    const targets = [0.1, 0.2, 0.35, 0.5, 0.6, 0.7];
    targets.forEach((target, i) => {
      const share = mean(steady.all.map(({ gilded }) => gilded[i]!));
      expect(Math.abs(share - target), ERAS[i]!.name).toBeLessThanOrEqual(0.021);
    });
  });

  /** The floor is an interim limit: SYL-113 sets the real one with the steady player's 25 to 35 minutes. */
  it("is quicker for a fast player, but no sprint", { timeout: 60_000 }, () => {
    const { door } = runs({ clicksPerSecond: 8, firesAfter: 1 });
    expect(door).toBeGreaterThan(14);
    expect(door).toBeLessThan(steady.door);
  });

  /** The 45 minutes and the 220 seconds are interim limits: SYL-113 restores the real wait, 180 seconds. */
  it(
    "still ends for a slow one who only looks at the shop now and then",
    { timeout: 60_000 },
    () => {
      const { door, longest } = runs({ clicksPerSecond: 3, firesAfter: 20, shopsEvery: 20 });
      expect(door).toBeLessThan(45);
      expect(longest).toBeLessThan(220);
    },
  );

  /** An interim limit too, which SYL-113 revisits with the others. */
  it("still ends for a careless one who lets everybody flip", { timeout: 120_000 }, () => {
    const { door } = runs({ clicksPerSecond: 2, firesAfter: Infinity, shopsEvery: 20 });
    expect(door).toBeLessThan(100);
  });
});
