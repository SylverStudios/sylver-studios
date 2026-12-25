import achievements from "./achievements.json";

/** Something he can be given credit for. `achievements.json` holds them in gallery order, by era. */
export interface Achievement {
  id: string;
  era: string;
  /** Ours. */
  name: string;
  /** Ours too: how to get it. */
  hint: string;
  /** What really happened. Everything in it is true. */
  fact: string;
  date: string;
  sources: ReadonlyArray<string>;
  /** Its picture at full size. The small one is in the "achievements/icons" sheet, in the same order. */
  art: string;
  /** A question mark until it is earned, because the surprise is the joke. */
  hidden?: boolean;
}

export const ACHIEVEMENTS: ReadonlyArray<Achievement> = achievements;

const BY_ID = new Map(ACHIEVEMENTS.map((each) => [each.id, each]));

export function achievement(id: string): Achievement {
  const found = BY_ID.get(id);
  if (!found) {
    throw new Error(`Nobody gives an award for ${id}`);
  }
  return found;
}
