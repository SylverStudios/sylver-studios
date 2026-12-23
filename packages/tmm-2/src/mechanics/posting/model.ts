import { array, finite, integer, minValue, number, object, optional, pipe, string } from "valibot";
import { addEffect } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { emit } from "../../economy/mechanics.ts";
import posts from "./posts.json";

/** Something he really posted, word for word. `posts.json` holds each era's in the order they run. */
export interface Post {
  era: string;
  text: string;
  /** When he posted it, in Washington: "2013-05-10T03:51". */
  posted: string;
  url: string;
  /** As archived. Missing where no archive has them. */
  reposts?: number;
  likes?: number;
}

/** What fits in a tweet, as it was when he learned to type. */
export const FULL = 140;
/**
 * Every this many more adds an exclamation mark, and this much to the multiplier. Waiting for one
 * pays about as well as posting at once, so it depends on what else is going on.
 */
export const PER_MARK = 70;
export const MARK_PAYS = 0.5;
export const MOST_MARKS = 3;
export const FRENZY = { multiplier: 2.5, seconds: 12 };
/** Posts sent while the rest of the country sleeps pay this much better. */
export const NIGHT = { from: 0, until: 5, bonus: 2 };
const FRENZY_ID = "posting";

const count = optional(pipe(number(), finite(), minValue(0)), 0);

export const posting = defineSlot(
  "posting",
  { typed: 0, posts: 0, nightPosts: 0, seen: [], hushed: 0 },
  object({
    /** Letters typed towards the next post. */
    typed: optional(pipe(number(), integer(), minValue(0)), 0),
    posts: count,
    nightPosts: count,
    /** Links of the posts already shown, so none repeats until all of its era's have run. */
    seen: optional(array(string()), []),
    /** Seconds until he is allowed to post again. */
    hushed: count,
  }),
);

/** Takes his phone away for a while. What he had typed goes with it. */
export const hush = (state: GameState, seconds: number): GameState =>
  posting.put(state, { typed: 0, hushed: seconds });

/** He tweets until they ban him, and then he owns the place. */
export const onTruthSocial = (state: GameState): boolean => reached(state.era, "exile");

export const perClick = (state: GameState): number => (onTruthSocial(state) ? 2 : 1);

export const isNight = (hour: number): boolean => hour >= NIGHT.from && hour < NIGHT.until;

export const postedAtNight = ({ posted }: Post): boolean => isNight(Number(posted.slice(11, 13)));

export const isReady = (state: GameState): boolean => posting.of(state).typed >= FULL;

export function marks(state: GameState): number {
  const extra = Math.floor((posting.of(state).typed - FULL) / PER_MARK);
  return Math.min(MOST_MARKS, Math.max(0, extra));
}

/** What the frenzy multiplies everything by if he posts now. */
export function strength(state: GameState, hour: number): number {
  return (FRENZY.multiplier + MARK_PAYS * marks(state)) * (isNight(hour) ? NIGHT.bonus : 1);
}

export interface Frenzy {
  multiplier: number;
  secondsLeft: number;
}

export function frenzy(state: GameState): Frenzy | null {
  const effect = state.effects.find(({ id }) => id === FRENZY_ID);
  return effect ? { multiplier: effect.multiplier, secondsLeft: effect.secondsLeft ?? 0 } : null;
}

function postsOf(state: GameState): ReadonlyArray<Post> {
  const era = state.era === "golden-age" ? "second-term" : state.era;
  return posts.filter((post) => post.era === era);
}

/** What he is typing. At night, something he really did send at night, while there are any left. */
export function nextPost(state: GameState, hour: number): Post {
  const { seen } = posting.of(state);
  const all = postsOf(state);
  const fresh = all.filter(({ url }) => !seen.includes(url));
  const left = fresh.length > 0 ? fresh : all;
  return (isNight(hour) ? left.find(postedAtNight) : null) ?? left[0]!;
}

/**
 * Sends it, and starts the frenzy. Null until there is enough to send. Tells the other mechanics
 * "posted", with how much trouble it is worth: one, and one more for each exclamation mark.
 */
export function post(state: GameState, hour: number): GameState | null {
  if (!isReady(state) || frenzy(state)) {
    return null;
  }
  const { posts: sent, nightPosts, seen } = posting.of(state);
  const { url } = nextPost(state, hour);
  const mine = postsOf(state).map((each) => each.url);
  const ranOut = mine.every((each) => seen.includes(each));
  const sentNow = posting.put(state, {
    typed: 0,
    posts: sent + 1,
    nightPosts: nightPosts + (isNight(hour) ? 1 : 0),
    seen: [...(ranOut ? seen.filter((each) => !mine.includes(each)) : seen), url],
  });
  const frenzied = addEffect(sentNow, {
    id: FRENZY_ID,
    target: "all",
    multiplier: strength(state, hour),
    secondsLeft: FRENZY.seconds,
  });
  return emit(frenzied, {
    type: "mechanic",
    from: "posting",
    what: "posted",
    amount: 1 + marks(state),
  });
}

const NOON = 12;

export default defineMechanic(posting, {
  unlock: "apprentice",
  /** He types with every click, except while he is busy enjoying the last one. */
  react(state, { type }) {
    if (type !== "click" || frenzy(state) || posting.of(state).hushed > 0) {
      return state;
    }
    const most = FULL + PER_MARK * MOST_MARKS;
    const { typed } = posting.of(state);
    return posting.put(state, { typed: Math.min(most, typed + perClick(state)) });
  },
  advance(state, seconds, watching) {
    const { hushed } = posting.of(state);
    return watching && hushed > 0
      ? posting.put(state, { hushed: Math.max(0, hushed - seconds) })
      : state;
  },
  keep: (slice) => ({ ...slice, typed: 0, hushed: 0 }),
  autoplay: (state) => post(state, NOON) ?? state,
});
