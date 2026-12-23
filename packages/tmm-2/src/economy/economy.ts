import { SITES } from "../content/sites.ts";
import type { Site } from "../content/sites.ts";
import { CLICK_SHARE, DENOMINATIONS, GILDED_BONUS, PROPERTIES, UPGRADES } from "./balance.ts";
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
import { era, ERAS, eraIndex, FIRST_ERA, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Purchase, Slice } from "./mechanic.ts";
import { emit, mechanics, openMechanics } from "./mechanics.ts";
import { gild, gildedCount } from "./territory.ts";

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
  /** How many of its upgrades you have. */
  upgrades: number;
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
    properties: estate(),
    gilded: [],
    effects: [],
    era: FIRST_ERA,
    seconds: 0,
    eraStarts: [0],
    mechanics: {},
  };
}

/** What you own, given how many of each. */
export function estate(
  owned: Partial<Record<PropertyId, number>> = {},
): Record<PropertyId, PropertyState> {
  return mapProperties(({ id }) => ({ owned: owned[id] ?? 0, revenue: 0, upgrades: 0 }));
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
  return {
    tenement: make(PROPERTIES.tenement),
    "grand-hyatt": make(PROPERTIES["grand-hyatt"]),
    casino: make(PROPERTIES.casino),
    shuttle: make(PROPERTIES.shuttle),
    golf: make(PROPERTIES.golf),
    licensed: make(PROPERTIES.licensed),
    chicago: make(PROPERTIES.chicago),
    "dc-hotel": make(PROPERTIES["dc-hotel"]),
    wall: make(PROPERTIES.wall),
    rally: make(PROPERTIES.rally),
    "mar-a-lago": make(PROPERTIES["mar-a-lago"]),
    "truth-social": make(PROPERTIES["truth-social"]),
    "gold-card": make(PROPERTIES["gold-card"]),
    ballroom: make(PROPERTIES.ballroom),
  };
}

export function denomination(state: GameState): Denomination {
  return DENOMINATIONS[state.mintTier]!;
}

export function nextDenomination(state: GameState): Denomination | null {
  const next = DENOMINATIONS[state.mintTier + 1];
  return next && (!next.opens || reached(state.era, next.opens)) ? next : null;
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

/** Everything multiplying these kinds of income now. */
function multiplier(state: GameState, ...targets: Array<EffectTarget>): number {
  return product(state, (target) => target === "all" || targets.includes(target));
}

function product(state: GameState, applies: (target: EffectTarget) => boolean): number {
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

/** What its upgrades multiply a property's income by. */
export function upgraded(state: GameState, id: PropertyId): number {
  return UPGRADES.slice(0, state.properties[id].upgrades).reduce(
    (product, step) => product * step.multiplier,
    1,
  );
}

/** Every state that turns gold raises all the rents. */
export function statesBonus(state: GameState): number {
  return 1 + GILDED_BONUS * gildedCount(state.gilded);
}

/** How much of a second's income each click brings in on top of the bill. */
export function clickShare(state: GameState): number {
  return CLICK_SHARE * eraIndex(state.era);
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
    (def) => state.properties[def.id].owned * yieldOf(state, def.id),
  );
  const own = Object.fromEntries(
    openMechanics(state).flatMap((mechanic) => {
      const { id } = mechanic.slot;
      const income = mechanic.income?.(state) ?? 0;
      return income === 0 ? [] : [[id, income * multiplier(state, id)]];
    }),
  );
  const perSecond = [...Object.values(properties), ...Object.values(own)].reduce(
    (sum, income) => sum + income,
    withdrawal / SECONDS_PER_WITHDRAWAL,
  );
  return {
    perClick:
      face * multiplier(state, "click") +
      clickShare(state) * Math.max(0, perSecond) * product(state, (target) => target === "click"),
    withdrawal,
    properties,
    mechanics: own,
    perSecond,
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

/** Where the next one goes: somewhere new while there is anywhere left, then round the list again. */
export function nextSite(state: GameState, id: PropertyId): Site {
  const open = SITES[id].filter(({ opens }) => !opens || reached(state.era, opens));
  return (
    open.find((site) => !state.gilded.includes(site.state)) ??
    open[state.properties[id].owned % open.length]!
  );
}

/** Everywhere his properties have been, oldest property first. */
export function visited(state: GameState): ReadonlyArray<{ id: PropertyId; site: Site }> {
  return Object.values(PROPERTIES).flatMap(({ id, opens }) =>
    state.properties[id].owned > 0 && reached(state.era, opens)
      ? SITES[id]
          .filter((site) => !site.opens || reached(state.era, site.opens))
          .filter((site) => state.gilded.includes(site.state))
          .slice(0, state.properties[id].owned)
          .map((site) => ({ id, site }))
      : [],
  );
}

/** What one more of a property would earn a second, with everything that multiplies it. */
export function yieldOf(state: GameState, id: PropertyId): number {
  return (
    PROPERTIES[id].baseIncome *
    statesBonus(state) *
    upgraded(state, id) *
    multiplier(state, "property", id)
  );
}

export function buyProperty(state: GameState, id: PropertyId): GameState | null {
  const paid = reached(state.era, PROPERTIES[id].opens)
    ? spend(state, propertyPrice(state, id))
    : null;
  if (!paid) {
    return null;
  }
  const property = paid.properties[id];
  const owned = property.owned + 1;
  const built = { ...paid, properties: { ...paid.properties, [id]: { ...property, owned } } };
  return emit(gild(built, nextSite(state, id).state), { type: "buy", property: id });
}

/** A property's next upgrade, whether or not you own enough yet. Null once it has them all. */
export function nextUpgrade(
  state: GameState,
  id: PropertyId,
): { step: number; needs: number; price: number; multiplier: number } | null {
  const step = state.properties[id].upgrades;
  const next = UPGRADES[step];
  return next
    ? {
        step,
        needs: next.needs,
        price: PROPERTIES[id].basePrice * next.cost,
        multiplier: next.multiplier,
      }
    : null;
}

export function upgradeProperty(state: GameState, id: PropertyId): GameState | null {
  const next = nextUpgrade(state, id);
  const property = state.properties[id];
  const paid = next && property.owned >= next.needs ? spend(state, next.price) : null;
  if (!paid) {
    return null;
  }
  return emit(
    {
      ...paid,
      properties: { ...paid.properties, [id]: { ...property, upgrades: property.upgrades + 1 } },
    },
    { type: "upgrade", property: id },
  );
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
    ...Object.values(PROPERTIES)
      .filter(({ opens }) => reached(state.era, opens))
      .flatMap(({ id }) => {
        const next = nextUpgrade(state, id);
        return [
          {
            id,
            price: propertyPrice(state, id),
            buy: (from: GameState) => buyProperty(from, id),
          },
          ...(next && state.properties[id].owned >= next.needs
            ? [
                {
                  id: `${id} upgrade ${next.step + 1}`,
                  price: next.price,
                  buy: (from: GameState) => upgradeProperty(from, id),
                },
              ]
            : []),
        ];
      }),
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
