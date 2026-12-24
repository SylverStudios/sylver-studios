import { SITES } from "../content/sites.ts";
import type { Site } from "../content/sites.ts";
import {
  ALL_THE_MONEY,
  CLICK_SHARE,
  DENOMINATIONS,
  GILDED_BONUS,
  PROPERTIES,
  UPGRADES,
} from "./balance.ts";
import type { Denomination, PropertyDef, PropertyId } from "./balance.ts";
import {
  AWAY_SECONDS,
  FLIP_LIMIT,
  isAround,
  MOST,
  PEOPLE,
  person,
  seatsIn,
  SECONDS_PER_WITHDRAWAL,
  SEVERANCE,
  sweatFor,
  TRANSITION,
  TROUBLE,
  UNPAID,
} from "./cabinet.ts";
import type { Job, PersonDef } from "./cabinet.ts";
import { era, ERAS, eraIndex, FIRST_ERA, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Modifier, Purchase, Slice } from "./mechanic.ts";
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
  /** Seconds until someone you have stopped paying collapses. */
  unpaid?: number;
  /** What is still coming in after a promotion. */
  transition?: { left: number; perSecond: number };
}

/**
 * Loyal people help. People who have turned cost you, and most will flip if you keep them. The
 * unpaid work on at half strength. Those who are gone belong to another era.
 */
export type Standing = "loyal" | "turned" | "unpaid" | "available" | "away" | "gone";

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
    seats: Array.from({ length: seatsIn(FIRST_ERA) }, () => null),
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
  const { served, away, unpaid } = member(state, id);
  const def = person(id);
  if (!state.seats.includes(id)) {
    return isAround(def, state.era) ? (away > 0 ? "away" : "available") : "gone";
  }
  if (unpaid !== undefined) {
    return "unpaid";
  }
  return served < def.shelfLife - DRIFT ? "loyal" : "turned";
}

/** How long until someone in office turns or, once they have, until they flip. Some never do. */
export function secondsLeft(state: GameState, id: string): number {
  const def = person(id);
  const { served, unpaid } = member(state, id);
  if (unpaid !== undefined) {
    return unpaid;
  }
  if (standing(state, id) !== "turned") {
    return Math.max(0, def.shelfLife - served) * calm(state, id);
  }
  return def.exit === "fades" ? Infinity : Math.max(0, def.shelfLife + sweatFor(def) - served);
}

/** Keeps a mechanic that is always about to change from stopping the clock. */
const SHORTEST_STEP = 0.05;

/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;

function withMember(state: GameState, id: string, patch: Partial<Member>): GameState {
  return { ...state, cabinet: { ...state.cabinet, [id]: { ...member(state, id), ...patch } } };
}

/** Everyone of this era who is not in office: those who can start today first, and newcomers before old hands. */
export function applicants(state: GameState): Array<PersonDef> {
  return PEOPLE.filter((def) => !state.seats.includes(def.id) && isAround(def, state.era)).sort(
    (a, b) =>
      member(state, a.id).away - member(state, b.id).away || eraIndex(b.opens) - eraIndex(a.opens),
  );
}

/** Those who are in office now. */
export function staff(state: GameState): Array<PersonDef> {
  return state.seats.flatMap((id) => (id === null ? [] : [person(id)]));
}

/** Some people get better or worse with time, in this many steps, so that no single frame matters. */
const PHASES = 10;

const changes = ({ job, exit }: PersonDef): boolean =>
  exit === "fades" || (job.kind === "boost" && job.over === "grows");

/** Absorbs the float drift that would put a person a whole phase behind. */
const phase = (state: GameState, { id, shelfLife }: PersonDef): number =>
  Math.min(PHASES, Math.floor((member(state, id).served / shelfLife) * PHASES + DRIFT)) / PHASES;

