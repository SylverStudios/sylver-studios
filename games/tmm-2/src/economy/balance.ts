import type { EraId } from "./eras.ts";

export interface Denomination {
  id: string;
  name: string;
  value: number;
  price: number;
  kind: "coin" | "bill";
  /** Open from the start, unless given. */
  opens?: EraId;
  /** What the banner says when it is minted, if not what a click now pays. */
  note?: string;
}

export type PropertyId =
  | "tenement"
  | "grand-hyatt"
  | "casino"
  | "shuttle"
  | "golf"
  | "licensed"
  | "chicago"
  | "dc-hotel"
  | "wall"
  | "rally"
  | "mar-a-lago"
  | "truth-social"
  | "gold-card"
  | "ballroom";

export interface PropertyDef {
  id: PropertyId;
  /** Short enough for a shop button. */
  name: string;
  /** What several of them are called in a sentence. */
  plural: string;
  opens: EraId;
  hotkey: string;
  basePrice: number;
  priceRatio: number;
  baseIncome: number;
}

export const DENOMINATIONS: ReadonlyArray<Denomination> = [
  { id: "penny", name: "Penny", value: 0.01, price: 0, kind: "coin" },
  { id: "nickel", name: "Nickel", value: 0.05, price: 1.5, kind: "coin" },
  { id: "dime", name: "Dime", value: 0.1, price: 6.99, kind: "coin" },
  { id: "quarter", name: "Quarter", value: 0.25, price: 18.99, kind: "coin" },
  { id: "dollar", name: "$1 bill", value: 1, price: 58, kind: "bill" },
  { id: "five", name: "$5 bill", value: 5, price: 350, kind: "bill" },
  { id: "ten", name: "$10 bill", value: 10, price: 1000, kind: "bill" },
  { id: "twenty", name: "$20 bill", value: 20, price: 2899.99, kind: "bill" },
  { id: "fifty", name: "$50 bill", value: 50, price: 21_000, kind: "bill" },
  { id: "hundred", name: "$100 bill", value: 100, price: 54_000, kind: "bill" },
  {
    id: "trump-dollar",
    name: "Trump $1",
    value: 1,
    price: 4.6e21,
    kind: "coin",
    opens: "golden-age",
    note: "WORTH $1. THE MINT CHARGED $61 FOR 25.",
  },
  {
    id: "two-fifty",
    name: "$250 bill",
    value: 250,
    price: 1.4e23,
    kind: "bill",
    opens: "golden-age",
    note: "THE TREASURY PREPARED IT. CONGRESS WENT HOME.",
  },
];

/** Three steps each, named in src/content/properties.json for things that happened. */
export const UPGRADES: ReadonlyArray<{
  /** How many you must own first. */
  needs: number;
  /** Price, as a multiple of what the first one cost. */
  cost: number;
  multiplier: number;
}> = [
  { needs: 5, cost: 10, multiplier: 2 },
  { needs: 15, cost: 80, multiplier: 2 },
  { needs: 30, cost: 700, multiplier: 2 },
];

export const PROPERTIES: Readonly<Record<PropertyId, PropertyDef>> = {
  tenement: {
    id: "tenement",
    name: "Tenement",
    plural: "tenements",
    opens: "trust-fund-kid",
    hotkey: "1",
    basePrice: 0.5,
    priceRatio: 1.07,
    baseIncome: 0.03,
  },
  "grand-hyatt": {
    id: "grand-hyatt",
    name: "Grand Hyatt",
    plural: "hotels",
    opens: "trust-fund-kid",
    hotkey: "2",
    basePrice: 5400,
    priceRatio: 1.15,
    baseIncome: 46,
  },
  casino: {
    id: "casino",
    name: "Casino",
    plural: "casinos",
    opens: "casinos",
    hotkey: "3",
    basePrice: 40_000,
    priceRatio: 1.15,
    baseIncome: 700,
  },
  shuttle: {
    id: "shuttle",
    name: "Shuttle",
    plural: "jets",
    opens: "casinos",
    hotkey: "4",
    basePrice: 1.5e6,
    priceRatio: 1.15,
    baseIncome: 27_000,
  },
  golf: {
    id: "golf",
    name: "Golf Course",
    plural: "golf courses",
    opens: "apprentice",
    hotkey: "5",
    basePrice: 7e6,
    priceRatio: 1.15,
    baseIncome: 270_000,
  },
  licensed: {
    id: "licensed",
    name: "Rented Name",
    plural: "rented names",
    opens: "apprentice",
    hotkey: "6",
    basePrice: 2.5e8,
    priceRatio: 1.15,
    baseIncome: 1e7,
  },
  chicago: {
    id: "chicago",
    name: "Big Sign",
    plural: "signs",
    opens: "apprentice",
    hotkey: "7",
    basePrice: 3.1e9,
    priceRatio: 1.15,
    baseIncome: 1.2e8,
  },
  "dc-hotel": {
    id: "dc-hotel",
    name: "D.C. Hotel",
    plural: "hotels",
    opens: "first-term",
    hotkey: "8",
    basePrice: 2.5e10,
    priceRatio: 1.15,
    baseIncome: 8e8,
  },
  wall: {
    id: "wall",
    name: "The Wall",
    plural: "stretches of wall",
    opens: "first-term",
    hotkey: "9",
    basePrice: 1e12,
    priceRatio: 1.15,
    baseIncome: 2.2e10,
  },
  rally: {
    id: "rally",
    name: "Rally",
    plural: "rallies",
    opens: "first-term",
    hotkey: "0",
    basePrice: 1e13,
    priceRatio: 1.15,
    baseIncome: 2.5e11,
  },
  "mar-a-lago": {
    id: "mar-a-lago",
    name: "Mar-a-Lago",
    plural: "clubs",
    opens: "exile",
    hotkey: "-",
    basePrice: 1.5e14,
    priceRatio: 1.15,
    baseIncome: 6e12,
  },
  "truth-social": {
    id: "truth-social",
    name: "Truth Social",
    plural: "servers",
    opens: "exile",
    hotkey: "=",
    basePrice: 5e15,
    priceRatio: 1.15,
    baseIncome: 2e14,
  },
  "gold-card": {
    id: "gold-card",
    name: "Gold Card",
    plural: "cards",
    opens: "second-term",
    hotkey: "[",
    basePrice: 1e17,
    priceRatio: 1.15,
    baseIncome: 4.5e15,
  },
  ballroom: {
    id: "ballroom",
    name: "Ballroom",
    plural: "ballrooms",
    opens: "second-term",
    hotkey: "]",
    basePrice: 5e18,
    priceRatio: 1.15,
    baseIncome: 2.8e17,
  },
};

/** After each signature purchase a click also pays this much more of a second's income. */
export const CLICK_SHARE = 0.02;

/** What each gold state adds to the rent from every property. */
export const GILDED_BONUS = 0.02;

/** There is no more money than this. It is where the names for it end, in `format.ts`. */
export const ALL_THE_MONEY = 9.99e65;
export const OFFLINE_CAP_SECONDS = 12 * 60 * 60;
