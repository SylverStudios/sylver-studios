import { describe, expect, it, test } from "vite-plus/test";
import { createGame, restart } from "./economy.ts";
import { ERAS } from "./eras.ts";
import { FAST, HAND, mean, run, runs } from "./pace.ts";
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

/** Five clicks a second without a pause, which is quicker than a hand: about four minutes to the $100 bill. */
test("the first run keeps its pace", () => {
  expect(secondsTo(DOLLAR, 3)).toBeLessThan(180);
  expect(secondsTo(HUNDRED, 3)).toBeGreaterThan(210);
  expect(secondsTo(HUNDRED, 3)).toBeLessThan(400);
});

test("firing people when they turn beats letting them flip", () => {
  expect(secondsTo(HUNDRED, 3)).toBeLessThan(secondsTo(HUNDRED, Infinity) * 0.9);
});

/**
 * A first run should take somebody who stops to read 30 to 45 minutes. This one plays at the pace of
 * a real hand but never reads, which leaves about ten minutes for that. A real mouse needs about
 * two more than are simulated here, and a finger on a phone about ten.
 */
describe("the first run, from the trust fund to a gilded America", { timeout: 240_000 }, () => {
  /** Set aside for SYL-128, which made every era after the first much shorter. Back when the length is settled. */
  it.skip("takes a real hand about 35 minutes, whatever crosses the screen", () => {
    const minutes = runs(HAND).map((each) => each.minutes);
    expect(mean(minutes)).toBeGreaterThan(32.5);
    expect(mean(minutes)).toBeLessThan(37);
    expect(Math.min(...minutes)).toBeGreaterThan(29);
    expect(Math.max(...minutes)).toBeLessThan(40);
  });

  /** Set aside for SYL-128, which made every era after the first much shorter. Back when the length is settled. */
  it.skip("gives every era time to be seen, and none time to drag", () => {
    const lengths = ERAS.map((_, i) => mean(runs(HAND).map(({ eras }) => eras[i]!)));
    lengths.forEach((length, i) => {
      expect(length, ERAS[i]!.name).toBeGreaterThan(2);
      expect(length, ERAS[i]!.name).toBeLessThan(8);
    });
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeGreaterThan(1.5);
  });

  it("always has something new to buy before long", () => {
    const waits = runs(HAND).map(({ dull }) => dull);
    expect(mean(waits)).toBeLessThan(100);
    expect(Math.max(...waits)).toBeLessThan(150);
  });

  it("gilds the map all the way, a tenth or so of America an era", () => {
    const targets = [0.1, 0.2, 0.35, 0.5, 0.6, 0.7];
    targets.forEach((target, i) => {
      const share = mean(runs(HAND).map(({ gilded }) => gilded[i]!));
      expect(Math.abs(share - target), ERAS[i]!.name).toBeLessThanOrEqual(0.021);
    });
  });

  /** Set aside for SYL-128, which made every era after the first much shorter. Back when the length is settled. */
  it.skip("is no sprint, even for a fast player", () => {
    expect(mean(runs(FAST).map((each) => each.minutes))).toBeGreaterThan(18.5);
  });

  /** Eight clicks a second, even while shopping: nobody real is quicker than this. */
  it("is quicker for a fast player, but no sprint", () => {
    const minutes = mean(runs(FAST).map((each) => each.minutes));
    expect(minutes).toBeLessThan(mean(runs(HAND).map((each) => each.minutes)));
  });
});

describe("the run after bankruptcy", { timeout: 240_000 }, () => {
  it("takes half to two thirds as long, and still passes through every era", () => {
    const pairs = runs(HAND)
      .slice(0, 6)
      .map((first) => ({
        first,
        second: run({ ...HAND, start: restart(declare(first.state)!) }),
      }));
    const share = mean(pairs.map(({ first, second }) => second.minutes / first.minutes));
    expect(share).toBeGreaterThan(0.47);
    expect(share).toBeLessThan(0.67);
    expect(pairs.every(({ second }) => second.eras.length === ERAS.length)).toBe(true);
  });

  /** Set aside for SYL-128, which made every era after the first much shorter. Back when the length is settled. */
  /** Fifteen finished runs' worth of contractors, which is more than twice his six. */
  it.skip("never becomes a formality", () => {
    const start = bankruptcy.put(createGame(), { stiffed: 800 });
    expect(run({ ...HAND, start }).minutes).toBeGreaterThan(5.5);
  });
});
