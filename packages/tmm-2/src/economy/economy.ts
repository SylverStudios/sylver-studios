import { DENOMINATIONS, PROPERTIES } from "./balance.ts";
import type { Denomination, PropertyDef, PropertyId } from "./balance.ts";
import {
  AWAY_SECONDS,
  FLIP_LIMIT,
  PEOPLE,
  person,
  SEATS,
  SECONDS_PER_WITHDRAWAL,
  SEVERANCE,
  SWEAT_SECONDS,
} from "./cabinet.ts";
import type { PersonDef } from "./cabinet.ts";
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
  /** Kept when they leave, so they come back as good as they were. */
  level: number;
  /** What they have made you since they were last hired. Stops growing once they turn. */
  earned: number;
  /** Seconds in office since they were last hired. */
  served: number;
  /** Seconds until someone who has left will take your call again. */
  away: number;
}

/** Loyal people help. People who have turned cost you, and will flip if you keep them. */
export type Standing = "loyal" | "turned" | "available" | "away";

export interface GameState {
  cash: number;
  lifetimeEarned: number;
  clicks: number;
  mintTier: number;
  /** By person id. Someone you never hired may be missing. */
  cabinet: Readonly<Record<string, Member>>;
  /** Who sits where, by person id. Null is an empty chair. */
  seats: ReadonlyArray<string | null>;
  properties: Record<PropertyId, PropertyState>;
  /** Names of the states that have turned gold, in order. */
  gilded: ReadonlyArray<string>;
  effects: ReadonlyArray<Effect>;
}

export interface Rates {
  perClick: number;
  /** What one withdrawal by the Cabinet brings in. Negative once whoever makes it has turned. */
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
    seats: Array.from({ length: SEATS }, () => null),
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
  return state.cabinet[id] ?? { level: 0, earned: 0, served: 0, away: 0 };
}

export function standing(state: GameState, id: string): Standing {
  const { served, away } = member(state, id);
  if (!state.seats.includes(id)) {
    return away > 0 ? "away" : "available";
  }
  return served < person(id).shelfLife - DRIFT ? "loyal" : "turned";
}

/** How long until someone in office turns or, once they have, until they flip. */
export function secondsLeft(state: GameState, id: string): number {
  const { shelfLife } = person(id);
  const turned = standing(state, id) === "turned";
  return Math.max(0, shelfLife + (turned ? SWEAT_SECONDS : 0) - member(state, id).served);
}

/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;

function withMember(state: GameState, id: string, patch: Partial<Member>): GameState {
  return { ...state, cabinet: { ...state.cabinet, [id]: { ...member(state, id), ...patch } } };
}

/** Everyone who is not in office, those who can start today first. */
export function applicants(state: GameState): Array<PersonDef> {
  return PEOPLE.filter(({ id }) => !state.seats.includes(id)).sort(
    (a, b) => member(state, a.id).away - member(state, b.id).away,
  );
}

/** What someone multiplies their income by. Once they turn, they divide by it instead. */
export function boost(state: GameState, { id, job }: PersonDef): number {
  if (job.kind !== "boost" || !state.seats.includes(id)) {
    return 1;
  }
  const strength = 1 + job.perLevel * member(state, id).level;
  return standing(state, id) === "turned" ? 1 / strength : strength;
}

function multiplier(state: GameState, ...targets: Array<EffectTarget>): number {
  const applies = (target: EffectTarget): boolean => target === "all" || targets.includes(target);
  const effects = state.effects
    .filter((effect) => applies(effect.target))
    .reduce((product, effect) => product * effect.multiplier, 1);
  return PEOPLE.reduce(
    (product, def) =>
      def.job.kind === "boost" && applies(def.job.target) ? product * boost(state, def) : product,
    effects,
  );
}

export function rates(state: GameState): Rates {
  const face = denomination(state).value;
  const hands = PEOPLE.filter(
    ({ id, job }) => job.kind === "withdraw" && state.seats.includes(id),
  ).reduce((sum, { id }) => {
    const { level } = member(state, id);
    return sum + (standing(state, id) === "turned" ? -level : level);
  }, 0);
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

function withoutThem(state: GameState, id: string): GameState {
  return { ...state, seats: state.seats.map((seated) => (seated === id ? null : seated)) };
}

/** What someone adds to your income right now, or takes from it. */
export function worth(state: GameState, id: string): Pick<Rates, "perSecond" | "perClick"> {
  const now = rates(state);
  const without = rates(withoutThem(state, id));
  return {
    perSecond: now.perSecond - without.perSecond,
    perClick: now.perClick - without.perClick,
  };
}

const toCents = (amount: number): number => Math.round(amount * 100) / 100;

/** The price to hire someone, or to take them up a level once they are in. */
export function personPrice(state: GameState, id: string): number {
  const { basePrice, priceRatio } = person(id);
  return toCents(basePrice * priceRatio ** member(state, id).level);
}

/** The burst of cash that firing someone pays right now. */
export function severance(state: GameState, id: string): number {
  const turned = standing(state, id) === "turned";
  return member(state, id).earned * (turned ? SEVERANCE.turned : SEVERANCE.loyal);
}

/** What it costs when someone flips: everything they made you, up to a share of what you have. */
export function flipCost(state: GameState, id: string): number {
  return Math.min(state.cash * FLIP_LIMIT, member(state, id).earned);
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
    cash: Math.max(0, state.cash + amount),
    lifetimeEarned: state.lifetimeEarned + Math.max(0, amount),
  };
}

