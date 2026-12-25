import { PEOPLE } from "../economy/cabinet.ts";
import {
  advance,
  canAfford,
  click,
  createGame,
  fire,
  has,
  hire,
  nextDenomination,
  personPrice,
  rates,
  standing,
  upgradeMint,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { press } from "../mechanics/visitors/model.ts";
import { RULES } from "../mechanics/visitors/rules.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { dilemmaOf } from "./dilemmas.ts";
import type { Answer, Effects, Outcome } from "./dilemmas.ts";
import {
  answer,
  buy,
  canBuy,
  costOf,
  dollarsFor,
  fameOf,
  forSale,
  isHeld,
  onTheTable,
  priceOf,
  putAway,
  runOf,
  sellsAgain,
  works,
  yieldOf,
} from "./model.ts";
import { isThing, thingOf } from "./facts.ts";
import { fightCost, nextFight, pickFight, take } from "./second-term/model.ts";
import { isOffered } from "./second-term/slot.ts";
import type { Thing } from "./facts.ts";

/** How somebody makes up his mind: the higher an answer scores, the sooner he gives it. */
export type Mind = (state: GameState, answer: Answer) => number;

/** How long a change to what a thing pays goes on counting. */
const AHEAD = 120;
/** He sees this many of what he can build, and of what happens once. */
const SHOWN = { build: 4, once: 2 };

/** What a thing adds to his income in a second, all in all, over the next while. */
function gainOf(state: GameState, thing: Thing): number {
  const { kind, lump, seconds } = thing;
  const all = rates(state).mechanics[works.id] ?? 0;
  const plain = works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  const famous = (all * thing.fame) / (100 + fameOf(state));
  const pays = thing.income * (plain > 0 ? all / plain : 1);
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

export interface Habits {
  clicksPerSecond: number;
  firesAfter: number;
  shopsEvery: number;
  reads: { every: number; seconds: number };
  /** Seconds to read a card before answering it, and then to read what came of it. */
  decides: number;
}
/** One hand on one mouse, reading as it goes. */
export const HAND: Habits = {
  clicksPerSecond: 4,
  firesAfter: 2.5,
  shopsEvery: 3,
  reads: { every: 5, seconds: 1.2 },
  decides: 6,
};

export interface Run {
  /** Minutes in each era. Infinity if it never ended. */
  eras: Array<number>;
  state: GameState;
  /** The longest there was nothing he could buy or decide, and nobody to press, in seconds. */
  dull: number;
}

/** He likes to see somebody new. Whatever they bring in, he hires them as if they paid for themselves in this many seconds. */
const CURIOUS = 60;
const STEP = 0.5;
const NOON = 12;
const TOO_LONG = 60 * 60;
/** What the shop shows him. */
const onShow = (state: GameState): ReadonlyArray<Thing> => [
  ...forSale(state, "build").slice(0, SHOWN.build),
  ...forSale(state, "once").slice(0, SHOWN.once),
];

/** Whether there is anything at all that he could press besides himself. */
export const isBusy = (state: GameState): boolean =>
  isHeld(state) ||
  visitors.of(state).now !== null ||
  isOffered(state) ||
  (nextFight(state) !== null && has(state, fightCost(state))) ||
  onShow(state).some((thing) => canBuy(state, thing)) ||
  canAfford(state, nextDenomination(state)?.price ?? Infinity) ||
  PEOPLE.some(({ id }) => standing(state, id) === "chance" || hire(state, id) !== null);

/** Always buys whatever pays for itself soonest, and saves up for it if he must. */
function shop(state: GameState, clicksPerSecond: number): GameState {
  const income = (each: GameState): number => {
    const { perClick, perSecond } = rates(each);
    return perClick * clicksPerSecond + perSecond;
  };
  let now = state;
  while (!isHeld(now)) {
    const was = income(now);
    const mint = nextDenomination(now);
    const [next] = forSale(now, "build");
    const wanted = onShow(now);
    const last = next?.kind === "finale" || wanted.length === 1;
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
      return [{ price, buy, payback: gain > 0 ? Math.min(CURIOUS, price / gain) : CURIOUS }];
    });
    const things = wanted.map((thing) => {
      const price = priceOf(now, thing);
      const payback = last ? 60 : price / gainOf(now, thing);
      return { price, buy: (from: GameState) => buy(from, thing), payback };
    });
    const best = [...things, ...people.filter(({ payback }) => !last || payback < 30)]
      .map((each) => ({
        ...each,
        when: each.payback + Math.max(0, each.price - now.cash) / Math.max(was, 0.001),
      }))
      .toSorted((a, b) => a.when - b.when)[0];
    if (!best || !canAfford(now, best.price)) {
      break;
    }
    now = best.buy(now) ?? now;
    if (now.cash === Infinity) {
      break;
    }
  }
  return now;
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
  { clicksPerSecond, firesAfter, shopsEvery, reads, decides }: Habits,
  seed = 1,
  watch?: (state: GameState, seconds: number) => void,
): Run {
  let state = works.put(visitors.put(createGame(), { seed }), { seed });
  let clicks = 0;
  let shopped = -Infinity;
  let reading = 0;
  let card = "";
  let [dull, bored] = [0, 0];
  const sweating = new Map<string, number>();
  for (let seconds = 0; seconds < TOO_LONG && works.of(state).won === null; seconds += STEP) {
    state = advance(state, STEP);
    watch?.(state, seconds);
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
      if (waited > firesAfter) {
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
    state = catches(state);
    state = take(state) ?? state;
    state = pickFight(state) ?? state;
    if (seconds - shopped >= shopsEvery) {
      shopped = seconds;
      state = shop(state, clicksPerSecond);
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
