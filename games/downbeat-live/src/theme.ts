import type { BarType, ComboId, Key, KitId, Mode, Partner, Seat } from "./contract.ts";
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

/** Whose side is whose, with two people or a healer: gold is the tank, mint the healer. */
export const SEAT_COLOR: Record<Seat, number> = { tank: GOLD, healer: MINT };
export const SEAT_ICON: Record<Seat, IconName> = { tank: "tank", healer: "mend" };
export const COMBO_COLOR: Record<ComboId, number> = {
  offence: EMBER,
  defence: TEAL,
  solo: LIGHT,
  mend: LEAF,
  ward: MINT,
  dome: LIGHT,
};
/** A teammate's bar in the strip, by what they are doing. */
export const COMBO_SIGN: Record<ComboId, IconName> = {
  offence: "offence",
  defence: "stack",
  solo: "solo",
  mend: "heal",
  ward: "stack",
  dome: "dome",
};

const HEALER: Record<Key, IconName> = { guard: "charm", light: "mend", heavy: "ward" };
/** Her three, on pads and notes alike. */
export const HEALER_COLOR: Record<Key, number> = {
  guard: 0x3c_c7_b2,
  light: MINT,
  heavy: 0xee_f3_fb,
};

/** The picture for each input: the tank's by weapon, the healer's her own. */
export const PICTURES: Record<KitId, Record<Seat, Record<Key, IconName>>> = {
  shield: { tank: { guard: "shield", light: "sword", heavy: "axe" }, healer: HEALER },
  mace: { tank: { guard: "crossed", light: "maceLow", heavy: "maceHigh" }, healer: HEALER },
};
export type Letter = "f" | "d" | "s" | "j" | "k" | "l";
export const LETTER_ICON: Record<Letter, IconName> = {
  f: "keyF",
  d: "keyD",
  s: "keyS",
  j: "keyJ",
  k: "keyK",
  l: "keyL",
};
/** Alone, either character is on F J K. Two share the home row, each hold under a first finger. */
export const SOLO_KEYS: Record<Key, Letter> = { guard: "f", light: "j", heavy: "k" };
export const DUO_KEYS: Record<Seat, Record<Key, Letter>> = {
  tank: { guard: "f", light: "d", heavy: "s" },
  healer: { guard: "j", light: "k", heavy: "l" },
};
