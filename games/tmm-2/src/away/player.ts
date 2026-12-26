import { canGo, chanceFor, PAYOFF, PEOPLE, person, stayOf } from "../economy/cronies.ts";
import {
  advance,
  applicants,
  canAfford,
  click,
  createGame,
  fire,
  has,
  hire,
  needsChair,
  nextDenomination,
  personPrice,
  rates,
  secondsLeft,
  standing,
  upgradeMint,
  workingCronies,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { press } from "../mechanics/visitors/model.ts";
import { post } from "../mechanics/posting/model.ts";
import { RULES } from "../mechanics/visitors/rules.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { MORE, UPGRADE } from "./balance.ts";
import { upgradeFor } from "./upgrades.ts";
import type { Answer, Effects, Outcome } from "./dilemmas.ts";
import {
  answer,
  costOf,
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
} from "./model.ts";
import { moreOffers, multiplier, newOffers, take } from "./offers.ts";
import type { Offer } from "./offers.ts";
import { isThing, thingOf, thingsOf } from "./facts.ts";
import { fightCost, nextFight, pickFight, take as accept } from "./second-term/model.ts";
import { isOffered } from "./second-term/slot.ts";
import type { Thing } from "./facts.ts";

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
export type Buys = "best" | "order" | "new";

export interface Habits {
  clicksPerSecond: number;
  firesAfter: number;
  shopsEvery: number;
  reads: { every: number; seconds: number };
  /** Whether he makes room for somebody new. If not, nobody is ever fired, and they all walk out. */
  fires: boolean;
  /** Seconds to read a card before answering it, and then to read what came of it. */
  decides: number;
  buys: Buys;
  /** Whether he posts as soon as he has typed enough. */
  posts: boolean;
}
/** One hand on one mouse, reading as it goes. */
export const HAND: Habits = {
  clicksPerSecond: 4,
  firesAfter: 20,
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

/** He does not wait for the very last second of a short chance. */
const RIPE = 0.7;
/** He likes to see somebody new. Once he has the money, he hires them as if they paid for themselves in this many seconds. */
const CURIOUS = 60;
/** Putting more in has to earn its price back in this share of the time it would take to save up for the rest. */
const KEEN = 0.8;
const STEP = 0.5;
const NOON = 12;
const TOO_LONG = 3 * 60 * 60;
/** What the shop shows him, from the top. */
const onShow = (state: GameState): ReadonlyArray<Offer> => [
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
  PEOPLE.some(({ id }) => standing(state, id) === "chance" || hire(state, id) !== null);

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
  return Math.min(back, cost / (gain * (needs * UPGRADE.times - has)));
}

/** Buys what he likes best, and saves up for it if he must. His people and bigger money he buys for what they bring in, whatever else he does. */
function shop(state: GameState, { clicksPerSecond, buys }: Habits): GameState {
  const income = (each: GameState): number => {
    const { perClick, perSecond } = rates(each);
    return perClick * clicksPerSecond + perSecond;
  };
  let now = state;
  while (!isHeld(now)) {
    const was = income(now);
    const mint = nextDenomination(now);
    const last = forSale(now, "build")[0]?.kind === "finale";
    const people = [
      ...(mint ? [{ price: mint.price, buy: upgradeMint }] : []),
      ...PEOPLE.map(({ id }) => ({
        price: personPrice(now, id),
        buy: (from: GameState) => hire(from, id),
      })),
    ].flatMap(({ price, buy }) => {
      const after = buy({ ...now, cash: Infinity });
      if (!after) {
        return [];
      }
      const gain = income(after) - was;
      const back = gain > 0 ? price / gain : Infinity;
      return [{ price, buy, back: canAfford(now, price) ? Math.min(CURIOUS, back) : back }];
    });
    const rest = thingsOf(now.era)
      .filter(({ id }) => !works.of(now).done.includes(id))
      .reduce((sum, thing) => sum + priceOf(now, thing), 0);
    const seen = onShow(now).filter(({ how }) => buys !== "new" || how === "new");
    const first = seen.find(({ price }) => canAfford(now, price));
    const liked =
      buys === "best"
        ? seen.filter(({ how, back }) => how === "new" || back < (rest / was) * KEEN)
        : buys === "order"
          ? [first ?? seen[0]].filter((offer) => offer !== undefined)
          : seen.toSorted((a, b) => a.price - b.price).slice(0, 1);
    const things = liked.map((offer) => ({
      price: offer.price,
      buy: (from: GameState) => take(from, offer),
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
    now = after;
  }
  return now;
}

/** Fires somebody early for whoever is at the door, if that is worth more to him than waiting for the right moment. */
function replaces(state: GameState, { clicksPerSecond }: Habits): GameState {
  const { offered } = applicants(state);
  if (!offered || !needsChair(state, offered.id)) {
    return state;
  }
  const income = (each: GameState): number => {
    const { perClick, perSecond } = rates(each);
    return perClick * clicksPerSecond + perSecond;
  };
  const was = income(state);
  const best = workingCronies(state)
    .filter((def) => canGo(def, state.era) && standing(state, def.id) === "working")
    .flatMap((def) => {
      const after = hire(state, offered.id, def.id);
      const left = secondsLeft(state, def.id);
      // What he would have been paid at the right moment is gone.
      const lost = rates(state).perSecond * stayOf(def, state.era) * PAYOFF.closes * RIPE;
      return after
        ? [{ after, gain: (income(after) - was) * left + after.cash - state.cash - lost }]
        : [];
    })
    .toSorted((a, b) => b.gain - a.gain)[0];
  return best && best.gain > 0 ? best.after : state;
}

/** Presses whatever is crossing the screen, the way a sensible player would. */
function catches(state: GameState): GameState {
  const { now, hits } = visitors.of(state);
  const rule = now === null ? undefined : RULES.get(now);
  return rule ? (press(state, rule.targets ? hits : (rule.sensible ?? 0), NOON) ?? state) : state;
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
    .filter(({ each }) => has(state, costOf(state, each)))
    .toSorted((a, b) => b.likes - a.likes)[0];
  return (best && answer(state, best.i)) ?? state;
}

export function run(
  mind: Mind,
  habits: Habits,
  seed = 1,
  /** Sees every moment of it, and ends it there by returning true. */
  watch?: (state: GameState, seconds: number) => boolean,
): Run {
  const { clicksPerSecond, firesAfter, fires, shopsEvery, reads, decides } = habits;
  let state = works.put(visitors.put(createGame(), { seed }), { seed });
  let clicks = 0;
  let shopped = -Infinity;
  let reading = 0;
  let card = "";
  let [dull, bored] = [0, 0];
  const sweating = new Map<string, number>();
  for (let seconds = 0; seconds < TOO_LONG && works.of(state).won === null; seconds += STEP) {
    state = advance(state, STEP);
    if (watch?.(state, seconds)) {
      break;
    }
    const { open } = works.of(state);
    bored = isBusy(state) ? 0 : bored + STEP;
    dull = Math.max(dull, bored);
    const now = open ? `${open.thing} ${open.said ? 1 : 0}` : "";
    if (now !== card) {
      card = now;
      reading = decides;
    }
    for (const { id } of PEOPLE) {
      const waited = standing(state, id) === "chance" ? (sweating.get(id) ?? 0) + STEP : 0;
      sweating.set(id, waited);
      if (fires && waited > Math.min(firesAfter, chanceFor(person(id)) * RIPE)) {
        state = fire(state, id) ?? state;
      }
    }
    if (open) {
      reading -= STEP;
      state = reading > 0 ? state : decide(state, mind);
      continue;
    }
    if (seconds % (reads.every + reads.seconds) >= reads.every) {
      continue;
    }
    for (clicks += clicksPerSecond * STEP; clicks >= 1; clicks--) {
      state = click(state);
    }
    if (habits.posts) {
      state = post(state, NOON) ?? state;
    }
    state = catches(state);
    state = accept(state) ?? state;
    state = pickFight(state) ?? state;
    if (seconds - shopped >= shopsEvery) {
      shopped = seconds;
      state = shop(state, habits);
      state = fires ? replaces(state, habits) : state;
    }
  }
  const { eraStarts, seconds } = state;
  const eras = eraStarts.map((start, i) => ((eraStarts[i + 1] ?? seconds) - start) / 60);
  return {
    eras: works.of(state).won === null ? [...eras.slice(0, -1), Infinity] : eras,
    state,
    dull,
  };
}
