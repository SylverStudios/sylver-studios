import { DENOMINATIONS, PROPERTIES } from "./balance.ts";
import type { Denomination, PropertyDef, PropertyId } from "./balance.ts";
import { GRUDGE, PEOPLE, person, SECONDS_PER_WITHDRAWAL, SEVERANCE_SHARE } from "./cabinet.ts";
import { stateOfBuilding } from "./territory.ts";

export type EffectTarget = "click" | "withdrawal" | "property" | "all" | PropertyId;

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

export interface Member {
  /** Zero when out of office. */
  level: number;
  /** What they have made you since they were hired. */
  earned: number;
  firings: number;
}

export interface GameState {
  cash: number;
  lifetimeEarned: number;
  clicks: number;
  mintTier: number;
  /** By person id. Someone you never hired may be missing. */
  cabinet: Readonly<Record<string, Member>>;
  properties: Record<PropertyId, PropertyState>;
  /** Names of the states that have turned gold, in order. */
  gilded: ReadonlyArray<string>;
  effects: ReadonlyArray<Effect>;
}

export interface Rates {
  perClick: number;
  /** What one withdrawal by the Cabinet brings in. */
  withdrawal: number;
  properties: Record<PropertyId, number>;
  perSecond: number;
}

export function createGame(): GameState {
  return {
    cash: 0,
    lifetimeEarned: 0,
    clicks: 0,
    mintTier: 0,
    cabinet: {},
    properties: mapProperties(() => ({ owned: 0, revenue: 0 })),
    gilded: [],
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

export function member(state: GameState, id: string): Member {
  return state.cabinet[id] ?? { level: 0, earned: 0, firings: 0 };
}

function withMember(state: GameState, id: string, patch: Partial<Member>): GameState {
  return { ...state, cabinet: { ...state.cabinet, [id]: { ...member(state, id), ...patch } } };
}

function multiplier(state: GameState, ...targets: Array<EffectTarget>): number {
  const applies = (target: EffectTarget): boolean => target === "all" || targets.includes(target);
  const effects = state.effects
    .filter((effect) => applies(effect.target))
    .reduce((product, effect) => product * effect.multiplier, 1);
  return PEOPLE.reduce(
    (product, { id, job }) =>
      job.kind === "boost" && applies(job.target)
        ? product * (1 + job.perLevel * member(state, id).level)
        : product,
    effects,
  );
}

export function rates(state: GameState): Rates {
  const face = denomination(state).value;
  const hands = PEOPLE.filter(({ job }) => job.kind === "withdraw").reduce(
    (sum, { id }) => sum + member(state, id).level,
    0,
  );
  const withdrawal = hands * face * multiplier(state, "withdrawal");
  const properties = mapProperties(
    (def) =>
      state.properties[def.id].owned * def.baseIncome * multiplier(state, "property", def.id),
  );
  return {
    perClick: face * multiplier(state, "click"),
    withdrawal,
    properties,
    perSecond: Object.values(properties).reduce(
      (sum, income) => sum + income,
      withdrawal / SECONDS_PER_WITHDRAWAL,
    ),
  };
}

const toCents = (amount: number): number => Math.round(amount * 100) / 100;

/** The price to hire someone, or to take them up a level once they are in. */
export function personPrice(state: GameState, id: string): number {
  const { basePrice, priceRatio } = person(id);
  const { level, firings } = member(state, id);
  return toCents(basePrice * priceRatio ** level * GRUDGE ** firings);
}

/** The burst of cash that firing someone pays right now. */
export function severance(state: GameState, id: string): number {
  return member(state, id).earned * SEVERANCE_SHARE;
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

/** Notes what each person added to some income, by asking what it would be without them. */
function credit(state: GameState, income: (rates: Rates) => number, times = 1): GameState {
  const total = income(rates(state));
  return PEOPLE.reduce((credited, { id }) => {
    const { level, earned } = member(state, id);
    if (level === 0) {
      return credited;
    }
    const without = income(rates(withMember(state, id, { level: 0 })));
    return withMember(credited, id, { earned: earned + (total - without) * times });
  }, state);
}

export function click(state: GameState): GameState {
  const { perClick } = rates(state);
  const credited = credit(state, (income) => income.perClick);
  return { ...earn(credited, perClick), clicks: state.clicks + 1 };
}

/** Purchases return null when the check would bounce. */
export function hire(state: GameState, id: string): GameState | null {
  const paid = spend(state, personPrice(state, id));
  return paid && withMember(paid, id, { level: member(paid, id).level + 1 });
}

/** Empties the seat and pays out. Null when there is nobody in it. */
export function fire(state: GameState, id: string): GameState | null {
  const { level, firings } = member(state, id);
  return level === 0
    ? null
    : withMember(earn(state, severance(state, id)), id, {
        level: 0,
        earned: 0,
        firings: firings + 1,
      });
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
  const owned = property.owned + 1;
  const place = stateOfBuilding(owned);
  return {
    ...paid,
    properties: { ...paid.properties, [id]: { ...property, owned } },
    gilded: paid.gilded.includes(place) ? paid.gilded : [...paid.gilded, place],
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
      ...earn(
        credit(current, (each) => each.perSecond, span),
        income.perSecond * span,
      ),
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
