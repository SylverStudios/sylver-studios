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
  blame,
  canAfford,
  discount,
  isToBlame,
  moveOn,
  rates,
  spend,
  staff,
  standing,
  worth,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { defineMechanic, defineSlot } from "../economy/mechanic.ts";
import { emit } from "../economy/mechanics.ts";
import {
  ADMIRED,
  ANSWER,
  DELAY,
  FATHER,
  FILINGS,
  LANDED,
  LAWYERS,
  PATIENCE,
  PENALTY,
  QUIET,
  ROWS,
  SHOUT,
  WARY,
} from "./balance.ts";
import type { RowDef, RowId } from "./balance.ts";
import {
  billName,
  claimantOf,
  finaleOf,
  isBill,
  isThing,
  THINGS,
  thingOf,
  thingsOf,
} from "./facts.ts";
import type { Thing } from "./facts.ts";

/** Somebody at the door with a bill. */
export type Claim = {
  /** The name of the bill: what it is for, and who brought it. */
  thing: string;
  owed: number;
  /** Seconds until they have had enough. */
  left: number;
  /** They will give up rather than come after him. */
  meek: boolean;
  delays: number;
};

/** Work under way. One at a time in each row. */
export type Job = {
  thing: string;
  left: number;
  /** What the bill will say. */
  price: number;
  /** They had it in advance, so there will be no bill. */
  prepaid: boolean;
};

/** How somebody left the line. The first six got nothing, or not from him. */
export const WAYS_OUT = [
  "gave-up",
  "shouted",
  "lawyers",
  "blamed",
  "bankrupt",
  "left",
  "father",
  "paid",
  "settled",
  "landed",
] as const;
export type WayOut = (typeof WAYS_OUT)[number];
/** Left with nothing. This is what he got away with. */
export const UNPAID: ReadonlyArray<WayOut> = WAYS_OUT.slice(0, 6);

export type News = {
  n: number;
  what: WayOut | "finished" | "called" | "delayed";
  thing: string;
  amount: number;
};

type Count = { people: number; amount: number };
type Best = { seconds: number; unpaid: number };

type Works = {
  done: ReadonlyArray<string>;
  /** By row, or "finale". */
  jobs: Record<string, Job>;
  line: ReadonlyArray<Claim>;
  /** Whoever has come through the door, by what they did, and how long he has to answer. */
  called: { thing: string; left: number } | null;
  /** Seconds until anybody else may. */
  quiet: number;
  shouting: number;
  /** Times he has shouted at this one. */
  shouts: number;
  /** Seconds until anybody will listen to it again. */
  rest: number;
  /** Times it has worked. It takes longer each time. */
  buried: number;
  /** Lawyers paid this era. */
  bills: number;
  /** What a judge is still taking out of everything that comes in. */
  debt: number;
  /** Seconds that a judge has shut a row for. */
  padlocks: Record<string, number>;
  filings: number;
  /** How many filings each row has paid for. */
  halved: Record<string, number>;
  /** Seconds until Father looks at the line. */
  father: number;
  tally: Record<string, Count>;
  /** Everyone still in the line when an era ended. They have the old address. */
  leftBehind: ReadonlyArray<{ thing: string; owed: number }>;
  /** What has just happened, for the screen. */
  news: ReadonlyArray<News>;
  told: number;
  /** How long it took, once it is over. */
  won: number | null;
  best: Best | null;
};

const START: Works = {
  done: [],
  jobs: {},
  line: [],
  called: null,
  quiet: 0,
  shouting: 0,
  shouts: 0,
  rest: 0,
  buried: 0,
  bills: 0,
  debt: 0,
  padlocks: {},
  filings: 0,
  halved: {},
  father: FATHER,
  tally: {},
  leftBehind: [],
  news: [],
  told: 0,
  won: null,
  best: null,
};

const amount = pipe(number(), finite(), minValue(0));
const some = optional(amount, 0);
const count = pipe(number(), integer(), minValue(0));
const tally = optional(count, 0);

const known = <T extends { thing: string }>(entries: ReadonlyArray<T>): Array<T> =>
  entries.filter(({ thing }) => isBill(thing));

