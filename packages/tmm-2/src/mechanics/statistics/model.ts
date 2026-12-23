import { fallback, finite, minValue, number, object, optional, pipe } from "valibot";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";

const count = optional(fallback(pipe(number(), finite(), minValue(0)), 0), 0);

/** Counts of everything he has done, in every run together. */
export const statistics = defineSlot(
  "statistics",
  { clicks: 0, minted: 0, bought: 0, hired: 0, fired: 0, flipped: 0 },
  object({
    clicks: count,
    minted: count,
    bought: count,
    hired: count,
    fired: count,
    flipped: count,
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

export default defineMechanic(statistics, {
  unlock: "trust-fund-kid",
  react(state, { type }) {
    if (type === "era" || type === "upgrade" || type === "mechanic") {
      return state;
    }
    const key = COUNTED[type];
    return statistics.put(state, { [key]: statistics.of(state)[key] + 1 });
  },
  keep: (counts) => counts,
});
