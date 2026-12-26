import type { EraId } from "../economy/eras.ts";
import { BOARDROOM } from "./rooms/apprentice.ts";
import { CASINO_FLOOR } from "./rooms/casinos.ts";
import { MAR_A_LAGO } from "./rooms/exile.ts";
import { OVAL_OFFICE } from "./rooms/first-term.ts";
import { GOLD_OFFICE } from "./rooms/second-term.ts";
import { FREDS_OFFICE } from "./rooms.ts";
import type { Parts } from "./rooms.ts";

/** Light, middle and dark. */
export interface Metal {
  light: string;
  middle: string;
  dark: string;
}

/** What a panel or a counter is made of. `drawn.ts` knows how to paint each. */
export type Stuff =
  | { kind: "paper"; base: string; flecks: ReadonlyArray<string> }
  | { kind: "stripes"; base: string; stripe: string }
  | { kind: "wood"; base: string; dark: string; light: string }
  | { kind: "gilt"; base: string; gleam: string; shade: string }
  | { kind: "marble"; veil: string; share: number };

/** Everything that changes about the room and the interface from one era to the next. */
export interface Look {
  room: { tint: number } & (
    | { parts: Parts }
    | {
        /** The row of the room at the top of the screen, so that what it is known by shows over the table. */
        top: number;
        /** The row where the room starts again behind the table on a phone. */
        low: number;
      }
  );
  land: {
    /** What a state is before it is gold, dark to light. */
    ramp: ReadonlyArray<string>;
    border: string;
    /** How thick the land is, seen from the front. */
    side: string;
  };
  /** Shop buttons and the cash, on better and better stock. */
  card: {
    stock: Stuff;
    rim: Metal;
    thick: number;
    band: string;
    scrolls?: boolean;
    rubies?: boolean;
  };
  inks: { title: number; price: number; good: number };
  /** Name plates and other small signs. */
  plate: { fill: number; trim: number; text: number; dim: number };
  tab: { fill: number; open: number; text: number };
  counter: { stuff: Stuff; lip: Metal; ink: number; alarm: number };
  ticker: { bar: number; trim: number; flag: readonly [number, number] };
  dock: string;
  /** The ink of the big number, dark to light. Gold unless given. */
  cash?: ReadonlyArray<string>;
}

const GOLD: Metal = { light: "#fff3b0", middle: "#e8b43a", dark: "#8a5310" };
const BRASS: Metal = { light: "#f0cf86", middle: "#b98a3c", dark: "#6b4518" };
const STEEL: Metal = { light: "#d5dbe2", middle: "#8b949e", dark: "#474e57" };
const NEON: Metal = { light: "#ffd0ec", middle: "#e0308c", dark: "#7a1050" };
const PAINT: Metal = { light: "#cfc6b4", middle: "#a79c88", dark: "#8a7d62" };