const claim = object({
  thing: string(),
  owed: amount,
  left: amount,
  meek: boolean(),
  delays: count,
});
const job = object({ thing: string(), left: amount, price: amount, prepaid: boolean() });

export const works = defineSlot<Works>(
  "works",
  START,
  object({
    done: optional(
      pipe(
        array(string()),
        transform((ids) => ids.filter(isThing)),
      ),
      [],
    ),
    jobs: optional(
      pipe(
        record(string(), job),
        transform((jobs) =>
          Object.fromEntries(Object.entries(jobs).filter(([, { thing }]) => isThing(thing))),
        ),
      ),
      {},
    ),
    line: optional(pipe(array(claim), transform(known)), []),
    called: optional(
      pipe(
        nullable(object({ thing: string(), left: amount })),
        transform((called) => (called && isBill(called.thing) ? called : null)),
      ),
      null,
    ),
    quiet: some,
    shouting: some,
    shouts: tally,
    rest: some,
    buried: tally,
    bills: tally,
    debt: some,
    padlocks: optional(record(string(), amount), {}),
    filings: tally,
    halved: optional(record(string(), count), {}),
    father: optional(amount, FATHER),
    tally: optional(record(string(), object({ people: count, amount })), {}),
    leftBehind: optional(
      pipe(array(object({ thing: string(), owed: amount })), transform(known)),
      [],
    ),
    /** Whatever was on its way to the screen when the game closed is old news. */
    news: optional(
      pipe(
        array(object({})),
        transform((): ReadonlyArray<News> => []),
      ),
      [],
    ),
    told: tally,
    won: optional(nullable(amount), null),
    best: optional(nullable(object({ seconds: amount, unpaid: amount })), null),
  }),
);

/** With this many seconds of patience left, it shows. */
export const WARY_OF_WAITING = 10;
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
export function nextIn(state: GameState, order: Order): Thing | null {
  const list =
    order === FINALE
      ? [finaleOf(state.era)].filter((each) => each !== undefined)
      : THINGS.filter(({ row }) => row === order);
  return list.find(({ id }) => !isDone(state, id)) ?? null;
}

/** Whether a row is in the shop now. The last thing comes when the rest of the map is finished. */
export function isOpen(state: GameState, order: Order): boolean {
  if (works.of(state).won !== null || !nextIn(state, order)) {
    return false;
  }
  const { done, of } = progress(state);
  if (order === FINALE) {
    return done === of - 1;
  }
  const { era, after } = rowDef(order);
  return era === state.era && done >= after;
}

/** What ends the era, while it stands finished and the era has not ended yet. */
export function admired(state: GameState): Thing | null {
  const last = works.of(state).jobs[FINALE];
  return last && last.left <= ADMIRED ? thingOf(last.thing) : null;
}

export const jobIn = (state: GameState, order: Order): Job | null =>
  works.of(state).jobs[order] ?? null;

/** Everyone waiting, with whoever has least patience left at the front. */
export const lineOf = (state: GameState): ReadonlyArray<Claim> =>
  works.of(state).line.toSorted((a, b) => a.left - b.left);

export const owedAtTheDoor = (state: GameState): number =>
  works.of(state).line.reduce((sum, { owed }) => sum + owed, 0);

/** What the work under way will cost when it is done. */
export const comingDue = (state: GameState): number =>
  Object.values(works.of(state).jobs).reduce(
    (sum, { price, prepaid, thing }) => sum + (prepaid || thingOf(thing).row === null ? 0 : price),
    0,
  );

export const waitingIn = (state: GameState, row: RowId): number =>
  works.of(state).line.filter(({ thing }) => thingOf(thing).row === row).length;

/** While a judge is still collecting, word is out, and nobody anywhere trusts him. */
export const isCollecting = (state: GameState): boolean => works.of(state).debt > 0;

/** Nobody there will start anything else until they see some money. */
export const isWary = (state: GameState, order: Order): boolean =>
  order !== FINALE && (isCollecting(state) || waitingIn(state, order) >= WARY);

