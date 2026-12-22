export interface Denomination {
  id: string;
  name: string;
  value: number;
  price: number;
  kind: "coin" | "bill";
}

export type PropertyId = "tenement";

export interface PropertyDef {
  id: PropertyId;
  name: string;
  hotkey: string;
  flavor: string;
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
];

export const TELLER = { basePrice: 1, priceRatio: 1.2, secondsPerClick: 4 } as const;

export const PROPERTIES: Readonly<Record<PropertyId, PropertyDef>> = {
  tenement: {
    id: "tenement",
    name: "Tenement",
    hotkey: "1",
    flavor: "A small stinky room in a dangerous part of town.",
    basePrice: 0.5,
    priceRatio: 1.07,
    baseIncome: 0.03,
  },
};

export const OFFLINE_CAP_SECONDS = 12 * 60 * 60;
