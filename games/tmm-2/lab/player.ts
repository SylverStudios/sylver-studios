import { canGo, PEOPLE, person, placesIn, START } from "../src/economy/cronies.ts";
import {
  advance,
  canAfford,
  candidates,
  click,
  createGame,
  cronyOf,
  fire,
  has,
  hire,
  isFull,
  nextDenomination,
  personPrice,
  raise,
  raisePrice,
  rates,
  secondsLeft,
  severance,
  standing,
  strengthOf,
  upgradeMint,
  workingCronies,
} from "../src/economy/economy.ts";
import type { GameState } from "../src/economy/economy.ts";
import { press } from "../src/mechanics/visitors/model.ts";
import { post } from "../src/mechanics/posting/model.ts";
import { RULES } from "../src/mechanics/visitors/rules.ts";
import { visitors } from "../src/mechanics/visitors/slot.ts";
import { dilemmaOf } from "../src/mechanics/works/dilemmas.ts";
import { MORE, UPGRADE } from "../src/mechanics/works/balance.ts";
import { upgradeFor } from "../src/mechanics/works/upgrades.ts";
import type { Answer, Effects, Outcome } from "../src/mechanics/works/dilemmas.ts";
import {
  answer,
  dollarsFor,
  fameOf,
  forSale,
  isHeld,
  moreOf,
  onTheTable,
  priceOf,
  putAway,
  runOf,
  sellsAgain,
  stakeIn,
  upgradePrice,
  works,
  yieldOf,
} from "../src/mechanics/works/model.ts";
import { moreOffers, multiplier, newOffers, take } from "../src/mechanics/works/offers.ts";
import type { Offer } from "../src/mechanics/works/offers.ts";
import { isThing, thingOf, thingsOf } from "../src/mechanics/works/things.ts";
import { fightCost, nextFight, pickFight, take as accept } from "../src/mechanics/second-term/model.ts";
import { isOffered } from "../src/mechanics/second-term/slot.ts";
import type { Thing } from "../src/mechanics/works/things.ts";

/** How somebody makes up his mind: the higher an answer scores, the sooner he gives it. */
export type Mind = (state: GameState, answer: Answer) => number;

/** How long a change to what a thing pays goes on counting. */
const AHEAD = 120;
/** He sees this many of what is new, of what he can put more into, and of what happens once. */
const SHOWN = { build: 2, more: 3, once: 2 };

/** What a thing of his adds to his income in a second, all in all, over the next while. */
function gainOf(state: GameState, thing: Thing): number {
  const { kind, lump, seconds, income, fame } = thing;
  const famous = ((rates(state).mechanics[works.id] ?? 0) * fame) / (100 + fameOf(state));
  const pays = (kind === "product" ? income : yieldOf(state, thing)) * multiplier(state);
  return famous + lump / AHEAD + (kind === "product" ? (pays * seconds) / 2 / AHEAD : pays);
}

/** What his merchandise would bring if it sold all over again. */
function sales(state: GameState, { infamy = 0 }: Effects): number {
  const all = rates(state).mechanics[works.id] ?? 0;
  const { done } = works.of(state);
  const plain = done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  return infamy > 0 && plain > 0
    ? done
        .map(thingOf)
        .filter(sellsAgain)
        .reduce(
          (sum, each) =>
            sum + ((each.income * all) / plain) * (each.seconds / 2) * (1 - runOf(state, each)),
          0,
        )
    : 0;
}

/** What an outcome is worth to him, in dollars. */
function worthOf(state: GameState, { effects }: Outcome): number {
  const { open } = works.of(state);
  const gains = open && isThing(open.thing) ? gainOf(state, thingOf(open.thing)) : 0;
  return (
    dollarsFor(state, effects) + sales(state, effects) + ((effects.pays ?? 1) - 1) * gains * AHEAD
  );
}

