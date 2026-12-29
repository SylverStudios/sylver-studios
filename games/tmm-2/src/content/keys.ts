import { isAround, PEOPLE } from "../economy/cronies.ts";
import { reached } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import type { ListId } from "../ui/shop.ts";

/** One key, or several that do the same sort of thing, and what they do. */
export type KeyRow = readonly [keys: string, does: string];

export interface KeyList {
  does: ReadonlyArray<KeyRow>;
  people: ReadonlyArray<KeyRow>;
}

/** The keys of what is new, of what he can put more into, and of what happens once. As many are ever on show. */
export const SHOP_KEYS: Readonly<Record<ListId, ReadonlyArray<string>>> = {
  build: ["1", "2", "3"],
  more: ["4", "5", "6", "", "", "", "", "", "", ""],
  once: ["7", "8", "9"],
};
const run = (list: ListId): string => {
  const keys = SHOP_KEYS[list].filter((key) => key !== "");
  return `${keys[0]} TO ${keys.at(-1)}`;
};

/** What the keyboard does. Somebody new is only told about the people they could hire. */
export function keyList(era: EraId): KeyList {
  return {
    does: [
      ["SPACE", "Click yourself"],
      [run("build"), "Build, or answer a card"],
      [run("more"), "Upgrade"],
      [run("once"), "Entertain"],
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
