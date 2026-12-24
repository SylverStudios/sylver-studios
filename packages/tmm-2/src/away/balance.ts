import type { EraId } from "../economy/eras.ts";

/** A row of the shop. Each holds real things in the order he had them, and is gone once it has them all. */
export interface RowDef {
  id: RowId;
  /** What the shop and the tips call it. */
  name: string;
  era: EraId;
  hotkey: string;
  /** How many things of this era must be finished before it opens. */
  after: number;
  /** What the first one costs, and how much dearer each one is than the last. */
  price: number;
  ratio: number;
  /** Seconds of its own income that the first and the last cost, before the Cabinet multiplies it. */
  payback: readonly [first: number, last: number];
}

export type RowId =
  | "brooklyn"
  | "queens"
  | "staten-island"
  | "manhattan"
  | "atlantic-city"
  | "toys"
  | "new-york"
  | "spectacles";

export const ROWS: ReadonlyArray<RowDef> = [
  {
    id: "brooklyn",
    name: "Brooklyn",
    era: "trust-fund-kid",
    hotkey: "1",
    after: 0,
    price: 0.5,
    ratio: 3.2,
    payback: [8, 36],
  },
  {
    id: "queens",
    name: "Queens",
    era: "trust-fund-kid",
    hotkey: "2",
    after: 2,
    price: 8,
    ratio: 3.8,
    payback: [13, 42],
  },
  {
    id: "staten-island",
    name: "Staten Island",
    era: "trust-fund-kid",
    hotkey: "3",
    after: 5,
    price: 500,
    ratio: 6,
    payback: [35, 55],
  },
  {
    id: "manhattan",
    name: "Manhattan",
    era: "trust-fund-kid",
    hotkey: "4",
    after: 4,
    price: 100,
    ratio: 3,
    payback: [26, 80],
  },
  {
    id: "atlantic-city",
    name: "Atlantic City",
    era: "casinos",
    hotkey: "1",
    after: 0,
    price: 30_000,
    ratio: 4.4,
    payback: [45, 480],
  },
  {
    id: "toys",
    name: "Toys",
    era: "casinos",
    hotkey: "2",
    after: 1,
    price: 50_000,
    ratio: 4.5,
    payback: [45, 480],
  },
  {
    id: "new-york",
    name: "New York",
    era: "casinos",
    hotkey: "3",
    after: 3,
    price: 160_000,
    ratio: 4.6,
    payback: [50, 500],
  },
  {
    id: "spectacles",
    name: "Spectacles",
    era: "casinos",
    hotkey: "4",
    after: 5,
    price: 250_000,
    ratio: 4.7,
    payback: [50, 500],
  },
];

/** What ends each era, which is bought like anything else once the rest of the map is finished. */
export const FINALES = {
  "trust-fund-kid": { price: 3e5, seconds: 30 },
  casinos: { price: 1e9, seconds: 40 },
} as const;

/** The dearer a thing is, the longer it takes: the seconds for the cheapest and the dearest of an era. */
const BUILDS = {
  "trust-fund-kid": { from: 0.5, to: 3e5, seconds: [5, 30] },
  casinos: { from: 2e4, to: 1e9, seconds: [14, 40] },
} as const;

export function secondsFor(era: EraId, price: number): number {
  const { from, to, seconds } = era === "casinos" ? BUILDS.casinos : BUILDS["trust-fund-kid"];
  const share = Math.log(price / from) / Math.log(to / from);
  return Math.round(seconds[0] + (seconds[1] - seconds[0]) * share);
}

/** The last thing in an era stands finished this many seconds before the era ends, to be looked at. */
export const ADMIRED = 2.5;

/** Seconds between a thing being finished and its card. */
export const OPENS_AFTER = 3;
/** Seconds without a card after one is put away, while there is still something to build. */
export const QUIET = 28;
/** Seconds after a visitor has gone. Long enough to see what came of it. */
export const AFTER_VISITOR = 3;
/** The clicks in a second that count as money he is making, when a card says what something costs. */
export const CLICKS = 3;
/** What an outcome costs and he has not got comes out of this share of what he makes, for no longer than this. */
export const GARNISH = { share: 0.5, longest: 120 };
