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
import { defineSlot } from "../../economy/mechanic.ts";
import { ACHIEVEMENTS } from "./list.ts";

type Shelf = {
  /** When each was earned, in milliseconds since 1970. Zero is before anybody was counting. */
  earned: Record<string, number>;
  /** Earned, and not announced yet. */
  fresh: ReadonlyArray<string>;
  /** Earned, and not looked at in the gallery yet. */
  unread: ReadonlyArray<string>;
  /** How many were given for what an older save had already done. Zero once that has been said. */
  backdated: number;
  /** In seconds of this run: the last casino bought, and the mug shot. */
  casinoAt: number | null;
  bookedAt: number | null;
  /** The last person hired, and when. */
  hired: string | null;
  hiredAt: number;
  /** Seconds he has sat in court without a click. */
  dozing: number;
};

const real = (id: string): boolean => ACHIEVEMENTS.some((each) => each.id === id);
const amount = pipe(number(), finite(), minValue(0));
const ids = optional(
  pipe(
    array(string()),
    transform((list) => list.filter(real)),
  ),
  [],
);

export const achievements = defineSlot<Shelf>(
  "achievements",
  {
    earned: {},
    fresh: [],
    unread: [],
    backdated: 0,
    casinoAt: null,
    bookedAt: null,
    hired: null,
    hiredAt: 0,
    dozing: 0,
  },
  object({
    earned: optional(
      pipe(
        record(string(), amount),
        transform((earned) =>
          Object.fromEntries(Object.entries(earned).filter(([id]) => real(id))),
        ),
      ),
      {},
    ),
    fresh: ids,
    unread: ids,
    backdated: optional(pipe(number(), integer(), minValue(0)), 0),
    casinoAt: optional(nullable(amount), null),
    bookedAt: optional(nullable(amount), null),
    hired: optional(nullable(string()), null),
    hiredAt: optional(amount, 0),
    dozing: optional(amount, 0),
  }),
);