/** What the job is worth at this level, before anything goes wrong. */
export function strengthAt({ job }: PersonDef, level: number): number {
  switch (job.kind) {
    case "boost": {
      const { starts = 1 + job.perLevel, perLevel } = job;
      return starts + perLevel * (level - 1);
    }
    case "cuts": {
      return Math.min(MOST.cuts, 1 + job.perLevel * level);
    }
    case "hush": {
      return Math.min(MOST.hush, 1 + job.perLevel * level);
    }
    case "sleep":
    case "bursts": {
      return 1 + job.perLevel * level;
    }
    default: {
      return 1;
    }
  }
}

/** What turning does to someone's work. Most make things worse. Those who will not flip just stop. */
function soured({ exit }: PersonDef, strength: number): number {
  if (exit === "stiffed") {
    return 1 + (strength - 1) * UNPAID.strength;
  }
  return exit === "fall" || exit === "fades" ? 1 : 1 / strength;
}

/** What someone in office multiplies by, whatever it is they multiply. Once they turn, most divide by it instead. */
export function boost(state: GameState, def: PersonDef): number {
  if (!state.seats.includes(def.id)) {
    return 1;
  }
  const { level } = member(state, def.id);
  const full = strengthAt(def, level);
  const aged = def.exit === "fades" ? 1 - phase(state, def) : 0.5 + phase(state, def);
  const strength = changes(def) ? 1 + (full - 1) * aged : full;
  const place = standing(state, def.id);
  return place === "turned"
    ? soured(def, strength)
    : place === "unpaid"
      ? 1 + (strength - 1) * UNPAID.strength
      : strength;
}

/** How much more slowly someone's loyalty wears off, thanks to whoever is paying people off. */
function calm(state: GameState, id: string): number {
  return staff(state)
    .filter((def) => def.job.kind === "hush" && def.id !== id)
    .reduce((product, def) => product * boost(state, def), 1);
}

/** What the Cabinet divides the price of a property or an upgrade by. */
export function discount(state: GameState, item: "property" | "upgrade"): number {
  return cutters(state, item).reduce((product, def) => product * boost(state, def), 1);
}

const cutters = (state: GameState, item: "property" | "upgrade"): Array<PersonDef> =>
  staff(state).filter(
    ({ job }) => job.kind === "cuts" && (job.target === "all" || item === "property"),
  );

/** Notes that somebody was worth this much to you, which is what firing them later pays. */
export function thank(state: GameState, id: string, amount: number): GameState {
  return amount > 0 && standing(state, id) === "loyal"
    ? withMember(state, id, { earned: member(state, id).earned + amount })
    : state;
}

/** Thanks whoever cut a price for what they saved. */
function thankCutters(state: GameState, item: "property" | "upgrade", paid: number): GameState {
  return cutters(state, item).reduce(
    (current, def) => thank(current, def.id, paid * (boost(state, def) - 1)),
    state,
  );
}

/** Everything that multiplies some income now, from whatever source. */
function multipliers(state: GameState): ReadonlyArray<Modifier> {
  return [
    ...state.effects,
    ...openMechanics(state).flatMap((mechanic) => mechanic.modifiers?.(state) ?? []),
    ...staff(state).flatMap((def) =>
      def.job.kind === "boost" ? [{ target: def.job.target, multiplier: boost(state, def) }] : [],
    ),
  ];
}

/** What these kinds of income are multiplied by, all told. */
function multiplier(active: ReadonlyArray<Modifier>, ...targets: Array<EffectTarget>): number {
  return product(active, (target) => target === "all" || targets.includes(target));
}

