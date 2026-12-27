import { object } from "valibot";
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { reached } from "../../economy/eras.ts";
import heatMechanic, { cool, raise } from "../heat/model.ts";

/** The hiring and firing is in `economy.ts`. This is what his people do when they hear from other mechanics. */
export const cronies = defineSlot("cronies", {}, object({}));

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
  react: (state, event) =>
    event.type === "mechanic" && event.from === "cronies"
      ? trouble(state, event.what, event.amount ?? 0)
      : state,
});
