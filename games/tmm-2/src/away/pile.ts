import {
  array,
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
import { member, standing } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { person } from "../economy/cabinet.ts";
import { defineMechanic, defineSlot } from "../economy/mechanic.ts";
import type { GameEvent } from "../economy/mechanic.ts";
import { announced } from "../mechanics/achievements/model.ts";
import { achievements } from "../mechanics/achievements/slot.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { factsOf, quoteFor } from "../mechanics/visitors/visitors.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { isThing } from "./facts.ts";
import { works } from "./model.ts";
import type { Said } from "./model.ts";
import { readingOf } from "./readings.ts";
import type { Item } from "./readings.ts";

type Reading = {
  /** Waiting to be read, in the order it happened. The first is the one on the screen. */
  pile: ReadonlyArray<Item>;
  /** Read and put away, the latest last. It is kept from one run to the next. */
  book: ReadonlyArray<Item>;
  /** Everything that has been in the pile in this run. Nobody is handed the same thing twice. */
  seen: ReadonlyArray<string>;
  /** How many decisions, and which of what crossed the screen, have been written down. */
  decided: number;
  crossed: number;
};

const whole = optional(pipe(number(), integer(), minValue(0)), 0);
const items = optional(
  pipe(
    array(object({ id: string(), paid: optional(pipe(number(), finite(), minValue(0)), 0) })),
    transform((all) => all.filter((item) => readingOf(item) !== null)),
  ),
  [],
);

export const reading = defineSlot<Reading>(
  "reading",
  { pile: [], book: [], seen: [], decided: 0, crossed: 0 },
  object({
    pile: items,
    book: items,
    seen: optional(array(string()), []),
    decided: whole,
    crossed: whole,
  }),
);

/** Says something that is only true for now, so it is not kept and may be said again. */
const UNSAVED = "unsaved";

const paste = (book: ReadonlyArray<Item>, ...more: ReadonlyArray<Item>): ReadonlyArray<Item> => {
  const ids = new Set(more.map(({ id }) => id));
  return [...book.filter(({ id }) => !ids.has(id)), ...more.filter(({ id }) => id !== UNSAVED)];
};

/** Puts something at the bottom of the pile. */
export function tell(state: GameState, id: string, paid = 0): GameState {
  const { pile, seen } = reading.of(state);
  return seen.includes(id)
    ? state
    : reading.put(state, { pile: [...pile, { id, paid }], seen: [...seen, id] });
}

export const warnUnsaved = (state: GameState): GameState => tell(state, UNSAVED);

/** The top of the pile has been read, and goes into the scrapbook. */
export function putAside(state: GameState): GameState | null {
  const { pile, book, seen } = reading.of(state);
  const [top, ...rest] = pile;
  return top
    ? reading.put(state, {
        pile: rest,
        book: paste(book, top),
        seen: seen.filter((id) => id !== UNSAVED),
      })
    : null;
}

/** It is too late to warn him about somebody who has gone, unless he is reading that now. */
function stale(state: GameState, who: string): GameState {
  const { pile, book } = reading.of(state);
  const late = pile.filter(({ id }, i) => i > 0 && id === `turned/${who}`);
  return late.length === 0
    ? state
    : reading.put(state, {
        pile: pile.filter((item) => !late.includes(item)),
        book: paste(book, ...late),
      });
}

/** What the Cabinet says became of somebody, and what is written about it. */
const ENDINGS = new Map([
  ["fired", "fired"],
  ["promoted", "promoted"],
  ["stiffed", "stiffed"],
  ["flipped", "flipped"],
  ["took-the-fall", "flipped"],
  ["collapsed", "flipped"],
  ["retired", "goodbye"],
]);

function hear(state: GameState, event: GameEvent): GameState {
  switch (event.type) {
    case "click":
      return state.clicks === 1 ? tell(state, "first-cent") : state;
    case "buy":
      // Whatever comes with a decision has a card of its own.
      return isThing(event.property) && !dilemmaOf(event.property)
        ? tell(state, `thing/${event.property}`)
        : state;
    case "hire": {
      const { level } = member(state, event.person);
      return level === 1
        ? tell(state, `hired/${event.person}`)
        : person(event.person).milestones[level]
          ? tell(state, `level/${event.person}/${level}`)
          : state;
    }
    case "mechanic": {
      const ending = event.from === "cabinet" ? ENDINGS.get(event.what) : undefined;
      return ending && event.who
        ? tell(stale(state, event.who), `${ending}/${event.who}`, event.paid)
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

/** A decision has been read on its card, so once that is away it goes straight into the scrapbook. */
function file(state: GameState): GameState {
  const { answers, open } = works.of(state);
  const { decided, book } = reading.of(state);
  const away = open?.said ? answers.slice(0, -1) : answers;
  return away.length > decided
    ? reading.put(state, {
        book: paste(book, ...away.slice(decided).map(decision)),
        decided: away.length,
      })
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

const warn = (state: GameState): GameState =>
  state.seats.reduce(
    (current, id) =>
      id !== null && standing(state, id) === "turned" ? tell(current, `turned/${id}`) : current,
    state,
  );

/** A save from before there was a scrapbook gets one with everything he has. */
function backfill(state: GameState): GameState {
  const { done } = works.of(state);
  const book = done
    .filter((id) => !dilemmaOf(id))
    .map((id): Item => ({ id: `thing/${id}`, paid: 0 }));
  return reading.put(state, {
    book,
    seen: book.map(({ id }) => id),
    crossed: visitors.of(state).told?.n ?? 0,
  });
}

/** Everything there is to read waits here in the order it happened. It pays nothing and holds nothing up. */
export default defineMechanic(reading, {
  unlock: "trust-fund-kid",
  react: hear,
  advance: (state) =>
    award(clip(warn(file(reading.id in state.mechanics ? state : backfill(state))))),
  keep: ({ pile, book }) => ({ ...reading.initial, book: paste(book, ...pile) }),
});
