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
  cardText: ReadonlyMap<string, string>;
  colors: ReadonlyArray<number>;
}

export const STRAINS: ReadonlyArray<StrainDef> = [
  {
    id: "classic",
    name: "Classic",
    tagline: "Balanced",
    rules: ["No strengths, no weaknesses", "3 Capsid"],
    unlock: { kind: "start" },
    speedMult: 1,
    capsidDelta: 0,
    fixedCapsid: 0,
    biomassMult: 1,
    lungeRefund: 0,
    draftBonus: 0,
    startMutations: [],
    excluded: [],
    cardText: new Map(),
    colors: [0xe0_3c_ff, 0xff_9e_f2, 0xff_ff_ff, 0xb0_2a_d6],
  },
  {
    id: "phage",
    name: "Phage",
    tagline: "Fast and fragile",
    rules: ["+15% speed", "-1 Capsid", "Eating refunds 30% of Lunge cooldown (0.6 s minimum)"],
    unlock: { kind: "clearStage", stage: "dish", label: "Clear The Dish" },
    speedMult: 1.15,
    capsidDelta: -1,
    fixedCapsid: 0,
    biomassMult: 1,
    lungeRefund: 0.3,
    draftBonus: 0,
    startMutations: [],
    excluded: [],
    cardText: new Map(),
    colors: [0x2f_6b_ff, 0x8f_b8_ff, 0xff_ff_ff, 0x1a_3c_c8],
  },
  {
    id: "spore",
    name: "Spore",
    tagline: "Armored and slow",
    rules: ["+1 Capsid", "-10% speed", "Starts with a Spore Satellite"],
    unlock: { kind: "clearStage", stage: "vein", label: "Clear The Vein" },
    speedMult: 0.9,
    capsidDelta: 1,
    fixedCapsid: 0,
    biomassMult: 1,
    lungeRefund: 0,
    draftBonus: 0,
    startMutations: ["spores"],
    excluded: [],
    cardText: new Map(),
    colors: [0x9b_6b_ff, 0xd2_c0_ff, 0xff_f1_d6, 0x5a_36_c8],
  },
  {
    id: "prion",
    name: "Prion",
    tagline: "One hit, huge appetite",
    rules: ["Always 1 Capsid", "+50% biomass", "+1 draft choice"],
    unlock: { kind: "win" },
    speedMult: 1,
    capsidDelta: 0,
    fixedCapsid: 1,
    biomassMult: 1.5,
    lungeRefund: 0,
    draftBonus: 1,
    startMutations: [],
    excluded: ["capsid", "regen", "symbiosis", "hypermutation"],
    cardText: new Map([
      [
        "titan",
        "Whatever hits you is knocked away and shrinks 30% in radius (Prion gains no Capsid)",
      ],
    ]),
    colors: [0xf4_f0_ff, 0xff_6f_d8, 0xff_ff_ff, 0xbb_b3_d6],
  },
];

const BY_ID = new Map<string, StrainDef>(STRAINS.map((s) => [s.id, s]));

export function strainById(id: string): StrainDef {
  return BY_ID.get(id) ?? STRAINS[0];
}

export interface CardMutation {
  id: string;
  short: string;
}

export function mutationCardText(def: CardMutation, strain: string): string {
  return strainById(strain).cardText.get(def.id) ?? def.short;
}

export function isStrainId(id: string): id is StrainId {
  return BY_ID.has(id);
}

export function unlockLabel(def: StrainDef): string {
  switch (def.unlock.kind) {
    case "start":
      return "Unlocked";
    case "clearStage":
      return def.unlock.label;
    case "win":
      return "Win a run";
  }
}

export function strainTierKey(strain: string, tier: number): string {
  const id = isStrainId(strain) ? strain : "classic";
  return `player.${id}.t${Math.max(1, Math.min(4, Math.round(tier)))}`;
}

export function strainArtKeys(): Array<string> {
  return STRAINS.flatMap((s) => [1, 2, 3, 4].map((t) => strainTierKey(s.id, t)));
}
