import type { Crony, GameState } from "../../src/economy/economy.ts";
import type { EraId } from "../../src/economy/eras.ts";
import apprentice from "./saves/apprentice.json" with { type: "json" };
import casinos from "./saves/casinos.json" with { type: "json" };
import exile from "./saves/exile.json" with { type: "json" };
import firstTerm from "./saves/first-term.json" with { type: "json" };
import secondTerm from "./saves/second-term.json" with { type: "json" };
import kid from "./saves/trust-fund-kid.json" with { type: "json" };
import THINGS from "../../src/mechanics/works/things.json" with { type: "json" };

/** Whatever JSON can hold, or nothing. */
type Part = string | number | boolean | null | undefined | ReadonlyArray<Part> | Parts;
interface Parts {
  readonly [name: string]: Part;
}

/** What a scene starts from. The game fills in whatever is left out, as it does for any save. */
export type Save = Partial<Omit<GameState, "cronies" | "gone" | "mechanics">> & {
  gone?: ReadonlyArray<{ id: string; how: string }>;
  cronies?: Readonly<Record<string, { served: number } & Partial<Crony>>>;
  mechanics?: Readonly<Record<string, Readonly<Record<string, Part>>>>;
};

/** One good player's game, halfway through each era, with nothing about to happen. `--play-saves` made them. */
const HALFWAY: Readonly<Record<EraId, Save>> = {
  "trust-fund-kid": { ...kid, era: "trust-fund-kid" },
  casinos: { ...casinos, era: "casinos" },
  apprentice: { ...apprentice, era: "apprentice" },
  "first-term": { ...firstTerm, era: "first-term" },
  exile: { ...exile, era: "exile" },
  "second-term": { ...secondTerm, era: "second-term" },
};

/** Halfway through an era, but for what is given here. What a mechanic is given goes on top of what it has. */
export function halfway(era: EraId, { mechanics = {}, ...more }: Save = {}): Save {
  const { mechanics: has = {}, ...state } = HALFWAY[era];
  const merged = Object.entries(mechanics).map(
    ([id, slice]) => [id, { ...has[id], ...slice }] as const,
  );
  return { ...state, ...more, mechanics: { ...has, ...Object.fromEntries(merged) } };
}

/** Everything he can buy up to the end of an era, in order, or up to one thing in it, or but for the last few. */
export function bought(until: string, less = 0): Array<string> {
  const last = THINGS.findLastIndex(({ id, era }) => id === until || era === until);
  if (last < 0) {
    throw new Error(`There is nothing called ${until} to buy.`);
  }
  return THINGS.slice(0, last + 1 - less).map(({ id }) => id);
}
