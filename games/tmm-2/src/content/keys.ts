import { PROPERTIES } from "../economy/balance.ts";
import { isAround, PEOPLE } from "../economy/cabinet.ts";
import type { EraId } from "../economy/eras.ts";

/** One key, or several that do the same sort of thing, and what they do. */
export type KeyRow = readonly [keys: string, does: string];

export interface KeyList {
  does: ReadonlyArray<KeyRow>;
  people: ReadonlyArray<KeyRow>;
}

const builds = Object.values(PROPERTIES).map(({ hotkey }) => hotkey);

/** What the keyboard does. Somebody new is only told about the people they could hire. */
export function keyList(era: EraId): KeyList {
  return {
    does: [
      ["SPACE", "Click yourself"],
      [`${builds[0]} TO ${builds.at(-1)}`, "Build. Hold for more"],
      ["M", "Bigger money"],
      ["P", "Post something"],
      ["E", "Catch what flies by"],
      ["ARROWS", "Pick left or right"],
      ["X", "Shout FAKE NEWS!"],
      ["K", "Send the lawyers"],
      ["Z", "Delay a trial"],
      ["ENTER", "Put a card away"],
      ["ESC", "Close a page"],
    ],
    people: PEOPLE.filter((def) => isAround(def, era)).map(
      ({ hotkey, name }) => [hotkey.toUpperCase(), name] as const,
    ),
  };
}