/** What an answer is worth on average, given its odds. */
export const chances: Mind = (state, { outcomes }) =>
  outcomes.reduce((sum, each) => sum + (each.odds / 100) * worthOf(state, each), 0);

/** Answers everything the way he really did. */
export const AS_HE_DID: Mind = (_, { really }) => (really ? 1 : 0);
/** Always takes the best odds. */
export const SHREWD: Mind = chances;
/** Always takes the worst. */
export const HOPELESS: Mind = (state, each) => -chances(state, each);
/** Never gambles, if there is another way. */
export const CAUTIOUS: Mind = (_, { outcomes }) => -outcomes.length;

/** Whatever earns its price back soonest, the first thing in the shop that he can pay for, or whatever is new and cheapest. */
export type Buys = "best" | "order" | "new" | "any" | "loose" | "think";

export interface Habits {
  clicksPerSecond: number;
  /** Seconds from when somebody has turned until he has fired them. */
  firesAfter: number;
  shopsEvery: number;
  reads: { every: number; seconds: number };
  /** Whether he fires anybody. If not, they all flip on him. */
  fires: boolean;
  /** Seconds to read a card before answering it, and then to read what came of it. */
  decides: number;
  buys: Buys;
  /** Whether he posts as soon as he has typed enough. */
  posts: boolean;
  /** How he pays his people: when it pays, never, or whenever he can. */
  /** Seconds he stands still to read and compare before each thing he buys in the shop. */
  ponders?: number;
  raises?: "careful" | "never" | "always";
  /** False if he never takes anybody back. */
  rehires?: boolean;
  /** False if he hires nobody. */
  hires?: boolean;
}
/** One hand on one mouse, reading as it goes. */
export const HAND: Habits = {
  clicksPerSecond: 4,
  firesAfter: 4,
  fires: true,
  shopsEvery: 3,
  reads: { every: 5, seconds: 1.2 },
  decides: 6,
  buys: "best",
  posts: true,
};

export interface Run {
  /** Minutes in each era. Infinity if it never ended. */
  eras: Array<number>;
  state: GameState;
  /** The longest there was nothing he could buy or decide, and nobody to press, in seconds. */
  dull: number;
}

/** He likes to see something new. Once he has the money, he buys it as if it paid for itself in this many seconds. */
const CURIOUS = 60;
/** Putting more in has to earn its price back in this share of the time it would take to save up for the rest. */
let KEEN = 0.8;
export const setKeen = (k: number) => { KEEN = k; };
export const watchers: { bought?: (before: GameState, after: GameState, what: any) => void } = {};
const STEP = 0.5;
const NOON = 12;
const TOO_LONG = 8 * 60 * 60;
/** What the shop shows him, from the top. */
export const onShow = (state: GameState): ReadonlyArray<Offer> => [
  ...newOffers(state, "build").slice(0, SHOWN.build),
  ...moreOffers(state).slice(0, SHOWN.more),
  ...newOffers(state, "once").slice(0, SHOWN.once),
];

/** Whether there is anything at all that he could press besides himself. */
export const isBusy = (state: GameState): boolean =>
  isHeld(state) ||
  visitors.of(state).now !== null ||
  isOffered(state) ||
  (nextFight(state) !== null && has(state, fightCost(state))) ||
  onShow(state).some(({ price }) => canAfford(state, price)) ||
  canAfford(state, nextDenomination(state)?.price ?? Infinity) ||
  PEOPLE.some(({ id }) => standing(state, id) === "turned" || hire(state, id) !== null);

/** How soon more of a thing earns its price back, if its upgrade is what he is after. */
function foresees(state: GameState, { thing, how, gain, back }: Offer): number {
  const { needs = 0 } = upgradeFor(thing.id) ?? {};
  const has = stakeIn(state, thing);
  if (how !== "more" || needs <= has) {
    return back;
  }
  let cost = upgradePrice(state, thing);
  for (let i = 0; i < needs - has; i++) {
    cost += moreOf(state, thing) * MORE.grows ** i;
  }
  return Math.min(back, cost / ((gain / MORE.adds) * ((1 + (needs - 1) * MORE.adds) * UPGRADE.times - (1 + (has - 1) * MORE.adds))));
}