/** What the bill for a thing comes to now, or for the last one, what he has to show. */
export const billFor = (state: GameState, thing: Thing): number =>
  thing.row === null ? thing.price : thing.price / discount(state, "property");

/** What somebody could be told to start on now. */
export function canOrder(state: GameState, order: Order): boolean {
  const next = nextIn(state, order);
  if (!next || !isOpen(state, order) || jobIn(state, order)) {
    return false;
  }
  return order === FINALE || isWary(state, order) ? canAfford(state, billFor(state, next)) : true;
}

/** Has the next thing in a row started. It costs nothing, unless they have stopped trusting him. */
export function order(state: GameState, which: Order): GameState | null {
  const next = nextIn(state, which);
  if (!next || !canOrder(state, which)) {
    return null;
  }
  const price = billFor(state, next);
  const prepaid = isWary(state, which);
  const paid = prepaid ? spend(state, price) : state;
  return (
    paid &&
    works.put(paid, {
      jobs: {
        ...works.of(paid).jobs,
        [which]: { thing: next.id, left: next.seconds, price, prepaid },
      },
    })
  );
}

function tell(state: GameState, what: News["what"], thing: string, about: number): GameState {
  const { news, told } = works.of(state);
  return works.put(state, {
    news: [...news, { n: told + 1, what, thing, amount: about }].slice(-REMEMBERED),
    told: told + 1,
  });
}

/** What one thing brings in a second, before the multipliers that every rent shares. */
export function yieldOf(state: GameState, { row, income }: Thing): number {
  const { halved } = works.of(state);
  return row !== null && isShut(state, row)
    ? 0
    : income * FILINGS.keeps ** (row === null ? 0 : (halved[row] ?? 0));
}

/** Somebody leaves the line, one way or another. */
function leave(state: GameState, thing: string, how: WayOut, about: number): GameState {
  const slice = works.of(state);
  const { people, amount: sum } = slice.tally[how] ?? { people: 0, amount: 0 };
  const called = slice.called?.thing === thing ? null : slice.called;
  const answered = slice.called !== null && called === null;
  const gone = works.put(state, {
    line: slice.line.filter((each) => each.thing !== thing),
    called,
    quiet: answered ? QUIET : slice.quiet,
    shouting: answered ? 0 : slice.shouting,
    shouts: answered ? 0 : slice.shouts,
    tally: { ...slice.tally, [how]: { people: people + 1, amount: sum + about } },
  });
  return tell(gone, how, thing, about);
}

const claimOn = (state: GameState, thing: string): Claim | undefined =>
  works.of(state).line.find((each) => each.thing === thing);

/** Seconds until a judge lets work go on in a row. Its things pay nothing meanwhile either. */
export const shutFor = (state: GameState, which: string): number =>
  works.of(state).padlocks[which] ?? 0;
const isShut = (state: GameState, which: string): boolean => shutFor(state, which) > 0;

/** What it takes to be rid of somebody. Once they have come through, more than they were owed. */
export function priceOf(state: GameState, { thing, owed }: Claim): number {
  return works.of(state).called?.thing === thing ? owed * PENALTY.pay : owed;
}

/** Pays somebody what they are owed. */
export function pay(state: GameState, thing: string): GameState | null {
  const due = claimOn(state, thing);
  if (!due) {
    return null;
  }
  const price = priceOf(state, due);
  const paid = spend(state, price);
  const late = works.of(state).called?.thing === thing;
  return paid && leave(paid, thing, late ? "settled" : "paid", price);
}

/** Whoever has come through the door. */
export function caller(state: GameState): Claim | null {
  const { called } = works.of(state);
  return (called && claimOn(state, called.thing)) ?? null;
}

export function lawyerPrice(state: GameState): number {
  const { bills } = works.of(state);
  const { share, dearer, dearest } = LAWYERS;
  return (caller(state)?.owed ?? 0) * share * dearer ** Math.min(dearest, bills);
}

export function sendLawyers(state: GameState): GameState | null {
  const due = caller(state);
  const paid = due && spend(state, lawyerPrice(state));
  return (
    paid &&
    leave(works.put(paid, { bills: works.of(paid).bills + 1 }), due.thing, "lawyers", due.owed)
  );
}

