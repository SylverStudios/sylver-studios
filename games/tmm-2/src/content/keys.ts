import { isAround, PEOPLE } from "../economy/cronies.ts";
import { reached } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { groupsOf } from "../mechanics/works/things.ts";

/** One key, or several that do the same sort of thing, and what they do. */
export type KeyRow = readonly [keys: string, does: string];

export interface KeyList {
  does: ReadonlyArray<KeyRow>;
  people: ReadonlyArray<KeyRow>;
}

/** The keys of the rows of the shop that are in sight, from the top. */
export const SHOP_KEYS: ReadonlyArray<string> = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** What the keyboard does. Somebody new is only told about the people they could hire. */
export function keyList(era: EraId): KeyList {
  return {
    does: [
      ["SPACE", "Click yourself"],
      ["1 TO 9", "Buy that row, or answer a card"],
      ...(groupsOf(era).length > 1 ? [["0", "Turn to the next tab"] as const] : []),
      ["M", "Bigger money"],
      ...(reached(era, "apprentice") ? [["P", "Post something"] as const] : []),
      ["E", "Catch what flies by"],
      ["ARROWS", "Pick left or right"],
      ["ENTER", "Put a card away"],
      ["ESC", "Close a page"],
    ],
    people: PEOPLE.filter((def) => isAround(def, era)).map(
      ({ hotkey, name }) => [hotkey.toUpperCase(), name] as const,
    ),
  };
}
