import { isAround, PEOPLE } from "../economy/cabinet.ts";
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
import { ROWS } from "./balance.ts";
import { dilemmaOf } from "./dilemmas.ts";
import type { Answer, Outcome } from "./dilemmas.ts";
import {
  answer,
  costOf,
  dollarsFor,
  FINALE,
  isHeld,
  isOpen,
  jobIn,
  nextIn,
  onTheTable,
  order,
  priceOf,
  putAway,
  stopFor,
  works,
  yieldOf,
} from "./model.ts";
import type { Order } from "./model.ts";
import { thingOf } from "./facts.ts";

/** How somebody makes up his mind: the higher an answer scores, the sooner he gives it. */
export type Mind = (state: GameState, answer: Answer) => number;

/** How long a change to what a thing pays goes on counting, and how much of his income a row that stops is worth. */
const AHEAD = 120;
const ROW_SHARE = 0.3;

/** What an outcome is worth to him, in dollars. */
function worthOf(state: GameState, { effects }: Outcome): number {
  const { rate = 0, thing = "" } = works.of(state).open ?? {};
  const rent = rates(state).mechanics[works.id] ?? 0;
  const plain = works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  const pays = plain > 0 ? (rent * yieldOf(state, thingOf(thing))) / plain : 0;
  return (
    dollarsFor(state, effects) +
    ((effects.pays ?? 1) - 1) * pays * AHEAD -
    (effects.stops ?? 0) * rate * ROW_SHARE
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
  /** When each dilemma opened, in seconds. */
  opened: Array<number>;
  /** The longest nothing was being built that could have been, in seconds. */
  idle: number;
  /** The longest nothing could be bought and nothing was being built. */
  dull: number;
}

const STEP = 0.5;
const NOON = 12;
const TOO_LONG = 60 * 60;
const ORDERS: ReadonlyArray<Order> = [...ROWS.map(({ id }) => id), FINALE];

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
    const last = isOpen(now, FINALE);
    const people = [
      ...(mint ? [{ price: mint.price, buy: upgradeMint }] : []),
      ...PEOPLE.filter((def) => isAround(def, now.era)).map(({ id }) => ({
        price: personPrice(now, id),
        buy: (from: GameState) => hire(from, id),
      })),
    ].flatMap(({ price, buy }) => {
      const after = buy({ ...now, cash: Infinity });
      const gain = after ? income(after) - was : 0;
      return gain > 0 ? [{ price, buy, payback: price / gain }] : [];
    });
    const plain = works.of(now).done.reduce((sum, id) => sum + yieldOf(now, thingOf(id)), 0);
    const rent = rates(now).mechanics[works.id] ?? 0;
    const things = ORDERS.flatMap((which) => {
      const next = nextIn(now, which);
      if (!next || !isOpen(now, which) || jobIn(now, which) || stopFor(now, which) > 0) {
        return [];
      }
      const price = priceOf(now, next);
      const gain = next.income * (plain > 0 ? rent / plain : 1);
      const payback = which === FINALE ? 60 : price / gain + next.seconds;
      return [{ price, buy: (from: GameState) => order(from, which), payback }];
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
  let [idle, since, dull, bored] = [0, 0, 0, 0];
  const opened: Array<number> = [];
  const sweating = new Map<string, number>();
  for (let seconds = 0; seconds < TOO_LONG && works.of(state).won === null; seconds += STEP) {
    state = advance(state, STEP);
    watch?.(state, seconds);
    const building = Object.keys(works.of(state).jobs).length > 0;
    since = building ? 0 : since + STEP;
    idle = Math.max(idle, since);
    const { open } = works.of(state);
    const { cash } = state;
    const mint = nextDenomination(state);
    bored = building || open || (mint && cash >= mint.price) ? 0 : bored + STEP;
    dull = Math.max(dull, bored);
    const now = open ? `${open.thing} ${open.said ? 1 : 0}` : "";
    if (now !== card) {
      card = now;
      reading = decides;
      if (open && !open.said) {
        opened.push(seconds);
      }
    }
    for (const { id } of PEOPLE) {
      const waited = standing(state, id) === "turned" ? (sweating.get(id) ?? 0) + STEP : 0;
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
    opened,
    idle,
    dull,
  };
}
