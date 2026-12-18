import { GENES } from "../../sim/meta/genes.ts";
import { strainArtKeys } from "../../sim/meta/strains.ts";
import { MUTATIONS } from "../../sim/mutations.ts";
import { allSpecies } from "../../sim/species.ts";
import { STAGES } from "../../sim/stages.ts";

export const PLAYER_TIERS = [
  "player.classic.t1",
  "player.classic.t2",
  "player.classic.t3",
  "player.classic.t4",
];

export const TIER_BODY = [24, 40, 64, 104];

export function creatureArtKeys(): Array<string> {
  const keys = new Set<string>();
  for (const def of allSpecies()) {
    keys.add(def.artKey);
  }
  return [...keys];
}

export function requiredArtKeys(): Array<string> {
  const keys = new Set<string>([
    ...PLAYER_TIERS,
    ...creatureArtKeys(),
    "ui.panel",
    "ui.button",
    "ui.capsid.full",
    "ui.capsid.empty",
    "ui.logo",
    "ui.lunge",
    "icon.mut.unknown",
    "fx.macrophage.call.load",
  ]);
  for (const stage of STAGES) {
    keys.add(stage.bgBaseKey);
    keys.add(stage.bgParticulateKey);
  }
  for (const m of MUTATIONS) {
    keys.add(`icon.mut.${m.id}`);
  }
  for (const key of strainArtKeys()) {
    keys.add(key);
  }
  for (const g of GENES) {
    keys.add(g.icon);
  }
  return [...keys];
}

export function wantsOutline(key: string): boolean {
  return (
    key.startsWith("mob.") ||
    key.startsWith("boss.") ||
    key === "fx.macrophage.burst.drop" ||
    key === "fx.macrophage.call.net" ||
    key === "fx.macrophage.call.load" ||
    framedOutline(key)
  );
}

export function framedOutline(key: string): boolean {
  return (
    key.startsWith("fx.dish.rotifer.") ||
    key === "fx.vein.monocyte.reach" ||
    key === "fx.vein.lymphocyte.pursuit" ||
    key === "fx.vein.neutrophil.cutoff"
  );
}
