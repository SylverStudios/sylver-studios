import type { PlayerStats } from "../stats.ts";
import { TUNING } from "../tuning.ts";
import { geneLevel } from "./genes.ts";
import { resistanceEffects } from "./resistance.ts";
import { strainById } from "./strains.ts";

export const FREE_REROLLS = 1;

export interface RunModifiers {
  strain: string;
  resistance: number;
  startCapsid: number;
  fixedCapsid: number;
  speedMult: number;
  biomassMult: number;
  lungeCooldownMult: number;
  lungeRefund: number;
  headStart: number;
  draftBonus: number;
  rerolls: number;
  banishes: number;
  primed: boolean;
  startMutations: ReadonlyArray<string>;
  creatureSpeedMult: number;
  hunterBias: number;
  bossScale: number;
  hazardLifeMult: number;
  splicer: number;
}

export const NEUTRAL_MODS: RunModifiers = Object.freeze({
  strain: "classic",
  resistance: 0,
  startCapsid: TUNING.capsid.start,
  fixedCapsid: 0,
  speedMult: 1,
  biomassMult: 1,
  lungeCooldownMult: 1,
  lungeRefund: 0,
  headStart: 1,
  draftBonus: 0,
  rerolls: 0,
  banishes: 0,
  primed: false,
  startMutations: [],
  creatureSpeedMult: 1,
  hunterBias: 0,
  bossScale: 1,
  hazardLifeMult: 1,
  splicer: 0,
});

export function buildModifiers(
  genes: Readonly<Record<string, number>>,
  strainId: string,
  resistance: number,
): RunModifiers {
  const strain = strainById(strainId);
  const res = resistanceEffects(resistance);
  const capsid =
    strain.fixedCapsid > 0
      ? strain.fixedCapsid
      : Math.max(
          1,
          TUNING.capsid.start +
            geneLevel(genes, "reinforced") +
            strain.capsidDelta +
            res.capsidDelta,
        );
  return {
    strain: strain.id,
    resistance: Math.max(0, Math.floor(resistance)),
    startCapsid: capsid,
    fixedCapsid: strain.fixedCapsid,
    speedMult: strain.speedMult,
    biomassMult: strain.biomassMult * (1 + 0.05 * geneLevel(genes, "medium")),
    lungeCooldownMult: Math.pow(0.95, geneLevel(genes, "quick")),
    lungeRefund: strain.lungeRefund,
    headStart: 1 + 0.1 * geneLevel(genes, "headstart"),
    draftBonus: strain.draftBonus + geneLevel(genes, "wider"),
    rerolls: FREE_REROLLS + geneLevel(genes, "reroll"),
    banishes: geneLevel(genes, "banish"),
    primed: geneLevel(genes, "primed") > 0,
    startMutations: strain.startMutations,
    creatureSpeedMult: res.creatureSpeedMult,
    hunterBias: res.hunterBias,
    bossScale: res.bossScale,
    hazardLifeMult: res.hazardLifeMult,
    splicer: geneLevel(genes, "splicer"),
  };
}

export function applyRunMods(stats: PlayerStats, mods: RunModifiers): PlayerStats {
  return {
    ...stats,
    topSpeedMult: stats.topSpeedMult * mods.speedMult,
    biomassMult: stats.biomassMult * mods.biomassMult,
    lungeCooldown: stats.lungeCooldown * mods.lungeCooldownMult,
  };
}