const product = (
  active: ReadonlyArray<Modifier>,
  applies: (target: EffectTarget) => boolean,
): number =>
  active.reduce(
    (total, { target, multiplier: times }) => (applies(target) ? total * times : total),
    1,
  );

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
  const active = multipliers(state);
  const hands = staff(state)
    .filter(({ job }) => job.kind === "withdraw")
    .reduce((sum, { id }) => {
      const { level } = member(state, id);
      return sum + (standing(state, id) === "turned" ? -level : level);
    }, 0);
  const withdrawal = hands * face * multiplier(active, "withdrawal");
  const properties = mapProperties(
    (def) => state.properties[def.id].owned * yieldOf(state, def.id, active),
  );
  const own = Object.fromEntries(
    openMechanics(state).flatMap((mechanic) => {
      const { id } = mechanic.slot;
      const income = mechanic.income?.(state) ?? 0;
      const kinds = mechanic.rent ? ["property", id] : [id];
      return income === 0 ? [] : [[id, income * multiplier(active, ...kinds)]];
    }),
  );
  const perSecond = [...Object.values(properties), ...Object.values(own)].reduce(
    (sum, income) => sum + income,
    withdrawal / SECONDS_PER_WITHDRAWAL,
  );
  return {
    perClick:
      face * multiplier(active, "click") +
      clickShare(state) * Math.max(0, perSecond) * product(active, (target) => target === "click"),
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
export function worth(
  state: GameState,
  id: string,
  now = rates(state),
): Pick<Rates, "perSecond" | "perClick"> {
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

/** What everybody else in office multiplies a firing by. */
function applause(state: GameState, id: string): number {
  return staff(state)
    .filter((def) => def.job.kind === "bursts" && def.id !== id)
    .reduce((product, def) => product * boost(state, def), 1);
}

/** The burst of cash that firing someone pays, or that promoting them brings in over a while. */
export function severance(state: GameState, id: string): number {
  const { exit } = person(id);
  if (exit === "family") {
    return 0;
  }
  const turned = standing(state, id) === "turned";
  const share = turned ? SEVERANCE.turned : SEVERANCE.loyal;
  const bonus = exit === "promoted" ? TRANSITION.bonus : 1;
  return member(state, id).earned * share * bonus * applause(state, id);
}

/** What it costs when someone flips: everything they made you, up to a share of what you have. */
export function flipCost(state: GameState, id: string): number {
  return Math.min(state.cash * FLIP_LIMIT, member(state, id).earned);
}

export function propertyPrice(state: GameState, id: PropertyId): number {
  const def = PROPERTIES[id];
  const price = def.basePrice * def.priceRatio ** state.properties[id].owned;
  return toCents(price / discount(state, "property"));
}

/** Tolerates float drift, so fifty pennies always buy a 50 cent tenement. */
export function canAfford(state: GameState, price: number): boolean {
  return price <= ALL_THE_MONEY && state.cash + 1e-6 * Math.max(1, price) >= price;
}

export function earn(state: GameState, amount: number): GameState {
  return {
    ...state,
    cash: Math.min(ALL_THE_MONEY, Math.max(0, state.cash + amount)),
    lifetimeEarned: Math.min(ALL_THE_MONEY, state.lifetimeEarned + Math.max(0, amount)),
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

/** The jobs that show up in the income. The others are thanked for what they do as they do it. */
const EARNERS: ReadonlySet<Job["kind"]> = new Set(["withdraw", "boost", "sleep"]);

/** With more than two in office, they share the credit. Otherwise a full Cabinet would be paid out several times over. */
const SHARING = 2;

/** Notes what each loyal person added to some income. Whoever kept them quiet gets a share of it too. */
function credit(state: GameState, income: "perSecond" | "perClick", times = 1): GameState {
  const share = (times * SHARING) / Math.max(SHARING, state.seats.length);
  const now = rates(state);
  let total = 0;
  const credited = staff(state).reduce((current, { id, job }) => {
    if (standing(state, id) !== "loyal" || !EARNERS.has(job.kind)) {
      return current;
    }
    const added = Math.max(0, worth(state, id, now)[income]) * share;
    total += added;
    return thank(current, id, added);
  }, state);
  return staff(state)
    .filter(({ job }) => job.kind === "hush")
    .reduce(
      (current, def) => thank(current, def.id, total * Math.max(0, 1 - 1 / boost(state, def))),
      credited,
    );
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

/** Tells the other mechanics what became of someone, and how much Heat it is worth to those who care. */
const announce = (state: GameState, what: string, amount: number): GameState =>
  emit(state, { type: "mechanic", from: "cabinet", what, amount });

function vacate(state: GameState, id: string, away: number): GameState {
  const { level } = member(state, id);
  const cabinet = { ...state.cabinet, [id]: { level, earned: 0, served: 0, away } };
  return { ...withoutThem(state, id), cabinet };
}

/**
 * Empties the seat and pays out. Someone you never paid keeps it, and works on for nothing. Null
 * when they are not in it, or are family.
 */
export function fire(state: GameState, id: string): GameState | null {
  const { exit } = person(id);
  if (!state.seats.includes(id) || exit === "family" || standing(state, id) === "unpaid") {
    return null;
  }
  const pay = severance(state, id);
  const clapped = staff(state)
    .filter((def) => def.job.kind === "bursts" && def.id !== id)
    .reduce(
      (current, def) => thank(current, def.id, pay * Math.max(0, 1 - 1 / boost(state, def))),
      state,
    );
  if (exit === "stiffed") {
    const unpaid = withMember(earn(clapped, pay), id, { unpaid: UNPAID.seconds, earned: 0 });
    return announce(unpaid, "stiffed", TROUBLE.stiffed);
  }
  if (exit === "promoted") {
    const { seconds } = TRANSITION;
    const moved = withMember(vacate(clapped, id, AWAY_SECONDS.fired), id, {
      transition: { left: seconds, perSecond: pay / seconds },
    });
    return announce(emit(moved, { type: "fire", person: id }), "promoted", 0);
  }
  const gone = vacate(earn(clapped, pay), id, AWAY_SECONDS.fired);
  return announce(emit(gone, { type: "fire", person: id }), "fired", TROUBLE.fired);
}

/** Sends somebody in office to jail for something you did. Null when they are not there to blame. */
export function blame(state: GameState, id: string): GameState | null {
  return isToBlame(state, id)
    ? announce(vacate(state, id, AWAY_SECONDS.jailed), "took-the-fall", TROUBLE.fall)
    : null;
}

/** Family cannot be blamed, and neither can anybody who is not being paid. */
export const isToBlame = (state: GameState, id: string): boolean =>
  state.seats.includes(id) && person(id).exit !== "family" && standing(state, id) !== "unpaid";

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
export function yieldOf(state: GameState, id: PropertyId, active = multipliers(state)): number {
  return (
    PROPERTIES[id].baseIncome *
    statesBonus(state) *
    upgraded(state, id) *
    multiplier(active, "property", id)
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
  const thanked = thankCutters(built, "property", propertyPrice(state, id));
  return emit(gild(thanked, nextSite(state, id).state), { type: "buy", property: id });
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
        price: (PROPERTIES[id].basePrice * next.cost) / discount(state, "upgrade"),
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
  const better = {
    ...paid,
    properties: { ...paid.properties, [id]: { ...property, upgrades: property.upgrades + 1 } },
  };
  return emit(thankCutters(better, "upgrade", next?.price ?? 0), {
    type: "upgrade",
    property: id,
  });
}

/** Buys the era's signature purchase, which starts the next era. */
export function closeEra(state: GameState): GameState | null {
  const { signature } = era(state.era);
  const paid = signature ? spend(state, signature.price) : null;
  return paid && moveOn(paid);
}

/** Starts the next era. Null in the last one. */
export function moveOn(state: GameState): GameState | null {
  const next = ERAS[eraIndex(state.era) + 1];
  if (!next) {
    return null;
  }
  const moved = { ...state, era: next.id, eraStarts: [...state.eraStarts, state.seconds] };
  return emit(retire(moved), { type: "era", era: next.id });
}

/** Sees off anyone who did not live to see this era, or did not last that long, with what firing them would have paid. Then brings in any new chairs. */
function retire(state: GameState): GameState {
  const leaving = staff(state).filter((def) => !isAround(def, state.era));
  const cleared = leaving.reduce(
    (current, { id }) => announce(vacate(earn(current, severance(state, id)), id, 0), "retired", 0),
    state,
  );
  const more = Math.max(0, seatsIn(state.era) - cleared.seats.length);
  return more > 0
    ? { ...cleared, seats: [...cleared.seats, ...Array.from({ length: more }, () => null)] }
    : cleared;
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
    ...PEOPLE.filter((def) => isAround(def, state.era)).map(({ id }) => ({
      id,
      price: personPrice(state, id),
      buy: (from: GameState) => hire(from, id),
    })),
    ...openMechanics(state).flatMap((mechanic) => mechanic.purchases?.(state) ?? []),
  ];
}

/** Moves someone in office on by this much. The hushed age more slowly. */
function age(state: GameState, id: string, seconds: number): GameState {
  const def = person(id);
  const { served, unpaid } = member(state, id);
  if (unpaid !== undefined) {
    return withMember(state, id, { unpaid: Math.max(0, unpaid - seconds) });
  }
  const loyal = standing(state, id) === "loyal";
  const now = served + seconds / (loyal ? calm(state, id) : 1);
  const aged = withMember(state, id, { served: now });
  const { habit } = def;
  const times =
    habit && loyal ? Math.floor(now / habit.every) - Math.floor(served / habit.every) : 0;
  return habit && times > 0 ? announce(aged, habit.what, habit.amount * times) : aged;
}

/** Lets time pass for someone who has left. A promotion keeps paying for a while. */
function rest(state: GameState, id: string, seconds: number): GameState {
  const { away, transition } = member(state, id);
  const rested = withMember(state, id, { away: Math.max(0, away - seconds) });
  if (!transition) {
    return rested;
  }
  const left = Math.max(0, transition.left - seconds);
  const { perSecond } = transition;
  const paid = earn(rested, perSecond * (transition.left - left));
  return withMember(paid, id, { transition: left > 0 ? { left, perSecond } : undefined });
}

/** Moves everyone's clock on, and lets anyone who has sweated long enough go the way they will. */
function serve(state: GameState, seconds: number, watching: boolean): GameState {
  const aged = Object.keys(state.cabinet).reduce(
    (current, id) =>
      current.seats.includes(id)
        ? age(current, id, watching ? seconds : 0)
        : rest(current, id, seconds),
    state,
  );
  return staff(aged)
    .filter(({ id }) => standing(aged, id) !== "loyal" && secondsLeft(aged, id) <= DRIFT)
    .reduce((current, def) => end(current, def), aged);
}

/** What comes of waiting too long. */
function end(state: GameState, { id, exit, trouble = TROUBLE.flipped }: PersonDef): GameState {
  if (exit === "stiffed") {
    return announce(vacate(state, id, AWAY_SECONDS.collapsed), "collapsed", 0);
  }
  if (exit === "fall") {
    const paid = earn(state, member(state, id).earned * SEVERANCE.loyal);
    return announce(vacate(paid, id, AWAY_SECONDS.jailed), "took-the-fall", TROUBLE.fall);
  }
  const cash = state.cash - flipCost(state, id);
  const flipped = vacate({ ...state, cash }, id, AWAY_SECONDS.flipped);
  return announce(emit(flipped, { type: "flip", person: id }), "flipped", trouble);
}

/** Seconds until someone who gets better or worse with time does. */
function nextPhase(state: GameState, def: PersonDef): number {
  if (!changes(def) || standing(state, def.id) !== "loyal") {
    return Infinity;
  }
  const next = ((phase(state, def) * PHASES + 1) / PHASES) * def.shelfLife;
  return Math.max(SHORTEST_STEP, next - member(state, def.id).served) * calm(state, def.id);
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
      ...staff(current).flatMap((def) =>
        watching ? [secondsLeft(current, def.id), nextPhase(current, def)] : [],
      ),
      ...openMechanics(current).map((mechanic) =>
        Math.max(SHORTEST_STEP, mechanic.nextChange?.(current, watching) ?? Infinity),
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
