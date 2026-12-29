import {
  array,
  finite,
  minValue,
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
  /** When each was earned, in milliseconds since 1970. Zero until it has been dated. */
  earned: Record<string, number>;
  /** Earned, and not announced yet. */
  fresh: ReadonlyArray<string>;
  /** Earned, and its story not opened yet. */
  unopened: ReadonlyArray<string>;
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
    unopened: [],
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
    unopened: ids,
  }),
);
