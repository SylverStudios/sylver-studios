import {
  array,
  boolean,
  finite,
  integer,
  maxValue,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  string,
  transform,
} from "valibot";
import { PROPERTIES } from "../../economy/balance.ts";
import type { PropertyId } from "../../economy/balance.ts";
import { person } from "../../economy/cabinet.ts";
import { addEffect, canAfford, earn, rates, spend } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import type { EraId } from "../../economy/eras.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import { grift } from "../grift/model.ts";
import { hush } from "../posting/model.ts";
import cases from "./cases.json";

export interface Fact {
  text: string;
  date: string;
  sources: ReadonlyArray<string>;
}

export interface Quote {
  text: string;
  date: string;
  source: string;
}

/**
 * What a case does to him if it lands: a judgment takes cash, a freeze stops his best property, a
 * gag shuts the phone up, a day in court halves everything, and the last one turns the base on him.
 */
export type Penalty = "judgment" | "freeze" | "gag" | "court" | "base";

/** Something he was really in trouble for. `cases.json` holds them in the order they happened. */
export interface Case {
  id: string;
  name: string;
  eras: ReadonlyArray<string>;
  number: string;
  /** What the number counts. */
  means: string;
  /** How much Heat it brings when it is only in the news. */
  heat: number;
  fact: Fact;
  /** What he said about it. Missing where nobody has found anything. */
  answer?: Quote;
  /** Only the big ones have one. */
  penalty?: string;
  /** What really became of it once he won in 2024. */
  dropped?: Fact;
  /** He got paid for this one. */
  pays?: boolean;
  /** Shouting FAKE NEWS makes this one worse, as it did. */
  stubborn?: boolean;
  aftermath?: Quote;
  voice?: string;
}

export const CASES: ReadonlyArray<Case> = cases;

/** The order the big ones come in. One that has been through court goes to the back. */
const DOCKET: Readonly<Partial<Record<EraId, ReadonlyArray<string>>>> = {
  "first-term": ["trump-university", "impeachment-1", "twitter-ban", "impeachment-2", "foundation"],
  exile: [
    "documents",
    "georgia-mugshot",
    "gag-order",
    "hush-money",
    "civil-fraud",
    "carroll-2",
    "jan-6-indictment",
  ],
  "second-term": ["epstein", "tariffs-struck", "impeachment-3"],
  "golden-age": ["tariffs-struck", "impeachment-3", "carroll-2", "epstein"],
};

export const FULL = 100;
/** A case goes away if Heat is this low when the shouting stops. */
export const SAFE = 70;
/** Where Heat settles once a case has landed. */
export const SPENT = 20;
/** What the base adds to grifts, and to posts, at full Heat. */
export const LOVE = { grifts: 1, posts: 0.1 };
/** What it takes off his properties at full Heat. Banks and golf tours read the news too. */
export const SHUN = { most: 0.45 };
/** When a stubborn case lands, the base pays this instead. */
const SULK = 0.5;

/** Seconds to answer a case before it lands. */
export const ANSWER = 14;
/** Seconds of shouting, and how long before anyone will listen to it again. */
export const SHOUT = { seconds: 5, rest: 40 };
/** Heat each shout takes off, and how much of that is left each time he does it again. */
const SHOUTS = { first: 2.4, wears: 0.82, least: 0.6 };
/** Each postponement makes the penalty this much bigger. */
export const DELAY = { seconds: 40, grows: 1.5, most: 3 };
/** What lawyers take off, and what they cost: a share of his fortune, dearer the first few times. */
export const LAWYERS = { cools: 30, share: 0.012, dearer: 1.5, dearest: 3 };
/** Nobody can sue him for more than this many seconds' income, whatever he once made. */
const FORTUNE = 1200;
/** Heat from things that are not cases. */
const SOURCES = { post: 4, fire: 3, flip: 6, start: 12, visitor: 2 };
/** Seconds between one case in the news and the next. */
const NEWS = { first: 7, every: 45 };
/** How bad each penalty is, before postponements. */
export const PENALTIES = {
  /** A share of his fortune. */
  judgment: 0.025,
  freeze: 30,
  gag: 45,
  court: 20,
  base: 40,
};
/** Half of what comes in goes to whoever he owes. */
const GARNISH = 0.5;
/** Seconds of income that a mug shot sells. */
const MERCH = 12;

export const IMMUNITY = { opens: "exile", price: 1.5e17, spares: 0.5 } as const;

