/** What the game remembers between visits. A sandboxed frame has no storage and simply forgets. */
export interface Memory {
  learned: boolean;
  /** Has the player ever stopped a crash by hand? */
  guarded: boolean;
  offset: number;
}
const NAME = "downbeat-live";

export function recall(): Memory {
  const blank = { learned: false, guarded: false, offset: 0 };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(NAME) ?? "{}");
    if (typeof saved !== "object" || saved === null) {
      return blank;
    }
    return {
      learned: "learned" in saved && saved.learned === true,
      guarded: "guarded" in saved && saved.guarded === true,
      offset: "offset" in saved && typeof saved.offset === "number" ? saved.offset : 0,
    };
  } catch {
    return blank;
  }
}

export function remember(change: Partial<Memory>) {
  try {
    localStorage.setItem(NAME, JSON.stringify({ ...recall(), ...change }));
  } catch {
    // Nowhere to keep it.
  }
}
