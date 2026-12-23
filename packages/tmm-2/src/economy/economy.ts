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
import { era, ERAS, eraIndex, FIRST_ERA } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Purchase, Slice } from "./mechanic.ts";
import { emit, mechanics, openMechanics } from "./mechanics.ts";
import { gild, stateOfBuilding } from "./territory.ts";

/** Kinds of income. "all" is every kind, including what mechanics earn. */
export const TARGETS = ["click", "withdrawal", "property", "all"] as const;

/** What a multiplier applies to: a kind of income, one property by id, or one mechanic by id. */
export type EffectTarget = (typeof TARGETS)[number] | PropertyId | (string & {});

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
  era: EraId;
  /** Seconds played this run, not counting time away. */
  seconds: number;
  /** When each era so far began, in seconds played. */
  eraStarts: ReadonlyArray<number>;
  /** Each mechanic's own state by id, read and written through its slot. */
  mechanics: Readonly<Record<string, Slice>>;
}

export interface Rates {
  perClick: number;
  /** What one withdrawal by the Cabinet brings in. Negative once whoever makes it has turned. */
  withdrawal: number;
  properties: Record<PropertyId, number>;
  /** What each mechanic brings in by itself. */
  mechanics: Readonly<Record<string, number>>;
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
    era: FIRST_ERA,
    seconds: 0,
    eraStarts: [0],
    mechanics: {},
  };
}

/** Back to the trust fund, with only what each mechanic keeps. */
export function restart(state: GameState): GameState {
  return mechanics().reduce(
    (fresh, mechanic) => mechanic.slot.put(fresh, mechanic.keep?.(mechanic.slot.of(state)) ?? {}),
    createGame(),
  );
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

/** Keeps a mechanic that is always about to change from stopping the clock. */
const SHORTEST_STEP = 0.05;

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
  const modifiers = openMechanics(state)
    .flatMap((mechanic) => mechanic.modifiers?.(state) ?? [])
    .filter((modifier) => applies(modifier.target))
    .reduce((product, modifier) => product * modifier.multiplier, effects);
  return PEOPLE.reduce(
    (product, def) =>
      def.job.kind === "boost" && applies(def.job.target) ? product * boost(state, def) : product,
    modifiers,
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
  const own = Object.fromEntries(
    openMechanics(state).flatMap((mechanic) => {
      const { id } = mechanic.slot;
      const income = mechanic.income?.(state) ?? 0;
      return income === 0 ? [] : [[id, income * multiplier(state, id)]];
    }),
  );
  return {
    perClick: face * multiplier(state, "click"),
    withdrawal,
    properties,
    mechanics: own,
    perSecond: [...Object.values(properties), ...Object.values(own)].reduce(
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

export function earn(state: GameState, amount: number): GameState {
  return {
    ...state,
    cash: Math.max(0, state.cash + amount),
    lifetimeEarned: state.lifetimeEarned + Math.max(0, amount),
  };
}

/** Null when the check bounces. */
export function spend(state: GameState, price: number): GameState | null {
  return canAfford(state, price) ? { ...state, cash: Math.max(0, state.cash - price) } : null;
}

/** Starts a multiplier, or starts it over if it is already running. */
export function addEffect(state: GameState, effect: Effect): GameState {
  return {
    ...state,
    effects: [...state.effects.filter(({ id }) => id !== effect.id), effect],
  };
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
  const paid = earn(credit(state, "perClick"), perClick);
  return emit({ ...paid, clicks: state.clicks + 1 }, { type: "click" });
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
  return emit(seated ? promoted : { ...promoted, seats: paid.seats.with(seat, id) }, {
    type: "hire",
    person: id,
  });
}

function vacate(state: GameState, id: string, away: number): GameState {
  return withMember(withoutThem(state, id), id, { earned: 0, served: 0, away });
}

/** Empties the seat and pays out. Null when they are not in it. */
export function fire(state: GameState, id: string): GameState | null {
  return state.seats.includes(id)
    ? emit(vacate(earn(state, severance(state, id)), id, AWAY_SECONDS.fired), {
        type: "fire",
        person: id,
      })
    : null;
}

export function upgradeMint(state: GameState): GameState | null {
  const next = nextDenomination(state);
  const paid = next && spend(state, next.price);
  return paid && emit({ ...paid, mintTier: paid.mintTier + 1 }, { type: "mint" });
}

export function buyProperty(state: GameState, id: PropertyId): GameState | null {
  const paid = spend(state, propertyPrice(state, id));
  if (!paid) {
    return null;
  }
  const property = paid.properties[id];
  const owned = property.owned + 1;
  const built = { ...paid, properties: { ...paid.properties, [id]: { ...property, owned } } };
  return emit(gild(built, stateOfBuilding(owned)), { type: "buy", property: id });
}

/** Buys the era's signature purchase, which starts the next era. */
export function closeEra(state: GameState): GameState | null {
  const { signature } = era(state.era);
  const next = ERAS[eraIndex(state.era) + 1];
  const paid = signature && next ? spend(state, signature.price) : null;
  if (!paid || !next) {
    return null;
  }
  return emit(
    { ...paid, era: next.id, eraStarts: [...paid.eraStarts, paid.seconds] },
    { type: "era", era: next.id },
  );
}

/** Everything for sale, whether or not there is money for it. */
export function purchases(state: GameState): ReadonlyArray<Purchase> {
  const mint = nextDenomination(state);
  const { signature } = era(state.era);
  return [
    ...(mint ? [{ id: "mint", price: mint.price, buy: upgradeMint }] : []),
    ...(signature ? [{ id: "era", price: signature.price, buy: closeEra }] : []),
    ...Object.values(PROPERTIES).map(({ id }) => ({
      id,
      price: propertyPrice(state, id),
      buy: (from: GameState) => buyProperty(from, id),
    })),
    ...PEOPLE.map(({ id }) => ({
      id,
      price: personPrice(state, id),
      buy: (from: GameState) => hire(from, id),
    })),
    ...openMechanics(state).flatMap((mechanic) => mechanic.purchases?.(state) ?? []),
  ];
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
  return emit(vacate({ ...state, cash }, id, AWAY_SECONDS.flipped), { type: "flip", person: id });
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
      ...openMechanics(current).map((mechanic) =>
        Math.max(SHORTEST_STEP, mechanic.nextChange?.(current) ?? Infinity),
      ),
    );
    const income = rates(current);
    const paid: GameState = {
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
      seconds: current.seconds + (watching ? span : 0),
    };
    current = openMechanics(paid).reduce(
      (aged, mechanic) => mechanic.advance?.(aged, span, watching) ?? aged,
      serve(paid, span, watching),
    );
    left -= span;
  }
  return { ...current, seats: current.seats.map((id, i) => waiting[i] ?? id) };
}
