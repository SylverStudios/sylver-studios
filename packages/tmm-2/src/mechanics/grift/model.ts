import {
  finite,
  integer,
  minValue,
  number,
  object,
  optional,
  pipe,
  record,
  string,
  transform,
} from "valibot";
import { canAfford, rates, spend } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { eraIndex, reached } from "../../economy/eras.ts";
import type { EraId } from "../../economy/eras.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import products from "./products.json";

export interface Fact {
  text: string;
  date: string;
  sources: ReadonlyArray<string>;
}

/** Something he really sold. `products.json` holds them in the order they arrive. */
export interface Product {
  id: string;
  /** Short enough for a shop button. */
  name: string;
  era: string;
  /** What it really cost, where it had a price. */
  price: string | null;
  /** Ours. Everything else is the record. */
  caption: string;
  launched: Fact;
  /** More about it, for when it is launched again. */
  during: ReadonlyArray<Fact>;
  ended: ReadonlyArray<Fact>;
  /** What he said about it, word for word. */
  pitch?: { text: string; date: string; source: string };
}

interface Terms {
  opens: EraId;
  /** What the first launch costs. */
  price: number;
  /** Seconds until the hype has died. */
  lasts: number;
  /** Heat left behind when it collapses. */
  heat: number;
}

/** What each launch costs and leaves behind. What it pays follows from the price. */
const TERMS = {
  "board-game": { opens: "apprentice", price: 2.3e6, lasts: 22, heat: 3 },
  ties: { opens: "apprentice", price: 4.5e6, lasts: 34, heat: 3 },
  "trump-ice": { opens: "apprentice", price: 9.2e6, lasts: 26, heat: 3 },
  "trump-magazine": { opens: "apprentice", price: 1.8e7, lasts: 24, heat: 4 },
  "trump-vodka": { opens: "apprentice", price: 3.5e7, lasts: 28, heat: 4 },
  "trump-university": { opens: "apprentice", price: 6.7e7, lasts: 36, heat: 10 },
  gotrump: { opens: "apprentice", price: 1.3e8, lasts: 18, heat: 3 },
  "trump-mortgage": { opens: "apprentice", price: 2.6e8, lasts: 20, heat: 5 },
  "trump-steaks": { opens: "apprentice", price: 5.1e8, lasts: 14, heat: 3 },
  baja: { opens: "apprentice", price: 1e9, lasts: 30, heat: 8 },
  "trump-network": { opens: "apprentice", price: 1.9e9, lasts: 24, heat: 6 },
  "success-cologne": { opens: "apprentice", price: 3.8e9, lasts: 26, heat: 3 },
  inauguration: { opens: "first-term", price: 6.2e9, lasts: 20, heat: 7 },
  "american-idea": { opens: "first-term", price: 4.4e10, lasts: 22, heat: 4 },
  foundation: { opens: "first-term", price: 3.1e11, lasts: 32, heat: 8 },
  straws: { opens: "first-term", price: 2.2e12, lasts: 18, heat: 4 },
  "defense-fund": { opens: "first-term", price: 1.5e13, lasts: 26, heat: 10 },
  "trump-cards": { opens: "exile", price: 3.8e13, lasts: 20, heat: 5 },
  sneakers: { opens: "exile", price: 2.5e14, lasts: 14, heat: 5 },
  bible: { opens: "exile", price: 1.7e15, lasts: 30, heat: 6 },
  "truth-social": { opens: "exile", price: 1.2e16, lasts: 34, heat: 7 },
  watches: { opens: "exile", price: 7.7e16, lasts: 24, heat: 5 },
  "fragrance-fight": { opens: "second-term", price: 2.3e17, lasts: 28, heat: 5 },
  "meme-coin": { opens: "second-term", price: 2.5e18, lasts: 16, heat: 12 },
  "trump-phone": { opens: "second-term", price: 2.8e19, lasts: 36, heat: 7 },
  wlfi: { opens: "second-term", price: 3.1e20, lasts: 32, heat: 12 },
} satisfies Readonly<Record<string, Terms>>;

const terms = new Map<string, Terms>(Object.entries(TERMS));

export function termsOf(id: string): Terms {
  const found = terms.get(id);
  if (!found) {
    throw new Error(`He never sold ${id}`);
  }
  return found;
}

export const PRODUCTS: ReadonlyArray<Product> = products;

/** How many he can have on sale at once. */
export const STALLS = 3;
/**
 * What a launch brings in before anything multiplies it, as a share of its first price. A second
 * launch only pays when the base, a frenzy or the Cabinet helps, which is what Heat is for.
 */
const TAKE = 1.3;
const takings = (id: string): number => termsOf(id).price * TAKE;
/** Every launch makes the next one this much dearer. The suckers remember. */
export const DEARER = 4;
/** Eras before nobody will buy it again. */
const SHELF_LIFE = 2;
/** You hear of a product once you have earned this many times its price. */
const HEARSAY = 24;
/** How finely the falling income is cut up when time passes in long steps. */
const STEP = 0.5;

const count = pipe(number(), finite(), integer(), minValue(0));
const seconds = pipe(number(), finite(), minValue(0));

