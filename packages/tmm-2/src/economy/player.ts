import { PEOPLE } from "./cabinet.ts";
import {
  advance,
  buyProperty,
  canAfford,
  click,
  createGame,
  fire,
  hire,
  nextDenomination,
  personPrice,
  propertyPrice,
  rates,
  standing,
  upgradeMint,
} from "./economy.ts";
import type { GameState } from "./economy.ts";

interface Habits {
  clicksPerSecond: number;
  /** Seconds someone sweats before the player fires them. Infinity lets everyone flip. */
  firesAfter: number;
  /** Who the player will hire. Everyone, unless given. */
  hires?: ReadonlyArray<string>;
}

const STEP = 0.5;
const SMALL = 1e-9;

/** A simulated player who always buys whatever pays for itself soonest. Used to check pacing. */
export function* play({ clicksPerSecond, firesAfter, hires }: Habits): Generator<{
  seconds: number;
  state: GameState;
}> {
  const income = (state: GameState): number => {
    const { perClick, perSecond } = rates(state);
    return perClick * clicksPerSecond + perSecond;
  };
  const staff = PEOPLE.filter(({ id }) => hires?.includes(id) ?? true);
  let state = createGame();
  let clicks = 0;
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
    for (;;) {
      const current = { ...state, cash: Infinity };
      const now = income(state);
      const options = [
        { price: nextDenomination(state)?.price ?? Infinity, buy: upgradeMint },
        {
          price: propertyPrice(state, "tenement"),
          buy: (from: GameState) => buyProperty(from, "tenement"),
        },
        ...staff.map(({ id }) => ({
          price: personPrice(state, id),
          buy: (from: GameState) => hire(from, id),
        })),
      ].map(({ price, buy }) => {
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
