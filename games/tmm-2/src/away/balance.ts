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
  | "spectacles"
  | "name-only"
  | "the-brand"
  | "real-money"
  | "golf"
  | "rallies"
  | "official-business"
  | "washington"
  | "the-wall";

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
  {
    id: "name-only",
    name: "Name Only",
    era: "apprentice",
    hotkey: "1",
    after: 0,
    price: 2e8,
    ratio: 2.8,
    payback: [40, 140],
  },
  {
    id: "the-brand",
    name: "The Brand",
    era: "apprentice",
    hotkey: "2",
    after: 1,
    price: 3e8,
    ratio: 2.5,
    payback: [40, 150],
  },
  {
    id: "real-money",
    name: "Real Money",
    era: "apprentice",
    hotkey: "3",
    after: 3,
    price: 8e8,
    ratio: 2.9,
    payback: [45, 170],
  },
  {
    id: "golf",
    name: "Golf",
    era: "apprentice",
    hotkey: "4",
    after: 4,
    price: 1e9,
    ratio: 2,
    payback: [50, 170],
  },
  {
    id: "rallies",
    name: "Rallies",
    era: "first-term",
    hotkey: "1",
    after: 0,
    price: 2.5e10,
    ratio: 2.4,
    payback: [50, 150],
  },
  {
    id: "official-business",
    name: "Official Business",
    era: "first-term",
    hotkey: "2",
    after: 1,
    price: 5e10,
    ratio: 4,
    payback: [50, 150],
  },
  {
    id: "washington",
    name: "Washington",
    era: "first-term",
    hotkey: "3",
    after: 2,
    price: 8e10,
    ratio: 2.2,
    payback: [50, 150],
  },
  {
    id: "the-wall",
    name: "The Wall",
    era: "first-term",
    hotkey: "4",
    after: 4,
    price: 4e11,
    ratio: 9,
    payback: [60, 160],
  },
];

/** One era of this game. What ends it is bought like anything else, once the rest of the map is finished. */
interface EraDef {
  id: EraId;
  /** What its map is called, and which pictures it is made of. */
  map: string;
  sheet: string;
  /** What the cheapest and the dearest of it cost. The dearest is what ends the era. */
  prices: readonly [least: number, finale: number];
  /** The dearer a thing is, the longer it takes: the seconds for the cheapest and the dearest. */
  seconds: readonly [least: number, finale: number];
}

/** The eras there are so far, in order. The game is over after the last of them. */
export const PLAYED: ReadonlyArray<EraDef> = [
  {
    id: "trust-fund-kid",
    map: "Fred's New York",
    sheet: "new-york",
    prices: [0.5, 3e5],
    seconds: [5, 30],
  },
  {
    id: "casinos",
    map: "The East Coast",
    sheet: "east-coast",
    prices: [2e4, 1e9],
    seconds: [14, 40],
  },
  {
    id: "apprentice",
    map: "America",
    sheet: "america",
    prices: [2e8, 1.2e11],
    seconds: [18, 45],
  },
  {
    id: "first-term",
    map: "The map of 2016",
    sheet: "electoral-map",
    prices: [2.5e10, 3e14],
    seconds: [14, 34],
  },
];
export const LAST_ERA: EraId = PLAYED.at(-1)!.id;

export function secondsFor({ prices: [from, to], seconds }: EraDef, price: number): number {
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

/** How many states there are, and how many seconds of what he makes it costs to try one that he lost. */
export const STATES = 50;
export const SLIP_COST = 3;

/** What the last purchase of the First Term brings: the count, and then noon on January 20. All in seconds. */
export const COUNT = {
  era: "first-term" as EraId,
  /** The states that come off, in the order in which they were called. */
  states: ["Arizona", "Wisconsin", "Michigan", "Pennsylvania", "Georgia"],
  /** Until the first begins to peel, and then from one to the next. */
  first: 3,
  every: 6,
  peels: 9,
  /** How long he can hold one down in all, and how many seconds of what he makes each second of it costs. */
  holds: 4,
  costs: 2,
  /** From the last one gone until noon, and from noon until the end of the era. */
  waits: 5,
  falls: 7,
};
