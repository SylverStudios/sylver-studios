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
  around,
  chanceFor,
  isAround,
  leavingOf,
  priceIn,
  PATIENCE,
  PAYOFF,
  canGo,
  person,
  CHAIRS,
  SECONDS_PER_WITHDRAWAL,
  stayOf,
} from "./cronies.ts";
import type { PersonDef } from "./cronies.ts";
import { era, ERAS, eraIndex, FIRST_ERA, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { Modifier, Slice } from "./mechanic.ts";
import { emit, isHeld, isShowing, mechanics, openMechanics } from "./mechanics.ts";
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

export interface Crony {
  /** Seconds at work since they were hired. */
  served: number;
}

/** Whoever has left in this era, and whether you fired them or they went first. */
export interface Gone {
  id: string;
  how: "fired" | "left";
}

/** Firing somebody pays best while their `chance` is open. Those who are `gone` do not come back in this era. */
export type Standing = "working" | "chance" | "available" | "gone";

export interface GameState {
  cash: number;
  lifetimeEarned: number;
  clicks: number;
  mintTier: number;
  /** By person id. Someone you never hired may be missing. */
  cronies: Readonly<Record<string, Crony>>;
  /** Who works for him now, by person id, in the order they were hired. */
  working: ReadonlyArray<string>;
  /** Who has left in this era, the latest last. */
  gone: ReadonlyArray<Gone>;
  /** Who has stood at the door in vain, and how often, and for how long whoever is there now has. */
  line: { turns: Readonly<Record<string, number>>; seconds: number };
  properties: Record<PropertyId, PropertyState>;
  /** Names of the states that have turned gold, in order. */
  gilded: ReadonlyArray<string>;
  effects: ReadonlyArray<Effect>;
  era: EraId;
  /** Seconds played this run, not counting time away. */
  seconds: number;
  /** Seconds since the player last did anything. Reading is not doing anything. */
  idle: number;
  /** When each era so far began, in seconds played. */
  eraStarts: ReadonlyArray<number>;
  /** Each mechanic's own state by id, read and written through its slot. */
  mechanics: Readonly<Record<string, Slice>>;
}

export interface Rates {
  perClick: number;
  /** What one withdrawal by whoever works the trust fund brings in. */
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
    cronies: {},
    working: [],
    gone: [],
    line: { turns: {}, seconds: 0 },
    properties: estate(),
    gilded: [],
    effects: [],
    era: FIRST_ERA,
    seconds: 0,
    idle: 0,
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

export function cronyOf(state: GameState, id: string): Crony {
  return state.cronies[id] ?? { served: 0 };
}

export function standing(state: GameState, id: string): Standing {
  const def = person(id);
  if (!state.working.includes(id)) {
    return isAround(def, state.era) && !state.gone.some((each) => each.id === id)
      ? "available"
      : "gone";
  }
  return def.family || cronyOf(state, id).served < stayOf(def, state.era) - DRIFT
    ? "working"
    : "chance";
}

/** How long until you can fire somebody or, once you can or if you never can, until they leave. */
export function secondsLeft(state: GameState, id: string): number {
  const def = person(id);
  const { served } = cronyOf(state, id);
  const stay = stayOf(def, state.era);
  return standing(state, id) === "chance"
    ? Math.max(0, stay + chanceFor(def) - served)
    : Math.max(0, stay - served);
}

/** Keeps a mechanic that is always about to change from stopping the clock. */
const SHORTEST_STEP = 0.05;

/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;

function withCrony(state: GameState, id: string, patch: Partial<Crony>): GameState {
  return { ...state, cronies: { ...state.cronies, [id]: { ...cronyOf(state, id), ...patch } } };
}

const turnsOf = ({ line }: GameState, { id }: PersonDef): number => line.turns[id] ?? 0;

/** Everyone of this era who has yet to be hired: cheapest first, but whoever has stood at the door in vain goes behind the others. */
const waiting = (state: GameState): Array<PersonDef> =>
  around(state.era)
    .filter(({ id }) => standing(state, id) === "available")
    .toSorted(
      (a, b) =>
        turnsOf(state, a) - turnsOf(state, b) || priceIn(a, state.era) - priceIn(b, state.era),
    );

/** Whoever is at the door, and whoever comes after them. */
export function applicants(state: GameState) {
  const [offered, next] = waiting(state);
  return { ...(offered && { offered }), ...(next && { next }) };
}

/** Those who work for him now. */
export function workingCronies(state: GameState): Array<PersonDef> {
  return state.working.map(person);
}

/** Whether every chair is taken. An old save may have more people than chairs, and they all stay. */
export const isFull = (state: GameState): boolean =>
  workingCronies(state).filter((def) => canGo(def, state.era)).length >= CHAIRS;

/** Whether somebody has to be fired before this one can start. */
export const needsChair = (state: GameState, id: string): boolean =>
  canGo(person(id), state.era) && isFull(state);

/** Nobody waits forever where there is no chair for them, or no money while somebody cheaper is waiting. */
function queue(state: GameState, seconds: number): GameState {
  const { turns, seconds: stood } = state.line;
  const [offered, ...others] = waiting(state);
  const price = offered ? personPrice(state, offered.id) : 0;
  const inVain =
    offered !== undefined &&
    others.length > 0 &&
    (needsChair(state, offered.id) ||
      (!has(state, price) && others.some(({ id }) => personPrice(state, id) < price)));
  if (!inVain) {
    return stood === 0 ? state : { ...state, line: { turns, seconds: 0 } };
  }
  return stood + seconds < PATIENCE - DRIFT
    ? { ...state, line: { turns, seconds: stood + seconds } }
    : {
        ...state,
        line: { turns: { ...turns, [offered.id]: turnsOf(state, offered) + 1 }, seconds: 0 },
      };
}

/** You have asked whoever is at the door to wait while you make up your mind. */
export const askToWait = (state: GameState): GameState => ({
  ...state,
  line: { ...state.line, seconds: 0 },
});

/** Some people get better with time, in this many steps, so that no single frame matters. */
const PHASES = 10;

const grows = ({ job }: PersonDef): boolean => job.kind === "boost" && job.over === "grows";

/** Absorbs the float drift that would put a person a whole phase behind. */
const phase = (state: GameState, def: PersonDef): number =>
  Math.min(
    PHASES,
    Math.floor((cronyOf(state, def.id).served / stayOf(def, state.era)) * PHASES + DRIFT),
  ) / PHASES;

/** What the job is worth, before time makes it any better. */
export const strengthOf = ({ job }: PersonDef): number => (job.kind === "withdraw" ? 1 : job.times);

/** What someone at work multiplies by, whatever it is they multiply. */
export function boost(state: GameState, def: PersonDef): number {
  if (!state.working.includes(def.id)) {
    return 1;
  }
  const full = strengthOf(def);
  return grows(def) ? 1 + (full - 1) * (0.5 + phase(state, def)) : full;
}

/** What his people divide the price of a property or an upgrade by. */
export const discount = (state: GameState, item: "property" | "upgrade"): number =>
  workingCronies(state)
    .filter(({ job }) => job.kind === "cuts" && (job.target === "all" || item === "property"))
    .reduce((product, def) => product * boost(state, def), 1);

/** Everything that multiplies some income now, from whatever source. */
function multipliers(state: GameState): ReadonlyArray<Modifier> {
  return [
    ...state.effects,
    ...openMechanics(state).flatMap((mechanic) => mechanic.modifiers?.(state) ?? []),
    ...workingCronies(state).flatMap((def) =>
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
  const hands = workingCronies(state).filter(({ job }) => job.kind === "withdraw").length;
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
  return { ...state, working: state.working.filter((each) => each !== id) };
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

/** The price to hire someone now. */
export const personPrice = ({ era }: GameState, id: string): number => priceIn(person(id), era);

/** What everybody else at work multiplies a firing by. */
function applause(state: GameState, id: string): number {
  return workingCronies(state)
    .filter((def) => def.job.kind === "bursts" && def.id !== id)
    .reduce((product, def) => product * boost(state, def), 1);
}

/** The burst of cash that firing someone pays, in what you make in a second: the longer they served and the longer you dare to wait, the more it is. Too early, it is not much. */
export function severance(state: GameState, id: string): number {
  const def = person(id);
  if (!state.working.includes(id) || !canGo(def, state.era)) {
    return 0;
  }
  const ripe = standing(state, id) === "chance";
  const waited = ripe ? 1 - secondsLeft(state, id) / chanceFor(def) : 0;
  const share = ripe ? PAYOFF.opens + (PAYOFF.closes - PAYOFF.opens) * waited : PAYOFF.early;
  const served = Math.max(ripe ? PAYOFF.least : 0, cronyOf(state, id).served);
  return rates(state).perSecond * served * share * applause(state, id);
}

export function propertyPrice(state: GameState, id: PropertyId): number {
  const def = PROPERTIES[id];
  const price = def.basePrice * def.priceRatio ** state.properties[id].owned;
  return toCents(price / discount(state, "property"));
}

/** Whether he has got it. Tolerates float drift, so fifty pennies always buy a 50 cent tenement. */
export const has = (state: GameState, price: number): boolean =>
  price <= ALL_THE_MONEY && state.cash + 1e-6 * Math.max(1, price) >= price;

/** How long he can be left alone before he is asleep, and how long before that it begins to show. */
export const DOZE = { after: 30, shows: 10 };

/** How long before he is asleep. Behind a card he does not fall asleep, but nothing waits for an answer longer than that. */
export const staysAwake = (state: GameState): number =>
  isHeld(state)
    ? DOZE.after
    : workingCronies(state).reduce((seconds, { wakes = 1 }) => seconds * wakes, DOZE.after);

/** How long until everything stands still, if nobody does anything. Never before the first press of a new game. */
export function untilStill(state: GameState): number {
  const left = state.clicks === 0 ? Infinity : staysAwake(state) - state.idle;
  return left > DRIFT ? left : 0;
}

/** Whether everything has stopped, because he is asleep or because a card has been left unanswered. */
export const isStill = (state: GameState): boolean => untilStill(state) === 0;

/** Whether he has been left alone for so long that he is asleep. Only pressing him wakes him. */
export const isAsleep = (state: GameState): boolean => isStill(state) && !isHeld(state);

/** The player has done something. */
export const rouse = (state: GameState): GameState =>
  state.idle === 0 ? state : { ...state, idle: 0 };

/** Whether he can buy something now. Nothing is for sale while there is something to decide, or while he is asleep. */
export function canAfford(state: GameState, price: number): boolean {
  return has(state, price) && !isHeld(state) && !isStill(state);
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

export function click(state: GameState): GameState {
  const { perClick } = rates(state);
  const paid = earn(state, perClick);
  const clicked = emit({ ...paid, clicks: state.clicks + 1, idle: 0 }, { type: "click" });
  return isAsleep(state) ? emit(clicked, { type: "awake" }) : clicked;
}

/**
 * Hires whoever is at the door. Null for anybody else, or when the check would bounce, or while there is
 * no chair for them. `instead` is fired first, to make room, and what that pays helps to pay for this.
 */
export function hire(state: GameState, id: string, instead?: string): GameState | null {
  const room = instead === undefined ? state : fire(state, instead);
  if (!room || applicants(state).offered?.id !== id || needsChair(room, id)) {
    return null;
  }
  const paid = spend(room, personPrice(state, id));
  return (
    paid &&
    emit(
      withCrony(
        { ...paid, working: [...paid.working, id], line: { ...paid.line, seconds: 0 } },
        id,
        { served: 0 },
      ),
      { type: "hire", person: id },
    )
  );
}

/** Tells the other mechanics what became of someone, and how much Heat it is worth to those who care. */
const announce = (
  state: GameState,
  who: string,
  what: string,
  { amount = 0, paid = 0 } = {},
): GameState => emit(state, { type: "mechanic", from: "cronies", what, amount, who, paid });

const leave = (state: GameState, id: string, how: Gone["how"]): GameState => ({
  ...withoutThem(state, id),
  gone: [...state.gone, { id, how }],
});

/** Somebody else fires them: they walk out as soon as the clock moves again. */
export const dismiss = (state: GameState, id: string): GameState =>
  state.working.includes(id)
    ? withCrony(state, id, { served: stayOf(person(id), state.era) + chanceFor(person(id)) })
    : state;

/** Fires someone and pays out, whenever you like. Null for those who can never go, and while he has something to decide. */
export function fire(state: GameState, id: string): GameState | null {
  if (!state.working.includes(id) || !canGo(person(id), state.era) || isHeld(state)) {
    return null;
  }
  const paid = severance(state, id);
  const gone = leave(earn(state, paid), id, "fired");
  return announce(emit(gone, { type: "fire", person: id }), id, "fired", { paid });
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
  return emit(better, {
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

/** Sees off anyone who did not live to see this era, or did not last that long. It pays nothing. The others can be hired again, for what they want now. Only those who can never go stay at work. */
function retire(state: GameState): GameState {
  const around = state.working.filter((id) => isAround(person(id), state.era));
  const staying = around.filter((id) => person(id).shelfLife === Infinity);
  const start = staying.reduce<GameState>((current, id) => withCrony(current, id, { served: 0 }), {
    ...state,
    working: state.working.filter((id) => staying.includes(id) || !around.includes(id)),
    gone: [],
    line: { turns: {}, seconds: 0 },
  });
  return state.working
    .filter((id) => !around.includes(id))
    .reduce((current, id) => announce(withoutThem(current, id), id, "retired"), start);
}

/** Moves someone at work on by this much. */
function age(state: GameState, def: PersonDef, seconds: number): GameState {
  const { id, habit } = def;
  const { served } = cronyOf(state, id);
  const now = served + seconds;
  const aged = withCrony(state, id, { served: now });
  const times = habit ? Math.floor(now / habit.every) - Math.floor(served / habit.every) : 0;
  return habit && times > 0
    ? announce(aged, id, habit.what, { amount: habit.amount * times })
    : aged;
}

/** Moves everyone's clock on, and lets go of anyone who has waited long enough to be fired, or never could be. */
function serve(state: GameState, seconds: number): GameState {
  const aged = workingCronies(state).reduce((current, def) => age(current, def, seconds), state);
  return state.working
    .filter((id) => secondsLeft(aged, id) <= DRIFT)
    .reduce(
      (current, id) =>
        announce(
          emit(leave(current, id, "left"), { type: "walk", person: id }),
          id,
          leavingOf(person(id), state.era)?.how === "jail" ? "jailed" : "left",
        ),
      aged,
    );
}

/** Seconds until someone who gets better with time does. */
function nextPhase(state: GameState, def: PersonDef): number {
  if (!grows(def) || standing(state, def.id) !== "working") {
    return Infinity;
  }
  const next = ((phase(state, def) * PHASES + 1) / PHASES) * stayOf(def, state.era);
  return Math.max(SHORTEST_STEP, next - cronyOf(state, def.id).served);
}

/** Counts how long he has been left alone. A new card to answer wakes him up for a while. */
function tire(before: GameState, after: GameState, seconds: number): GameState {
  if (isHeld(after) && !isHeld(before)) {
    return rouse(after);
  }
  // Whoever kept him awake may have just left. It still shows before he is gone.
  const sooner = staysAwake(after) < staysAwake(before);
  const most = sooner ? Math.max(0, staysAwake(after) - DOZE.shows) : Infinity;
  const later = { ...after, idle: Math.min(most, after.idle + seconds) };
  return isAsleep(later) ? emit(later, { type: "asleep" }) : later;
}

/**
 * Runs passive income, splitting the span wherever a timed effect runs out or someone leaves or
 * can be fired. While nobody is watching, or he has something to decide, they all stay where they are.
 * All of it stops where he falls asleep, unless he `dozes` not at all, as behind the curtain.
 */
export function advance(
  state: GameState,
  seconds: number,
  { watching = true, dozes = true }: { watching?: boolean; dozes?: boolean } = {},
): GameState {
  let current = state;
  let left = Math.max(0, seconds);
  while (left > 0 && !isStill(current)) {
    const tires = dozes && current.clicks > 0 && !(watching && isShowing(current));
    const serving = watching && !isHeld(current);
    const span = Math.min(
      left,
      tires ? untilStill(current) : Infinity,
      ...current.effects.map((effect) => effect.secondsLeft ?? Infinity),
      ...workingCronies(current).flatMap((def) =>
        serving ? [secondsLeft(current, def.id), nextPhase(current, def)] : [],
      ),
      ...openMechanics(current).map((mechanic) =>
        Math.max(SHORTEST_STEP, mechanic.nextChange?.(current, watching) ?? Infinity),
      ),
      serving ? Math.max(SHORTEST_STEP, PATIENCE - current.line.seconds) : Infinity,
    );
    const income = rates(current);
    const paid: GameState = {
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
      seconds: current.seconds + (watching ? span : 0),
    };
    const moved = openMechanics(paid).reduce(
      (aged, mechanic) => mechanic.advance?.(aged, span, watching) ?? aged,
      serving ? queue(serve(paid, span), span) : paid,
    );
    current = tires ? tire(current, moved, span) : moved;
    left -= span;
  }
  return current;
}
