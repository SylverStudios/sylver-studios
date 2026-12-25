import type { Key, KitId, Mode, Player } from "./contract.ts";
import type { IconName } from "./art.ts";

export const INK = 0x12_0d_1f;
export const NIGHT = 0x1a_13_30;
export const DUSK = 0x3d_2f_6b;
export const HAZE = 0x87_76_b8;
export const BONE = 0xf7_ef_d8;
export const GOLD = 0xf5_b8_35;
export const LIGHT = 0xff_e6_80;
export const SKY = 0xa9_d8_ff;
export const TEAL = 0x3c_c7_b2;
export const MINT = 0x9f_f5_da;
export const RED = 0xd9_41_4d;
export const EMBER = 0xff_85_61;
export const LEAF = 0x6f_c2_4c;
export const WHITE = 0xff_ff_ff;

export const MODE_COLOR: Record<Mode, number> = {
  attack: EMBER,
  guard: TEAL,
  fill: LIGHT,
  solo: LIGHT,
};
export const FLOW_COLOR = [BONE, LIGHT, GOLD, EMBER];

export const HAND_COLOR: Record<Key, number> = { q: GOLD, w: SKY };
/** Whose light it is. */
export const LIGHT_COLOR: Record<Player, number> = { tank: GOLD, archer: LEAF, healer: TEAL };

/** The picture for each hand, per weapon. */
export const PICTURES: Record<KitId, Record<Key, IconName>> = {
  shield: { q: "sword", w: "shield" },
  mace: { q: "maceLow", w: "maceHigh" },
};