export const canDelay = (state: GameState): boolean => {
  const due = caller(state);
  return due !== null && works.of(state).shouting === 0 && due.delays < DELAY.most;
};

/** They go back to the line, and want more when they come again. */
export function delay(state: GameState): GameState | null {
  const due = caller(state);
  if (!due || !canDelay(state)) {
    return null;
  }
  const later = {
    ...due,
    owed: due.owed * DELAY.grows,
    left: DELAY.seconds,
    delays: due.delays + 1,
  };
  const put = works.put(state, {
    line: works.of(state).line.map((each) => (each.thing === due.thing ? later : each)),
    called: null,
    quiet: QUIET,
  });
  return tell(put, "delayed", due.thing, later.owed);
}

/** How many times he has to shout before they give up. */
export const shoutsNeeded = (state: GameState): number =>
  Math.min(SHOUT.most, SHOUT.takes + SHOUT.more * works.of(state).buried);

export function canShout(state: GameState): boolean {
  const { shouting, rest } = works.of(state);
  return caller(state) !== null && shouting === 0 && rest === 0;
}

export const startShouting = (state: GameState): GameState | null =>
  canShout(state) ? works.put(state, { shouting: SHOUT.seconds, shouts: 0 }) : null;

/** One more FAKE NEWS. Enough of them, and they go. */
export function shout(state: GameState): GameState | null {
  const { shouting, shouts, buried } = works.of(state);
  const due = caller(state);
  if (!due || shouting === 0) {
    return null;
  }
  if (shouts + 1 < shoutsNeeded(state)) {
    return works.put(state, { shouts: shouts + 1 });
  }
  const quiet = works.put(state, { rest: SHOUT.rest, buried: buried + 1 });
  return leave(quiet, due.thing, "shouted", due.owed);
}

/** Whoever in office would be missed least. */
export function scapegoat(state: GameState): string | null {
  const now = rates(state);
  const value = (id: string): number => {
    const { perSecond, perClick } = worth(state, id, now);
    return standing(state, id) === "turned" ? -1 : Math.max(0, perSecond) + Math.max(0, perClick);
  };
  return staff(state)
    .map(({ id }) => id)
    .filter((id) => isToBlame(state, id))
    .reduce<string | null>(
      (least, id) => (least === null || value(id) < value(least) ? id : least),
      null,
    );
}

/** Somebody in office takes the fall for whoever has come through. The news of it, below, does the rest. */
export function letThemFall(state: GameState): GameState | null {
  const id = caller(state) && scapegoat(state);
  return id ? blame(state, id) : null;
}

/** What a judge would make him pay. */
export const judgment = ({ owed }: Claim): number => owed * PENALTY.judge;

/** He did nothing, or not enough. */
function land(state: GameState): GameState {
  const due = caller(state);
  if (!due) {
    return works.put(state, { called: null, shouting: 0 });
  }
  const { debt, padlocks } = works.of(state);
  const row = thingOf(due.thing).row ?? FINALE;
  const all = debt + judgment(due);
  const now = Math.min(state.cash, all);
  const taken = works.put(
    { ...state, cash: state.cash - now },
    { debt: all - now, padlocks: { ...padlocks, [row]: (padlocks[row] ?? 0) + LANDED.padlock } },
  );
  return leave(taken, due.thing, "landed", judgment(due));
}

export const canFile = (state: GameState): boolean => {
  const { filings, won } = works.of(state);
  return state.era === "casinos" && won === null && filings < FILINGS.most;
};

/** Which row pays for a filing: the one that is owed most, or else his best. */
export function rowToFile(state: GameState): RowId {
  const { line, done } = works.of(state);
  const score = (row: RowId): readonly [number, number] => [
    line.reduce((sum, { thing, owed }) => sum + (thingOf(thing).row === row ? owed : 0), 0),
    done.reduce((sum, id) => {
      const thing = thingOf(id);
      return sum + (thing.row === row ? yieldOf(state, thing) : 0);
    }, 0),
  ];
  return ROWS.map(({ id }) => id).reduce((best, id) => {
    const [a, b] = [score(id), score(best)];
    return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]) ? id : best;
  });
}