const amount = pipe(number(), finite(), minValue(0));
const count = pipe(number(), finite(), integer(), minValue(0));
const since = (initial: number) => optional(amount, initial);
const tally = optional(count, 0);

const file = object({
  /** The case. */
  id: string(),
  /** Seconds left to answer it, or until it comes back. */
  seconds: amount,
  /** How many times bigger the penalty has grown. */
  size: amount,
  delays: count,
});

const goesToCourt = (id: string): boolean =>
  isPenalty(CASES.find((each) => each.id === id)?.penalty);

/** Only a case that can go to court. A save that names another has none. */
const called = pipe(
  nullable(file),
  transform((saved) => (saved && goesToCourt(saved.id) ? saved : null)),
);
const reported = pipe(
  nullable(string()),
  transform((saved) => (CASES.some(({ id }) => id === saved) ? saved : null)),
);

type Trouble = {
  heat: number;
  trial: File | null;
  pending: File | null;
  shouting: number;
  rest: number;
  shouts: number;
  bills: number;
  owed: number;
  frozen: string | null;
  frozenFor: number;
  court: number;
  sulk: number;
  immune: boolean;
  news: number;
  inNews: string | null;
  heard: ReadonlyArray<string>;
  tried: ReadonlyArray<string>;
  landed: number;
  settled: number;
  buried: number;
  delays: number;
  dropped: number;
};

const START: Trouble = {
  heat: 0,
  trial: null,
  pending: null,
  shouting: 0,
  rest: 0,
  shouts: 0,
  bills: 0,
  owed: 0,
  frozen: null,
  frozenFor: 0,
  court: 0,
  sulk: 0,
  immune: false,
  news: NEWS.first,
  inNews: null,
  heard: [],
  tried: [],
  landed: 0,
  settled: 0,
  buried: 0,
  delays: 0,
  dropped: 0,
};

export const heat = defineSlot(
  "heat",
  START,
  object({
    heat: optional(pipe(amount, maxValue(FULL)), 0),
    /** The case he must answer now. */
    trial: optional(called, null),
    /** The one he has put off. Heat stays full until it comes back. */
    pending: optional(called, null),
    /** Seconds of shouting left, and seconds until it would work again. */
    shouting: since(0),
    rest: since(0),
    /** Times he has shouted it down this run. It wears off. */
    shouts: tally,
    /** Lawyers paid this era. The next era's have not heard about the last ones. */
    bills: tally,
    /** What is left of a judgment that he could not pay at once. */
    owed: since(0),
    frozen: optional(nullable(string()), null),
    frozenFor: since(0),
    court: since(0),
    sulk: since(0),
    immune: optional(boolean(), false),
    /** Seconds until the next case is in the news, and the last one that was. */
    news: since(NEWS.every),
    inNews: optional(reported, null),
    heard: optional(array(string()), []),
    tried: optional(
      pipe(
        array(string()),
        transform((ids) => ids.filter(goesToCourt)),
      ),
      [],
    ),
    /** How cases have ended, ever. */
    landed: tally,
    settled: tally,
    buried: tally,
    delays: tally,
    dropped: tally,
  }),
);

/** A case in front of him, or put off. */
export type File = { id: string; seconds: number; size: number; delays: number };

export function dossier(id: string): Case {
  const found = CASES.find((each) => each.id === id);
  if (!found) {
    throw new Error(`Nobody ever sued him over ${id}`);
  }
  return found;
}

const isPenalty = (name: string | undefined): name is Penalty =>
  name !== undefined && Object.hasOwn(PENALTIES, name);

export function penaltyOf(id: string): Penalty {
  const { penalty } = dossier(id);
  if (!isPenalty(penalty)) {
    throw new Error(`${id} never went to court`);
  }
  return penalty;
}

const isProperty = (id: string): id is PropertyId => Object.hasOwn(PROPERTIES, id);

/** The property that earns nothing for now. */
export function frozenProperty(state: GameState): PropertyId | null {
  const { frozen, frozenFor } = heat.of(state);
  return frozen !== null && frozenFor > 0 && isProperty(frozen) ? frozen : null;
}

/** What the base multiplies grifts or a post by. */
export function love(state: GameState, what: keyof typeof LOVE): number {
  const { heat: now, sulk } = heat.of(state);
  return sulk > 0 ? SULK : 1 + (LOVE[what] * now) / FULL;
}

/** What respectable people multiply his properties by. */
export const shunned = (state: GameState): number => 1 - (SHUN.most * heat.of(state).heat) / FULL;

