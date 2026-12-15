import { CORTEX_SPECIES } from "./cortex/species.ts";
import type { SpeciesDef } from "./types.ts";

function species(
  def: Omit<SpeciesDef, "hazard" | "aware" | "faces" | "wobble"> & Partial<SpeciesDef>,
): SpeciesDef {
  return { hazard: false, aware: false, faces: false, wobble: 0.05, ...def };
}

export const SPECIES = {
  mote: species({
    id: "mote",
    name: "Mote",
    artKey: "mob.dish.mote",
    sizeClass: "XS",
    bodyDiameter: 10,
    canvas: 16,
    behavior: "inert",
    params: { speed: 9, accel: 14, jitter: 18 },
    spawnWeight: 1,
    maxAlive: 26,
    colors: [0xf4_f7_a1, 0xd3_ef_6a, 0x9b_d9_4a],
    wobble: 0.03,
  }),
  coccus: species({
    id: "coccus",
    name: "Coccus",
    artKey: "mob.dish.coccus",
    sizeClass: "S",
    bodyDiameter: 16,
    canvas: 24,
    behavior: "drift",
    params: { speed: 44, accel: 140, jitter: 230 },
    spawnWeight: 1.1,
    maxAlive: 26,
    colors: [0xa6_f0_4b, 0x5f_cf_3c, 0xe5_ff_9c],
  }),
  bacillus: species({
    id: "bacillus",
    name: "Bacillus",
    artKey: "mob.dish.bacillus",
    sizeClass: "M",
    bodyDiameter: 24,
    canvas: 32,
    behavior: "skittish",
    params: { speed: 46, accel: 130, jitter: 170, sense: 110, burstSpeed: 250, burstCooldown: 1.4 },
    faces: true,
    aware: true,
    spawnWeight: 1,
    maxAlive: 18,
    colors: [0xd8_ec_4a, 0xa4_c9_33, 0xf7_ff_b0],
  }),
  vibrio: species({
    id: "vibrio",
    name: "Vibrio",
    artKey: "mob.dish.vibrio",
    sizeClass: "L",
    bodyDiameter: 36,
    canvas: 48,
    behavior: "school",
    params: { speed: 88, accel: 170, jitter: 60, sense: 150, groupMin: 3, groupMax: 5 },
    faces: true,
    aware: true,
    spawnWeight: 0.9,
    maxAlive: 15,
    colors: [0x48_d8_c8, 0x2a_9f_a6, 0xb6_ff_f0],
  }),
  paramecium: species({
    id: "paramecium",
    name: "Paramecium",
    artKey: "mob.dish.paramecium",
    sizeClass: "XL",
    bodyDiameter: 52,
    canvas: 64,
    behavior: "patrol",
    params: { speed: 122, accel: 220, turnRate: 1.5, sense: 170 },
    faces: true,
    aware: true,
    spawnWeight: 0.8,
    maxAlive: 7,
    colors: [0xd9_f5_9a, 0x9f_ce_63, 0xfa_ff_d8],
  }),
  amoeba: species({
    id: "amoeba",
    name: "Amoeba",
    artKey: "mob.dish.amoeba",
    sizeClass: "XXL",
    bodyDiameter: 76,
    canvas: 96,
    behavior: "hunt",
    params: { speed: 64, accel: 90, jitter: 40, sense: 300, alertTime: 0.75, giveUpTime: 2.4 },
    aware: true,
    spawnWeight: 0.65,
    maxAlive: 4,
    colors: [0x8f_e3_5a, 0x4f_ae_45, 0xd2_ff_a8],
    wobble: 0.08,
  }),
  rotifer: species({
    id: "rotifer",
    name: "Rotifer",
    artKey: "mob.dish.rotifer",
    sizeClass: "Giant",
    bodyDiameter: 110,
    canvas: 128,
    behavior: "vortex",
    params: { speed: 24, accel: 30, jitter: 20, pullRange: 4.6, pullStrength: 270, sense: 260 },
    faces: true,
    aware: true,
    spawnWeight: 0.45,
    maxAlive: 2,
    colors: [0xf2_c1_4e, 0xc9_8b_2e, 0xff_e9_a3],
    wobble: 0.04,
  }),
  colony: species({
    id: "colony",
    name: "The Colony",
    artKey: "boss.colony",
    sizeClass: "Apex",
    bodyDiameter: 240,
    canvas: 256,
    behavior: "colony",
    params: { speed: 46, accel: 70 },
    aware: true,
    spawnWeight: 0,
    maxAlive: 1,
    colors: [0x9c_cf_3e, 0x5d_8f_2a, 0xe9_f7_74, 0x3b_6b_26],
    wobble: 0.035,
    shrinkResist: 0.4,
  }),
  nodule: species({
    id: "nodule",
    name: "Nodule",
    artKey: "boss.colony.nodule",
    sizeClass: "Part",
    bodyDiameter: 24,
    canvas: 32,
    behavior: "nodule",
    params: { speed: 0, accel: 0 },
    faces: true,
    spawnWeight: 0,
    maxAlive: 6,
    colors: [0xf3_f5_6a, 0xb9_d6_3c, 0xff_ff_c4],
    wobble: 0.06,
  }),
  bud: species({
    id: "bud",
    name: "Colony Bud",
    artKey: "mob.dish.coccus",
    sizeClass: "S",
    bodyDiameter: 16,
    canvas: 24,
    behavior: "bud",
    params: { speed: 70, accel: 160, jitter: 200, sense: 400 },
    aware: true,
    spawnWeight: 0,
    maxAlive: 40,
    colors: [0xc6_e8_5a, 0x86_b8_3a, 0xf0_ff_b0],
  }),
  spill: species({
    id: "spill",
    name: "Spilled Mass",
    artKey: "mob.dish.mote",
    sizeClass: "XS",
    bodyDiameter: 10,
    canvas: 16,
    behavior: "spill",
    params: { speed: 0, accel: 0 },
    spawnWeight: 0,
    maxAlive: 80,
    colors: [0xe0_3c_ff, 0xff_9e_f2, 0xff_ff_ff],
    wobble: 0.05,
  }),
} satisfies Record<string, SpeciesDef>;

const SPECIES_BY_ID = new Map<string, SpeciesDef>([
  ...Object.entries(SPECIES),
  ...Object.entries(CORTEX_SPECIES),
]);

export function allSpecies(): Array<SpeciesDef> {
  return [...SPECIES_BY_ID.values()];
}

export function speciesById(id: string): SpeciesDef | undefined {
  return SPECIES_BY_ID.get(id);
}

export function isApex(def: SpeciesDef): boolean {
  return def.sizeClass === "Apex";
}

export function isBossPart(def: SpeciesDef): boolean {
  return def.sizeClass === "Part";
}

export function bodyRadius(def: SpeciesDef): number {
  return def.bodyDiameter / 2;
}
