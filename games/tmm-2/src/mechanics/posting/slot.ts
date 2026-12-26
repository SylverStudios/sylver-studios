import { array, finite, integer, minValue, number, object, optional, pipe, string } from "valibot";
import type { GameState } from "../../economy/economy.ts";
import { defineSlot } from "../../economy/mechanic.ts";

const count = optional(pipe(number(), finite(), minValue(0)), 0);

export const posting = defineSlot(
  "posting",
  { typed: 0, posts: 0, nightPosts: 0, seen: [], hushed: 0, pays: 1, left: 0 },
  object({
    /** Letters typed towards the next post. */
    typed: optional(pipe(number(), integer(), minValue(0)), 0),
    posts: count,
    nightPosts: count,
    /** Links of the posts already shown, so none repeats until all of its era's have run. */
    seen: optional(array(string()), []),
    /** Seconds until he is allowed to post again. */
    hushed: count,
    /** What the last post multiplies everything by, and for how many seconds more. */
    pays: optional(pipe(number(), finite(), minValue(1)), 1),
    left: count,
  }),
);

export const FRENZY = { multiplier: 2.5, seconds: 12 };

export interface Frenzy {
  multiplier: number;
  secondsLeft: number;
}

/** Everybody is reading what he posted. */
export function frenzy(state: GameState): Frenzy | null {
  const { pays, left } = posting.of(state);
  return left > 0 ? { multiplier: pays, secondsLeft: left } : null;
}
