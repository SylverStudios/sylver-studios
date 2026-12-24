import type { EraId } from "../economy/eras.ts";

/** A row of the shop. Each holds real things in the order he had them, and is gone once it has them all. */
export interface RowDef {
  id: RowId;
  /** What the shop and the tips call it. */
  name: string;
  /** Whoever works there, in a sentence: "Nobody in Queens". */
  where: string;
  era: EraId;
  hotkey: string;
  /** How many things of this era must be finished before it opens. */
  after: number;
  /** What the first one costs, and how much dearer each one is than the last. */
  price: number;
  ratio: number;
  /** Seconds of its own income that the first and the last cost, before the Cabinet multiplies it. */
  payback: readonly [first: number, last: number];
  /** Seconds the first and the last take to build. */
  seconds: readonly [first: number, last: number];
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
    where: "in Brooklyn",
    era: "trust-fund-kid",
    hotkey: "1",
    after: 0,
    price: 0.5,
    ratio: 4,
    payback: [12, 60],
    seconds: [6, 34],
  },
  {
    id: "queens",
    name: "Queens",
    where: "in Queens",
    era: "trust-fund-kid",
    hotkey: "2",
    after: 2,
    price: 15,
    ratio: 5,
    payback: [20, 80],
    seconds: [12, 38],
  },
  {
    id: "staten-island",
    name: "Staten Island",
    where: "on Staten Island",
    era: "trust-fund-kid",
    hotkey: "3",
    after: 5,
    price: 1500,
    ratio: 8,
    payback: [60, 100],
    seconds: [28, 40],
  },
  {
    id: "manhattan",
    name: "Manhattan",
    where: "in Manhattan",
    era: "trust-fund-kid",
    hotkey: "4",
    after: 4,
    price: 300,
    ratio: 3.6,
    payback: [50, 180],
    seconds: [16, 30],
  },
  {
    id: "atlantic-city",
    name: "Atlantic City",
    where: "in Atlantic City",
    era: "casinos",
    hotkey: "1",
    after: 0,
    price: 400_000,
    ratio: 4,
    payback: [120, 700],
    seconds: [18, 38],
  },
  {
    id: "toys",
    name: "Toys",
    where: "who sells toys",
    era: "casinos",
    hotkey: "2",
    after: 1,
    price: 1e6,
    ratio: 3.8,
    payback: [150, 700],
    seconds: [16, 34],
  },
  {
    id: "new-york",
    name: "New York",
    where: "in New York",
    era: "casinos",
    hotkey: "3",
    after: 3,
    price: 4e6,
    ratio: 3.6,
    payback: [200, 800],
    seconds: [20, 36],
  },
  {
    id: "spectacles",
    name: "Spectacles",
    where: "in show business",
    era: "casinos",
    hotkey: "4",
    after: 5,
    price: 1.5e7,
    ratio: 3.4,
    payback: [250, 800],
    seconds: [16, 32],
  },
];

/** What ends each era. Nobody is paid in advance, but the lenders want to see this much first. */
export const FINALES = {
  "trust-fund-kid": { shows: 1e6, seconds: 20 },
  casinos: { shows: 5e9, seconds: 20 },
} as const;

/** The last thing in an era stands finished this many seconds before the era ends, to be looked at. */
export const ADMIRED = 2.5;

/** A row that owes this many people wants cash up front. */
export const WARY = 3;

/** Seconds somebody waits before they give up, or come after you. */
export const PATIENCE = { meek: 45, fierce: 60, first: 12 };

/** How long nobody else comes through after somebody has. */
export const QUIET = 10;

/** Seconds to answer whoever came through, before it goes to a judge. */
export const ANSWER = 20;

/** Seconds of shouting, how many times it takes, and how long before anyone will listen again. */
export const SHOUT = { seconds: 5, takes: 14, more: 4, most: 30, rest: 45 };
/** Lawyers take this share of the bill, dearer each time in an era. */
export const LAWYERS = { share: 0.4, dearer: 1.25, dearest: 4 };
/** They come back in this many seconds, and want this much more. */
export const DELAY = { seconds: 30, grows: 1.4, most: 2 };
/** What it costs to pay somebody who has come through, and what a judge makes of it if you do nothing. */
export const PENALTY = { pay: 1.25, judge: 3 };
/** A judge also stops work in that row for this long, and takes this much of what comes in until he has it all. */
export const LANDED = { padlock: 120, garnish: 0.75 };

/** Father looks at the line this often, if he is in office. */
export const FATHER = 50;

/** He really filed six times. Each one costs this share of one row's income. */
export const FILINGS = { most: 6, keeps: 0.5 };
