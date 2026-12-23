import { PEOPLE, person } from "./cabinet.ts";
import {
  advance,
  applicants,
  boost,
  canAfford,
  click,
  closeEra,
  createGame,
  fire,
  hire,
  member,
  personPrice,
  purchases,
  rates,
  staff,
  standing,
} from "./economy.ts";
import type { GameState } from "./economy.ts";
import { openMechanics } from "./mechanics.ts";

export interface Habits {
  clicksPerSecond: number;
  /** Seconds someone sweats before the player fires them. Infinity lets everyone flip. */
  firesAfter: number;
  /** Who the player will hire. Everyone, unless given. */
  hires?: ReadonlyArray<string>;
  /** The game to pick up. A new one, unless given. */
  start?: GameState;
  /** Seconds between looks at the shop. Always looking, unless given. */
  shopsEvery?: number;
  /** Stops to read this often, and does nothing at all for this long. */
  reads?: { every: number; seconds: number };
  /** Mechanics the player never touches, by id. */
  ignores?: ReadonlyArray<string>;
  /** Anything else the player does every half second. */
  also?: (state: GameState) => GameState;
}

const STEP = 0.5;
const SMALL = 1e-9;

const isPerson = (id: string): boolean => PEOPLE.some((person) => person.id === id);

/** How a sensible player values help that does not show in the income: roughly what share of it each brings. */
const SHARES = { cuts: 0.6, hush: 0.15, bursts: 0.2 };
/** Seconds between posts. */
const POSTS = 40;

/** What those who do not multiply an income are worth, as a share of it. */
function helping(state: GameState): number {
  return staff(state).reduce((sum, def) => {
    const { job } = def;
    const { level } = member(state, def.id);
    if (job.kind === "cuts" || job.kind === "hush" || job.kind === "bursts") {
      return sum + SHARES[job.kind] * (1 - 1 / boost(state, def));
    }
    const sign = standing(state, def.id) === "turned" ? -1 : 1;
    return job.kind === "frenzy" ? sum + (sign * 2 * job.seconds * level) / POSTS : sum;
  }, 0);
}

/** Someone who is gone in seconds is only worth it for that share of the time. */
const ATTENTION = 60;
const presence = (id: string): number =>
  isPerson(id) ? Math.min(1, person(id).shelfLife / ATTENTION) : 1;

/** Lets go of whoever would be missed least, to seat somebody better. */
function makeRoom(state: GameState, id: string): GameState | null {
  if (state.seats.includes(null) || standing(state, id) !== "available") {
    return null;
  }
  return staff(state)
    .filter((def) => def.exit !== "stiffed")
    .map((def) => fire(state, def.id))
    .reduce<GameState | null>((best, left) => {
      const after = left && hire(left, id);
      return after && (!best || rates(after).perSecond > rates(best).perSecond) ? after : best;
    }, null);
}

/**
 * A simulated player who always buys whatever pays for itself soonest, and moves on to the next era
 * as soon as it can be paid for. Used to check pacing.
 */
export function* play({
  clicksPerSecond,
  firesAfter,
  hires,
  shopsEvery = 0,
  reads,
  ignores = [],
  also = (state) => state,
  start = createGame(),
}: Habits): Generator<{
  seconds: number;
  state: GameState;
}> {
  const income = (state: GameState): number => {
    const { perClick, perSecond } = rates(state);
    return (perClick * clicksPerSecond + perSecond) * (1 + helping(state));
  };
  const wants = (id: string): boolean => !hires || hires.includes(id) || !isPerson(id);
  let state = start;
  let clicks = 0;
  let shopped = 0;
  const sweating = new Map<string, number>();
  for (let seconds = 0; ; seconds += STEP) {
    yield { seconds, state };
    state = advance(state, STEP);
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
    state = also(
      openMechanics(state)
        .filter(({ slot }) => !ignores.includes(slot.id))
        .reduce((current, mechanic) => mechanic.autoplay?.(current) ?? current, state),
    );
    if (seconds - shopped < shopsEvery) {
      continue;
    }
    shopped = seconds;
    state = closeEra(state) ?? state;
    for (;;) {
      const current = { ...state, cash: Infinity };
      const now = income(state);
      const rivals = (firesAfter < Infinity ? applicants(state) : []).map(({ id }) => ({
        id,
        price: personPrice(state, id),
        buy: (from: GameState) => makeRoom(from, id),
      }));
      const options = [...purchases(state), ...rivals].flatMap(({ id, price, buy }) => {
        if (!wants(id)) {
          return [];
        }
        const after = buy(current);
        const gain = after ? (income(after) - now) * presence(id) : 0;
        const wait = Math.max(0, price - state.cash) / Math.max(now, SMALL);
        return [{ price, buy, payback: gain > 0 ? price / gain + wait : Infinity }];
      });
      const best = options.reduce((a, b) => (b.payback < a.payback ? b : a));
      if (best.payback === Infinity || !canAfford(state, best.price)) {
        break;
      }
      state = best.buy(state) ?? state;
    }
  }
}
