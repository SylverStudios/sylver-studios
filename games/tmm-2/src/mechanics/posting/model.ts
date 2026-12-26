import { isDone, works } from "../../away/model.ts";
import type { GameState } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import { defineMechanic } from "../../economy/mechanic.ts";
import { emit, isHeld } from "../../economy/mechanics.ts";
import posts from "./posts.json";
import { FRENZY, frenzy, posting } from "./slot.ts";

export { FRENZY, frenzy, posting } from "./slot.ts";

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
/** Posts sent while the rest of the country sleeps pay this much better. */
export const NIGHT = { from: 0, until: 5, bonus: 2 };
/** What he really posted while they were counting the votes of 2020. */
const COUNTED = { from: "2020-11-03", until: "2020-11-08" };
/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;

/** Takes his phone away for a while. What he had typed goes with it. */
export const hush = (state: GameState, seconds: number): GameState =>
  posting.put(state, { typed: 0, hushed: seconds });

/** He tweets until they ban him, and then he owns the place. */
export const onTruthSocial = (state: GameState): boolean => reached(state.era, "exile");

/** Twitter closed his account two days after January 6. He has nowhere to post until he has built Truth Social. */
export const isBanned = (state: GameState): boolean =>
  state.era === "exile" && !isDone(state, "truth-social");

/** Nothing gets typed: they took his phone, somebody wants an answer first, or he is enjoying the last one. */
const isResting = (state: GameState): boolean =>
  isBanned(state) || posting.of(state).hushed > 0 || frenzy(state) !== null || isHeld(state);

export const perClick = (state: GameState): number => (onTruthSocial(state) ? 2 : 1);

export const isNight = (hour: number): boolean => hour >= NIGHT.from && hour < NIGHT.until;

export const postedAtNight = ({ posted }: Post): boolean => isNight(Number(posted.slice(11, 13)));

export const isReady = (state: GameState): boolean =>
  posting.of(state).typed >= FULL && !isResting(state);

export function marks(state: GameState): number {
  const extra = Math.floor((posting.of(state).typed - FULL) / PER_MARK);
  return Math.min(MOST_MARKS, Math.max(0, extra));
}

/** What the frenzy multiplies everything by if he posts now. */
export function strength(state: GameState, hour: number): number {
  return (FRENZY.multiplier + MARK_PAYS * marks(state)) * (isNight(hour) ? NIGHT.bonus : 1);
}

function postsOf(state: GameState): ReadonlyArray<Post> {
  const era = state.era === "golden-age" ? "second-term" : state.era;
  return posts.filter((post) => post.era === era);
}

/**
 * What he is typing. During the count it is something he really posted during the count, and at night
 * something he really did send at night, while there are any left.
 */
export function nextPost(state: GameState, hour: number): Post {
  const { seen } = posting.of(state);
  const all = postsOf(state);
  const fresh = all.filter(({ url }) => !seen.includes(url));
  const left = fresh.length > 0 ? fresh : all;
  const counting = works.of(state).count !== null;
  const suits = counting
    ? left.find(({ posted }) => posted > COUNTED.from && posted < COUNTED.until)
    : isNight(hour)
      ? left.find(postedAtNight)
      : undefined;
  return suits ?? left[0]!;
}

/** The number at the end of its link, by which RECEIPTS knows it. */
export const idOf = ({ url }: Pick<Post, "url">): string => url.slice(url.lastIndexOf("/") + 1);
export const postCalled = (id: string): Post | undefined => posts.find((each) => idOf(each) === id);

/** What he posted last. */
export const lastPost = (state: GameState): Post | undefined => {
  const last = posting.of(state).seen.at(-1);
  return posts.find(({ url }) => url === last);
};

/**
 * Sends it, and starts the frenzy. Null until there is enough to send. Tells the other mechanics
 * "posted", with how loud it was: one, and one more for each exclamation mark.
 */
export function post(state: GameState, hour: number): GameState | null {
  if (!isReady(state)) {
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
    pays: strength(state, hour),
    left: FRENZY.seconds,
  });
  return emit(sentNow, {
    type: "mechanic",
    from: "posting",
    what: "posted",
    amount: 1 + marks(state),
  });
}

export default defineMechanic(posting, {
  unlock: "apprentice",
  /** It pays nothing and loses nothing while there is something to decide. */
  modifiers(state) {
    const now = frenzy(state);
    return now && !isHeld(state) ? [{ target: "all", multiplier: now.multiplier }] : [];
  },
  nextChange: (state) => (isHeld(state) ? Infinity : (frenzy(state)?.secondsLeft ?? Infinity)),
  /** He types with every click. */
  react(state, { type }) {
    if (type !== "click" || isResting(state)) {
      return state;
    }
    const most = FULL + PER_MARK * MOST_MARKS;
    const { typed } = posting.of(state);
    return posting.put(state, { typed: Math.min(most, typed + perClick(state)) });
  },
  advance(state, seconds, watching) {
    const { hushed, left } = posting.of(state);
    const rest = left - seconds;
    const now =
      left > 0 && !isHeld(state) ? posting.put(state, { left: rest > DRIFT ? rest : 0 }) : state;
    return watching && hushed > 0
      ? posting.put(now, { hushed: Math.max(0, hushed - seconds) })
      : now;
  },
  keep: (slice) => ({ ...slice, typed: 0, hushed: 0, left: 0 }),
});
