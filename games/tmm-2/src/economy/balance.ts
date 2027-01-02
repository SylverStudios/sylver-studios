/**
 * What the money that flies about looks like, in the order of the frames of `money.png`. It changes silently
 * once he has made this much in all, so that every one of them has its turn in an ordinary game. The coin and
 * the bill with him on them are for the Second Term.
 */
export const MONEY: ReadonlyArray<{ name: string; from: number; isCoin?: true }> = [
  { name: "penny", from: 0, isCoin: true },
  { name: "nickel", from: 20, isCoin: true },
  { name: "dime", from: 2000, isCoin: true },
  { name: "quarter", from: 50_000, isCoin: true },
  { name: "$1 bill", from: 2e6 },
  { name: "$5 bill", from: 2e8 },
  { name: "$10 bill", from: 5e9 },
  { name: "$20 bill", from: 1e11 },
  { name: "$50 bill", from: 2e12 },
  { name: "$100 bill", from: 5e16 },
  { name: "Trump coin", from: 1e20, isCoin: true },
  { name: "$250 bill", from: 1e23 },
];

/** A click pays a cent and this share of what he makes in a second, in every era. */
export const CLICK = { cent: 0.01, share: 0.03 };

/** There is no more money than this. It is where the names for it end, in `format.ts`. */
export const ALL_THE_MONEY = 9.99e65;
