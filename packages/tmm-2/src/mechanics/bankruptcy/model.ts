import {
  array,
  finite,
  integer,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  boolean,
} from "valibot";
import type { GameState } from "../../economy/economy.ts";
import { restart } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import { gildedCount, gildedShare } from "../../economy/territory.ts";

/** Everything pays this much more for each contractor he never paid, for ever. */
export const BONUS = 0.02;
/** Nobody to stiff until you have made this much. */
const FIRST_JOB = 100_000;
/**
 * How many contractors the first tenfold after that is worth. Later ones are worth a little less, so
 * that giving up early is worth something to a player who is stuck, and finishing is worth more.
 */
const PER_TENFOLD = 4;
const FLATTER = 0.8;
/** The most past runs worth remembering. */
const REMEMBERED = 50;
/** He stopped here. */
export const HIS_FILINGS = 6;

const count = pipe(number(), finite(), integer(), minValue(0));
const seconds = pipe(number(), finite(), minValue(0));

const run = object({
  seconds,
  /** States gilded when it ended. */
  states: count,
  /** Whether all of America was. */
  finished: boolean(),
});

export const bankruptcy = defineSlot(
  "bankruptcy",
  { filings: 0, stiffed: 0, runs: [], filing: null },
  object({
    /** How many times he has declared it. */
    filings: optional(count, 0),
    /** Everyone he never paid, in every run together. */
    stiffed: optional(count, 0),
    /** Every run so far, oldest first. */
    runs: optional(array(run), []),
    /** Set from the moment he declares until the new run starts, while the gold comes off. */
    filing: optional(nullable(object({ ...run.entries, stiffs: count })), null),
  }),
);

/** How many contractors a run has left unpaid so far. */
export function stiffs(state: GameState): number {
  const tenfolds = Math.log10(Math.max(FIRST_JOB, state.lifetimeEarned) / FIRST_JOB);
  return Math.floor(PER_TENFOLD * tenfolds ** FLATTER + 1e-9);
}

/** What a run must have made in all before one more goes unpaid. */
export function nextStiffAt(state: GameState): number {
  return FIRST_JOB * 10 ** (((stiffs(state) + 1) / PER_TENFOLD) ** (1 / FLATTER));
}

/** What everything is multiplied by after stiffing this many. */
export const bonusFor = (stiffed: number): number => 1 + BONUS * stiffed;

export const canDeclare = (state: GameState): boolean =>
  reached(state.era, "casinos") && bankruptcy.of(state).filing === null;

/** Files for Chapter 11. The run is over from here, but `restart` is what clears it away. */
export function declare(state: GameState): GameState | null {
  if (!canDeclare(state)) {
    return null;
  }
  const filing = {
    seconds: state.seconds,
    states: gildedCount(state.gilded),
    finished: gildedShare(state.gilded) >= 1,
    stiffs: stiffs(state),
  };
  return emit(bankruptcy.put(state, { filing }), {
    type: "mechanic",
    from: "bankruptcy",
    what: "declared",
    amount: bankruptcy.of(state).filings + 1,
  });
}

/** The fastest anyone has gilded all of America here, in seconds. */
export function bestTime(state: GameState): number | null {
  const times = bankruptcy.of(state).runs.filter(({ finished }) => finished);
  return times.length > 0 ? Math.min(...times.map(({ seconds: time }) => time)) : null;
}

export default defineMechanic(bankruptcy, {
  unlock: "trust-fund-kid",
  modifiers: (state) => [{ target: "all", multiplier: bonusFor(bankruptcy.of(state).stiffed) }],
  keep({ filings, stiffed, runs, filing }) {
    if (!filing) {
      return { filings, stiffed, runs, filing };
    }
    const { stiffs: unpaid, ...ended } = filing;
    return {
      filings: filings + 1,
      stiffed: stiffed + unpaid,
      runs: [...runs, ended].slice(-REMEMBERED),
      filing: null,
    };
  },
  /** Closing the game while the gold comes off does not get him out of it. */
  wake: (state) => (bankruptcy.of(state).filing ? restart(state) : state),
});
