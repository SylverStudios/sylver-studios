import {
  array,
  boolean,
  finite,
  integer,
  minValue,
  number,
  object,
  optional,
  pipe,
  string,
  transform,
} from "valibot";
import type { GameState } from "../economy/economy.ts";
import { defineMechanic, defineSlot } from "../economy/mechanic.ts";
import type { GameEvent } from "../economy/mechanic.ts";
import { announced } from "../mechanics/achievements/model.ts";
import { achievements } from "../mechanics/achievements/slot.ts";
import { idOf, lastPost } from "../mechanics/posting/model.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { factsOf, quoteFor } from "../mechanics/visitors/visitors.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { isThing } from "./facts.ts";
import { works } from "./model.ts";
import type { Said } from "./model.ts";
import { chapterOf, readingOf } from "./readings.ts";
import type { Item } from "./readings.ts";
import { secondTerm } from "./second-term/slot.ts";

/** Something that has just happened. `n` counts them, so that the screen can tell which are new. */
type News = Item & { n: number };

type Reading = {
  /** RECEIPTS: all of it, the latest last. It is kept from one run to the next. */
  book: ReadonlyArray<Item>;
  /** What has gone into the book since he last looked. */
  fresh: ReadonlyArray<string>;
  /** Everything that has happened in this run. Nothing happens twice. */
  seen: ReadonlyArray<string>;
  /** How many decisions, and which of what crossed the screen, have been written down. */
  decided: number;
  crossed: number;
  /** The last few, for the screen. */
  news: ReadonlyArray<News>;
  told: number;
  /** He has held a finger on something in the shop, so he need not be told to. */
  held: boolean;
};

const REMEMBERED = 12;

const whole = optional(pipe(number(), integer(), minValue(0)), 0);
const names = optional(array(string()), []);
const items = optional(
  pipe(
    array(object({ id: string(), paid: optional(pipe(number(), finite(), minValue(0)), 0) })),
    transform((all) => all.filter((item) => chapterOf(item.id) && readingOf(item) !== null)),
  ),
  [],
);

const paste = (book: ReadonlyArray<Item>, ...more: ReadonlyArray<Item>): ReadonlyArray<Item> => {
  const ids = new Set(more.map(({ id }) => id));
  return [...book.filter(({ id }) => !ids.has(id)), ...more];
};

export const reading = defineSlot<Reading>(
  "reading",
  { book: [], fresh: [], seen: [], decided: 0, crossed: 0, news: [], told: 0, held: false },
  pipe(
    object({
      /** Until version 0.10.0 things waited here to be read, one at a time. */
      pile: items,
      book: items,
      fresh: names,
      seen: names,
      decided: whole,
      crossed: whole,
      held: optional(boolean(), false),
    }),
    transform(({ pile, ...slice }) => ({
      ...slice,
      book: paste(slice.book, ...pile),
      // Whatever was on the screen when the game closed is old news.
      news: [],
      told: 0,
    })),
  ),
);

/** Puts something in the book without a word about it. */
function file(state: GameState, ...more: ReadonlyArray<Item>): GameState {
  const { book, fresh } = reading.of(state);
  const ids = more.map(({ id }) => id);
  return reading.put(state, {
    book: paste(book, ...more),
    fresh: [...fresh.filter((id) => !ids.includes(id)), ...ids],
  });
}

/** Has the screen show it for a moment. */
function show(state: GameState, item: Item): GameState {
  const { news, told } = reading.of(state);
  return reading.put(state, {
    news: [...news, { ...item, n: told + 1 }].slice(-REMEMBERED),
    told: told + 1,
  });
}

/** Something happened: a moment on the screen, and a page in the book if it belongs there. */
export function tell(state: GameState, id: string, paid = 0): GameState {
  const { seen } = reading.of(state);
  if (seen.includes(id)) {
    return state;
  }
  const item = { id, paid };
  const shown = show(reading.put(state, { seen: [...seen, id] }), item);
  return chapterOf(id) ? file(shown, item) : shown;
}

/** What comes with a decision has a card, which says it all, so nothing comes up just ahead of that. */
function bought(state: GameState, thing: string): GameState {
  const id = `thing/${thing}`;
  const { seen } = reading.of(state);
  return dilemmaOf(thing) && !seen.includes(id)
    ? file(reading.put(state, { seen: [...seen, id] }), { id, paid: 0 })
    : tell(state, id);
}