/** Buys what he likes best, and saves up for it if he must. His people and bigger money he buys for what they bring in, whatever else he does. */
export const shopOnce = (state: GameState, habits: Habits): GameState => shop(state, habits);
function shop(state: GameState, habits: Habits): GameState {
  if (habits.buys === "any") {
    return grab(state);
  }
  if (habits.buys === "think") {
    return thinks(state, habits);
  }
  if (habits.buys === "loose") {
    return grab(shop(state, { ...habits, buys: "nothing" as Buys }), true);
  }
  const { buys } = habits;
  const income = (each: GameState): number => incomeOf(each, habits);
  let now = state;
  while (!isHeld(now)) {
    const was = income(now);
    const mint = nextDenomination(now);
    const last = forSale(now, "build")[0]?.kind === "finale";
    const people = (mint ? [{ price: mint.price, buy: upgradeMint }] : []).flatMap(
      ({ price, buy }) => {
        const after = buy({ ...now, cash: Infinity });
        if (!after) {
          return [];
        }
        const gain = income(after) - was;
        const back = gain > 0 ? price / gain : Infinity;
        return [{ price, buy, back: canAfford(now, price) ? Math.min(CURIOUS, back) : back }];
      },
    );
    if (habits.hires !== false) people.push(...likes(now, habits));
    if (habits.raises !== "never") people.push(...raises(now, habits));
    const rest = thingsOf(now.era)
      .filter(({ id }) => !works.of(now).done.includes(id))
      .reduce((sum, thing) => sum + priceOf(now, thing), 0);
    const seen = onShow(now).filter(({ how }) => buys !== "new" || how === "new");
    const first = seen.find(({ price }) => canAfford(now, price));
    const liked = (buys as string) === "nothing" ? [] :
      buys === "best"
        ? seen.filter(({ how, back }) => how === "new" || back < (rest / was) * KEEN)
        : buys === "order"
          ? [first ?? seen[0]].filter((offer) => offer !== undefined)
          : seen.toSorted((a, b) => a.price - b.price).slice(0, 1);
    const things = liked.map((offer) => ({
      price: offer.price,
      buy: (from: GameState) => take(from, offer),
      offer,
      back:
        offer.how === "new" && last
          ? 60
          : buys === "best"
            ? foresees(now, offer)
            : Math.min(CURIOUS, offer.back),
    }));
    const when = ({ back, price }: { back: number; price: number }): number =>
      back + Math.max(0, price - now.cash) / Math.max(was, 0.001);
    const best = [...things, ...people.filter(({ back }) => !last || back < 30)].toSorted(
      (a, b) => when(a) - when(b),
    )[0];
    if (!best || !canAfford(now, best.price)) {
      break;
    }
    const after = best.buy(now);
    if (!after) {
      break;
    }
    watchers.bought?.(now, after, best);
    now = after;
  }
  return now;
}

/** How many rows of each list the one who thinks looks at, and how much of the rest of the era an extra has to pay for itself in. */
export const THINKS = { rows: 4, keen: 0.8 };
/**
 * Reads every figure. Of any two things he takes first whichever gets him both of them sooner, and he
 * leaves out whatever would not earn its price back before the era is over.
 */