/** How much one shout takes off. */
export const shoutPower = (state: GameState): number =>
  Math.max(SHOUTS.least, SHOUTS.first * SHOUTS.wears ** heat.of(state).shouts);

/** What a court thinks he has: all he ever made, or 20 minutes of what comes in if that is less. */
const fortune = (state: GameState): number =>
  Math.min(state.lifetimeEarned, Math.max(0, rates(state).perSecond) * FORTUNE);

export function lawyerPrice(state: GameState): number {
  const { bills, trial, pending } = heat.of(state);
  const size = trial?.size ?? pending?.size ?? 1;
  const serious = trial || pending ? 2 : 1;
  return Math.max(
    1000,
    fortune(state) *
      LAWYERS.share *
      LAWYERS.dearer ** Math.min(LAWYERS.dearest, bills) *
      size *
      serious,
  );
}

/** The next big case: the first this era has not tried yet, or whichever was tried longest ago. */
export function nextTrial(state: GameState): string {
  const { tried } = heat.of(state);
  const docket = DOCKET[state.era] ?? DOCKET["golden-age"]!;
  const order = (id: string): number => tried.lastIndexOf(id);
  return docket.reduce((best, id) => (order(id) < order(best) ? id : best));
}

/** The next case for the news: one he has not heard yet, and not the one about to be tried. */
function nextNews(state: GameState): string | null {
  const { heard, tried } = heat.of(state);
  const soon = nextTrial(state);
  const fresh = CASES.filter(
    ({ id, eras, penalty }) =>
      eras.includes(state.era) &&
      id !== soon &&
      !heard.includes(id) &&
      !tried.includes(id) &&
      !penalty,
  );
  const again = CASES.filter(
    ({ id, eras, penalty }) => eras.includes(state.era) && id !== soon && !penalty,
  );
  const { inNews } = heat.of(state);
  return (fresh[0] ?? again.find(({ id }) => id !== inNews) ?? again[0])?.id ?? null;
}

/** Turns it down. A case that has been called still has to be answered. */
export const cool = (state: GameState, by: number): GameState =>
  heat.put(state, { heat: Math.max(0, heat.of(state).heat - by) });

/** Turns it up. At full, the next big case is in front of him. */
export function raise(state: GameState, by: number): GameState {
  const { heat: now, trial, pending } = heat.of(state);
  const hotter = heat.put(state, { heat: Math.min(FULL, now + by) });
  if (now + by < FULL || trial || pending) {
    return hotter;
  }
  const id = nextTrial(state);
  return heat.put(hotter, {
    trial: { id, seconds: ANSWER, size: 1, delays: 0 },
    tried: [...heat.of(state).tried, id],
    shouting: 0,
  });
}

/** Tells the others how the last case in `tried` ended. */
const announce = (state: GameState, what: "landed" | "settled" | "buried" | "dropped"): GameState =>
  emit(state, { type: "mechanic", from: "heat", what });

/** Pays them to make it go away. Settles a case that is waiting, or just cools things down. */
export function payLawyers(state: GameState): GameState | null {
  const { heat: now, trial, pending, bills, settled } = heat.of(state);
  const paid = now > 0 ? spend(state, lawyerPrice(state)) : null;
  if (!paid) {
    return null;
  }
  const case_ = trial ?? pending;
  const cooled = heat.put(paid, {
    heat: Math.max(0, now - LAWYERS.cools),
    trial: null,
    pending: null,
    shouting: 0,
    bills: bills + 1,
    settled: settled + (case_ ? 1 : 0),
  });
  return case_ ? announce(cooled, "settled") : cooled;
}

export const canDelay = (state: GameState): boolean => {
  const { trial, shouting } = heat.of(state);
  return trial !== null && shouting === 0 && trial.delays < DELAY.most;
};

/** Puts it off. Heat stays full, so the base keeps paying, and the penalty grows. */
export function postpone(state: GameState): GameState | null {
  const { trial, delays } = heat.of(state);
  if (!trial || !canDelay(state)) {
    return null;
  }
  return heat.put(state, {
    trial: null,
    pending: {
      id: trial.id,
      seconds: DELAY.seconds,
      size: trial.size * DELAY.grows,
      delays: trial.delays + 1,
    },
    delays: delays + 1,
  });
}

export function canShout(state: GameState): boolean {
  const { heat: now, trial, pending, shouting, rest } = heat.of(state);
  return shouting === 0 && !pending && now > 0 && (trial !== null || rest === 0);
}

/** He starts shouting. Every press after this one counts. */
export function startShouting(state: GameState): GameState | null {
  return canShout(state) ? heat.put(state, { shouting: SHOUT.seconds }) : null;
}

