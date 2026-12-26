import { finite, minValue, number, object, optional, pipe } from "valibot";
import { boost, workingCronies } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import type { PersonDef } from "../../economy/cronies.ts";
import { reached } from "../../economy/eras.ts";
import heatMechanic, { cool, raise } from "../heat/model.ts";

/** Stop clicking for this long and you count as asleep. */
export const DROPS_OFF = 5;

/** The hiring and firing is in `economy.ts`. This is what his people do when they hear from other mechanics. */
export const cronies = defineSlot<{ idle: number }>(
  "cronies",
  { idle: 0 },
  /** Seconds since the last click, counted only while somebody here cares. */
  object({ idle: optional(pipe(number(), finite(), minValue(0)), 0) }),
);

const sleepers = (state: GameState): Array<PersonDef> =>
  workingCronies(state).filter(({ job }) => job.kind === "sleep");

export const isAsleep = (state: GameState): boolean => cronies.of(state).idle >= DROPS_OFF - 1e-6;

/** What their habits do to Heat, which hears of whoever leaves by itself. */
function trouble(state: GameState, what: string, amount: number): GameState {
  if (!reached(state.era, heatMechanic.unlock)) {
    return state;
  }
  switch (what) {
    case "heated":
    case "leaked": {
      return raise(state, amount);
    }
    case "hushed": {
      return cool(state, amount);
    }
    default: {
      return state;
    }
  }
}

export default defineMechanic(cronies, {
  unlock: "trust-fund-kid",
  modifiers: (state) =>
    isAsleep(state)
      ? sleepers(state).map((def) => ({ target: "all", multiplier: boost(state, def) }))
      : [],
  nextChange(state) {
    const { idle } = cronies.of(state);
    return sleepers(state).length > 0 && !isAsleep(state) ? DROPS_OFF - idle : Infinity;
  },
  advance(state, seconds) {
    const { idle } = cronies.of(state);
    return sleepers(state).length > 0 && !isAsleep(state)
      ? cronies.put(state, { idle: idle + seconds })
      : state;
  },
  react(state, event) {
    if (event.type === "click") {
      return cronies.of(state).idle > 0 ? cronies.put(state, { idle: 0 }) : state;
    }
    return event.type === "mechanic" && event.from === "cronies"
      ? trouble(state, event.what, event.amount ?? 0)
      : state;
  },
});
