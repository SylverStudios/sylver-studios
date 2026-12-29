import {
  array,
  boolean,
  fallback,
  finite,
  integer,
  minValue,
  nullable,
  number,
  object,
  optional,
  picklist,
  pipe,
  record,
  string,
} from "valibot";
import { rates } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { defineSlot } from "../../economy/mechanic.ts";
import { VISITORS } from "./visitors.ts";

/** The seed of a game that has not been given one of its own yet. */
export const UNDRAWN = 0;
export const FIRST_WAIT = 30;
export const WALL = { each: 0.02, most: 8 };

/** What came of the last one. `n` counts them, so the view can tell two apart. */
export type Told = {
  n: number;
  id: string;
  words: string;
  pay: number;
  good: boolean;
  /** How often it had been caught before, which picks the quote. */
  times: number;
};

type Visitors = {
  /** Decides what comes, and when. Drawn once for each new game, and then kept in the save. */
  seed: number;
  /** Seconds until the next one. */
  wait: number;
  /** What is crossing now, and how many seconds it has left. */
  now: string | null;
  left: number;
  /** A card is in the way. Until it goes, what is crossing stands still and nothing else comes. */
  behind: boolean;
  hits: number;
  /** What the last press of it said, if it is still there. */
  said: string;
  /** Which of several targets have been hit, one bit each. */
  taken: number;
  seen: Array<string>;
  /** A story he leaked himself. The next one pays double. */
  leaked: boolean;
  /** Things with his face or his name on them, hung on the wall. */
  wall: number;
  /** Seconds the autopen has left, and the part of a click it is in the middle of. */
  pen: number;
  ink: number;
  /** Money that goes back, and in how many seconds. */
  debt: number;
  due: number;
  caught: Record<string, number>;
  told: Told | null;
};

const amount = optional(pipe(number(), finite(), minValue(0)), 0);
const visitor = picklist(VISITORS.map(({ id }) => id));
const whole = optional(pipe(number(), integer(), minValue(0)), 0);

export const visitors = defineSlot<Visitors>(
  "visitors",
  {
    seed: UNDRAWN,
    wait: FIRST_WAIT,
    now: null,
    left: 0,
    behind: false,
    hits: 0,
    said: "",
    taken: 0,
    seen: [],
    leaked: false,
    wall: 0,
    pen: 0,
    ink: 0,
    debt: 0,
    due: 0,
    caught: {},
    told: null,
  },
  object({
    seed: whole,
    wait: optional(pipe(number(), finite(), minValue(0)), FIRST_WAIT),
    now: fallback(nullable(visitor), null),
    left: amount,
    behind: optional(boolean(), false),
    hits: whole,
    said: optional(string(), ""),
    taken: whole,
    seen: optional(array(string()), []),
    leaked: optional(boolean(), false),
    wall: whole,
    pen: amount,
    ink: amount,
    debt: amount,
    due: amount,
    caught: optional(record(string(), whole), {}),
    told: fallback(
      nullable(
        object({
          n: whole,
          id: visitor,
          words: string(),
          pay: number(),
          good: boolean(),
          times: whole,
        }),
      ),
      null,
    ),
  }),
);

/** A fair number from 0 to 1 that is the same every time for the same seed. */
export function chance(seed: number): number {
  let mixed = Math.imul(seed ^ (seed >>> 15), 0x2c_1b_3c_6d);
  mixed = Math.imul(mixed ^ (mixed >>> 12), 0x29_7a_2d_39);
  return ((mixed ^ (mixed >>> 15)) >>> 0) / 2 ** 32;
}

/** Low, so that catching everything takes about three minutes off a run of 25. */
const SHARE = (globalThis as unknown as { LAB?: Record<string, number> }).LAB?.catch ?? 0.25;

/** What catching something is worth: a share of so many seconds of the game as it is now. */
export function takings(state: GameState, seconds: number): number {
  const { perClick, perSecond } = rates(state);
  return (Math.max(0, perSecond) + perClick * 2) * seconds * SHARE;
}
