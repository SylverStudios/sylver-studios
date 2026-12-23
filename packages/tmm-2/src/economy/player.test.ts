import { describe, expect, it, test } from "vite-plus/test";
import { createGame, restart } from "./economy.ts";
import { ERAS } from "./eras.ts";
import { FAST, mean, run, runs, STEADY } from "./pace.ts";
import { play } from "./player.ts";
import { bankruptcy, declare } from "../mechanics/bankruptcy/model.ts";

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