/** Drops anything he never sold. */
const sold = pipe(
  record(string(), seconds),
  transform((saved) => Object.fromEntries(Object.entries(saved).filter(([id]) => terms.has(id)))),
);

export const grift = defineSlot(
  "grift",
  { launches: {}, running: {}, collapses: 0 },
  object({
    /** How often each has been launched this run. */
    launches: optional(record(string(), count), {}),
    /** Seconds since launch of each that is still selling. */
    running: optional(sold, {}),
    /** How many have failed, ever. */
    collapses: optional(count, 0),
  }),
);

export function product(id: string): Product {
  const found = PRODUCTS.find((each) => each.id === id);
  if (!found) {
    throw new Error(`He never sold ${id}`);
  }
  return found;
}

export const launches = (state: GameState, id: string): number => grift.of(state).launches[id] ?? 0;

export const isRunning = (state: GameState, id: string): boolean => id in grift.of(state).running;

export const price = (state: GameState, id: string): number =>
  termsOf(id).price * DEARER ** launches(state, id);

/** Whether it is on the shelf: from when you hear of it until two eras later. */
export function known(state: GameState, id: string): boolean {
  const { opens, price: first } = termsOf(id);
  return (
    reached(state.era, opens) &&
    eraIndex(state.era) - eraIndex(opens) < SHELF_LIFE &&
    (launches(state, id) > 0 || state.lifetimeEarned >= first * HEARSAY)
  );
}

/** How much of the hype is left, from 1 at the launch to 0. */
export function hype(state: GameState, id: string): number {
  const age = grift.of(state).running[id];
  return age === undefined ? 0 : Math.max(0, 1 - age / termsOf(id).lasts);
}

/** What one brings in a second at this much hype, before multipliers. It falls fast, then slowly. */
const flow = (id: string, left: number): number =>
  ((takings(id) * 3) / termsOf(id).lasts) * left ** 2;

/** What one is bringing in a second right now, with everything that multiplies it. */
export const takes = (state: GameState, id: string): number =>
  flow(id, hype(state, id)) * boost(state);

export const timeLeft = (state: GameState, id: string): number =>
  termsOf(id).lasts * hype(state, id);

const PROBE = PRODUCTS[0]!.id;

/** What everything that multiplies grifts comes to right now: the Cabinet, a frenzy, and Heat. */
export function boost(state: GameState): number {
  const probe = grift.put(state, { running: { [PROBE]: 0 } });
  return (rates(probe).mechanics.grift ?? 0) / flow(PROBE, 1);
}

/** What launching it now would bring in, if nothing changed before it collapsed. */
export const haul = (id: string, boosted: number): number => takings(id) * boosted;

export const isFull = (state: GameState): boolean =>
  Object.keys(grift.of(state).running).length >= STALLS;

export function launch(state: GameState, id: string): GameState | null {
  if (!known(state, id) || isRunning(state, id) || isFull(state)) {
    return null;
  }
  const paid = spend(state, price(state, id));
  if (!paid) {
    return null;
  }
  const { launches: before, running } = grift.of(paid);
  return emit(
    grift.put(paid, {
      launches: { ...before, [id]: (before[id] ?? 0) + 1 },
      running: { ...running, [id]: 0 },
    }),
    { type: "mechanic", from: "grift", what: "launched" },
  );
}

/** The end that was always coming. Tells the others how much trouble it leaves. */
function collapse(state: GameState, id: string): GameState {
  const { running, collapses } = grift.of(state);
  const { [id]: _, ...rest } = running;
  return emit(grift.put(state, { running: rest, collapses: collapses + 1 }), {
    type: "mechanic",
    from: "grift",
    what: "collapsed",
    amount: termsOf(id).heat,
  });
}

/** A sensible player only launches what will bring back this much more than it costs. */
const WORTH_IT = 1.25;

export default defineMechanic(grift, {
  unlock: "apprentice",
  income: (state) =>
    Object.keys(grift.of(state).running).reduce((sum, id) => sum + flow(id, hype(state, id)), 0),
  nextChange: (state) =>
    Object.keys(grift.of(state).running).some((id) => hype(state, id) > 0) ? STEP : Infinity,
  /** Sales fall whether or not anybody is watching, but a collapse waits for an audience. */
  advance(state, elapsed, watching) {
    const { running } = grift.of(state);
    const ids = Object.keys(running);
    if (ids.length === 0) {
      return state;
    }
    const aged = grift.put(state, {
      running: Object.fromEntries(
        ids.map((id) => [id, Math.min(termsOf(id).lasts, running[id]! + elapsed)]),
      ),
    });
    return watching ? ids.filter((id) => hype(aged, id) === 0).reduce(collapse, aged) : aged;
  },
  keep: ({ collapses }) => ({ launches: {}, running: {}, collapses }),
  autoplay(state) {
    const boosted = boost(state);
    return PRODUCTS.toReversed().reduce((current, { id }) => {
      const cost = price(current, id);
      const good = haul(id, boosted) > cost * WORTH_IT && canAfford(current, cost);
      return good ? (launch(current, id) ?? current) : current;
    }, state);
  },
});
