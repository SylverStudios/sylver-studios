import type { ComboId } from "./contract.ts";

/** What the game remembers between visits. Without storage, as in a sandboxed frame, it lasts the visit. */
export interface Memory {
  learned: boolean;
  /** Has the player ever built a defence stack? */
  guarded: boolean;
  offset: number;
  /** How many times each combo has been finished without a miss. */
  finished: Record<ComboId, number>;
}
const NAME = "downbeat-live";
const NONE = { offence: 0, defence: 0, solo: 0 };

let visit: Memory = { learned: false, guarded: false, offset: 0, finished: NONE };

export function recall(): Memory {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(NAME) ?? "null");
    if (typeof saved !== "object" || saved === null) {
      return visit;
    }
    return {
      learned: "learned" in saved && saved.learned === true,
      guarded: "guarded" in saved && saved.guarded === true,
      offset: "offset" in saved && typeof saved.offset === "number" ? saved.offset : 0,
      finished:
        "finished" in saved && typeof saved.finished === "object"
          ? { ...NONE, ...saved.finished }
          : NONE,
    };
  } catch {
    return visit;
  }
}

export function remember(change: Partial<Memory>) {
  visit = { ...recall(), ...change };
  try {
    localStorage.setItem(NAME, JSON.stringify(visit));
  } catch {
    // Nowhere to keep it longer.
  }
}