function thinks(state: GameState, habits: Habits): GameState {
  let now = state;
  while (!isHeld(now)) {
    const was = Math.max(0.001, incomeOf(now, habits));
    const last = forSale(now, "build")[0]?.kind === "finale";
    const rest = thingsOf(now.era).filter(({ id }) => !works.of(now).done.includes(id)).reduce((sum, thing) => sum + priceOf(now, thing), 0);
    const horizon = (Math.max(0, rest - now.cash) / was) * THINKS.keen;
    const mint = nextDenomination(now);
    const minted = mint && upgradeMint({ ...now, cash: Infinity });
    const { rows } = THINKS;
    const all = [
      ...newOffers(now, "build").slice(0, rows), ...newOffers(now, "once").slice(0, rows),
      ...moreOffers(now),
    ].map((offer) => ({ price: offer.price, back: offer.how === "new" ? (offer.thing.kind === "finale" ? 1e9 : offer.back) : foresees(now, offer), must: offer.how === "new", buy: (s: GameState) => take(s, offer), offer }) as { price: number; back: number; must: boolean; buy: (s: GameState) => GameState | null; offer?: Offer });
    if (mint && minted) {
      const gain = incomeOf(minted, habits) - was;
      all.push({ price: mint.price, back: gain > 0 ? mint.price / gain : Infinity, must: false, buy: upgradeMint });
    }
    if (habits.hires !== false) all.push(...likes(now, habits).map((w) => ({ ...w, must: false })));
    if (habits.raises !== "never") all.push(...raises(now, habits).map((w) => ({ ...w, must: false })));
    const can = all.filter(({ must, back }) => must || back < horizon);
    const both = (a: (typeof all)[number], b: (typeof all)[number]): number => {
      const first = Math.max(0, a.price - now.cash) / was;
      const left = Math.max(0, now.cash - a.price);
      return first + Math.max(0, b.price - left) / (was + a.price / a.back);
    };
    const best = can.reduce<(typeof all)[number] | null>((had, each) => {
      if (!had) return each;
      const [x, y] = [both(each, had), both(had, each)];
      return Math.abs(x - y) < 1e-9 ? (each.back < had.back ? each : had) : x < y ? each : had;
    }, null);
    if (!best || !canAfford(now, best.price)) break;
    const after = best.buy(now);
    if (!after) break;
    watchers.bought?.(now, after, best);
    now = after;
    if (habits.ponders && best.offer) {
      pondered = true;
      break;
    }
  }
  return now;
}
let pondered = false;

/** Everything that has a price on it now and that he could pay for. */
export function payable(now: GameState): Array<{ price: number; buy: (s: GameState) => GameState | null; offer?: Offer; who?: string; what: string }> {
  const mint = nextDenomination(now);
  return [
    ...onShow(now).map((offer) => ({ price: offer.price, buy: (s: GameState) => take(s, offer), offer, what: offer.how })),
    ...(mint ? [{ price: mint.price, buy: upgradeMint, what: "mint" }] : []),
    ...(isFull(now) ? [] : candidates(now).filter(({ id }) => standing(now, id) === "available").map(({ id }) => ({ price: personPrice(now, id), buy: (s: GameState) => hire(s, id), who: id, what: "hire" }))),
    ...now.working.flatMap((id) => { const price = raisePrice(now, id); return price === null ? [] : [{ price, buy: (s: GameState) => raise(s, id), who: id, what: "raise" }]; }),
  ].filter(({ price }) => canAfford(now, price));
}
/** Buys whatever he can pay for, whichever comes to hand, and never saves up. */
let dice = 1;
export const roll = (seed: number) => { dice = seed * 7919 + 1; };
const rnd = () => { dice = (Math.imul(dice, 1_103_515_245) + 12_345) >>> 0; return (dice >>> 8) / 2 ** 24; };
export const random = rnd;
function grab(state: GameState, things = false): GameState {
  let now = state;
  while (!isHeld(now)) {
    const all = payable(now).filter(({ offer }) => !things || offer);
    const pick = all[Math.floor(rnd() * all.length)];
    const after = pick?.buy(now);
    if (!pick || !after) break;
    watchers.bought?.(now, after, pick);
    now = after;
  }
  return now;
}

/** What he makes in a second, with his clicks. */
export function incomeOf(state: GameState, { clicksPerSecond }: Habits): number {
  const { perClick, perSecond } = rates(state);
  return perClick * clicksPerSecond + perSecond;
}