/** One more FAKE NEWS. It cools everything but the one case that it never worked on. */
export function shout(state: GameState): GameState | null {
  const { heat: now, trial, shouting } = heat.of(state);
  if (shouting <= 0) {
    return null;
  }
  if (trial && dossier(trial.id).stubborn) {
    return heat.put(state, { trial: { ...trial, size: Math.min(4, trial.size + 0.05) } });
  }
  return heat.put(state, { heat: Math.max(0, now - shoutPower(state)) });
}

function stopShouting(state: GameState): GameState {
  const { heat: now, trial, shouts, buried } = heat.of(state);
  const quiet = heat.put(state, { shouting: 0, rest: SHOUT.rest, shouts: shouts + 1 });
  if (!trial) {
    return quiet;
  }
  return now <= SAFE
    ? announce(heat.put(quiet, { trial: null, buried: buried + 1 }), "buried")
    : land(quiet, trial);
}

function bestProperty(state: GameState): PropertyId | null {
  const { properties } = rates(state);
  const best = Object.values(PROPERTIES).reduce((a, b) =>
    properties[b.id] > properties[a.id] ? b : a,
  );
  return properties[best.id] > 0 ? best.id : null;
}

/** What a judgment comes to. */
export const judgment = (state: GameState, size: number): number =>
  fortune(state) * PENALTIES.judgment * size * spared(state);

export const spared = (state: GameState): number => (heat.of(state).immune ? IMMUNITY.spares : 1);

/** The penalty, at last. */
const land = (state: GameState, file: File): GameState => announce(punish(state, file), "landed");

function punish(state: GameState, { id, size }: File): GameState {
  const { landed, owed } = heat.of(state);
  const { pays } = dossier(id);
  const over = heat.put(state, {
    heat: SPENT,
    trial: null,
    pending: null,
    shouting: 0,
    landed: landed + 1,
  });
  const penalty = penaltyOf(id);
  const long = penalty === "judgment" ? 0 : PENALTIES[penalty] * size * spared(state);
  switch (penalty) {
    case "judgment": {
      const due = owed + judgment(state, size);
      const now = Math.min(state.cash, due);
      return heat.put({ ...over, cash: state.cash - now }, { owed: due - now });
    }
    case "freeze": {
      const sold = pays ? earn(over, Math.max(0, rates(state).perSecond) * MERCH) : over;
      const frozen = bestProperty(state);
      return heat.put(sold, { frozen, frozenFor: frozen ? long : 0 });
    }
    case "gag":
      return hush(over, long);
    case "court":
      return heat.put(over, { court: long });
    case "base":
      return heat.put(over, { sulk: long });
  }
}

export function buyImmunity(state: GameState): GameState | null {
  if (heat.of(state).immune || !reached(state.era, IMMUNITY.opens)) {
    return null;
  }
  const paid = spend(state, IMMUNITY.price);
  return paid && heat.put(paid, { immune: true });
}

/** Whatever comes in while he owes goes half to them. The modifier has already kept it from him. */
function garnish(state: GameState, withheld: number): GameState {
  const { owed } = heat.of(state);
  return owed > 0 ? heat.put(state, { owed: Math.max(0, owed - Math.max(0, withheld)) }) : state;
}

/** The base puts more money behind a post the more trouble he is in. */
function cheerOn(state: GameState): GameState {
  const post = state.effects.find(({ id }) => id === "posting");
  return post
    ? addEffect(state, {
        ...post,
        multiplier: Math.round(post.multiplier * love(state, "posts") * 10) / 10,
      })
    : state;
}

function newEra(state: GameState, era: EraId): GameState {
  const fresh = heat.put(state, { bills: 0 });
  if (era === "first-term") {
    const { collapses } = grift.of(state);
    return heat.put(fresh, { heat: Math.min(SPENT, SOURCES.start + collapses) });
  }
  const { trial, pending, dropped } = heat.of(state);
  const open = trial ?? pending;
  return era === "second-term" && open && dossier(open.id).dropped
    ? announce(
        heat.put(fresh, { heat: 0, trial: null, pending: null, dropped: dropped + 1 }),
        "dropped",
      )
    : fresh;
}

