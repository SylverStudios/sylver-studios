/** What the game remembers between visits. Without storage, as in a sandboxed frame, it lasts the visit. */
export interface Memory {
  learned: boolean;
  /** Has the player ever built a defence stack? */
  guarded: boolean;
  offset: number;
}
const NAME = "downbeat-live";

let visit: Memory = { learned: false, guarded: false, offset: 0 };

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
