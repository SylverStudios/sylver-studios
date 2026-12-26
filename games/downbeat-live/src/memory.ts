import type { ComboId } from "./contract.ts";

/** What the game remembers between visits. Without storage, as in a sandboxed frame, it lasts the visit. */
export interface Memory {
  learned: boolean;
  /** The same for the healer's first minute. */
  mended: boolean;
  /** Has the player ever built a defence stack? */
  guarded: boolean;
  /** Or made a ward? */
  warded: boolean;
  offset: number;
  /** How many times each combo has been finished without a miss. */
  finished: Record<ComboId, number>;
}
const NAME = "downbeat-live";
const NONE = { offence: 0, defence: 0, solo: 0, mend: 0, ward: 0, dome: 0 };

let visit: Memory = {
  learned: false,
  mended: false,
  guarded: false,
  warded: false,
  offset: 0,
  finished: NONE,
};

export function recall(): Memory {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(NAME) ?? "null");
    if (typeof saved !== "object" || saved === null) {
      return visit;
    }
    return {
      learned: "learned" in saved && saved.learned === true,
      mended: "mended" in saved && saved.mended === true,
      guarded: "guarded" in saved && saved.guarded === true,
      warded: "warded" in saved && saved.warded === true,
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
