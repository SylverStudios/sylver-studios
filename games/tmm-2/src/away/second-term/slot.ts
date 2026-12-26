import {
  array,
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
import type { GameState } from "../../economy/economy.ts";
import { defineSlot } from "../../economy/mechanic.ts";
import { FIGHTS, isTribute, tributeOf } from "./facts.ts";

/** Seconds until somebody brings the first tribute, and from one to the next. */
export const TRIBUTES = { first: 14, every: 26 };
/** How many percent more everything he owns pays for each state he has picked a fight with. */
export const FIGHT_FAME = 4;

/** What has just happened in his second term, for the screen. */
export type News = {
  n: number;
  what: "taken" | "check" | "missed" | "fight" | "blocked" | "over";
  id: string;
  /** What it brought at once. */
  money: number;
};

type SecondTerm = {
  /** The states he lost and has picked a fight with, in order. */
  fights: ReadonlyArray<string>;
  /** The tributes he has taken. */
  taken: ReadonlyArray<string>;
  /** The ones he let go by, which come again after all the others. */
  missed: ReadonlyArray<string>;
  /** What somebody is carrying across the room now, and how many seconds are left of it. */
  now: string | null;
  left: number;
  /** How many of the checks he has had out of whoever is here now, and what they came to. */
  checks: number;
  paid: number;
  wait: number;
  /** By judge, how many seconds ago he bought what it is about. Infinity is not JSON, so it stops when it is over. */
  judges: Record<string, number>;
  news: ReadonlyArray<News>;
  told: number;
};

const START: SecondTerm = {
  fights: [],
  taken: [],
  missed: [],
  now: null,
  left: 0,
  checks: 0,
  paid: 0,
  wait: TRIBUTES.first,
  judges: {},
  news: [],
  told: 0,
};

const amount = pipe(number(), finite(), minValue(0));
const tributes = optional(
  pipe(
    array(string()),
    transform((ids) => ids.filter(isTribute)),
  ),
  [],
);

export const secondTerm = defineSlot<SecondTerm>(
  "second-term",
  START,
  object({
    fights: optional(
      pipe(
        array(string()),
        transform((names) => names.filter((name) => FIGHTS.some(({ state }) => state === name))),
      ),
      [],
    ),
    taken: tributes,
    missed: tributes,
    now: optional(
      pipe(
        nullable(string()),
        transform((id) => (id !== null && isTribute(id) ? id : null)),
      ),
      null,
    ),
    left: optional(amount, 0),
    checks: optional(amount, 0),
    paid: optional(amount, 0),
    wait: optional(amount, TRIBUTES.first),
    judges: optional(record(string(), amount), {}),
    news: optional(
      pipe(
        array(object({})),
        transform((): ReadonlyArray<News> => []),
      ),
      [],
    ),
    told: optional(pipe(number(), integer(), minValue(0)), 0),
  }),
);

/** How many percent of fame his fights and his tributes have given him. */
export const fameBeside = (state: GameState): number => {
  const { fights, taken } = secondTerm.of(state);
  return fights.length * FIGHT_FAME + taken.reduce((sum, id) => sum + (tributeOf(id).fame ?? 0), 0);
};

/** Whether somebody is crossing the room with something for him. */
export const isOffered = (state: GameState): boolean => secondTerm.of(state).now !== null;
