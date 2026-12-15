export type StrainId = "classic" | "phage" | "spore" | "prion";

export type StrainUnlock =
  | { kind: "start" }
  | { kind: "clearStage"; stage: string; label: string }
  | { kind: "win" };

export interface StrainDef {
  id: StrainId;
  name: string;
  tagline: string;
  rules: ReadonlyArray<string>;
  unlock: StrainUnlock;
  speedMult: number;
  capsidDelta: number;
  fixedCapsid: number;
  biomassMult: number;
  lungeRefund: number;
  draftBonus: number;
  startMutations: ReadonlyArray<string>;
  excluded: ReadonlyArray<string>;
  colors: ReadonlyArray<number>;
}

export const STRAINS: ReadonlyArray<StrainDef> = [
  {
    id: "classic",
    name: "Classic",
    tagline: "balanced",
    rules: ["no strengths, no weaknesses", "3 Capsid"],
    unlock: { kind: "start" },
    speedMult: 1,
    capsidDelta: 0,
    fixedCapsid: 0,
    biomassMult: 1,
    lungeRefund: 0,
    draftBonus: 0,
    startMutations: [],
    excluded: [],
    colors: [0xe0_3c_ff, 0xff_9e_f2, 0xff_ff_ff, 0xb0_2a_d6],
  },
  {
    id: "phage",
    name: "Phage",
    tagline: "fast and fragile",
    rules: ["+15% speed", "-1 Capsid", "eating refunds 30% of Lunge cooldown"],
    unlock: { kind: "clearStage", stage: "dish", label: "clear The Dish" },
    speedMult: 1.15,
    capsidDelta: -1,
    fixedCapsid: 0,
    biomassMult: 1,
    lungeRefund: 0.3,
    draftBonus: 0,
    startMutations: [],
    excluded: [],
    colors: [0x2f_6b_ff, 0x8f_b8_ff, 0xff_ff_ff, 0x1a_3c_c8],
  },
  {
    id: "spore",
    name: "Spore",
    tagline: "armored and slow",
    rules: ["+1 Capsid", "-10% speed", "starts with a Spore Satellite"],
    unlock: { kind: "clearStage", stage: "vein", label: "clear The Vein" },
    speedMult: 0.9,
    capsidDelta: 1,
    fixedCapsid: 0,
    biomassMult: 1,
    lungeRefund: 0,
    draftBonus: 0,
    startMutations: ["spores"],
    excluded: [],
    colors: [0x9b_6b_ff, 0xd2_c0_ff, 0xff_f1_d6, 0x5a_36_c8],
  },
  {
    id: "prion",
    name: "Prion",
    tagline: "one hit, huge appetite",
    rules: ["always exactly 1 Capsid", "+50% biomass", "+1 draft choice"],
    unlock: { kind: "win" },
    speedMult: 1,
    capsidDelta: 0,
    fixedCapsid: 1,
    biomassMult: 1.5,
    lungeRefund: 0,
    draftBonus: 1,
    startMutations: [],
    excluded: ["capsid", "regen", "symbiosis"],
    colors: [0xf4_f0_ff, 0xff_6f_d8, 0xff_ff_ff, 0xbb_b3_d6],
  },
];

const BY_ID = new Map<string, StrainDef>(STRAINS.map((s) => [s.id, s]));

export function strainById(id: string): StrainDef {
  return BY_ID.get(id) ?? STRAINS[0];
}

export function isStrainId(id: string): id is StrainId {
  return BY_ID.has(id);
}

export function unlockLabel(def: StrainDef): string {
  switch (def.unlock.kind) {
    case "start":
      return "unlocked";
    case "clearStage":
      return def.unlock.label;
    case "win":
      return "win a run";
  }
}

export function strainTierKey(strain: string, tier: number): string {
  const id = isStrainId(strain) ? strain : "classic";
  return `player.${id}.t${Math.max(1, Math.min(4, Math.round(tier)))}`;
}

export function strainArtKeys(): Array<string> {
  return STRAINS.flatMap((s) => [1, 2, 3, 4].map((t) => strainTierKey(s.id, t)));
}
