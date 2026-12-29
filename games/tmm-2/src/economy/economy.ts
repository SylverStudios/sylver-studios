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
  ASKS,
  AWAY_SECONDS,
  canGo,
  exitOf,
  FLIP_LIMIT,
  isAround,
  person,
  placesIn,
  RAISE,
  START,
  SECONDS_PER_WITHDRAWAL,
  SEVERANCE,
  sweatFor,
  TRANSITION,
  UNPAID,
  UNSEEN,
} from "./cronies.ts";
import type { Job, PersonDef } from "./cronies.ts";
import { era, ERAS, eraIndex, FIRST_ERA, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { GameEvent, Modifier, Slice } from "./mechanic.ts";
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
  /** Seconds at work since they were last hired. */
  served: number;
  /** What they have made you since they were hired. Stops growing once they turn. */
  earned: number;
  /** How many raises they have had since they were hired. */
  raises: number;
  /** Seconds until someone who has left will take your call again. */
  away: number;
  /** Seconds until someone you have stopped paying collapses. */
  unpaid?: number | undefined;
  /** What is still coming in after a promotion. */
  transition?: { left: number; perSecond: number } | undefined;
}

/** Whoever has left in this era, and whether you fired them or they went first. */
export interface Gone {
  id: string;
  how: "fired" | "left";
}

/**
 * Loyal people help. People who have turned cost you, and most will flip if you keep them. The unpaid
 * work on at half strength. Those who are gone belong to another era, or have yet to turn up in this one.
 */
export type Standing = "loyal" | "turned" | "unpaid" | "available" | "away" | "gone";

