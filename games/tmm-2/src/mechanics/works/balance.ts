import type { EraId } from "../../economy/eras.ts";

/** One era of this game. What ends it is bought like anything else, once he has the rest. */
interface EraDef {
  id: EraId;
  /** What its map is called, and which pictures it is made of. */
  map: string;
  sheet: string;
  /** What the first and the last thing cost, and what ends the era. The prices between climb by equal steps. */
  prices: readonly [first: number, last: number, finale: number];
  /** Seconds of its own income that the first and the last building cost, before anything multiplies it. */
  payback: readonly [first: number, last: number];
  /** How many percent more everything he owns pays after a moment. */
  fame: number;
}

/** The eras there are so far, in order. The game is over after the last of them. */
export const PLAYED: ReadonlyArray<EraDef> = [
  {
    id: "trust-fund-kid",
    map: "Fred's New York",
    sheet: "new-york",
    prices: [0.5, 1.2e5, 3e5],
    payback: [15.8, 262],
    fame: 10,
  },
  {
    id: "casinos",
    map: "The East Coast",
    sheet: "east-coast",
    prices: [2e5, 2.8e8, 4.5e8],
    payback: [86, 310],
    fame: 20,
  },
  {
    id: "apprentice",
    map: "America",
    sheet: "america",
    prices: [7e8, 5e10, 8.8e10],
    payback: [418, 1430],
    fame: 20,
  },
  {
    id: "first-term",
    map: "The map of 2016",
    sheet: "electoral-map",
    prices: [9e10, 8e14, 1.6e15],
    payback: [261, 2280],
    fame: 30,
  },
  {
    id: "exile",
    map: "The map of 2020",
    sheet: "map-2020",
    prices: [4e14, 3e18, 1.5e19],
    payback: [1066, 3500],
    fame: 15,
  },
  {
    id: "second-term",
    map: "The map of 2024",
    sheet: "map-2024",
    prices: [1e19, 3e24, 4e24],
    payback: [500, 11_000],
    fame: 15,
  },
];
export const LAST_ERA: EraId = PLAYED.at(-1)!.id;

/** What becomes of the things that happen once. The share is how much of a moment's fame they give. */
export const ONCE = {
  /** All it gives is fame. */
  moment: { fame: 1 },
  /** It starts at this many times what a building of its price pays, and is down to nothing after so long. */
  product: { fame: 0.5, pays: 3, seconds: 120 },
  /** It brings this many times its price in one go, when it is over. */
  stunt: { fame: 0.5, pays: 1.5, seconds: 30 },
};
/** What a building pays, in times what is usual for its price, if he did well or badly out of it. */
export const DEALS = { good: 1.7, poor: 0.6 };

/** Putting more into something he has. Each time adds what the thing paid at first, and the next time costs this many times as much. */
export const MORE = { first: 2, grows: 1.5, adds: 1 };
/** For the pacing lab: how far apart things are in what they pay for their price. */
export const SPREAD = { by: 0 };
/** What makes one thing pay more: how often he has to have bought into it, what it costs in times its first price, and what it does. */
export const UPGRADE = { needs: 3, price: 12, times: 4 };

/** Once he has put more into things this often, nobody has to show him how. */
export const LEARNED = 3;

/** A product loses what it pays in this many steps. */
export const FADES = 20;

/** The last thing in an era stands this many seconds before the era ends, to be looked at. */
export const ADMIRED = 2.5;

/** Seconds between buying a thing and its card. Long enough to see it land. */
export const OPENS_AFTER = 1.5;
/** Seconds without a card after one is put away, while there is still something to buy. */
export const QUIET = (globalThis as unknown as { LAB?: Record<string, number> }).LAB?.quiet ?? 12;
/** Seconds after a visitor has gone. Long enough to see what came of it. */
export const AFTER_VISITOR = 3;
/** The clicks in a second that count as money he is making, when a card says what something costs. */
export const CLICKS = 3;
/** What an outcome costs and he has not got comes out of this share of what he makes, for no longer than this. */
export const GARNISH = { share: 0.5, longest: 60 };

/** Losing a case makes the merchandise pay this many percent more for each step of infamy, and sell all over again. */
export const INFAMY = 25;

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
  /** From the last one gone, or from one card, until the next card before noon. */
  asks: 2,
  /** From the last one gone until noon, and from noon until the end of the era. */
  waits: 5,
  falls: 7,
};

/** The states that were gold when his second term began. He picks a fight with each of the others. */
export const WON_2024 = {
  era: "second-term" as EraId,
  states: [
    "Alabama",
    "Alaska",
    "Arizona",
    "Arkansas",
    "Florida",
    "Georgia",
    "Idaho",
    "Indiana",
    "Iowa",
    "Kansas",
    "Kentucky",
    "Louisiana",
    "Michigan",
    "Mississippi",
    "Missouri",
    "Montana",
    "Nebraska",
    "Nevada",
    "North Carolina",
    "North Dakota",
    "Ohio",
    "Oklahoma",
    "Pennsylvania",
    "South Carolina",
    "South Dakota",
    "Tennessee",
    "Texas",
    "Utah",
    "West Virginia",
    "Wisconsin",
    "Wyoming",
  ],
};

/** What the last purchase of Exile brings: the states that come back by themselves. All in seconds. */
export const RETURN = {
  era: "exile" as EraId,
  /** In the order in which they were called. */
  states: ["Georgia", "Pennsylvania", "Wisconsin", "Michigan", "Nevada", "Arizona"],
  first: 2,
  every: 2.5,
  turns: 2,
  /** From the last one until the end of the era, to be looked at. */
  waits: 6,
};