function spend(state: GameState, price: number): GameState | null {
  return canAfford(state, price) ? { ...state, cash: Math.max(0, state.cash - price) } : null;
}

/** Notes what each loyal person added to some income. */
function credit(state: GameState, income: "perSecond" | "perClick", times = 1): GameState {
  return state.seats.reduce((credited, id) => {
    if (id === null || standing(state, id) !== "loyal") {
      return credited;
    }
    const added = Math.max(0, worth(state, id)[income]) * times;
    return withMember(credited, id, { earned: member(state, id).earned + added });
  }, state);
}

export function click(state: GameState): GameState {
  const { perClick } = rates(state);
  return { ...earn(credit(state, "perClick"), perClick), clicks: state.clicks + 1 };
}

/**
 * Takes someone up a level, seating them first if they are not in office. Null when the check
 * would bounce, they have turned, they are not taking calls, or there is nowhere to sit.
 */
export function hire(
  state: GameState,
  id: string,
  seat = state.seats.indexOf(null),
): GameState | null {
  const place = standing(state, id);
  const seated = place === "loyal";
  if (!seated && (place !== "available" || state.seats[seat] !== null)) {
    return null;
  }
  const paid = spend(state, personPrice(state, id));
  if (!paid) {
    return null;
  }
  const promoted = withMember(paid, id, { level: member(paid, id).level + 1 });
  return seated ? promoted : { ...promoted, seats: paid.seats.with(seat, id) };
}

function vacate(state: GameState, id: string, away: number): GameState {
  return withMember(withoutThem(state, id), id, { earned: 0, served: 0, away });
}

/** Empties the seat and pays out. Null when they are not in it. */
export function fire(state: GameState, id: string): GameState | null {
  return state.seats.includes(id)
    ? vacate(earn(state, severance(state, id)), id, AWAY_SECONDS.fired)
    : null;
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

/** Moves everyone's clock on, and lets anyone who has sweated long enough flip. */
function serve(state: GameState, seconds: number, watching: boolean): GameState {
  const aged = Object.keys(state.cabinet).reduce((current, id) => {
    const { served, away } = member(current, id);
    return withMember(
      current,
      id,
      current.seats.includes(id)
        ? { served: served + (watching ? seconds : 0) }
        : { away: Math.max(0, away - seconds) },
    );
  }, state);
  const flipping = aged.seats.filter(
    (id): id is string =>
      id !== null && member(aged, id).served >= person(id).shelfLife + SWEAT_SECONDS - DRIFT,
  );
  return flipping.reduce(flip, aged);
}

function flip(state: GameState, id: string): GameState {
  const cash = state.cash - flipCost(state, id);
  return vacate({ ...state, cash }, id, AWAY_SECONDS.flipped);
}

/**
 * Runs passive income, splitting the span wherever a timed effect runs out or someone turns or
 * flips. While nobody is watching, loyalty does not wear off, and those who have turned do nothing.
 */
export function advance(
  state: GameState,
  seconds: number,
  { watching = true }: { watching?: boolean } = {},
): GameState {
  const waiting = state.seats.map((id) =>
    !watching && id !== null && standing(state, id) === "turned" ? id : null,
  );
  let current: GameState = {
    ...state,
    seats: state.seats.map((id, i) => (waiting[i] ? null : id)),
  };
  let left = Math.max(0, seconds);
  while (left > 0) {
    const span = Math.min(
      left,
      ...current.effects.map((effect) => effect.secondsLeft ?? Infinity),
      ...current.seats.map((id) => (id && watching ? secondsLeft(current, id) : Infinity)),
    );
    const income = rates(current);
    const paid = {
      ...earn(credit(current, "perSecond", span), income.perSecond * span),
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
    current = serve(paid, span, watching);
    left -= span;
  }
  return { ...current, seats: current.seats.map((id, i) => waiting[i] ?? id) };
}
