import { thingsOf } from "../facts.ts";
import type { GameState } from "../../economy/economy.ts";
import { running } from "../buffs.ts";
import { isDone } from "../model.ts";
import { secondTerm } from "./slot.ts";

/** While he has it on, it is not in the room. */
export const isCrowned = (state: GameState): boolean =>
  running(state).some(({ buff }) => buff.id === "crown");

/** What stands in the room by now: "gold-7" once he has seven things of this era, and whatever he was given. */
export function furniture(state: GameState): ReadonlySet<string> {
  const had = thingsOf("second-term").filter(({ id }) => isDone(state, id)).length;
  return new Set([
    ...Array.from({ length: had }, (_, i) => `gold-${i + 1}`),
    ...secondTerm
      .of(state)
      .taken.filter((id) => id !== "crown" || !isCrowned(state))
      .map((id) => `gift-${id}`),
  ]);
}
