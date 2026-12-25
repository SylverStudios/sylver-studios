import {
  array,
  boolean,
  finite,
  integer,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  record,
  string,
  transform,
} from "valibot";
import {
  addEffect,
  canAfford,
  discount,
  earn,
  has,
  moveOn,
  rates,
  spend,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { defineMechanic, defineSlot } from "../economy/mechanic.ts";
import { emit } from "../economy/mechanics.ts";
import { chance, UNDRAWN, visitors } from "../mechanics/visitors/slot.ts";
import {
  ADMIRED,
  AFTER_VISITOR,
  CLICKS,
  COUNT,
  GARNISH,
  LAST_ERA,
  OPENS_AFTER,
  PLAYED,
  QUIET,
  ROWS,
  SLIP_COST,
} from "./balance.ts";
import type { RowDef, RowId } from "./balance.ts";
import { dilemmaOf, outcomeFor } from "./dilemmas.ts";
import type { Answer, Dilemma, Effects, Outcome } from "./dilemmas.ts";
import { finaleOf, isThing, THINGS, thingOf, thingsOf } from "./facts.ts";
import usMap from "../content/us-map.json";
import type { Thing } from "./facts.ts";

/** Something being built. It is paid for already. One at a time in each row. */
export type Job = { thing: string; left: number };

/** What he said to a dilemma, and which of its outcomes came of it. */
export type Said = { thing: string; answer: number; outcome: number };

/** The dilemma on the table. Everything it may cost is settled when it opens, so waiting changes nothing. */
type Open = {
  thing: string;
  /** What he was making in a second. */
  rate: number;
  /** Where work would stop, or null when there is no work left to stop. */
  row: string | null;
  said: { answer: number; outcome: number } | null;
};

/** The count, from the moment he has said what he had to say about it. */
type Count = {
  /** What he was making in a second. Holding on is paid for by it. */
  rate: number;
  seconds: number;
  /** By state, how many seconds of it have come off, and for how many he has held it down. */
  peeled: Record<string, number>;
  held: Record<string, number>;
  /** Which one he is holding down now. */
  holding: string | null;
  /** Seconds since the last one went. */
  after: number;
};

export type News = { n: number; thing: string };

type Works = {
  /** Decides how every dilemma comes out. Drawn once for each new game. */
  seed: number;
  done: ReadonlyArray<string>;
  /** By row, or "finale". */
  jobs: Record<string, Job>;
  /** Seconds that work has stopped for in a row. */
  stops: Record<string, number>;
  /** What a thing pays, as a share of what it used to, where that has changed. */
  shares: Record<string, number>;
  /** Finished things with something to decide, in the order they were finished. */
  waiting: ReadonlyArray<string>;
  open: Open | null;
  /** Seconds before another dilemma may open. */
  quiet: number;
  answers: ReadonlyArray<Said>;
  bankruptcies: number;
  count: Count | null;
  /** It is past noon on January 20. */
  left: boolean;
  /** What has just been finished, for the screen. */
  news: ReadonlyArray<News>;
  told: number;
  /** How long it took, once it is over. */
  won: number | null;
  /** The best time so far, in seconds, for as many eras as there were then. */
  best: { seconds: number; eras: number } | null;
};

const START: Works = {
  seed: UNDRAWN,
  done: [],
  jobs: {},
  stops: {},
  shares: {},
  waiting: [],
  open: null,
  quiet: 0,
  answers: [],
  bankruptcies: 0,
  count: null,
  left: false,
  news: [],
  told: 0,
  won: null,
  best: null,
};

const amount = pipe(number(), finite(), minValue(0));
const whole = pipe(number(), integer(), minValue(0));
const amounts = optional(record(string(), amount), {});

const isSaid = ({ thing, answer, outcome }: Said): boolean =>
  dilemmaOf(thing)?.answers[answer]?.outcomes[outcome] !== undefined;

const known = array(string());
const said = object({ thing: string(), answer: whole, outcome: whole });
const open = object({
  thing: string(),
  rate: amount,
  row: nullable(string()),
  said: nullable(object({ answer: whole, outcome: whole })),
});

const count = object({
  rate: amount,
  seconds: amount,
  peeled: amounts,
  held: amounts,
  /** Nobody is holding anything when a game is opened. */
  holding: optional(
    pipe(
      nullable(string()),
      transform(() => null),
    ),
    null,
  ),
  after: amount,
});

export const works = defineSlot<Works>(
  "works",
  START,
  object({
    seed: optional(whole, UNDRAWN),
    done: optional(
      pipe(
        known,
        transform((ids) => ids.filter(isThing)),
      ),
      [],
    ),
    jobs: optional(
      pipe(
        record(string(), object({ thing: string(), left: amount })),
        transform((jobs) =>
          Object.fromEntries(Object.entries(jobs).filter(([, { thing }]) => isThing(thing))),
        ),
      ),
      {},
    ),
    stops: amounts,
    shares: amounts,
    waiting: optional(
      pipe(
        known,
        transform((ids) => ids.filter((id) => dilemmaOf(id) !== undefined)),
      ),
      [],
    ),
    open: optional(
      pipe(
        nullable(open),
        transform((each) =>
          each &&
          dilemmaOf(each.thing) &&
          (!each.said || isSaid({ ...each.said, thing: each.thing }))
            ? each
            : null,
        ),
      ),
      null,
    ),
    quiet: optional(amount, 0),
    answers: optional(
      pipe(
        array(said),
        transform((all) => all.filter(isSaid)),
      ),
      [],
    ),
    bankruptcies: optional(whole, 0),
    count: optional(nullable(count), null),
    left: optional(boolean(), false),
    /** Whatever was on its way to the screen when the game closed is old news. */
    news: optional(
      pipe(
        array(object({})),
        transform((): ReadonlyArray<News> => []),
      ),
      [],
    ),
    told: optional(whole, 0),
    won: optional(nullable(amount), null),
    /** A time for fewer eras than there are now is not one to beat. */
    best: optional(
      pipe(
        nullable(object({ seconds: amount, eras: optional(whole, 2) })),
        transform((best) => (best?.eras === PLAYED.length ? best : null)),
      ),
      null,
    ),
  }),
);

const STATE_NAMES = new Set(usMap.states);
const isState = (name: string): boolean => STATE_NAMES.has(name);

/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;
const REMEMBERED = 24;
export const FINALE = "finale";
/** A row, or whatever ends the era. */
export type Order = RowId | typeof FINALE;

export const isDone = (state: GameState, id: string): boolean => works.of(state).done.includes(id);

interface Progress {
  done: number;
  of: number;
}

/** How many of an era's things are his, out of how many. */
export function progress(state: GameState, era: EraId = state.era): Progress {
  const all = thingsOf(era);
  return { done: all.filter(({ id }) => isDone(state, id)).length, of: all.length };
}

const rowDef = (id: RowId): RowDef => ROWS.find((row) => row.id === id)!;

/** The next thing in a row, whether or not work on it has begun. Null once the row is finished. */
export function nextIn(state: GameState, which: Order): Thing | null {
  const list =
    which === FINALE
      ? [finaleOf(state.era)].filter((each) => each !== undefined)
      : THINGS.filter(({ row }) => row === which);
  return list.find(({ id }) => !isDone(state, id)) ?? null;
}

/** Whether a row is in the shop now. The last thing comes when the rest is finished, and everything has been decided. */
export function isOpen(state: GameState, which: Order): boolean {
  const { won, waiting, open: card } = works.of(state);
  if (won !== null || !nextIn(state, which)) {
    return false;
  }
  const { done, of } = progress(state);
  if (which === FINALE) {
    return done === of - 1 && waiting.length === 0 && card === null;
  }
  const { era, after } = rowDef(which);
  return era === state.era && done >= after;
}

/** What ends the era, while it stands finished and the era has not ended yet. */
export function admired(state: GameState): Thing | null {
  const last = works.of(state).jobs[FINALE];
  return last && last.left <= ADMIRED ? thingOf(last.thing) : null;
}

export const jobIn = (state: GameState, which: Order): Job | null =>
  works.of(state).jobs[which] ?? null;

/** Seconds until work goes on in a row. */
export const stopFor = (state: GameState, which: string): number =>
  works.of(state).stops[which] ?? 0;

/** What a thing costs now, with whoever gets him a discount. */
export const priceOf = (state: GameState, { price }: Thing): number =>
  price / discount(state, "property");

/** While there is something to decide, or the outcome is still on the table, nothing is for sale. */
export const isHeld = (state: GameState): boolean => works.of(state).open !== null;

/** What he could pay to have started now. */
export function canOrder(state: GameState, which: Order): boolean {
  const next = nextIn(state, which);
  return (
    next !== null &&
    isOpen(state, which) &&
    !jobIn(state, which) &&
    stopFor(state, which) === 0 &&
    canAfford(state, priceOf(state, next))
  );
}

/** Pays for the next thing in a row, and has the work started. */
export function order(state: GameState, which: Order): GameState | null {
  const next = nextIn(state, which);
  const paid = next && canOrder(state, which) ? spend(state, priceOf(state, next)) : null;
  return (
    next &&
    paid &&
    works.put(paid, {
      jobs: { ...works.of(paid).jobs, [which]: { thing: next.id, left: next.seconds } },
    })
  );
}

/** What one thing brings in a second, before the multipliers that every rent shares. */
export const yieldOf = (state: GameState, { id, income, office }: Thing): number =>
  office && works.of(state).left ? 0 : income * (works.of(state).shares[id] ?? 1);

/** The dilemma on the table, with what came of it once he has answered. */
export function onTheTable(
  state: GameState,
): (Open & { dilemma: Dilemma; outcome: Outcome | null }) | null {
  const { open: card } = works.of(state);
  const dilemma = card ? dilemmaOf(card.thing) : undefined;
  if (!card || !dilemma) {
    return null;
  }
  const outcome = card.said
    ? (dilemma.answers[card.said.answer]?.outcomes[card.said.outcome] ?? null)
    : null;
  return { ...card, dilemma, outcome };
}

/** Two figures that matter, as on any bill. */
function round(sum: number): number {
  const step = 10 ** (Math.floor(Math.log10(Math.max(0.01, Math.abs(sum)))) - 1);
  return Math.round(sum / step) * step;
}

/** What an outcome is worth in dollars, on the card that is open. Less than nothing is a cost. */
export function dollarsFor(state: GameState, { money = 0, dollars = 0 }: Effects): number {
  const rate = works.of(state).open?.rate ?? 0;
  return (money === 0 ? 0 : round(money * rate)) + dollars;
}

/** What an answer costs whatever happens. It has to be there first, like the price of anything else. */
export function costOf(state: GameState, { outcomes }: Answer): number {
  const [only] = outcomes;
  return outcomes.length === 1 && only ? Math.max(0, -dollarsFor(state, only.effects)) : 0;
}

/** The same every time for one thing in one game, so going back to a save changes nothing. */
export function luckOf(state: GameState, thing: string): number {
  let name = 7;
  for (let i = 0; i < thing.length; i++) {
    name = (Math.imul(name, 31) + thing.charCodeAt(i)) >>> 0;
  }
  return chance((works.of(state).seed ^ name) >>> 0);
}

const SHORT = "works-short";

/** Seconds for which half of what he makes goes on what he could not pay at once. */
export const payingOff = (state: GameState): number =>
  state.effects.find(({ id }) => id === SHORT)?.secondsLeft ?? 0;

/** Takes what he has got. Whatever is missing comes out of what he makes. */
function charge(state: GameState, sum: number, rate: number): GameState {
  const missing = Math.max(0, sum - state.cash);
  const paid = { ...state, cash: Math.max(0, state.cash - sum) };
  return missing === 0 || rate === 0
    ? paid
    : addEffect(paid, {
        id: SHORT,
        target: "all",
        multiplier: 1 - GARNISH.share,
        secondsLeft: Math.min(GARNISH.longest, payingOff(state) + missing / (rate * GARNISH.share)),
      });
}

/** Answers the dilemma on the table. Null when it is answered already, or he has not got what it costs. */
export function answer(state: GameState, which: number): GameState | null {
  const card = onTheTable(state);
  const chosen = card?.dilemma.answers[which];
  if (!card || !chosen || card.said || !has(state, costOf(state, chosen))) {
    return null;
  }
  const { thing, rate, row } = card;
  const picked = outcomeFor(chosen, luckOf(state, thing));
  const { effects } = chosen.outcomes[picked]!;
  const { money, stops, pays, bankrupt } = {
    stops: 0,
    pays: 1,
    bankrupt: false,
    ...effects,
    money: dollarsFor(state, effects),
  };
  const settled = money >= 0 ? earn(state, money) : charge(state, -money, rate);
  const slice = works.of(settled);
  return works.put(settled, {
    open: { thing, rate, row, said: { answer: which, outcome: picked } },
    answers: [...slice.answers, { thing, answer: which, outcome: picked }],
    stops:
      stops > 0 && row !== null
        ? { ...slice.stops, [row]: (slice.stops[row] ?? 0) + stops }
        : slice.stops,
    shares: pays === 1 ? slice.shares : { ...slice.shares, [thing]: pays },
    bankruptcies: slice.bankruptcies + (bankrupt ? 1 : 0),
  });
}

/** He has seen what came of it, and the game goes on. */
export function putAway(state: GameState): GameState | null {
  const { done, of } = progress(state);
  const { open: card } = works.of(state);
  if (!card?.said) {
    return null;
  }
  const away = works.put(state, { open: null, quiet: done < of - 1 ? QUIET : OPENS_AFTER });
  return thingOf(card.thing).row === null
    ? works.put(away, {
        count: { rate: card.rate, seconds: 0, peeled: {}, held: {}, holding: null, after: 0 },
      })
    : away;
}

/** The states whose first thing he has finished, less the ones that have come off since. */
export function gilded(state: GameState, era: EraId = state.era): ReadonlyArray<string> {
  const { left } = works.of(state);
  const won = new Set(
    thingsOf(era)
      .filter(({ id }) => isDone(state, id))
      .flatMap(({ lights }) => lights)
      .filter((name) => isState(name)),
  );
  return left ? [] : [...won].filter((name) => peeledOff(state, name) < 1);
}

/** How much of a state's gold has come off in the count, from 0 to 1. */
export const peeledOff = (state: GameState, name: string): number =>
  Math.min(1, (works.of(state).count?.peeled[name] ?? 0) / COUNT.peels);

/** The states that are peeling now, and have not come off yet. */
export function peeling(state: GameState): ReadonlyArray<string> {
  const { count: now } = works.of(state);
  return now
    ? COUNT.states.filter(
        (name, i) => now.seconds >= COUNT.first + i * COUNT.every && peeledOff(state, name) < 1,
      )
    : [];
}

/** How much longer he can hold a state down, from 1 to 0. */
export const gripOn = (state: GameState, name: string): number =>
  1 - Math.min(1, (works.of(state).count?.held[name] ?? 0) / COUNT.holds);

/** Puts his hand on a state that is peeling. Null if there is nothing to hold, or nothing to pay for it with. */
export function holdDown(state: GameState, name: string): GameState | null {
  const { count: now } = works.of(state);
  return now && peeling(state).includes(name) && gripOn(state, name) > 0 && state.cash > 0
    ? works.put(state, { count: { ...now, holding: name } })
    : null;
}

export function letGo(state: GameState): GameState | null {
  const { count: now } = works.of(state);
  return now?.holding ? works.put(state, { count: { ...now, holding: null } }) : null;
}

/** What it costs to press gold on a state that he lost. */
export const slipCost = (state: GameState): number =>
  round(Math.max(0, rates(state).perSecond) * SLIP_COST);

/** Pays for a sheet of gold for a state that he lost. That is all it does. */
export const tryState = (state: GameState): GameState | null =>
  state.era === COUNT.era && works.of(state).count === null ? spend(state, slipCost(state)) : null;

/** The gold comes off, whatever he does. At noon the rest of it goes, and so does whatever the office paid him. */
function peelAway(state: GameState, seconds: number): GameState {
  const { count: now } = works.of(state);
  if (!now) {
    return state;
  }
  const cost = now.rate * COUNT.costs * seconds;
  const holding =
    now.holding !== null && state.cash >= cost && gripOn(state, now.holding) > 0
      ? now.holding
      : null;
  const loose = peeling(state).filter((name) => name !== holding);
  const peeled = {
    ...now.peeled,
    ...Object.fromEntries(loose.map((name) => [name, (now.peeled[name] ?? 0) + seconds])),
  };
  const held = holding ? { ...now.held, [holding]: (now.held[holding] ?? 0) + seconds } : now.held;
  const over = COUNT.states.every((name) => peeledOff(state, name) >= 1);
  const after = over ? now.after + seconds : 0;
  const next = works.put(holding ? { ...state, cash: state.cash - cost } : state, {
    count: { ...now, seconds: now.seconds + seconds, peeled, held, holding, after },
    left: after >= COUNT.waits,
  });
  return after >= COUNT.waits + COUNT.falls ? finish(next) : next;
}

/** Where work stops: the thing's own row, or else wherever something is going on. What ends the era is never held up. */
function rowToStop(state: GameState, { row }: Thing): RowId | null {
  const busy = ROWS.map(({ id }) => id).filter((id) => isOpen(state, id));
  return busy.find((id) => id === row) ?? busy.find((id) => jobIn(state, id)) ?? busy[0] ?? null;
}

/** Puts whatever has waited longest on the table, once whoever is crossing the screen has gone. */
function deal(state: GameState, seconds: number): GameState {
  const { waiting, open: card, quiet } = works.of(state);
  if (card) {
    return state;
  }
  const busy = visitors.of(state).now !== null;
  const left = Math.max(busy ? AFTER_VISITOR : 0, quiet - seconds);
  const [next, ...others] = waiting;
  if (left > DRIFT || next === undefined) {
    return works.put(state, { quiet: left > DRIFT ? left : 0 });
  }
  const { perSecond, perClick } = rates(state);
  return works.put(state, {
    waiting: others,
    quiet: 0,
    open: {
      thing: next,
      rate: Math.max(0, perSecond) + perClick * CLICKS,
      row: rowToStop(state, thingOf(next)),
      said: null,
    },
  });
}

/** The last thing on the map. The era ends, or the game does. */
function finish(state: GameState): GameState {
  const fresh = works.put(state, { stops: {}, quiet: 0, count: null });
  if (state.era !== LAST_ERA) {
    return moveOn(fresh) ?? fresh;
  }
  const { best } = works.of(fresh);
  const { seconds } = state;
  return works.put(fresh, {
    won: seconds,
    best: best && best.seconds <= seconds ? best : { seconds, eras: PLAYED.length },
  });
}

/** Moves the work on. The one that ends an era waits until somebody is there to see it. */
function build(state: GameState, seconds: number, watching: boolean): GameState {
  return Object.entries(works.of(state).jobs).reduce((current, [which, each]) => {
    if (stopFor(current, which) > 0) {
      return current;
    }
    const left = Math.max(0, each.left - seconds);
    const { jobs, done, waiting, quiet, news, told } = works.of(current);
    if (left > DRIFT || (which === FINALE && !watching)) {
      return works.put(current, { jobs: { ...jobs, [which]: { ...each, left } } });
    }
    const { [which]: _, ...others } = jobs;
    const decide = dilemmaOf(each.thing) !== undefined;
    const built = works.put(current, {
      jobs: others,
      done: [...done, each.thing],
      waiting: decide ? [...waiting, each.thing] : waiting,
      quiet: decide ? Math.max(quiet, OPENS_AFTER) : quiet,
      news: [...news, { n: told + 1, thing: each.thing }].slice(-REMEMBERED),
      told: told + 1,
    });
    const known = emit(built, { type: "buy", property: each.thing });
    return which === FINALE && !decide ? finish(known) : known;
  }, state);
}

/** The count goes on in steps no longer than this. */
const COUNT_STEP = 0.25;

const later = (seconds: number): number => (seconds > 0 ? seconds : Infinity);

export default defineMechanic(works, {
  unlock: "trust-fund-kid",
  rent: true,
  income: (state) => works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0),
  holds: isHeld,
  nextChange(state, watching) {
    const { jobs, stops, quiet, count: counting } = works.of(state);
    const building = Object.entries(jobs)
      .filter(([which]) => stopFor(state, which) === 0 && (which !== FINALE || watching))
      .map(([, { left }]) => left);
    return Math.min(
      Infinity,
      ...building,
      ...Object.values(stops).map(later),
      watching && !isHeld(state) ? later(quiet) : Infinity,
      watching && counting ? COUNT_STEP : Infinity,
    );
  },
  advance(state, seconds, watching) {
    if (works.of(state).won !== null) {
      return state.era === LAST_ERA ? state : finish(works.put(state, { won: null }));
    }
    const built = build(state, seconds, watching);
    const waited = works.put(built, {
      stops: Object.fromEntries(
        Object.entries(works.of(built).stops)
          .map(([id, left]): [string, number] => [id, left - seconds])
          .filter(([, left]) => left > DRIFT),
      ),
    });
    if (!watching || works.of(waited).won !== null) {
      return waited;
    }
    return works.of(waited).count ? peelAway(waited, seconds) : deal(waited, seconds);
  },
  keep: ({ best }) => ({ ...START, best }),
});