/** Files for Chapter 11. Everyone at the door goes home, and one row pays half of what it did. */
export function file(state: GameState): GameState | null {
  if (!canFile(state)) {
    return null;
  }
  const row = rowToFile(state);
  const { halved, filings, line } = works.of(state);
  const filed = works.put(state, {
    filings: filings + 1,
    halved: { ...halved, [row]: (halved[row] ?? 0) + 1 },
    debt: 0,
  });
  return line.reduce((current, { thing, owed }) => leave(current, thing, "bankrupt", owed), filed);
}

/** What he never paid anybody, so far. */
export function gotAwayWith(state: GameState): Count {
  const counts = works.of(state).tally;
  return UNPAID.reduce(
    (sum, how) => ({
      people: sum.people + (counts[how]?.people ?? 0),
      amount: sum.amount + (counts[how]?.amount ?? 0),
    }),
    { people: 0, amount: 0 },
  );
}

/** Whoever did it comes for their money, or all of them. The first one ever only waits a moment, to show how it goes. */
function bill(state: GameState, { thing, price, prepaid }: Job): GameState {
  if (prepaid) {
    return state;
  }
  const { line, tally: counts } = works.of(state);
  const first = line.length === 0 && Object.keys(counts).length === 0;
  const { claimants } = thingOf(thing);
  const come = claimants.map((who): Claim => {
    const name = billName(thing, who);
    const meek = claimantOf(name).kind === "meek";
    const left = first ? PATIENCE.first : PATIENCE[meek ? "meek" : "fierce"];
    return { thing: name, owed: price / claimants.length, left, meek, delays: 0 };
  });
  return works.put(state, { line: [...line, ...come] });
}

/** The last thing on the map. The era ends, and everybody at the door is left standing there. */
function finish(state: GameState): GameState {
  const { line, leftBehind, best } = works.of(state);
  const swept = line.reduce(
    (current, { thing, owed }) => leave(current, thing, "left", owed),
    works.put(state, {
      leftBehind: [...leftBehind, ...line.map(({ thing, owed }) => ({ thing, owed }))],
    }),
  );
  const fresh = works.put(swept, {
    called: null,
    quiet: 0,
    shouting: 0,
    debt: 0,
    padlocks: {},
    bills: 0,
  });
  if (state.era !== "casinos") {
    return moveOn(fresh) ?? fresh;
  }
  const { seconds } = state;
  const unpaid = gotAwayWith(fresh).amount;
  return works.put(fresh, {
    won: seconds,
    best: best && best.seconds <= seconds ? best : { seconds, unpaid },
  });
}

/** Moves the work on. The one that ends an era waits until somebody is there to see it. */
function build(state: GameState, seconds: number, watching: boolean): GameState {
  return Object.entries(works.of(state).jobs).reduce((current, [which, each]) => {
    if (isShut(current, which)) {
      return current;
    }
    const left = Math.max(0, each.left - seconds);
    const { jobs, done } = works.of(current);
    if (left > DRIFT || (which === FINALE && !watching)) {
      return works.put(current, { jobs: { ...jobs, [which]: { ...each, left } } });
    }
    const { [which]: _, ...others } = jobs;
    const built = tell(
      works.put(current, { jobs: others, done: [...done, each.thing] }),
      "finished",
      each.thing,
      each.price,
    );
    const known = emit(built, { type: "buy", property: each.thing });
    const billed = bill(known, each);
    return which === FINALE ? finish(billed) : billed;
  }, state);
}

/** What a judge has coming, out of money that has just come in. */
function garnish(state: GameState, came: number): GameState {
  const { debt } = works.of(state);
  if (debt === 0) {
    return state;
  }
  const taken = Math.min(debt, state.cash, Math.max(0, came) * LANDED.garnish);
  const left = debt - taken;
  return works.put({ ...state, cash: state.cash - taken }, { debt: left > 0.01 ? left : 0 });
}

