import { stackOf } from "./mutations.ts";
import type { Stacks } from "./mutations.ts";
import { TUNING } from "./tuning.ts";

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
  moltStacks: number;
  cloneCount: number;
  dormant: boolean;
  apex: boolean;
  storm: boolean;
  titan: boolean;
}

export function deriveStats(stacks: Stacks): PlayerStats {
  const s = (id: string) => stackOf(stacks, id);
  const regen = s("regen");
  const chemotaxis = s("chemotaxis");
  return {
    topSpeedMult: (1 + 0.12 * s("flagella")) * Math.pow(0.92, s("gigantism")),
    accelMult: 1 + 0.2 * s("cilia"),
    gripMult: 1 + 0.2 * s("cilia"),
    biomassMult: (1 + 0.12 * s("enzymes")) * (1 + 0.2 * s("gigantism")),
    maxCapsidBonus: s("capsid") + (s("titan") > 0 ? 2 : 0),
    lungeCooldown: TUNING.lunge.cooldown * Math.pow(0.85, s("twitch")),
    lungeCharges: 1 + s("second_wind"),
    chemotaxisRange: chemotaxis > 0 ? 4.5 * (1 + 0.35 * (chemotaxis - 1)) : 0,
    frenzyWindow: TUNING.frenzy.window + 0.5 * s("metabolism"),
    edibleMult: 1 + 0.08 * s("receptor"),
    lysis: s("lysis") > 0,
    auraRate: 0.04 * s("aura"),
    sporeCount: s("spores"),
    regenEvery: regen > 0 ? 40 - 8 * (regen - 1) : 0,
    moltStacks: s("molt"),
    cloneCount: s("mitosis"),
    dormant: s("dormant") > 0,
    apex: s("apex") > 0,
    storm: s("storm") > 0,
    titan: s("titan") > 0,
  };
}
