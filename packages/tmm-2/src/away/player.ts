import { PEOPLE } from "../economy/cabinet.ts";
import {
  advance,
  canAfford,
  click,
  createGame,
  fire,
  hire,
  nextDenomination,
  personPrice,
  rates,
  standing,
  upgradeMint,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { isAround } from "../economy/cabinet.ts";
import { ROWS } from "./balance.ts";
import {
  billFor,
  caller,
  canFile,
  canOrder,
  canShout,
  comingDue,
  delay,
  file,
  FINALE,
  isWary,
  jobIn,
  lawyerPrice,
  letThemFall,
  lineOf,
  nextIn,
  isOpen,
  order,
  owedAtTheDoor,
  pay,
  sendLawyers,
  shout,
  shoutsNeeded,
  startShouting,
  waitingIn,
  works,
} from "./model.ts";
import type { Order } from "./model.ts";
import { thingOf } from "./facts.ts";
import visitors from "../mechanics/visitors/model.ts";

/** How somebody deals with the people at the door. */
export interface Manners {
  /** Has more work started than he has money for. */
  overreaches: boolean;
  /** Runs once each time he looks at the door. */
  door: (state: GameState) => GameState;
}

const keepPaying = (state: GameState): GameState =>
  lineOf(state).reduce((current, { thing }) => pay(current, thing) ?? current, state);

/** Pays everybody, as soon as he can, and orders only what he can pay for. */
export const HONEST: Manners = { overreaches: false, door: keepPaying };

/** Orders everything, pays nobody, and never answers the door. */
export const DEADBEAT: Manners = { overreaches: true, door: (state) => state };

/** Presses a second, for somebody hammering a button. */
const HAMMERS = 5;

function shoutThemDown(state: GameState): GameState | null {
  if (!canShout(state) || shoutsNeeded(state) > HAMMERS * 5) {
    return null;
  }
  let loud = startShouting(state);
  for (let i = shoutsNeeded(state); loud && i > 0; i--) {
    loud = shout(loud) ?? loud;
  }
  return loud;
}

/** Orders everything, and pays only when there is no cheaper way out. */
export const CON_MAN: Manners = {
  overreaches: true,
  door(state) {
    if (caller(state)) {
      const bite = lawyerPrice(state);
      const cheap = bite < state.cash * 0.3 ? sendLawyers(state) : null;
      return (
        shoutThemDown(state) ??
        cheap ??
        letThemFall(state) ??
        delay(state) ??
        sendLawyers(state) ??
        pay(state, caller(state)!.thing) ??
        state
      );
    }
    const line = lineOf(state);
    if (canFile(state) && line.length >= 7 && works.of(state).filings < 3) {
      return file(state) ?? state;
    }
    // Settles with the cheapest in a row that has stopped trusting him.
    return ROWS.reduce((current, { id }) => {
      if (!isWary(current, id) || jobIn(current, id)) {
        return current;
      }
      const cheapest = lineOf(current)
        .filter(({ thing }) => thingOf(thing).row === id)
        .toSorted((a, b) => a.owed - b.owed)[0];
      return (
        (cheapest && cheapest.owed < current.cash * 0.6 && pay(current, cheapest.thing)) || current
      );
    }, state);
  },
};

export interface Habits {
  clicksPerSecond: number;
  firesAfter: number;
  shopsEvery: number;
  reads?: { every: number; seconds: number };
}
/** One hand on one mouse, reading as it goes. The same hand that paces the usual game. */
export const HAND: Habits = {
  clicksPerSecond: 4,
  firesAfter: 2.5,
  shopsEvery: 6,
  reads: { every: 5, seconds: 1.2 },
};

export interface Run {
  /** Minutes in each era. Infinity if it never ended. */
  eras: Array<number>;
  state: GameState;
  /** The longest the line ever was. */
  longest: number;
  calls: number;
  landed: number;
}

const STEP = 0.5;
const TOO_LONG = 40 * 60;
const ORDERS: ReadonlyArray<Order> = [...ROWS.map(({ id }) => id), FINALE];

function shop(state: GameState, { overreaches }: Manners, clicksPerSecond: number): GameState {
  const income = (each: GameState): number => {
    const { perClick, perSecond } = rates(each);
    return perClick * clicksPerSecond + perSecond;
  };
  let now = state;
  for (const which of ORDERS) {
    const next = nextIn(now, which);
    if (!next || !canOrder(now, which)) {
      continue;
    }
    const soon = now.cash + income(now) * next.seconds;
    const due = owedAtTheDoor(now) + comingDue(now) + billFor(now, next);
    if (overreaches || which === FINALE || soon >= due) {
      now = order(now, which) ?? now;
    }
  }
  // What he is saving for: his bills if he pays them, and whatever the lenders want to see.
  const finale = isOpen(now, FINALE) ? nextIn(now, FINALE) : null;
  const saved = overreaches ? 0 : owedAtTheDoor(now) + comingDue(now) * 0.5;
  for (;;) {
    const mint = nextDenomination(now);
    const was = income(now);
    const options = [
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
    const best = options.toSorted((a, b) => a.payback - b.payback)[0];
    const limit = finale ? 25 : 90;
    if (!best || best.payback > limit || !canAfford(now, best.price + saved)) {
      return now;
    }
    now = best.buy(now) ?? now;
  }
}

export function run(
  manners: Manners,
  habits: Habits,
  seed = 1,
  watch?: (state: GameState, seconds: number) => void,
): Run {
  const { clicksPerSecond, firesAfter, shopsEvery, reads } = habits;
  let state = visitors.slot.put(createGame(), { seed });
  let clicks = 0;
  let shopped = -Infinity;
  let looked = -Infinity;
  let longest = 0;
  const sweating = new Map<string, number>();
  const ended = (): Array<number> => {
    const { eraStarts, seconds } = state;
    return eraStarts.map((start, i) => ((eraStarts[i + 1] ?? seconds) - start) / 60);
  };
  const told = new Map<string, number>();
  let last = 0;
  for (let seconds = 0; seconds < TOO_LONG; seconds += STEP) {
    state = advance(state, STEP);
    watch?.(state, seconds);
    for (const { n, what } of works.of(state).news) {
      if (n > last) {
        told.set(what, (told.get(what) ?? 0) + 1);
        last = n;
      }
    }
    if (works.of(state).won !== null) {
      break;
    }
    longest = Math.max(longest, works.of(state).line.length);
    if (reads && seconds % (reads.every + reads.seconds) >= reads.every) {
      continue;
    }
    for (clicks += clicksPerSecond * STEP; clicks >= 1; clicks--) {
      state = click(state);
    }
    for (const { id } of PEOPLE) {
      const waited = standing(state, id) === "turned" ? (sweating.get(id) ?? 0) + STEP : 0;
      sweating.set(id, waited);
      if (waited > firesAfter) {
        state = fire(state, id) ?? state;
      }
    }
    state = visitors.autoplay?.(state) ?? state;
    if (seconds - looked >= 3) {
      looked = seconds;
      state = manners.door(state);
    }
    if (seconds - shopped >= shopsEvery) {
      shopped = seconds;
      state = shop(state, manners, clicksPerSecond);
    }
  }
  const finished = works.of(state).won !== null;
  return {
    eras: finished ? ended() : [...ended().slice(0, -1), Infinity],
    state,
    longest,
    calls: told.get("called") ?? 0,
    landed: told.get("landed") ?? 0,
  };
}
export { waitingIn };
