import { canAfford, rates } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { FADES, LEARNED, UPGRADE } from "./balance.ts";
import { groupsOf, thingOf, thingsOf } from "./things.ts";
import type { Group, Thing } from "./things.ts";
import {
  buy,
  fameOf,
  forSale,
  hiddenOf,
  moreOf,
  priceOf,
  putIn,
  stakeIn,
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

/** Everything that is new, cheapest first. */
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

/** Putting more into what he has in this era. */
function stakes(state: GameState): ReadonlyArray<Offer> {
  const times = multiplier(state);
  return thingsOf(state.era)
    .filter((thing) => takesMore(state, thing))
    .map((thing): Offer => {
      const price = moreOf(state, thing);
      const gain = (yieldOf(state, thing) * times) / stakeIn(state, thing);
      return { id: thing.id, thing, how: "more", price, gain, back: price / gain };
    });
}

/** The golden upgrades that he has put enough money in for. */
function upgrades(state: GameState): ReadonlyArray<Offer> {
  const times = multiplier(state);
  return thingsOf(state.era)
    .filter((thing) => takesUpgrade(state, thing))
    .map((thing): Offer => {
      const price = upgradePrice(state, thing);
      const gain = yieldOf(state, thing) * times * (UPGRADE.times - 1);
      return { id: `${thing.id}/upgrade`, thing, how: "upgrade", price, gain, back: price / gain };
    });
}

const dearest = <T extends { thing: Thing }>(all: ReadonlyArray<T>): ReadonlyArray<T> =>
  all.toSorted((a, b) => b.thing.price - a.thing.price);

/** Everything of his that he can put more into, by what it cost at first, so buying changes no places. A golden upgrade has the row of its thing until he buys it. */
export const moreOffers = once((state): ReadonlyArray<Offer> => {
  const golden = new Map(upgrades(state).map((offer) => [offer.thing, offer]));
  return dearest(stakes(state).map((offer) => golden.get(offer.thing) ?? offer));
});

/** No more than this much is for sale at once of what stays, and as much again of what happens once, on all the tabs together. No tab ever has more that is new, so that all of it is in sight at the top. */
const NEW_AT_ONCE = 3;

/** What is on each tab. */
const lists = once((state): ReadonlyMap<Group, ReadonlyArray<Offer | Mystery>> => {
  const last = hiddenOf(state);
  const stays: ReadonlyArray<Offer | Mystery> = [
    ...newOffers(state, "build"),
    ...(last ? [{ how: "mystery" as const, thing: last }] : []),
  ];
  const passes = newOffers(state, "once");
  const soon = [...stays.slice(0, NEW_AT_ONCE), ...passes.slice(0, NEW_AT_ONCE)];
  return new Map(
    groupsOf(state.era).map((group) => {
      const isOn = ({ thing }: Offer | Mystery): boolean => thing.group === group;
      const news = dearest(soon.filter(isOn)).slice(-NEW_AT_ONCE);
      const next = dearest([...stays, ...passes].filter(isOn)).slice(-1);
      return [group, [...(news.length > 0 ? news : next), ...moreOffers(state).filter(isOn)]];
    }),
  );
});

/** The rows of a tab, from the top: what is new, or else the next thing that is coming to it, and under that what he has, both with the dearest first. Something cheap that he has skipped is never hidden among what he has. */
export const rowsOf = (state: GameState, group: Group): ReadonlyArray<Offer | Mystery> =>
  lists(state).get(group) ?? [];

/** Which row to show him, out of those in sight: whatever of his own earns its price back soonest. Null once he knows, or if he can pay for none. */
export function lesson(state: GameState, inSight: ReadonlyArray<Offer | Mystery>): number | null {
  const { more, best } = works.of(state);
  const times = Object.values(more).reduce((sum, each) => sum + each, 0);
  const [soonest] = inSight
    .filter((row): row is Offer => row.how === "more" || row.how === "upgrade")
    .filter(({ price }) => canAfford(state, price))
    .toSorted((a, b) => a.back - b.back);
  return soonest && best === null && times < LEARNED ? inSight.indexOf(soonest) : null;
}

const WAYS = { new: buy, more: putIn, upgrade };
export const take = (state: GameState, { how, thing }: Offer): GameState | null =>
  WAYS[how](state, thing);
