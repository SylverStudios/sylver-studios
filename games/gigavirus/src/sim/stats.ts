import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { stackOf } from "./mutations.ts";
import type { Stacks } from "./mutations.ts";
import { TUNING } from "./tuning.ts";

export const CHEMOTAXIS_BASE_RANGE = 4.5;
export const CHEMOTAXIS_REACH = 40;

export interface PlayerStats {
  topSpeedMult: number;
  accelMult: number;
  gripMult: number;
  biomassMult: number;
  maxCapsidBonus: number;
  lungeCooldown: number;
  lungeCharges: number;
  chemotaxisRange: number;
  frenzyWindow: number;
  edibleMult: number;
  lysis: boolean;
  auraRate: number;
  sporeCount: number;
  regenEvery: number;
  molt: boolean;
  cloneCount: number;
  dormant: boolean;
  apex: boolean;
  fever: boolean;
  titan: boolean;
  chainChance: number;
  senseStacks: number;
  senseSpeed: number;
  adrenalineDuration: number;
  adrenalineCooldown: number;
  parasite: boolean;
  singularity: boolean;
  draftBonus: number;
  overdrive: boolean;
  swarmCount: number;
  tailRank: number;
  pup: boolean;
  payloadRank: number;
  rush: boolean;
  budding: boolean;
  hunger: boolean;
  weave: boolean;
  lysogeny: boolean;
  symbiosis: boolean;
}

export function deriveStats(stacks: Stacks): PlayerStats {
  const s = (id: string) => stackOf(stacks, id);
  const regen = s("regen");
  const chemotaxis = s("chemotaxis");
  const chain = s("chain");
  const sense = s("sense");
  const adrenaline = s("adrenaline");
  return {
    topSpeedMult: 1 + 0.06 * s("flagella"),
    accelMult: 1 + 0.2 * s("cilia"),
    gripMult: 1 + 0.2 * s("cilia"),
    biomassMult: 1 + 0.05 * s("enzymes"),
    maxCapsidBonus: s("capsid") + (s("titan") > 0 ? 2 : 0) - s("hypermutation"),
    lungeCooldown: TUNING.lunge.cooldown * Math.pow(0.92, s("twitch")),
    lungeCharges: 1 + s("second_wind"),
    chemotaxisRange: chemotaxis > 0 ? CHEMOTAXIS_BASE_RANGE * (1 + 0.35 * (chemotaxis - 1)) : 0,
    frenzyWindow: TUNING.frenzy.window + 0.4 * s("metabolism"),
    edibleMult: 1 + 0.04 * s("receptor"),
    lysis: s("lysis") > 0,
    auraRate: 0.04 * s("aura"),
    sporeCount: s("spores"),
    regenEvery: regen > 0 ? 40 - 8 * (regen - 1) : 0,
    molt: s("molt") > 0,
    cloneCount: s("mitosis"),
    dormant: s("dormant") > 0,
    apex: s("apex") > 0,
    fever: s("fever") > 0,
    titan: s("titan") > 0,
    chainChance: chain > 0 ? MT.chain.chance + MT.chain.chancePerStack * (chain - 1) : 0,
    senseStacks: sense,
    senseSpeed: sense > 0 ? MT.sense.speed + MT.sense.speedPerStack * (sense - 1) : 0,
    adrenalineDuration:
      adrenaline > 0
        ? MT.adrenaline.duration + MT.adrenaline.durationPerStack * (adrenaline - 1)
        : 0,
    adrenalineCooldown:
      MT.adrenaline.cooldown + MT.adrenaline.cooldownPerStack * Math.max(0, adrenaline - 1),
    parasite: s("parasite") > 0,
    singularity: s("singularity") > 0,
    draftBonus: s("hypermutation"),
    overdrive: s("overdrive") > 0,
    swarmCount: s("swarm") > 0 ? MT.hive.count : 0,
    tailRank: s("tail"),
    pup: s("pup") > 0,
    payloadRank: s("payload"),
    rush: s("rush") > 0,
    budding: s("budding") > 0,
    lysogeny: s("lysogeny") > 0,
    hunger: s("hunger") > 0,
    weave: s("weave") > 0,
    symbiosis: s("symbiosis") > 0,
  };
}
