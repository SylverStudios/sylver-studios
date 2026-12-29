import { canAfford, rates } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { FADES, LEARNED, MORE, UPGRADE } from "./balance.ts";
import { thingOf, thingsOf } from "./things.ts";
import type { Thing } from "./things.ts";
import {
  buy,
  fameOf,
  forSale,
  hiddenOf,
  moreOf,
  priceOf,
  putIn,
  unitsIn,
  takesMore,
  takesUpgrade,
  upgrade,
  upgradePrice,
  works,
  yieldOf,
} from "./model.ts";

/** One thing that he could spend money on: something new, more of what he has, or its upgrade. */
export interface Offer {
  id: string;
  thing: Thing;
  how: "new" | "more" | "upgrade";
  price: number;
  /** What it adds to what he makes in a second, his fame and his cronies included. */
  gain: number;
  /** In how many seconds it has earned its price back. Infinity if it never does. */
  back: number;
}

/** Works something out once for each state. The shop asks for the same things many times in a frame. */
function once<T>(work: (state: GameState) => T): (state: GameState) => T {
  const known = new WeakMap<GameState, T>();
  return (state) => {
    const had = known.get(state);
    if (had !== undefined) {
      return had;
    }
    const found = work(state);
    known.set(state, found);
    return found;
  };
}

/** What everything he owns brings in a second, all told. */
const takings = once((state) => rates(state).mechanics[works.id] ?? 0);

/** Whatever multiplies the income of everything he owns, his fame included. */
export const multiplier = once((state) => {
  const plain = works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  return plain > 0 ? takings(state) / plain : 1 + fameOf(state) / 100;
});

/** How long something that happens once takes to bring in its price. */
function backFrom({ kind, seconds, lump }: Thing, price: number, sells: number, fame: number) {
  if (kind === "stunt") {
    return fame * seconds >= price ? price / fame : Math.max(seconds, (price - lump) / fame);
  }
  let [earned, at] = [0, 0];
  for (let left = kind === "product" ? FADES : 0; left > 0; left--) {
    const rate = fame + (sells * left) / FADES;
    if (earned + (rate * seconds) / FADES >= price) {
      return at + (price - earned) / rate;
    }
    earned += (rate * seconds) / FADES;
    at += seconds / FADES;
  }
  return at + (price - earned) / fame;
}

function newOffer(state: GameState, thing: Thing): Offer {
  const { id, kind, income, fame } = thing;
  const price = priceOf(state, thing);
  const pays = income * multiplier(state);
  if (kind === "building") {
    return { id, thing, how: "new", price, gain: pays, back: price / pays };
  }
  const famous = (takings(state) * fame) / (100 + fameOf(state));
  const back = kind === "finale" ? Infinity : backFrom(thing, price, pays, famous);
  return { id, thing, how: "new", price, gain: famous + pays, back };
}

/** Everything new in a list, cheapest first. */
export const newOffers = (state: GameState, list: "build" | "once"): ReadonlyArray<Offer> =>
  fresh[list](state);

const fresh = {
  build: once((state) => forSale(state, "build").map((thing) => newOffer(state, thing))),
  once: once((state) => forSale(state, "once").map((thing) => newOffer(state, thing))),
};

/** What ends the era, while he cannot know what it is. It is a row like any other, and not for sale. */
export interface Mystery {
  how: "mystery";
  thing: Thing;
}

/** The rows of BUILD, from the top: everything new, and what ends the era under it while it is hidden. */
export const buildRows = once((state): ReadonlyArray<Offer | Mystery> => {
  const thing = hiddenOf(state);
  return [...newOffers(state, "build"), ...(thing ? [{ how: "mystery" as const, thing }] : [])];
});

/** Putting more into what he has in this era: whatever adds most comes first, so buying changes no places. */
function stakes(state: GameState): ReadonlyArray<Offer> {
  const times = multiplier(state);
  return thingsOf(state.era)
    .filter((thing) => takesMore(state, thing))
    .map((thing): Offer => {
      const price = moreOf(state, thing);
      const gain = (yieldOf(state, thing) * times) * MORE.adds / unitsIn(state, thing);
      return { id: thing.id, thing, how: "more", price, gain, back: price / gain };
    })
    .toSorted((a, b) => b.gain - a.gain);
}

/** The upgrades that he has put enough money in for, whichever earns its price back soonest first. */
function upgrades(state: GameState): ReadonlyArray<Offer> {
  const times = multiplier(state);
  return thingsOf(state.era)
    .filter((thing) => takesUpgrade(state, thing))
    .map((thing): Offer => {
      const price = upgradePrice(state, thing);
      const gain = yieldOf(state, thing) * times * (UPGRADE.times - 1);
      return { id: `${thing.id}/upgrade`, thing, how: "upgrade", price, gain, back: price / gain };
    })
    .toSorted((a, b) => a.back - b.back);
}

/** What the list of his own things shows: one upgrade, if there is any, and then what adds most. */
export const moreOffers = once((state): ReadonlyArray<Offer> => [
  ...upgrades(state).slice(0, 1),
  ...stakes(state),
]);

/** Which row of his own things to show him, out of those in sight: the one that earns its price back soonest. Null once he knows, or if he can pay for none. */
export function lesson(state: GameState, inSight: ReadonlyArray<Offer>): number | null {
  const { more, best } = works.of(state);
  const times = Object.values(more).reduce((sum, each) => sum + each, 0);
  const [soonest] = inSight
    .filter(({ price }) => canAfford(state, price))
    .toSorted((a, b) => a.back - b.back);
  return soonest && best === null && times < LEARNED ? inSight.indexOf(soonest) : null;
}

const WAYS = { new: buy, more: putIn, upgrade };
export const take = (state: GameState, { how, thing }: Offer): GameState | null =>
  WAYS[how](state, thing);
