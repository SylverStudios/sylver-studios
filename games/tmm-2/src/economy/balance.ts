export interface Denomination {
  id: string;
  name: string;
  value: number;
  price: number;
  kind: "coin" | "bill";
}

export const DENOMINATIONS: ReadonlyArray<Denomination> = [
  { id: "penny", name: "Penny", value: 0.01, price: 0, kind: "coin" },
  { id: "nickel", name: "Nickel", value: 0.05, price: 3, kind: "coin" },
  { id: "dime", name: "Dime", value: 0.1, price: 13.99, kind: "coin" },
  { id: "quarter", name: "Quarter", value: 0.25, price: 37.99, kind: "coin" },
  { id: "dollar", name: "$1 bill", value: 1, price: 116, kind: "bill" },
  { id: "five", name: "$5 bill", value: 5, price: 700, kind: "bill" },
  { id: "ten", name: "$10 bill", value: 10, price: 2000, kind: "bill" },
  { id: "twenty", name: "$20 bill", value: 20, price: 5799.99, kind: "bill" },
  { id: "fifty", name: "$50 bill", value: 50, price: 42_000, kind: "bill" },
  { id: "hundred", name: "$100 bill", value: 100, price: 108_000, kind: "bill" },
];

/** With each new era a click also pays this much more of a second's income. */
export const CLICK_SHARE = 0.01;

/** There is no more money than this. It is where the names for it end, in `format.ts`. */
export const ALL_THE_MONEY = 9.99e65;
