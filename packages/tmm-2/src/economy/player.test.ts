import { describe, expect, it, test } from "vite-plus/test";
import { ERAS } from "./eras.ts";
import { play } from "./player.ts";
import type { Habits } from "./player.ts";
import { gildedShare } from "./territory.ts";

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

/** Each mechanic adds income of its own, so the door comes a little sooner with every one. */
describe("the run to the Golden Age's door", () => {
  const steady = run({ clicksPerSecond: 5, firesAfter: 3 });

  it("takes a steady player about half an hour, with something new every minute or so", () => {
    expect(steady.door).toBeGreaterThan(25);
    expect(steady.door).toBeLessThan(35);
    expect(Math.max(...steady.gaps)).toBeLessThan(100);
    const mean = steady.gaps.reduce((sum, gap) => sum + gap, 0) / steady.gaps.length;
    expect(mean).toBeLessThan(30);
  });

  it("gilds the map all the way, a tenth or so of America an era", () => {
    const targets = [0.1, 0.2, 0.35, 0.5, 0.6, 0.7];
    steady.gilded.forEach((share, i) => {
      expect(Math.abs(share - targets[i]!), ERAS[i]!.name).toBeLessThanOrEqual(0.021);
    });
  });

  it("is quicker for a fast player, but no sprint", () => {
    const { door } = run({ clicksPerSecond: 8, firesAfter: 1 });
    expect(door).toBeGreaterThan(20);
    expect(door).toBeLessThan(steady.door);
  });

  it("still ends for a slow one who only looks at the shop now and then", () => {
    const { door, gaps } = run({ clicksPerSecond: 3, firesAfter: 20, shopsEvery: 20 });
    expect(door).toBeLessThan(45);
    expect(Math.max(...gaps)).toBeLessThan(180);
  });

  it("still ends for a careless one who lets everybody flip", () => {
    expect(run({ clicksPerSecond: 2, firesAfter: Infinity, shopsEvery: 20 }).door).toBeLessThan(
      100,
    );
  });
});
