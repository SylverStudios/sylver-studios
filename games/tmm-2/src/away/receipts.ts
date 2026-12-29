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
import { announced, read as readAchievement } from "../mechanics/achievements/model.ts";
import { achievements } from "../mechanics/achievements/slot.ts";
import { idOf, lastPost } from "../mechanics/posting/model.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { factsOf, quoteFor } from "../mechanics/visitors/visitors.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { isThing } from "./facts.ts";
import { works } from "./model.ts";
import type { Said } from "./model.ts";
import { chapterOf, entryOf, readingOf } from "./readings.ts";
import type { Item } from "./readings.ts";
import { secondTerm } from "./second-term/slot.ts";

/** Something that has just happened. `n` counts them, so that the screen can tell which are new. */
type News = Item & { n: number };

type Reading = {
  /** RECEIPTS: all of it, the latest last. It is kept from one run to the next. */
  book: ReadonlyArray<Item>;
  /** The lines of the book whose story he has not had open: the latest name on each, the latest line last. */
  unread: ReadonlyArray<string>;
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
  { book: [], unread: [], seen: [], decided: 0, crossed: 0, news: [], told: 0, held: false },
  pipe(
    object({
      /** Until version 0.10.0 things waited here to be read, one at a time. */
      pile: items,
      book: items,
      /** Until version 0.17.6 this was `fresh`, which held everything since he last opened RECEIPTS. All of that counts as read. */
      unread: names,
      seen: names,
      decided: whole,
      crossed: whole,
      held: optional(boolean(), false),
    }),
    transform(({ pile, unread, ...slice }) => {
      const book = paste(slice.book, ...pile);
      const latest = new Map(book.map(({ id }) => [entryOf(id), id]));
      return {
        ...slice,
        book,
        // A name that means nothing anymore is not in the book, and nobody could ever read it.
        unread: unread.filter((id) => latest.get(entryOf(id)) === id),
        // Whatever was on the screen when the game closed is old news.
        news: [],
        told: 0,
      };
    }),
  ),
);

/** Puts something in the book without a word about it. */
function file(state: GameState, item: Item): GameState {
  const { book, unread } = reading.of(state);
  const others = unread.filter((id) => entryOf(id) !== entryOf(item.id));
  return reading.put(state, { book: paste(book, item), unread: [...others, item.id] });
}

/** He has had the story of this open. */
export function read(state: GameState, id: string): GameState {
  const [kind, which = ""] = id.split("/");
  return kind === "achievement"
    ? readAchievement(state, which)
    : reading.put(state, { unread: reading.of(state).unread.filter((each) => each !== id) });
}

/** For what he has just read whole on a card: it goes into the book as read. */
const fileRead = (state: GameState, item: Item): GameState => read(file(state, item), item.id);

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

export const learnToHold = (state: GameState): GameState | null =>
  reading.of(state).held ? null : reading.put(state, { held: true });

/** What became of somebody, and what is written about it. */
const ENDINGS = new Map([
  ["fired", "fired"],
  ["promoted", "fired"],
  ["stiffed", "fired"],
  ["flipped", "left"],
  ["collapsed", "left"],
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

/** Somebody goes. How they went the first time in an era is the story, and nobody hears it again. */
function part(state: GameState, ending: string, who: string, paid?: number): GameState {
  const { seen } = reading.of(state);
  const before = ["fired", "left"].some((each) => seen.includes(`${each}/${who}/${state.era}`));
  return before ? state : tell(state, `${ending}/${who}/${state.era}`, paid);
}

function hear(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case "click":
      return state.clicks === 1 ? tell(state, "first-cent") : state;
    case "awake":
      return show(state, { id: "woken", paid: 0 });
    case "buy":
      return isThing(event.property) ? bought(state, event.property) : state;
    case "hire":
      return tell(state, `hired/${event.person}`);
    case "mechanic": {
      const posted = event.from === "posting" ? lastPost(state) : undefined;
      if (posted) {
        return fileRead(state, { id: `post/${idOf(posted)}`, paid: 0 });
      }
      if (event.from === secondTerm.id && event.who) {
        const page = PAGES.get(event.what);
        return page ? tell(state, `${page}/${event.who}`, event.paid) : state;
      }
      const ending = event.from === "cronies" ? ENDINGS.get(event.what) : undefined;
      return ending && event.who ? part(state, ending, event.who, event.paid) : state;
    }
    default:
      return state;
  }
}

const decision = ({ thing, answer, outcome }: Said): Item => ({
  id: `decision/${thing}/${answer}/${outcome}`,
  paid: 0,
});

/** A decision has been read on its card, and so has the thing it was about, so once that is away it goes straight into the book. */
function decide(state: GameState): GameState {
  const { answers, open } = works.of(state);
  const { decided } = reading.of(state);
  const away = open?.said ? answers.slice(0, -1) : answers;
  return away.length > decided
    ? reading.put(
        away
          .slice(decided)
          .reduce((now, said) => read(fileRead(now, decision(said)), `thing/${said.thing}`), state),
        { decided: away.length },
      )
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
  keep: ({ book, unread, held }) => ({ ...reading.initial, book, unread, held }),
});
