import type { KitId, Mode } from "./contract.ts";
import type { IconName } from "./art.ts";

export const INK = 0x12_0d_1f;
export const NIGHT = 0x1a_13_30;
export const DUSK = 0x3d_2f_6b;
export const HAZE = 0x87_76_b8;
export const BONE = 0xf7_ef_d8;
export const GOLD = 0xf5_b8_35;
export const LIGHT = 0xff_e6_80;
export const VIOLET = 0xdd_c1_ff;
export const TEAL = 0x3c_c7_b2;
export const MINT = 0x9f_f5_da;
export const RED = 0xd9_41_4d;
export const EMBER = 0xff_85_61;
export const LEAF = 0x6f_c2_4c;

export const MODE_COLOR: Record<Mode, number> = {
  attack: EMBER,
  brace: TEAL,
  fill: LIGHT,
  solo: LIGHT,
};
export const FLOW_COLOR = [BONE, LIGHT, GOLD, EMBER];

/** The picture for each hand and stance, per weapon. */
export const PICTURES: Record<KitId, { q: IconName; w: IconName; attack: IconName }> = {
  shield: { q: "sword", w: "shield", attack: "attack" },
  mace: { q: "maceLow", w: "maceHigh", attack: "maces" },
};
