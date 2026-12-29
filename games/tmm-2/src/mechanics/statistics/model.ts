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
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { visitors } from "../visitors/slot.ts";
import { frenzy, posting } from "../posting/model.ts";

const amount = fallback(pipe(number(), finite(), minValue(0)), 0);
const count = optional(amount, 0);

/** What nobody else counts. */
const COUNTS = {
  clicks: 0,
  minted: 0,
  bought: 0,
  hired: 0,
  fired: 0,
  jailed: 0,
  /** Talked before he could fire them. */
  flipped: 0,
  missed: 0,
  /** Seconds spent in a posting frenzy. */
  frenzied: 0,
};
type Counted = keyof typeof COUNTS;

/** Everything he has done, in every run together. `thisRun` takes off what came before this one. */
export type Tally = Record<
  Counted | "earned" | "seconds" | "posts" | "nightPosts" | "caught",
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
    hired: count,
    fired: count,
    jailed: count,
    flipped: count,
    missed: count,
    frenzied: count,
    /** The tally when the last run ended. */
    before: optional(record(string(), amount), {}),
  }),
);

export function allTime(state: GameState): Tally {
  const { before, ...counts } = statistics.of(state);
  const { posts, nightPosts } = posting.of(state);
  return {
    ...counts,
    earned: (before["earned"] ?? 0) + state.lifetimeEarned,
    seconds: (before["seconds"] ?? 0) + state.seconds,
    posts,
    nightPosts,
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
    hired: since("hired"),
    fired: since("fired"),
    jailed: since("jailed"),
    flipped: since("flipped"),
    missed: since("missed"),
    frenzied: since("frenzied"),
    earned: state.lifetimeEarned,
    seconds: state.seconds,
    posts: since("posts"),
    nightPosts: since("nightPosts"),
    caught: since("caught"),
  };
}

/** What each kind of news from another mechanic adds one to. */
const NEWS = new Map<string, Counted>(
  Object.entries({
    "cronies jailed": "jailed",
    "visitors missed": "missed",
  }),
);

const COUNTED = {
  click: "clicks",
  mint: "minted",
  buy: "bought",
  hire: "hired",
  fire: "fired",
  flip: "flipped",
} as const;

function counts(event: GameEvent): Counted | null {
  switch (event.type) {
    case "era":
    case "asleep":
    case "awake":
    case "restart":
      return null;
    case "mechanic":
      return NEWS.get(`${event.from} ${event.what}`) ?? null;
    default:
      return COUNTED[event.type];
  }
}

export default defineMechanic(statistics, {
  unlock: "trust-fund-kid",
  react(state, event) {
    if (event.type === "restart") {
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
