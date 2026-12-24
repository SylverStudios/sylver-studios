import {
  fallback,
  finite,
  minValue,
  number,
  object,
  optional,
  pipe,
  record,
  string,
} from "valibot";
import { person } from "../../economy/cabinet.ts";
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { gildedCount } from "../../economy/territory.ts";
import { bankruptcy } from "../bankruptcy/model.ts";
import { visitors } from "../visitors/slot.ts";
import { grift } from "../grift/model.ts";
import { heat } from "../heat/model.ts";
import { frenzy, posting } from "../posting/model.ts";

const amount = fallback(pipe(number(), finite(), minValue(0)), 0);
const count = optional(amount, 0);

/** What nobody else counts. */
const COUNTS = {
  clicks: 0,
  minted: 0,
  bought: 0,
  upgraded: 0,
  hired: 0,
  /** Before promotions had a count of their own, they were in here too. */
  fired: 0,
  promoted: 0,
  stiffed: 0,
  jailed: 0,
  flipped: 0,
  launched: 0,
  missed: 0,
  /** Seconds spent in a posting frenzy. */
  frenzied: 0,
};
type Counted = keyof typeof COUNTS;

/** Everything he has done, in every run together. `thisRun` takes off what came before this one. */
export type Tally = Record<
  | Counted
  | "earned"
  | "seconds"
  | "posts"
  | "nightPosts"
  | "collapsed"
  | "landed"
  | "settled"
  | "buried"
  | "dropped"
  | "delays"
  | "caught",
  number
>;

type Book = typeof COUNTS & { before: Record<string, number> };

export const statistics = defineSlot<Book>(
  "statistics",
  { ...COUNTS, before: {} },
  object({
    clicks: count,
    minted: count,
    bought: count,
    upgraded: count,
    hired: count,
    fired: count,
    promoted: count,
    stiffed: count,
    jailed: count,
    flipped: count,
    launched: count,
    missed: count,
    frenzied: count,
    /** The tally when the last run ended. */
    before: optional(record(string(), amount), {}),
  }),
);

export function allTime(state: GameState): Tally {
  const { before, ...counts } = statistics.of(state);
  const { posts, nightPosts } = posting.of(state);
  const { landed, settled, buried, dropped, delays } = heat.of(state);
  return {
    ...counts,
    earned: (before["earned"] ?? 0) + state.lifetimeEarned,
    seconds: (before["seconds"] ?? 0) + state.seconds,
    posts,
    nightPosts,
    collapsed: grift.of(state).collapses,
    landed,
    settled,
    buried,
    dropped,
    delays,
    caught: Object.values(visitors.of(state).caught).reduce((sum, times) => sum + times, 0),
  };
}

export function thisRun(state: GameState): Tally {
  const { before } = statistics.of(state);
  const now = allTime(state);
  const since = (key: keyof Tally): number => Math.max(0, now[key] - (before[key] ?? 0));
  return {
    clicks: since("clicks"),
    minted: since("minted"),
    bought: since("bought"),
    upgraded: since("upgraded"),
    hired: since("hired"),
    fired: since("fired"),
    promoted: since("promoted"),
    stiffed: since("stiffed"),
    jailed: since("jailed"),
    flipped: since("flipped"),
    launched: since("launched"),
    missed: since("missed"),
    frenzied: since("frenzied"),
    earned: state.lifetimeEarned,
    seconds: state.seconds,
    posts: since("posts"),
    nightPosts: since("nightPosts"),
    collapsed: since("collapsed"),
    landed: since("landed"),
    settled: since("settled"),
    buried: since("buried"),
    dropped: since("dropped"),
    delays: since("delays"),
    caught: since("caught"),
  };
}

/** Every case that has ended, however it did. */
export const faced = ({ landed, settled, buried, dropped }: Tally): number =>
  landed + settled + buried + dropped;

/** The most states he has ever had gold at once. */
export const mostGilded = (state: GameState): number =>
  Math.max(gildedCount(state.gilded), ...bankruptcy.of(state).runs.map(({ states }) => states));

/** Seconds that each run that gilded all of America took, quickest first. */
export const bestTimes = (state: GameState): ReadonlyArray<number> =>
  bankruptcy
    .of(state)
    .runs.filter(({ finished }) => finished)
    .map(({ seconds }) => seconds)
    .toSorted((a, b) => a - b);

/** What each kind of news from another mechanic adds one to. */
const NEWS = new Map<string, Counted>(
  Object.entries({
    "cabinet promoted": "promoted",
    "cabinet stiffed": "stiffed",
    "cabinet took-the-fall": "jailed",
    "grift launched": "launched",
    "visitors missed": "missed",
  }),
);

const COUNTED = {
  click: "clicks",
  mint: "minted",
  buy: "bought",
  upgrade: "upgraded",
  hire: "hired",
  flip: "flipped",
} as const;

function counts(event: GameEvent): Counted | null {
  switch (event.type) {
    case "era":
      return null;
    case "fire":
      return person(event.person).exit === "promoted" ? null : "fired";
    case "mechanic":
      return NEWS.get(`${event.from} ${event.what}`) ?? null;
    default:
      return COUNTED[event.type];
  }
}

export default defineMechanic(statistics, {
  unlock: "trust-fund-kid",
  react(state, event) {
    if (event.type === "mechanic" && event.from === "bankruptcy" && event.what === "declared") {
      return statistics.put(state, { before: allTime(state) });
    }
    const key = counts(event);
    return key ? statistics.put(state, { [key]: statistics.of(state)[key] + 1 }) : state;
  },
  advance: (state, seconds, watching) =>
    watching && frenzy(state)
      ? statistics.put(state, { frenzied: statistics.of(state).frenzied + seconds })
      : state,
  keep: (book) => book,
});