/** Only true for now, so it is not kept, and may be said again. */
export const warnUnsaved = (state: GameState): GameState => show(state, { id: "unsaved", paid: 0 });

/** He has looked at these, or at the whole list of them. */
export const look = (state: GameState, ...ids: ReadonlyArray<string>): GameState =>
  reading.put(state, { fresh: reading.of(state).fresh.filter((id) => !ids.includes(id)) });

export const learnToHold = (state: GameState): GameState | null =>
  reading.of(state).held ? null : reading.put(state, { held: true });

/** What became of somebody, and what is written about it. */
const ENDINGS = new Map([
  ["fired", "fired"],
  ["left", "left"],
  ["jailed", "left"],
  ["retired", "goodbye"],
]);

/** What happens in his second term, and what is written about it. */
const PAGES = new Map([
  ["taken", "tribute"],
  ["fight", "fight"],
  ["blocked", "blocked"],
  ["over", "ruled"],
]);

function hear(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case "click":
      return state.clicks === 1 ? tell(state, "first-cent") : state;
    case "buy":
      return isThing(event.property) ? bought(state, event.property) : state;
    case "hire":
      return tell(state, `hired/${event.person}`);
    case "mechanic": {
      const posted = event.from === "posting" ? lastPost(state) : undefined;
      if (posted) {
        return file(state, { id: `post/${idOf(posted)}`, paid: 0 });
      }
      if (event.from === secondTerm.id && event.who) {
        const page = PAGES.get(event.what);
        return page ? tell(state, `${page}/${event.who}`, event.paid) : state;
      }
      const ending = event.from === "cabinet" ? ENDINGS.get(event.what) : undefined;
      return ending && event.who
        ? tell(state, `${ending}/${event.who}/${state.era}`, event.paid)
        : state;
    }
    default:
      return state;
  }
}

const decision = ({ thing, answer, outcome }: Said): Item => ({
  id: `decision/${thing}/${answer}/${outcome}`,
  paid: 0,
});

/** A decision has been read on its card, so once that is away it goes straight into the book. */
function decide(state: GameState): GameState {
  const { answers, open } = works.of(state);
  const { decided } = reading.of(state);
  const away = open?.said ? answers.slice(0, -1) : answers;
  return away.length > decided
    ? reading.put(file(state, ...away.slice(decided).map(decision)), { decided: away.length })
    : state;
}

/** What crossed the screen, and what he said about it. */
function clip(state: GameState): GameState {
  const { told } = visitors.of(state);
  if (!told || told.n === reading.of(state).crossed) {
    return state;
  }
  const facts = factsOf(told.id);
  const quote = quoteFor(facts, state.era, told.times);
  const which = quote ? `/${facts.quotes.indexOf(quote)}` : "";
  return reading.put(tell(state, `clipping/${told.id}${which}`), { crossed: told.n });
}

/** Achievements wait until somebody has dated them. */
function award(state: GameState): GameState {
  const { fresh, earned, backdated } = achievements.of(state);
  const honored =
    backdated > 0 ? achievements.put(tell(state, `honors/${backdated}`), { backdated: 0 }) : state;
  const ready = fresh.filter((id) => earned[id] !== 0);
  return ready.length > 0
    ? announced(
        ready.reduce((current, id) => tell(current, `achievement/${id}`), honored),
        ready,
      )
    : honored;
}

/** Everything he has is in the book, whatever an older version left out of it. */
function wake(state: GameState): GameState {
  const { book, seen } = reading.of(state);
  const known = new Set(book.map(({ id }) => id));
  const missing = works
    .of(state)
    .done.map((id): Item => ({ id: `thing/${id}`, paid: 0 }))
    .filter(({ id }) => !known.has(id));
  const crossed =
    reading.id in state.mechanics ? reading.of(state).crossed : (visitors.of(state).told?.n ?? 0);
  return reading.put(state, {
    crossed,
    book: [...missing, ...book],
    seen: [...new Set([...seen, ...missing.map(({ id }) => id)])],
  });
}

/** Everything that happens is on the screen for a moment and in the book for good. It pays nothing and holds nothing up. */
export default defineMechanic(reading, {
  unlock: "trust-fund-kid",
  wake,
  react: hear,
  advance: (state) => award(clip(decide(state))),
  keep: ({ book, held }) => ({ ...reading.initial, book, held }),
});