export interface GameState {
  cash: number;
  lifetimeEarned: number;
  clicks: number;
  mintTier: number;
  /** By person id. Someone you never hired may be missing. */
  cronies: Readonly<Record<string, Crony>>;
  /** Who works for him now, by person id, in the order they were hired. */
  working: ReadonlyArray<string>;
  /** Everybody who has left in this era, and how they went the first time. They may be back by now. */
  gone: ReadonlyArray<Gone>;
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
  /** What one withdrawal by whoever works the trust fund brings in. Negative once they have turned. */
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

const NEW: Crony = { served: 0, earned: 0, raises: 0, away: 0 };

export function cronyOf(state: GameState, id: string): Crony {
  return state.cronies[id] ?? NEW;
}

/** Whether somebody has turned up in this era: they were there from the start, or you bought what they come with, or they have already worked in it. */
export function isHere(state: GameState, def: PersonDef): boolean {
  const thing = def.comes?.[state.era];
  return (
    isAround(def, state.era) &&
    (thing === undefined ||
      state.gone.some(({ id }) => id === def.id) ||
      openMechanics(state).some((mechanic) => mechanic.owns?.(state, thing) === true))
  );
}

export function standing(state: GameState, id: string): Standing {
  const def = person(id);
  const { served, away, unpaid } = cronyOf(state, id);
  if (!state.working.includes(id)) {
    return isHere(state, def) ? (away > 0 ? "away" : "available") : "gone";
  }
  if (unpaid !== undefined) {
    return "unpaid";
  }
  return served < def.shelfLife - DRIFT ? "loyal" : "turned";
}

/** How long until someone at work turns or, once they have, until they flip. Some never do. */
export function secondsLeft(state: GameState, id: string): number {
  const def = person(id);
  const { served, unpaid } = cronyOf(state, id);
  if (unpaid !== undefined) {
    return unpaid;
  }
  if (standing(state, id) !== "turned") {
    return Math.max(0, def.shelfLife - served);
  }
  return exitOf(def) === "fades" ? Infinity : Math.max(0, def.shelfLife + sweatFor(def) - served);
}

/** Keeps a mechanic that is always about to change from stopping the clock. */
const SHORTEST_STEP = 0.05;

/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;

function withCrony(state: GameState, id: string, patch: Partial<Crony>): GameState {
  return { ...state, cronies: { ...state.cronies, [id]: { ...cronyOf(state, id), ...patch } } };
}

/** Everybody who could be hired now or once they are back: those who can start today first, and newcomers before old hands. */
export const candidates = (state: GameState): ReadonlyArray<PersonDef> =>
  around(state.era)
    .filter((def) => !state.working.includes(def.id) && isHere(state, def))
    .toSorted(
      (a, b) =>
        cronyOf(state, a.id).away - cronyOf(state, b.id).away ||
        eraIndex(b.opens) - eraIndex(a.opens),
    );

/** Those who work for him now. */
export function workingCronies(state: GameState): Array<PersonDef> {
  return state.working.map(person);
}

export const isFull = (state: GameState): boolean => state.working.length >= placesIn(state.era);

/** Some people get better or worse with time, in this many steps, so that no single frame matters. */
const PHASES = 10;

const fades = (def: PersonDef): boolean => exitOf(def) === "fades";
const changes = (def: PersonDef): boolean =>
  fades(def) || (def.job.kind === "boost" && def.job.over === "grows");

/** Absorbs the float drift that would put a person a whole phase behind. */
const phase = (state: GameState, { id, shelfLife }: PersonDef): number =>
  Math.min(PHASES, Math.floor((cronyOf(state, id).served / shelfLife) * PHASES + DRIFT)) / PHASES;

const whole = (amount: number): number => Math.round(amount + DRIFT);

/** How much more something is than it would be, in whole percents, which is what is printed: +15% of income, or -5% off a price. */
export const percentOf = ({ kind }: Job, strength: number): number =>
  whole((kind === "cuts" ? 1 / strength - 1 : strength - 1) * 100);

export const isBurst = (job: Job): boolean => job.kind === "boost" && job.burst === true;

/** What to multiply by, or divide a price by, for so many percent. */
const timesOf = ({ kind }: Job, percent: number): number =>
  kind === "cuts" ? 1 / (1 + percent / 100) : 1 + percent / 100;

/**
 * What the job is worth after so many raises, before a grudge changes it. `aged` is the share of the bonus
 * that somebody has now if time changes it. It is always whole percents, so that the figure on the row is
 * exactly what they do, and every raise moves it by one at least. A burst starts with all of its bonus and goes up in whole times instead.
 */
export const strengthOf = ({ job }: PersonDef, raises = 0, aged = 1): number => {
  if (aged === 0) {
    return 1;
  }
  const bonus =
    job.kind === "withdraw" ? 1 : (job.times - 1) * (isBurst(job) ? 1 : START.share) * aged;
  const step = isBurst(job) ? 100 : 1;
  let [percent, more, next] = [0, 1, RAISE.adds];
  for (let i = 0; i <= raises; i++) {
    const exact = job.kind === "cuts" ? (1 - 1 / (1 + bonus * more)) * 100 : bonus * more * 100;
    percent = Math.max(percent + step, whole(exact / step) * step);
    more += next;
    next *= RAISE.then;
  }
  return job.kind === "withdraw"
    ? percent / 100
    : timesOf(job, job.kind === "cuts" ? -percent : percent);
};

/** What it says when they are hired. */
export const hiredLine = (def: PersonDef): readonly [title: string, note: string] => {
  const [title, note] = def.hired;
  const strength = strengthOf(def);
  return [
    title,
    note.replace("{times}", String(strength)).replace("{more}", `${percentOf(def.job, strength)}%`),
  ];
};

/** What turning does to someone's work. Most make things worse. Those who will not flip just stop. */
function soured(def: PersonDef, strength: number): number {
  switch (exitOf(def)) {
    case "stiffed":
      return 1 + (strength - 1) * UNPAID.strength;
    case "fall":
    case "fades":
      return 1;
    default:
      return 1 / strength;
  }
}

/** What someone at work multiplies by, whatever it is they multiply. Once they turn, most divide by it instead. */
export function boost(state: GameState, def: PersonDef): number {
  if (!state.working.includes(def.id)) {
    return 1;
  }
  const aged = fades(def) ? 1 - phase(state, def) : 0.5 + phase(state, def);
  const { raises } = cronyOf(state, def.id);
  const strength = strengthOf(def, raises, changes(def) ? aged : 1);
  const place = standing(state, def.id);
  const now =
    place === "turned"
      ? soured(def, strength)
      : place === "unpaid"
        ? 1 + (strength - 1) * UNPAID.strength
        : strength;
  return timesOf(def.job, percentOf(def.job, now));
}

const cutters = (state: GameState, item: "property" | "upgrade"): ReadonlyArray<PersonDef> =>
  workingCronies(state).filter(
    ({ job }) => job.kind === "cuts" && (job.target === "all" || item === "property"),
  );

/** What his people divide the price of a property or an upgrade by. */
export const discount = (state: GameState, item: "property" | "upgrade"): number =>
  cutters(state, item).reduce((product, def) => product * boost(state, def), 1);

/** Notes that somebody was worth this much to you, which is what firing them later pays. */
const thank = (state: GameState, id: string, amount: number): GameState =>
  amount > 0 && standing(state, id) === "loyal"
    ? withCrony(state, id, { earned: cronyOf(state, id).earned + amount })
    : state;

/** Thanks whoever cut the price of something for what they saved. */
export const thankCutters = (
  state: GameState,
  item: "property" | "upgrade",
  paid: number,
): GameState =>
  cutters(state, item).reduce(
    (current, def) => thank(current, def.id, paid * (boost(state, def) - 1)),
    state,
  );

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
  const hands = workingCronies(state)
    .filter(({ job }) => job.kind === "withdraw")
    .reduce((sum, def) => {
      const strength = strengthOf(def, cronyOf(state, def.id).raises);
      return sum + (standing(state, def.id) === "turned" ? -strength : strength);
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

/** What hiring somebody would add to your income this minute. */
export function wouldAdd(state: GameState, id: string): Pick<Rates, "perSecond" | "perClick"> {
  const without = withoutThem(state, id);
  const { away: _, ...fresh } = NEW;
  const hired = withCrony({ ...without, working: [...without.working, id] }, id, {
    ...fresh,
    unpaid: undefined,
  });
  return worth(hired, id);
}

const toCents = (amount: number): number => Math.round(amount * 100) / 100;

/** The clicks in a second that count as money he is making, when somebody asks for a share of it. */
const CLICKS = 3;

/** What he makes in a second. Whatever only lasts a while is left out, and everybody is taken halfway through their stay, so that a price follows what he has built and not the moment. */
function takings(state: GameState): number {
  const { perSecond, perClick } = rates({
    ...state,
    effects: state.effects.filter(({ secondsLeft: left }) => left === null),
    cronies: Object.fromEntries(
      state.working.map((id) => [
        id,
        {
          ...cronyOf(state, id),
          served: canGo(person(id)) ? person(id).shelfLife / 2 : 0,
          unpaid: undefined,
        },
      ]),
    ),
  });
  return Math.max(0, perSecond) + perClick * CLICKS;
}

/** What somebody adds to everything he makes, as a share of it. */
function adds(state: GameState, def: PersonDef, plain: number): number {
  const { job, id } = def;
  if (job.kind === "cuts") {
    return (strengthOf(def) - 1) * UNSEEN.cuts;
  }
  if (job.kind === "bursts") {
    return UNSEEN.bursts * START.share;
  }
  const withThem = {
    ...state,
    working: [...state.working, id],
    cronies: { ...state.cronies, [id]: NEW },
  };
  return plain > 0 ? Math.max(0, takings(withThem) / plain - 1) : 0;
}

const twoFigures = (amount: number): number => Math.max(0.01, Number(amount.toPrecision(2)));

/** The price to hire someone now, for the first time or again: a share of what they will add while they stay. */
export function personPrice(state: GameState, id: string): number {
  const def = person(id);
  const all = takings(state);
  const without = state.working.includes(id) ? withoutThem(state, id) : state;
  const plain = without === state ? all : takings(without);
  const stay = canGo(def) ? def.shelfLife : ASKS.forever;
  const seconds = Math.min(ASKS.most, adds(without, def, plain) * stay * ASKS.share);
  return twoFigures(all * seconds);
}

/** What the next raise costs. Null for those who have had them all, or who are in no position to ask. */
export const raisePrice = (state: GameState, id: string): number | null =>
  standing(state, id) === "loyal" && cronyOf(state, id).raises < RAISE.most
    ? twoFigures(personPrice(state, id) * RAISE.price)
    : null;

/** What everybody else at work multiplies a firing by. */
function applause(state: GameState, id: string): number {
  return workingCronies(state)
    .filter((def) => def.job.kind === "bursts" && def.id !== id)
    .reduce((product, def) => product * boost(state, def), 1);
}

/** The burst of cash that firing someone pays, or that promoting them brings in over a while. */
export function severance(state: GameState, id: string): number {
  const def = person(id);
  if (!state.working.includes(id) || !canGo(def) || standing(state, id) === "unpaid") {
    return 0;
  }
  const share = standing(state, id) === "turned" ? SEVERANCE.turned : SEVERANCE.loyal;
  const bonus = exitOf(def) === "promoted" ? TRANSITION.bonus : 1;
  return cronyOf(state, id).earned * share * bonus * applause(state, id);
}

/** What it costs when someone flips: everything they made you, up to a share of what you have. */
export const flipCost = (state: GameState, id: string): number =>
  Math.min(state.cash * FLIP_LIMIT, cronyOf(state, id).earned);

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
    : workingCronies(state)
        .filter(({ id }) => standing(state, id) === "loyal")
        .reduce((seconds, { wakes = 1 }) => seconds * wakes, DOZE.after);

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

/** With more than two at work, they share the credit. Otherwise a full row would be paid out several times over. */
const SHARING = 2;

/** Notes what each loyal person added to some income. The others are thanked for what they do as they do it. */
function credit(
  state: GameState,
  now: Rates,
  income: "perSecond" | "perClick",
  times = 1,
): GameState {
  const share = (times * SHARING) / Math.max(SHARING, placesIn(state.era));
  return workingCronies(state)
    .filter(({ job }) => job.kind === "withdraw" || job.kind === "boost")
    .reduce(
      (current, { id }) =>
        standing(state, id) === "loyal"
          ? thank(current, id, worth(state, id, now)[income] * share)
          : current,
      state,
    );
}

export function click(state: GameState): GameState {
  const now = rates(state);
  const paid = earn(credit(state, now, "perClick"), now.perClick);
  const clicked = emit({ ...paid, clicks: state.clicks + 1, idle: 0 }, { type: "click" });
  return isAsleep(state) ? emit(clicked, { type: "awake" }) : clicked;
}

/** Hires somebody. Null when the check would bounce, when they are not taking calls, or when there is no place for them. */
export function hire(state: GameState, id: string): GameState | null {
  if (standing(state, id) !== "available" || isFull(state)) {
    return null;
  }
  const paid = spend(state, personPrice(state, id));
  return (
    paid &&
    emit(withCrony({ ...paid, working: [...paid.working, id] }, id, NEW), {
      type: "hire",
      person: id,
    })
  );
}

/** Makes somebody at work better at it, for as long as they stay. Null when they have had enough, or the check would bounce. */
export function raise(state: GameState, id: string): GameState | null {
  const price = raisePrice(state, id);
  const paid = price === null ? null : spend(state, price);
  return paid && withCrony(paid, id, { raises: cronyOf(paid, id).raises + 1 });
}

/** Tells the other mechanics what became of someone, and how much Heat it is worth to those who care. */
const announce = (
  state: GameState,
  who: string,
  what: string,
  { amount = 0, paid = 0 } = {},
): GameState => emit(state, { type: "mechanic", from: "cronies", what, amount, who, paid });

const leave = (state: GameState, id: string, how: Gone["how"]): GameState =>
  withCrony(
    {
      ...withoutThem(state, id),
      gone: state.gone.some((each) => each.id === id) ? state.gone : [...state.gone, { id, how }],
    },
    id,
    { earned: 0, raises: 0, away: AWAY_SECONDS.left, unpaid: undefined },
  );

/** Somebody else fires them: they are gone as soon as the clock moves again. It costs him nothing. */
export const dismiss = (state: GameState, id: string): GameState =>
  state.working.includes(id) && canGo(person(id))
    ? withCrony(state, id, { served: person(id).shelfLife + sweatFor(person(id)), earned: 0 })
    : state;

/**
 * Fires someone and pays out, whenever you like. Someone you never paid keeps their place, and works on for
 * nothing. Null for those who can never go, and while he has something to decide.
 */
export function fire(state: GameState, id: string): GameState | null {
  const def = person(id);
  const place = standing(state, id);
  if ((place !== "loyal" && place !== "turned") || !canGo(def) || isHeld(state)) {
    return null;
  }
  const paid = severance(state, id);
  const clapped = workingCronies(state)
    .filter((each) => each.job.kind === "bursts" && each.id !== id)
    .reduce(
      (current, each) => thank(current, each.id, paid * Math.max(0, 1 - 1 / boost(state, each))),
      state,
    );
  const fired: GameEvent = { type: "fire", person: id };
  if (exitOf(def) === "stiffed") {
    const unpaid = withCrony(earn(clapped, paid), id, { unpaid: UNPAID.seconds, earned: 0 });
    return announce(emit(unpaid, fired), id, "stiffed", { paid });
  }
  if (exitOf(def) === "promoted") {
    const { seconds } = TRANSITION;
    const moved = withCrony(leave(clapped, id, "fired"), id, {
      transition: { left: seconds, perSecond: paid / seconds },
    });
    return announce(emit(moved, fired), id, "promoted", { paid });
  }
  return announce(emit(leave(earn(clapped, paid), id, "fired"), fired), id, "fired", { paid });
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

/** Sees off anyone who did not live to see this era, or did not last that long, with what firing them would have paid. Everybody else stays at work. */
function retire(state: GameState): GameState {
  return state.working
    .filter((id) => !isAround(person(id), state.era))
    .reduce<GameState>(
      (current, id) => {
        const paid = severance(state, id);
        return announce(withoutThem(earn(current, paid), id), id, "retired", { paid });
      },
      { ...state, gone: [] },
    );
}

/** Moves someone at work on by this much. */
function age(state: GameState, { id, habit }: PersonDef, seconds: number): GameState {
  const { served, unpaid } = cronyOf(state, id);
  if (unpaid !== undefined) {
    return withCrony(state, id, { unpaid: Math.max(0, unpaid - seconds) });
  }
  const now = served + seconds;
  const aged = withCrony(state, id, { served: now });
  const times =
    habit && standing(state, id) === "loyal"
      ? Math.floor(now / habit.every) - Math.floor(served / habit.every)
      : 0;
  return habit && times > 0
    ? announce(aged, id, habit.what, { amount: habit.amount * times })
    : aged;
}

/** Lets time pass for someone who has left. A promotion keeps paying for a while. */
function rest(state: GameState, id: string, seconds: number): GameState {
  const { away, transition } = cronyOf(state, id);
  if (away === 0 && !transition) {
    return state;
  }
  const rested = withCrony(state, id, { away: Math.max(0, away - seconds) });
  if (!transition) {
    return rested;
  }
  const { perSecond } = transition;
  const left = Math.max(0, transition.left - seconds);
  return withCrony(earn(rested, perSecond * (transition.left - left)), id, {
    transition: left > 0 ? { left, perSecond } : undefined,
  });
}

/** Moves everyone's clock on, and lets anyone who has sweated long enough go the way they will. */
function serve(state: GameState, seconds: number): GameState {
  const aged = Object.keys(state.cronies).reduce(
    (current, id) =>
      state.working.includes(id) ? age(current, person(id), seconds) : rest(current, id, seconds),
    state,
  );
  return state.working
    .filter((id) => standing(aged, id) !== "loyal" && secondsLeft(aged, id) <= DRIFT)
    .reduce(end, aged);
}

/** What comes of waiting too long. */
function end(state: GameState, id: string): GameState {
  const exit = exitOf(person(id));
  if (exit === "stiffed") {
    return announce(leave(state, id, "left"), id, "collapsed");
  }
  if (exit === "fall") {
    const paid = cronyOf(state, id).earned * SEVERANCE.loyal;
    const left = leave(earn(state, paid), id, "left");
    const spared = left.working.reduce(
      (current, each) => withCrony(current, each, { served: 0 }),
      left,
    );
    return announce(spared, id, "jailed", { paid });
  }
  const paid = flipCost(state, id);
  const flipped = withCrony(leave({ ...state, cash: state.cash - paid }, id, "left"), id, {
    away: AWAY_SECONDS.flipped,
  });
  return announce(emit(flipped, { type: "flip", person: id }), id, "flipped", { paid });
}

/** Seconds until someone who gets better or worse with time does. */
function nextPhase(state: GameState, def: PersonDef): number {
  if (!changes(def) || standing(state, def.id) !== "loyal") {
    return Infinity;
  }
  const next = ((phase(state, def) * PHASES + 1) / PHASES) * def.shelfLife;
  return Math.max(SHORTEST_STEP, next - cronyOf(state, def.id).served);
}

const withoutTurned = (state: GameState): GameState => ({
  ...state,
  working: state.working.filter((id) => standing(state, id) !== "turned"),
});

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
 * Runs passive income, splitting the span wherever a timed effect runs out or someone turns or
 * flips. While nobody is watching, or he has something to decide, loyalty does not wear off, and those who have turned do nothing.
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
    );
    const income = rates(serving ? current : withoutTurned(current));
    const paid: GameState = {
      ...earn(
        credit(current, serving ? income : rates(current), "perSecond", span),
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
      seconds: current.seconds + (watching ? span : 0),
    };
    const moved = openMechanics(paid).reduce(
      (aged, mechanic) => mechanic.advance?.(aged, span, watching) ?? aged,
      serving ? serve(paid, span) : paid,
    );
    current = tires ? tire(current, moved, span) : moved;
    left -= span;
  }
  return current;
}
