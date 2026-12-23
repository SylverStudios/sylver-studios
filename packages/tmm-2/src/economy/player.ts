import { PEOPLE } from "./cabinet.ts";
import {
  advance,
  canAfford,
  click,
  closeEra,
  createGame,
  fire,
  purchases,
  rates,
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
}

const STEP = 0.5;
const SMALL = 1e-9;

const isPerson = (id: string): boolean => PEOPLE.some((person) => person.id === id);

/**
 * A simulated player who always buys whatever pays for itself soonest, and moves on to the next era
 * as soon as it can be paid for. Used to check pacing.
 */
export function* play({
  clicksPerSecond,
  firesAfter,
  hires,
  shopsEvery = 0,
  start = createGame(),
}: Habits): Generator<{
  seconds: number;
  state: GameState;
}> {
  const income = (state: GameState): number => {
    const { perClick, perSecond } = rates(state);
    return perClick * clicksPerSecond + perSecond;
  };
  const wants = (id: string): boolean => !hires || hires.includes(id) || !isPerson(id);
  let state = start;
  let clicks = 0;
  let shopped = 0;
  const sweating = new Map<string, number>();
  for (let seconds = 0; ; seconds += STEP) {
    yield { seconds, state };
    state = advance(state, STEP);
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
    state = openMechanics(state).reduce(
      (current, mechanic) => mechanic.autoplay?.(current) ?? current,
      state,
    );
    if (seconds - shopped < shopsEvery) {
      continue;
    }
    shopped = seconds;
    state = closeEra(state) ?? state;
    for (;;) {
      const current = { ...state, cash: Infinity };
      const now = income(state);
      const options = purchases(state)
        .filter(({ id }) => wants(id))
        .map(({ price, buy }) => {
          const after = buy(current);
          const gain = after ? income(after) - now : 0;
          const wait = Math.max(0, price - state.cash) / Math.max(now, SMALL);
          return { price, buy, payback: gain > 0 ? price / gain + wait : Infinity };
        });
      const best = options.reduce((a, b) => (b.payback < a.payback ? b : a));
      if (best.payback === Infinity || !canAfford(state, best.price)) {
        break;
      }
      state = best.buy(state) ?? state;
    }
  }
}
