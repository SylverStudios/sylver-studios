import type { BossDef } from "./boss.ts";
import { COLONY_BOSS } from "./colony.ts";
import { MACROPHAGE_BOSS } from "./macrophage.ts";
import { WARDEN_BOSS } from "./cortex/warden.ts";

export const BOSSES: ReadonlyMap<string, BossDef> = new Map(
  [COLONY_BOSS, MACROPHAGE_BOSS, WARDEN_BOSS].map((def) => [def.species, def]),
);

export function bossDef(species: string): BossDef {
  const def = BOSSES.get(species);
  if (!def) {
    throw new Error(`Unknown boss ${species}`);
  }
  return def;
}
