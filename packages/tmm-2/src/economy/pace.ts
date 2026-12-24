import { createGame } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { ERAS } from "./eras.ts";
import { play } from "./player.ts";
import type { Habits } from "./player.ts";
import { gildedShare } from "./territory.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { goldenAge } from "../mechanics/golden-age/model.ts";
import { grift } from "../mechanics/grift/model.ts";

export interface Run {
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
export function run(habits: Habits): Run {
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
    /** Visitors and cases come by themselves, so they are left out. Every wait here ends in a choice. */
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

export const mean = (values: ReadonlyArray<number>): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const averages = new Map<Habits, ReadonlyArray<Run>>();

/** Every seed, played once however many tests ask. */
export function runs(habits: Habits): ReadonlyArray<Run> {
  const all =
    averages.get(habits) ??
    SEEDS.map((seed) => run({ ...habits, start: visitors.put(createGame(), { seed }) }));
  averages.set(habits, all);
  return all;
}

/**
 * One hand on one mouse: it cannot click while it shops. A whole run of the real game played with
 * these habits took 45.0 minutes, and the same seed simulated took 43.8.
 */
export const HAND: Habits = {
  clicksPerSecond: 4,
  firesAfter: 2.5,
  reads: { every: 5, seconds: 1.2 },
  shopsEvery: 6,
};
export const FAST: Habits = { clicksPerSecond: 8, firesAfter: 1 };
export const SLOW: Habits = { clicksPerSecond: 3, firesAfter: 20, shopsEvery: 20 };
export const CARELESS: Habits = { clicksPerSecond: 2, firesAfter: Infinity, shopsEvery: 20 };
