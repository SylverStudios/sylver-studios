import type { BarType, Key, KitId, Mode, Partner } from "./contract.ts";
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

export const MODE_COLOR: Record<Mode, number> = { attack: EMBER, guard: TEAL, solo: LIGHT };
export const FLOW_COLOR = [BONE, LIGHT, GOLD, EMBER];

export const HAND_COLOR: Record<Key, number> = { guard: SKY, light: GOLD, heavy: EMBER };
export const PARTNER_COLOR: Record<Partner, number> = { archer: LEAF, healer: TEAL };
export const TYPE_COLOR: Record<BarType, number> = {
  offence: EMBER,
  support: LEAF,
  heal: MINT,
  solo: LIGHT,
};

/** The picture for each input, per weapon. */
export const PICTURES: Record<KitId, Record<Key, IconName>> = {
  shield: { guard: "shield", light: "sword", heavy: "axe" },
  mace: { guard: "crossed", light: "maceLow", heavy: "maceHigh" },
};
/** The desktop keys, shown on the pads. */
export const KEY_NAME: Record<Key, string> = { guard: "F", light: "J", heavy: "K" };