/** Time to answer runs out, or his voice does. Everybody else waits to see what happens. */
function hearCaller(state: GameState, seconds: number): GameState {
  const { called, shouting } = works.of(state);
  if (!called) {
    return state;
  }
  if (shouting > 0) {
    const left = Math.max(0, shouting - seconds);
    return left > DRIFT
      ? works.put(state, { shouting: left })
      : land(works.put(state, { rest: SHOUT.rest }));
  }
  const left = called.left - seconds;
  return left > DRIFT ? works.put(state, { called: { ...called, left } }) : land(state);
}

/** Everybody gets a little angrier, or a little more tired. */
function wait(state: GameState, seconds: number): GameState {
  const slice = works.of(state);
  const aged = works.put(state, {
    quiet: Math.max(0, slice.quiet - seconds),
    line: slice.line.map((each) => ({ ...each, left: Math.max(0, each.left - seconds) })),
  });
  const spent = works.of(aged).line.filter(({ left }) => left <= DRIFT);
  const tired = spent
    .filter(({ meek }) => meek)
    .reduce((current, { thing, owed }) => leave(current, thing, "gave-up", owed), aged);
  const angry = spent.find(({ meek }) => !meek);
  return angry && works.of(tired).quiet <= DRIFT
    ? tell(
        works.put(tired, { called: { thing: angry.thing, left: ANSWER } }),
        "called",
        angry.thing,
        angry.owed,
      )
    : tired;
}

export const fatherPays = (state: GameState): boolean =>
  state.era === "trust-fund-kid" && standing(state, "fred-trump") === "loyal";

/** Every so often Father deals with whoever would have come after him next. */
function askFather(state: GameState, seconds: number): GameState {
  if (!fatherPays(state)) {
    return state;
  }
  const left = Math.max(0, works.of(state).father - seconds);
  const next = lineOf(state).find(({ meek }) => !meek);
  return left <= DRIFT && next
    ? leave(works.put(state, { father: FATHER }), next.thing, "father", next.owed)
    : works.put(state, { father: left });
}

const later = (seconds: number): number => (seconds > 0 ? seconds : Infinity);

export default defineMechanic(works, {
  unlock: "trust-fund-kid",
  rent: true,
  income: (state) => works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0),
  nextChange(state, watching) {
    const { jobs, padlocks, called, shouting, quiet, line, father } = works.of(state);
    const building = Object.entries(jobs)
      .filter(([which]) => !isShut(state, which) && (which !== FINALE || watching))
      .map(([, { left }]) => left);
    const closed = Object.values(padlocks).map(later);
    const door = !watching
      ? []
      : called
        ? [shouting > 0 ? shouting : called.left]
        : [
            later(quiet),
            ...line.map(({ left }) => later(left)),
            ...(fatherPays(state) ? [later(father)] : []),
          ];
    return Math.min(Infinity, ...building, ...closed, ...door);
  },
  advance(state, seconds, watching) {
    if (works.of(state).won !== null) {
      return state;
    }
    const { rest, padlocks } = works.of(garnish(state, rates(state).perSecond * seconds));
    const aged = works.put(garnish(state, rates(state).perSecond * seconds), {
      rest: Math.max(0, rest - seconds),
      padlocks: Object.fromEntries(
        Object.entries(padlocks)
          .map(([id, left]): [string, number] => [id, left - seconds])
          .filter(([, left]) => left > DRIFT),
      ),
    });
    const heard = !watching
      ? aged
      : works.of(aged).called
        ? hearCaller(aged, seconds)
        : askFather(wait(aged, seconds), seconds);
    return build(heard, seconds, watching);
  },
  react(state, event) {
    if (event.type === "click") {
      return garnish(state, rates(state).perClick);
    }
    const fell =
      event.type === "mechanic" && event.from === "cabinet" && event.what === "took-the-fall";
    const front = caller(state) ?? lineOf(state).find(({ meek }) => !meek);
    return fell && front ? leave(state, front.thing, "blamed", front.owed) : state;
  },
  keep: ({ best }) => ({ ...START, best }),
});
