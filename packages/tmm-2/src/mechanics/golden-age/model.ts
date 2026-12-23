import {
  array,
  boolean,
  finite,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  string,
  transform,
} from "valibot";
import { rates, spend } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { DENOMINATIONS } from "../../economy/balance.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import { gild, gildedShare } from "../../economy/territory.ts";
import deals from "./deals.json";

/** Something that really had his name or face put on it, or really was going to. */
export interface Deal {
  id: string;
  /** The state it turns gold, or null for one that stands somewhere already gold, or in Washington, D.C. */
  state: string | null;
  /** Short enough for a shop button. */
  name: string;
  /** Ours. */
  joke: string;
  /** What really happened, in our words. */
  fact: string;
  date: string;
  /** Stamped on it if the name came off again, or never went on. */
  fate: string | null;
  sources: ReadonlyArray<string>;
}

/** In the order he gets to them. */
export const DEALS: ReadonlyArray<Deal> = deals;

/** What the first one costs, and how much dearer each is than the last. */
const FIRST_PRICE = 3e19;
const DEARER = 2.2;
/**
 * A deal pays for itself in this many seconds, before anything multiplies it. The fees so far can
 * then always save up for the next one, even when nobody in the Cabinet is any help.
 */
const PAYBACK = 4000;
/** How long the letters take to go up. Nothing else gets his name meanwhile. */
export const CREW_SECONDS = 12;
/** Each kind of money with his own face on it makes everything pay this much more. */
export const OWN_FACE = 1.1;
/** How many are on the shelf at once. */
const SHELF = 2;

export const goldenAge = defineSlot(
  "golden-age",
  { named: [], crew: 0, won: null, seen: false },
  object({
    /** The ids of everything that has his name on it. */
    named: optional(
      pipe(
        array(string()),
        transform((ids) => DEALS.flatMap(({ id }) => (ids.includes(id) ? [id] : []))),
      ),
      [],
    ),
    /** Seconds until the last letters are up. */
    crew: optional(pipe(number(), finite(), minValue(0)), 0),
    /** How many seconds in the last state turned gold. */
    won: optional(nullable(pipe(number(), finite(), minValue(0))), null),
    /** Whether the ending has played to the end. */
    seen: optional(boolean(), false),
  }),
);

export function deal(id: string): Deal {
  const found = DEALS.find((each) => each.id === id);
  if (!found) {
    throw new Error(`His name is not on ${id}`);
  }
  return found;
}

export const isNamed = (state: GameState, id: string): boolean =>
  goldenAge.of(state).named.includes(id);

export const price = (id: string): number => FIRST_PRICE * DEARER ** DEALS.indexOf(deal(id));

/** What he could put his name on next, cheapest first. */
export const offers = (state: GameState): ReadonlyArray<Deal> =>
  DEALS.filter(({ id }) => !isNamed(state, id)).slice(0, SHELF);

/** How many kinds of money have his own face on them. */
const ownFaces = ({ mintTier }: GameState): number =>
  DENOMINATIONS.slice(0, mintTier + 1).filter(({ opens }) => opens).length;

/** What a deal brings in a second for the use of his name, before anything multiplies it. */
const fee = (id: string): number => price(id) / PAYBACK;

const fees = (state: GameState): number =>
  goldenAge.of(state).named.reduce((sum, id) => sum + fee(id), 0);

/** What everything that multiplies the fees comes to right now. */
export function takings(state: GameState, id?: string): number {
  const probe = goldenAge.put(state, { named: [DEALS[0]!.id] });
  const boost = (rates(probe).mechanics["golden-age"] ?? 0) / fee(DEALS[0]!.id);
  return boost * (id === undefined ? fees(state) : fee(id));
}

/** Notes the moment the fiftieth state turns. */
function win(state: GameState): GameState {
  return goldenAge.of(state).won === null && gildedShare(state.gilded) >= 1
    ? emit(goldenAge.put(state, { won: state.seconds }), {
        type: "mechanic",
        from: "golden-age",
        what: "won",
        amount: state.seconds,
      })
    : state;
}

/** Puts his name on something. Null when it is not on offer or the check bounces. */
export function name(state: GameState, id: string): GameState | null {
  const { won, named, crew } = goldenAge.of(state);
  if (won !== null || crew > 0 || !offers(state).some((offer) => offer.id === id)) {
    return null;
  }
  const paid = spend(state, price(id));
  if (!paid) {
    return null;
  }
  const { state: place } = deal(id);
  const signed = goldenAge.put(place ? gild(paid, place) : paid, {
    named: [...named, id],
    crew: CREW_SECONDS,
  });
  return emit(signed, {
    type: "mechanic",
    from: "golden-age",
    what: "named",
    amount: named.length + 1,
  });
}

/** The ending has been watched, and all that is left is the bill. */
export const watched = (state: GameState): GameState =>
  goldenAge.of(state).seen
    ? state
    : emit(goldenAge.put(state, { seen: true }), {
        type: "mechanic",
        from: "golden-age",
        what: "watched",
        amount: goldenAge.of(state).won ?? state.seconds,
      });

export default defineMechanic(goldenAge, {
  unlock: "golden-age",
  modifiers: (state) => [{ target: "all", multiplier: OWN_FACE ** ownFaces(state) }],
  income: fees,
  /** Letters go up whether or not anybody is watching. */
  advance(state, seconds) {
    const { crew } = goldenAge.of(state);
    return crew > 0 ? goldenAge.put(state, { crew: Math.max(0, crew - seconds) }) : state;
  },
  react: (state, { type }) => (type === "click" ? state : win(state)),
  wake: win,
  purchases: (state) =>
    goldenAge.of(state).won === null && goldenAge.of(state).crew === 0
      ? offers(state).map(({ id }) => ({ id, price: price(id), buy: (from) => name(from, id) }))
      : [],
  /** He wants all of it, so he puts his name on whatever he can pay for. */
  autoplay: (state) =>
    offers(state).reduce((current, { id }) => name(current, id) ?? current, state),
});
