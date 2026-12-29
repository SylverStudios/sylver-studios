import { boolean, object, optional } from "valibot";
import type { GameState } from "../economy/economy.ts";
import { defineMechanic, defineSlot } from "../economy/mechanic.ts";

// Marked pure, so that a build without playtests drops all of this.
const slot = /* @__PURE__ */ defineSlot(
  "playtest",
  { on: false },
  /* @__PURE__ */ object({ on: /* @__PURE__ */ optional(/* @__PURE__ */ boolean(), false) }),
);

/** Whether he skipped to where he is. Such a game sets no best time and earns no achievements. */
export const isPlaytest = (state: GameState): boolean => PLAYTEST && slot.of(state).on;

export const asPlaytest = (state: GameState): GameState =>
  PLAYTEST ? slot.put(state, { on: true }) : state;

/** It lasts until he goes back to his own game, however often he starts over. */
export const playtest = /* @__PURE__ */ defineMechanic(slot, {
  unlock: "trust-fund-kid",
  keep: (slice) => slice,
});
