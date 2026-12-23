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
  { id: "nickel", name: "Nickel", value: 0.05, price: 2, kind: "coin" },
  { id: "dime", name: "Dime", value: 0.1, price: 8.99, kind: "coin" },
  { id: "quarter", name: "Quarter", value: 0.25, price: 24.99, kind: "coin" },
  { id: "dollar", name: "$1 bill", value: 1, price: 75, kind: "bill" },
  { id: "five", name: "$5 bill", value: 5, price: 450, kind: "bill" },
  { id: "ten", name: "$10 bill", value: 10, price: 1325, kind: "bill" },
  { id: "twenty", name: "$20 bill", value: 20, price: 3799.99, kind: "bill" },
  { id: "fifty", name: "$50 bill", value: 50, price: 27_000, kind: "bill" },
  { id: "hundred", name: "$100 bill", value: 100, price: 70_000, kind: "bill" },
  {
    id: "trump-dollar",
    name: "Trump $1",
    value: 1,
    price: 6e21,
    kind: "coin",
    opens: "golden-age",
    note: "WORTH $1. THE MINT CHARGED $61 FOR 25.",
  },
  {
    id: "two-fifty",
    name: "$250 bill",
    value: 250,
    price: 1.8e23,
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
    basePrice: 7000,
    priceRatio: 1.15,
    baseIncome: 46,
  },
  casino: {
    id: "casino",
    name: "Casino",
    plural: "casinos",
    opens: "casinos",
    hotkey: "3",
    basePrice: 200_000,
    priceRatio: 1.15,
    baseIncome: 450,
  },
  shuttle: {
    id: "shuttle",
    name: "Shuttle",
    plural: "jets",
    opens: "casinos",
    hotkey: "4",
    basePrice: 3e6,
    priceRatio: 1.15,
    baseIncome: 4500,
  },
  golf: {
    id: "golf",
    name: "Golf Course",
    plural: "golf courses",
    opens: "apprentice",
    hotkey: "5",
    basePrice: 8e7,
    priceRatio: 1.15,
    baseIncome: 290_000,
  },
  licensed: {
    id: "licensed",
    name: "Rented Name",
    plural: "rented names",
    opens: "apprentice",
    hotkey: "6",
    basePrice: 6e8,
    priceRatio: 1.15,
    baseIncome: 2e6,
  },
  chicago: {
    id: "chicago",
    name: "Big Sign",
    plural: "signs",
    opens: "apprentice",
    hotkey: "7",
    basePrice: 4e9,
    priceRatio: 1.15,
    baseIncome: 1.2e7,
  },
  "dc-hotel": {
    id: "dc-hotel",
    name: "D.C. Hotel",
    plural: "hotels",
    opens: "first-term",
    hotkey: "8",
    basePrice: 1.5e11,
    priceRatio: 1.15,
    baseIncome: 1.8e8,
  },
  wall: {
    id: "wall",
    name: "The Wall",
    plural: "stretches of wall",
    opens: "first-term",
    hotkey: "9",
    basePrice: 1.3e12,
    priceRatio: 1.15,
    baseIncome: 1.2e9,
  },
  rally: {
    id: "rally",
    name: "Rally",
    plural: "rallies",
    opens: "first-term",
    hotkey: "0",
    basePrice: 1.3e13,
    priceRatio: 1.15,
    baseIncome: 1e10,
  },
  "mar-a-lago": {
    id: "mar-a-lago",
    name: "Mar-a-Lago",
    plural: "clubs",
    opens: "exile",
    hotkey: "-",
    basePrice: 2e15,
    priceRatio: 1.15,
    baseIncome: 1.8e12,
  },
  "truth-social": {
    id: "truth-social",
    name: "Truth Social",
    plural: "servers",
    opens: "exile",
    hotkey: "=",
    basePrice: 2.5e16,
    priceRatio: 1.15,
    baseIncome: 2e13,
  },
  "gold-card": {
    id: "gold-card",
    name: "Gold Card",
    plural: "cards",
    opens: "second-term",
    hotkey: "[",
    basePrice: 6e18,
    priceRatio: 1.15,
    baseIncome: 5.4e15,
  },
  ballroom: {
    id: "ballroom",
    name: "Ballroom",
    plural: "ballrooms",
    opens: "second-term",
    hotkey: "]",
    basePrice: 8e19,
    priceRatio: 1.15,
    baseIncome: 6.4e16,
  },
};

/** After each signature purchase a click also pays this much more of a second's income. */
export const CLICK_SHARE = 0.02;

/** What each gold state adds to the rent from every property. */
export const GILDED_BONUS = 0.02;

/** There is no more money than this. It is where the names for it end, in `format.ts`. */
export const ALL_THE_MONEY = 9.99e65;
export const OFFLINE_CAP_SECONDS = 12 * 60 * 60;