/** Those who never go are worth having for about this long at a time. */
const LONG = 180;
/** What it is worth, as a share of what he makes, that firings pay more. */
const FIRINGS = 0.1;

/** What somebody is worth to him from now on, in dollars, whether he has them already or would have to pay. */
function worthOfCrony(state: GameState, id: string, habits: Habits): number {
  const def = person(id);
  const { job } = def;
  const has = state.working.includes(id);
  const without = { ...state, working: state.working.filter((each) => each !== id) };
  const plain = incomeOf(without, habits);
  const hired = {
    ...without,
    working: [...without.working, id],
    cronies: { ...state.cronies, [id]: { ...cronyOf(state, id), served: 0 } },
  };
  // Whoever makes things cheaper saves him that much of all that he spends, which is all that he makes.
  const adds =
    job.kind === "cuts"
      ? plain * (strengthOf(def) - 1)
      : job.kind === "bursts"
        ? plain * FIRINGS * START.share
        : incomeOf(hired, habits) - plain;
  const stay = has ? Math.min(LONG, secondsLeft(state, id)) : Math.min(LONG, def.shelfLife);
  const share = canGo(def) ? 2 / Math.max(2, placesIn(state.era)) : 0;
  // Firing them now for a new one is worth less than waiting for the right moment.
  const early = has && canGo(def) ? severance(state, id) * 3 : 0;
  return adds * stay * (1 + share) + early - (has ? 0 : personPrice(state, id));
}

type Wish = { price: number; back: number; buy: (state: GameState) => GameState | null };

/** Everybody who is worth it to him, as something to save up for. With no room left, somebody has to go for them. */
export function likes(state: GameState, habits: Habits): ReadonlyArray<Wish> {
  const [least] = isFull(state)
    ? workingCronies(state)
        .filter((def) => habits.fires && canGo(def) && standing(state, def.id) === "loyal")
        .map(({ id }) => ({ id, worth: worthOfCrony(state, id, habits) }))
        .toSorted((a, b) => a.worth - b.worth)
    : [];
  if (isFull(state) && !least) {
    return [];
  }
  const room = (from: GameState): GameState | null => (least ? fire(from, least.id) : from);
  return candidates(state)
    .filter(({ id }) => standing(state, id) === "available" && (habits.rehires !== false || !state.gone.some((each) => each.id === id)))
    .flatMap(({ id, shelfLife }) => {
      const net = worthOfCrony(state, id, habits) - (least?.worth ?? 0);
      const price = personPrice(state, id);
      const back = Math.min(CURIOUS, (price * Math.min(LONG, shelfLife)) / (net + price));
      const buy = (from: GameState): GameState | null => {
        const made = room(from);
        return made && !isFull(made) ? hire(made, id) : null;
      };
      return net > 0 ? [{ price, back, buy, who: id, kind: "hire" } as Wish] : [];
    });
}

/** Raises that pay for themselves while that person is still here. */
export const raises = (state: GameState, habits: Habits): ReadonlyArray<Wish> =>
  state.working.flatMap((id) => {
    const price = raisePrice(state, id);
    const after = raise({ ...state, cash: Infinity }, id);
    const gain = after ? incomeOf(after, habits) - incomeOf(state, habits) : 0;
    return price !== null && gain > 0 && (habits.raises === "always" || price / gain < secondsLeft(state, id))
      ? [{ price, back: habits.raises === "always" ? 0 : price / gain, buy: (from: GameState) => raise(from, id), who: id, kind: "raise" } as Wish]
      : [];
  });

/** Presses whatever is crossing the screen, the way a sensible player would. */
function catches(state: GameState): GameState {
  const { now, hits } = visitors.of(state);
  const rule = now === null ? undefined : RULES.get(now);
  return rule ? (press(state, rule.targets ? hits : (rule.sensible ?? 0)) ?? state) : state;
}

