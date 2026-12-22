import { DENOMINATIONS, PROPERTIES, TELLER } from "./balance.ts";
import type { Denomination, PropertyDef, PropertyId } from "./balance.ts";

export type EffectTarget = "click" | "teller" | "property" | "all" | PropertyId;

/** A multiplier on some income. Permanent ones have `secondsLeft: null`. */
export interface Effect {
  id: string;
  target: EffectTarget;
  multiplier: number;
  secondsLeft: number | null;
}

export interface PropertyState {
  owned: number;
  revenue: number;
}

export interface GameState {
  cash: number;
  lifetimeEarned: number;
  clicks: number;
  mintTier: number;
  tellers: number;
  properties: Record<PropertyId, PropertyState>;
  effects: ReadonlyArray<Effect>;
}

export interface Rates {
  perClick: number;
  tellerClick: number;
  tellers: number;
  properties: Record<PropertyId, number>;
  perSecond: number;
}

export function createGame(): GameState {
  return {
    cash: 0,
    lifetimeEarned: 0,
    clicks: 0,
    mintTier: 0,
    tellers: 0,
    properties: mapProperties(() => ({ owned: 0, revenue: 0 })),
    effects: [],
  };
}

/** Lists every property by hand so the compiler points here when a new one is added. */
export function mapProperties<T>(make: (def: PropertyDef) => T): Record<PropertyId, T> {
  return { tenement: make(PROPERTIES.tenement) };
}

export function denomination(state: GameState): Denomination {
  return DENOMINATIONS[state.mintTier]!;
}

export function nextDenomination(state: GameState): Denomination | null {
  return DENOMINATIONS[state.mintTier + 1] ?? null;
}

function multiplier(state: GameState, ...targets: Array<EffectTarget>): number {
  return state.effects
    .filter((effect) => effect.target === "all" || targets.includes(effect.target))
    .reduce((product, effect) => product * effect.multiplier, 1);
}

export function rates(state: GameState): Rates {
  const face = denomination(state).value;
  const tellerClick = face * multiplier(state, "teller");
  const tellers = (state.tellers * tellerClick) / TELLER.secondsPerClick;
  const properties = mapProperties(
    (def) =>
      state.properties[def.id].owned * def.baseIncome * multiplier(state, "property", def.id),
  );
  return {
    perClick: face * multiplier(state, "click"),
    tellerClick,
    tellers,
    properties,
    perSecond: tellers + Object.values(properties).reduce((sum, income) => sum + income, 0),
  };
}

const toCents = (amount: number): number => Math.round(amount * 100) / 100;

export function tellerPrice(state: GameState): number {
  return toCents(TELLER.basePrice * TELLER.priceRatio ** state.tellers);
}

export function propertyPrice(state: GameState, id: PropertyId): number {
  const def = PROPERTIES[id];
  return toCents(def.basePrice * def.priceRatio ** state.properties[id].owned);
}

/** Tolerates float drift, so fifty pennies always buy a 50 cent tenement. */
export function canAfford(state: GameState, price: number): boolean {
  return state.cash + 1e-6 * Math.max(1, price) >= price;
}

function earn(state: GameState, amount: number): GameState {
  return {
    ...state,
    cash: state.cash + amount,
    lifetimeEarned: state.lifetimeEarned + amount,
  };
}

function spend(state: GameState, price: number): GameState | null {
  return canAfford(state, price) ? { ...state, cash: Math.max(0, state.cash - price) } : null;
}

export function click(state: GameState): GameState {
  return { ...earn(state, rates(state).perClick), clicks: state.clicks + 1 };
}

/** Purchases return null when the check would bounce. */
export function buyTeller(state: GameState): GameState | null {
  const paid = spend(state, tellerPrice(state));
  return paid && { ...paid, tellers: paid.tellers + 1 };
}

export function upgradeMint(state: GameState): GameState | null {
  const next = nextDenomination(state);
  const paid = next && spend(state, next.price);
  return paid && { ...paid, mintTier: paid.mintTier + 1 };
}

export function buyProperty(state: GameState, id: PropertyId): GameState | null {
  const paid = spend(state, propertyPrice(state, id));
  if (!paid) {
    return null;
  }
  const property = paid.properties[id];
  return {
    ...paid,
    properties: { ...paid.properties, [id]: { ...property, owned: property.owned + 1 } },
  };
}

/** Runs passive income, splitting the span wherever a timed effect runs out. */
export function advance(state: GameState, seconds: number): GameState {
  let current = state;
  let left = Math.max(0, seconds);
  while (left > 0) {
    const span = current.effects.reduce(
      (shortest, effect) => Math.min(shortest, effect.secondsLeft ?? Infinity),
      left,
    );
    const income = rates(current);
    current = {
      ...earn(current, income.perSecond * span),
      properties: mapProperties((def) => ({
        ...current.properties[def.id],
        revenue: current.properties[def.id].revenue + income.properties[def.id] * span,
      })),
      effects: current.effects
        .map((effect) => ({
          ...effect,
          secondsLeft: effect.secondsLeft === null ? null : effect.secondsLeft - span,
        }))
        .filter((effect) => effect.secondsLeft === null || effect.secondsLeft > 0),
    };
    left -= span;
  }
  return current;
}