function react(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case "click":
      return garnish(state, rates(state).perClick);
    case "fire":
      /** A promotion is the clean way out. */
      return person(event.person).exit === "promoted" ? state : raise(state, SOURCES.fire);
    case "flip":
      return raise(state, SOURCES.flip);
    case "era":
      return newEra(state, event.era);
    case "mechanic":
      if (event.from === "posting" && event.what === "posted") {
        return raise(cheerOn(state), SOURCES.post * (event.amount ?? 1));
      }
      if (event.from === "grift" && event.what === "collapsed") {
        return raise(state, event.amount ?? 0);
      }
      if (event.from === "visitors" && event.what === "heated") {
        return raise(state, SOURCES.visitor * (event.amount ?? 1));
      }
      if (event.from === "visitors" && event.what === "cooled") {
        return cool(state, SOURCES.visitor * (event.amount ?? 1));
      }
      return state;
    default:
      return state;
  }
}

/** The next case turns up in the news. */
function report(state: GameState): GameState {
  const id = nextNews(state);
  if (!id) {
    return heat.put(state, { news: NEWS.every });
  }
  const { heard } = heat.of(state);
  return raise(
    heat.put(state, { news: NEWS.every, inNews: id, heard: [...heard, id] }),
    dossier(id).heat,
  );
}

const CLOCKS = ["rest", "frozenFor", "court", "sulk"] as const;

function advance(before: GameState, seconds: number, watching: boolean): GameState {
  const paid = garnish(before, rates(before).perSecond * seconds);
  if (!watching) {
    return paid;
  }
  const slice = heat.of(paid);
  const left = (clock: number): number => {
    const rest = clock - seconds;
    return rest > 1e-6 ? rest : 0;
  };
  let state = heat.put(paid, {
    ...Object.fromEntries(CLOCKS.map((clock) => [clock, left(slice[clock])])),
    frozen: left(slice.frozenFor) > 0 ? slice.frozen : null,
  });
  if (slice.shouting > 0) {
    const shouting = left(slice.shouting);
    state = heat.put(state, { shouting });
    return shouting === 0 ? stopShouting(state) : state;
  }
  if (slice.trial) {
    const trial = { ...slice.trial, seconds: left(slice.trial.seconds) };
    return trial.seconds === 0 ? land(state, trial) : heat.put(state, { trial });
  }
  if (slice.pending) {
    const pending = { ...slice.pending, seconds: left(slice.pending.seconds) };
    return pending.seconds === 0
      ? heat.put(state, { pending: null, trial: { ...pending, seconds: ANSWER } })
      : heat.put(state, { pending });
  }
  const news = left(slice.news);
  return news === 0 ? report(state) : heat.put(state, { news });
}

/** Three shouts every half second: a sensible player, with a sensible finger. */
const HITS = 3;

function autoplay(state: GameState): GameState {
  const { trial, shouting } = heat.of(state);
  if (shouting > 0) {
    return Array.from({ length: HITS }).reduce<GameState>((now) => shout(now) ?? now, state);
  }
  if (!trial) {
    return state;
  }
  const reach = (HITS / 0.5) * SHOUT.seconds * shoutPower(state);
  if (!dossier(trial.id).stubborn && reach > FULL - SAFE) {
    return startShouting(state) ?? state;
  }
  const bill = lawyerPrice(state);
  if (bill < judgment(state, trial.size) && canAfford(state, bill)) {
    return payLawyers(state) ?? state;
  }
  return state;
}

export default defineMechanic(heat, {
  unlock: "first-term",
  modifiers(state) {
    const { owed, court } = heat.of(state);
    const frozen = frozenProperty(state);
    return [
      { target: "grift", multiplier: love(state, "grifts") },
      { target: "property", multiplier: shunned(state) },
      ...(owed > 0 ? [{ target: "all", multiplier: GARNISH }] : []),
      ...(court > 0 ? [{ target: "all", multiplier: GARNISH }] : []),
      ...(frozen ? [{ target: frozen, multiplier: 0 }] : []),
    ];
  },
  nextChange(state, watching) {
    const slice = heat.of(state);
    const clocks = [
      ...(watching
        ? [
            ...CLOCKS.map((clock) => slice[clock]),
            slice.shouting,
            slice.trial?.seconds ?? 0,
            slice.pending?.seconds ?? 0,
          ]
        : []),
      slice.owed > 0 ? slice.owed / Math.max(1e-9, rates(state).perSecond) : 0,
    ];
    return Math.min(...clocks.filter((clock) => clock > 0), Infinity);
  },
  advance,
  react,
  keep: ({ landed, settled, buried, delays, dropped }) => ({
    ...heat.initial,
    landed,
    settled,
    buried,
    delays,
    dropped,
  }),
  autoplay,
});