const LOOKS: Readonly<Record<EraId, Look>> = {
  /** Fred's back office: typed cards, enamel paint and a blueprint. */
  "trust-fund-kid": {
    room: { parts: FREDS_OFFICE, tint: 0xff_ff_ff },
    land: {
      ramp: ["#86a4c8", "#aac4e0", "#cfe0f0", "#f2f8ff"],
      border: "#1f477c",
      side: "#17355c",
    },
    card: {
      stock: { kind: "paper", base: "#f3ecd8", flecks: ["#ebe3cc", "#f9f4e6"] },
      rim: PAINT,
      thick: 0,
      band: "#8a8272",
    },
    inks: { title: 0x33_23_1a, price: 0xa8_12_1e, good: 0x1c_6b_2a },
    plate: { fill: 0x4a_40_34, trim: 0xa7_9c_88, text: 0xef_e6_cf, dim: 0xc8_bd_a4 },
    tab: { fill: 0x3f_36_2c, open: 0x6f_66_56, text: 0xe4_da_c2 },
    counter: {
      stuff: { kind: "wood", base: "#8a5630", dark: "#6b3f20", light: "#a56c40" },
      lip: PAINT,
      ink: 0xff_f0_d8,
      alarm: 0xff_d0_c0,
    },
    ticker: { bar: 0x2e_26_20, trim: 0xa7_9c_88, flag: [0x6f_66_56, 0x86_7c_6a] },
    dock: "#cfc6b4",
    cash: ["#c9bc9c", "#4a3626", "#3a2a1c", "#3a2a1c"],
  },
  /** Atlantic City: pink neon, brass and felt. */
  casinos: {
    room: { parts: CASINO_FLOOR, tint: 0xff_ff_ff },
    land: {
      ramp: ["#caa868", "#e2c890", "#f2e2b8", "#fff4d8"],
      border: "#7a1838",
      side: "#5a1028",
    },
    card: {
      stock: { kind: "paper", base: "#fff2dc", flecks: ["#fbe8cc", "#fffaf0"] },
      rim: NEON,
      thick: 1,
      band: "#c01c74",
    },
    inks: { title: 0x40_10_2a, price: 0xb0_10_58, good: 0x1c_6b_2a },
    plate: { fill: 0x3a_12_50, trim: 0xe0_30_8c, text: 0xff_d2_4a, dim: 0xe8_b0_dc },
    tab: { fill: 0x3a_12_50, open: 0xc0_1c_74, text: 0xff_c8_60 },
    counter: {
      stuff: { kind: "paper", base: "#7a1230", flecks: ["#8e1a3c", "#681028", "#c08a30"] },
      lip: BRASS,
      ink: 0xff_f0_d8,
      alarm: 0xff_d0_c0,
    },
    ticker: { bar: 0x1c_08_26, trim: 0xe0_30_8c, flag: [0xb0_18_6a, 0xe0_30_8c] },
    dock: "#f0a0cc",
    cash: ["#40102a", "#a0145c", "#d83a88", "#ff9ac8"],
  },
  /** The boardroom after dark: mahogany, steel and blue glass. */
  apprentice: {
    room: { parts: BOARDROOM, tint: 0xff_ff_ff },
    land: {
      ramp: ["#a8683c", "#d09a5c", "#ecc890", "#ffecc4"],
      border: "#2a0e08",
      side: "#1c0804",
    },
    card: {
      stock: { kind: "paper", base: "#e8eef4", flecks: ["#dde6ee", "#f2f6fa"] },
      rim: STEEL,
      thick: 2,
      band: "#8a1c1c",
    },
    inks: { title: 0x14_1c_2c, price: 0xa0_14_1c, good: 0x1c_60_2a },
    plate: { fill: 0x12_1a_26, trim: 0x5a_a6_d8, text: 0xbf_e6_ff, dim: 0x7f_b0_d0 },
    tab: { fill: 0x1a_22_30, open: 0x8a_1c_1c, text: 0x9c_d0_f0 },
    counter: {
      stuff: { kind: "wood", base: "#6a2a1c", dark: "#541d12", light: "#8a3c28" },
      lip: STEEL,
      ink: 0xff_f0_d8,
      alarm: 0xff_d0_c0,
    },
    ticker: { bar: 0x0c_10_18, trim: 0x5a_a6_d8, flag: [0x2a_6a_9c, 0x3c_8c_c8] },
    dock: "#b9c4d0",
    cash: ["#0c1830", "#1c3c64", "#2a5a8c", "#5a90c0"],
  },
  /** The Oval Office as he found it: cream, navy and a little gold. */
  "first-term": {
    room: { parts: OVAL_OFFICE, tint: 0xff_ff_ff },
    land: {
      ramp: ["#4a7a4a", "#74a068", "#a8c890", "#dcebc4"],
      border: "#14203e",
      side: "#101a34",
    },
    card: {
      stock: { kind: "stripes", base: "#fffaf0", stripe: "#f8efdb" },
      rim: GOLD,
      thick: 2,
      band: "#1c2c54",
    },
    inks: { title: 0x1c_2c_54, price: 0xa8_12_1e, good: 0x1c_6b_2a },
    plate: { fill: 0x1c_2c_54, trim: 0xe8_b4_3a, text: 0xff_e9_a8, dim: 0xc0_cb_e8 },
    tab: { fill: 0x1c_2c_54, open: 0xb0_14_1e, text: 0xff_e9_a8 },
    counter: {
      stuff: { kind: "wood", base: "#5a2f1a", dark: "#452210", light: "#734026" },
      lip: GOLD,
      ink: 0xff_f0_d8,
      alarm: 0xff_d0_c0,
    },
    ticker: { bar: 0x14_20_3e, trim: 0xe8_b4_3a, flag: [0xb0_14_1e, 0xd8_2a_34] },
    dock: "#ffd54a",
  },
  /** Mar-a-Lago: pink marble, held up by boxes of papers. */
  exile: {
    room: { parts: MAR_A_LAGO, tint: 0xff_ff_ff },
    land: {
      ramp: ["#5a7a58", "#86a078", "#b4c49c", "#dce4c4"],
      border: "#5a3a1a",
      side: "#4a2c14",
    },
    card: {
      stock: { kind: "marble", veil: "#ffe4e4", share: 0.3 },
      rim: GOLD,
      thick: 3,
      band: "#8a0f24",
    },
    inks: { title: 0x4a_1a_12, price: 0xa8_12_1e, good: 0x1c_60_2a },
    plate: { fill: 0x5a_0c_1c, trim: 0xe8_b4_3a, text: 0xff_d5_4a, dim: 0xf0_b8_b0 },
    tab: { fill: 0x5a_0c_1c, open: 0xc4_14_1f, text: 0xff_d5_4a },
    counter: {
      stuff: { kind: "marble", veil: "#ffd0d8", share: 0.25 },
      lip: GOLD,
      ink: 0x4a_1a_12,
      alarm: 0xa8_12_1e,
    },
    ticker: { bar: 0x33_06_0f, trim: 0xe8_b4_3a, flag: [0xc4_14_1f, 0xe8_32_3a] },
    dock: "#ffd54a",
  },
  /** The same office gilded. The panels are white marble and crimson, to stand off from the gold. */
  "second-term": {
    room: { parts: GOLD_OFFICE, tint: 0xff_ff_ff },
    land: {
      ramp: ["#2c5a3a", "#468a54", "#74b070", "#b0d49a"],
      border: "#ffe27a",
      side: "#8a5310",
    },
    card: {
      stock: { kind: "marble", veil: "#fffaf4", share: 0.45 },
      rim: GOLD,
      thick: 3,
      band: "#a8121e",
    },
    inks: { title: 0x4a_1a_12, price: 0xa8_12_1e, good: 0x14_60_2a },
    plate: { fill: 0x5a_0c_1c, trim: 0xff_d5_4a, text: 0xff_e8_8a, dim: 0xff_c8_b0 },
    tab: { fill: 0x5a_0c_1c, open: 0xc4_14_1f, text: 0xff_e8_8a },
    counter: {
      stuff: { kind: "marble", veil: "#ffe9a0", share: 0.35 },
      lip: GOLD,
      ink: 0x4a_1a_12,
      alarm: 0xa8_12_1e,
    },
    ticker: { bar: 0x3a_06_10, trim: 0xff_d5_4a, flag: [0xc4_14_1f, 0xe8_32_3a] },
    dock: "#ffd54a",
  },
  /** The throne room: gold on gold, with rubies, and a sea of lapis. */
  "golden-age": {
    room: { top: 132, low: 135, tint: 0xd8_cc_c8 },
    land: {
      ramp: ["#2c5a3a", "#468a54", "#74b070", "#b0d49a"],
      border: "#ffe27a",
      side: "#a8690f",
    },
    card: {
      stock: { kind: "gilt", base: "#fbdc72", gleam: "#fff0b0", shade: "#f2c854" },
      rim: GOLD,
      thick: 5,
      band: "#8a0a18",
      scrolls: true,
      rubies: true,
    },
    inks: { title: 0x5a_0a_10, price: 0xa0_08_18, good: 0x0e_50_24 },
    plate: { fill: 0x8a_0a_18, trim: 0xff_e2_7a, text: 0xff_e8_8a, dim: 0xff_c8_b0 },
    tab: { fill: 0x8a_0a_18, open: 0xe0_1c_2c, text: 0xff_e8_8a },
    counter: {
      stuff: { kind: "gilt", base: "#f0bc3a", gleam: "#ffe490", shade: "#d89a28" },
      lip: GOLD,
      ink: 0x4a_0a_10,
      alarm: 0xa0_08_18,
    },
    ticker: { bar: 0x4a_04_10, trim: 0xff_f3_b0, flag: [0xc4_14_1f, 0xe8_32_3a] },
    dock: "#ffe27a",
  },
};

/** What everything is dressed in until it is told which era it is. */
export const FIRST_LOOK: EraId = "trust-fund-kid";

export const look = (id: EraId): Look => LOOKS[id];

export const tableKey = (id: EraId): string => `table-${id}`;
export const stockKey = (id: EraId): string => `stock-${id}`;
export const cardKey = (id: EraId): string => `card-${id}`;
export const counterKey = (id: EraId): string => `counter-${id}`;
export const lipKey = (id: EraId): string => `lip-${id}`;
export const dockKey = (id: EraId): string => `dock-${id}`;
/** The font of the big number. */
export const cashKey = (id: EraId): string => (look(id).cash ? `cash-${id}` : "cash");

/** Corners of a card that keep their shape when it stretches. */
export const CARD_CORNER = 14;