/** Gives the answer he likes best of those he can pay for, or puts the card away once he has seen the outcome. */
export function decide(state: GameState, mind: Mind): GameState {
  const card = onTheTable(state);
  if (!card) {
    return state;
  }
  if (card.said) {
    return putAway(state) ?? state;
  }
  const { answers } = dilemmaOf(card.thing)!;
  const best = answers
    .map((each, i) => ({ i, each, likes: mind(state, each) }))
    .toSorted((a, b) => b.likes - a.likes)[0];
  return (best && answer(state, best.i)) ?? state;
}

export interface Sim { state: GameState; seconds: number; clicks: number; shopped: number; reading: number; card: string; dull: number; bored: number; sweating: Map<string, number>; away?: number }
export const begin = (seed: number): Sim => ({ state: works.put(visitors.put(createGame(), { seed }), { seed }), seconds: 0, clicks: 0, shopped: -Infinity, reading: 0, card: "", dull: 0, bored: 0, sweating: new Map() });
export const copy = (sim: Sim): Sim => ({ ...sim, sweating: new Map(sim.sweating) });
export interface Eyes {
  /** Before anything else in a step. True ends it. */
  step?: (state: GameState, seconds: number) => boolean;
  /** Just before he looks at the shop. May hand back another state. */
  shops?: (sim: Sim) => void;
}
/** The same steps as the game's own player, which can be stopped, copied and carried on. */
export function carryOn(sim: Sim, mind: Mind, habits: Habits, eyes: Eyes = {}): Sim {
  const { clicksPerSecond, firesAfter, fires, shopsEvery, reads, decides } = habits;
  for (; sim.seconds < TOO_LONG && works.of(sim.state).won === null; sim.seconds += STEP) {
    if (eyes.step?.(sim.state, sim.seconds)) return sim;
    sim.state = advance(sim.state, STEP);
    const { open } = works.of(sim.state);
    sim.bored = isBusy(sim.state) ? 0 : sim.bored + STEP;
    sim.dull = Math.max(sim.dull, sim.bored);
    const now = open ? `${open.thing} ${open.said ? 1 : 0}` : "";
    if (now !== sim.card) {
      sim.card = now;
      sim.reading = decides;
    }
    for (const { id } of PEOPLE) {
      const waited = standing(sim.state, id) === "turned" ? (sim.sweating.get(id) ?? 0) + STEP : 0;
      sim.sweating.set(id, waited);
      if (fires && waited > firesAfter) {
        sim.state = fire(sim.state, id) ?? sim.state;
      }
    }
    if (open) {
      sim.reading -= STEP;
      sim.state = sim.reading > 0 ? sim.state : decide(sim.state, mind);
      continue;
    }
    if (sim.seconds < (sim.away ?? 0)) {
      continue;
    }
    if (sim.seconds % (reads.every + reads.seconds) >= reads.every) {
      continue;
    }
    for (sim.clicks += clicksPerSecond * STEP; sim.clicks >= 1; sim.clicks--) {
      sim.state = click(sim.state);
    }
    if (habits.posts) {
      sim.state = post(sim.state, NOON) ?? sim.state;
    }
    sim.state = catches(sim.state);
    sim.state = accept(sim.state) ?? sim.state;
    sim.state = pickFight(sim.state) ?? sim.state;
    if (sim.seconds - sim.shopped >= shopsEvery) {
      sim.shopped = sim.seconds;
      eyes.shops?.(sim);
      sim.state = shop(sim.state, habits);
      if (pondered) {
        pondered = false;
        sim.away = sim.seconds + (habits.ponders ?? 0);
        sim.shopped = -Infinity;
      }
    }
  }
  return sim;
}
export function erasOf({ state }: Sim): Array<number> {
  const { eraStarts, seconds } = state;
  const eras = eraStarts.map((start, i) => ((eraStarts[i + 1] ?? seconds) - start) / 60);
  return works.of(state).won === null ? [...eras.slice(0, -1), Infinity] : eras;
}
