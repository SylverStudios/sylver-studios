import { ERAS } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";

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
  | { kind: "marble"; veil: string; share: number };

/** Everything that changes about the room and the interface from one era to the next. */
export interface Look {
  room: {
    /** The row of the room at the top of the screen, so that what it is known by shows over the table. */
    top: number;
    /** The row where the room starts again behind the table on a phone. */
    low: number;
    tint: number;
  };
  land: {
    /** What a state is before it is gold, dark to light. */
    ramp: ReadonlyArray<string>;
    border: string;
    /** How thick the land is, seen from the front. */
    side: string;
  };
  /** Shop buttons and the cash, on better and better stock. */
  card: { stock: Stuff; rim: Metal; thick: number; band: string; scrolls: boolean };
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
const PAINT: Metal = { light: "#cfc6b4", middle: "#a79c88", dark: "#8a7d62" };

const LOOKS = {
  /** Fred's back office: typed cards, enamel paint and a blueprint. */
  "trust-fund-kid": {
    room: { top: 55, low: 70, tint: 0xff_ff_ff },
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
      scrolls: false,
    },
    inks: { title: 0x33_23_1a, price: 0xa8_12_1e, good: 0x1c_6b_2a },
    plate: { fill: 0x4a_40_34, trim: 0xa7_9c_88, text: 0xef_e6_cf, dim: 0xc8_bd_a4 },
    tab: { fill: 0x6f_66_56, open: 0x3f_36_2c, text: 0xe4_da_c2 },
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
  /** The Oval Office as he found it: cream, navy and a little gold. */
  "first-term": {
    room: { top: 40, low: 70, tint: 0xff_ff_ff },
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
      scrolls: false,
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
  /** The same office gilded. The panels are white marble and crimson, to stand off from the gold. */
  "second-term": {
    room: { top: 80, low: 92, tint: 0xd8_cc_c8 },
    land: {
      ramp: ["#2c5a3a", "#468a54", "#74b070", "#b0d49a"],
      border: "#ffe27a",
      side: "#8a5310",
    },
    card: {
      stock: { kind: "marble", veil: "#fffaf4", share: 0.45 },
      rim: GOLD,
      thick: 4,
      band: "#a8121e",
      scrolls: true,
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
} satisfies Partial<Record<EraId, Look>>;

export type LookId = keyof typeof LOOKS;

export const LOOK_IDS: ReadonlyArray<LookId> = ERAS.map(({ id }) => id).filter(
  (id): id is LookId => id in LOOKS,
);

export const look = (id: LookId): Look => LOOKS[id];

/** The look of an era, or of the last one before it that has its own. */
export function lookIn(era: EraId): LookId {
  const until = ERAS.findIndex(({ id }) => id === era);
  return ERAS.slice(0, until + 1)
    .map(({ id }) => id)
    .findLast((id): id is LookId => id in LOOKS)!;
}

export const tableKey = (id: LookId): string => `table-${id}`;
export const stockKey = (id: LookId): string => `stock-${id}`;
export const cardKey = (id: LookId): string => `card-${id}`;
export const counterKey = (id: LookId): string => `counter-${id}`;
export const lipKey = (id: LookId): string => `lip-${id}`;
export const dockKey = (id: LookId): string => `dock-${id}`;
/** The font of the big number. */
export const cashKey = (id: LookId): string => (look(id).cash ? `cash-${id}` : "cash");

/** Corners of a card that keep their shape when it stretches. */
export const CARD_CORNER = 14;
