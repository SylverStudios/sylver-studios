import type { BossDef } from "./boss.ts";
import { COLONY_BOSS } from "./colony.ts";

export const BOSSES: ReadonlyMap<string, BossDef> = new Map([[COLONY_BOSS.species, COLONY_BOSS]]);

export function bossDef(species: string): BossDef {
  const def = BOSSES.get(species);
  if (!def) {
    throw new Error(`Unknown boss ${species}`);
  }
  return def;
}
