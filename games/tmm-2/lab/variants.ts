/** What a variant changes. Everything left out stays as it is today. */
export interface Variant {
  /** Every price and every kind of money by this much, with what things pay left as it is. */
  prices?: number;
  /** By era, how many times as many seconds a thing takes to earn its price back. */
  payback?: ReadonlyArray<number>;
  /** By era, the last thing's payback alone, on top of that. */
  tail?: ReadonlyArray<number>;
  onlyPrices?: number;
  /** The last price and what ends the era, times this, with paybacks as they are. */
  ends?: number;
  deals?: { good: number; poor: number };
  more?: { first?: number; grows?: number; adds?: number };
  spread?: number;
  upgrade?: { needs?: number; price?: number; times?: number };
  product?: { pays?: number; seconds?: number };
  stunt?: { pays?: number; seconds?: number };
  fame?: number;
  /** Times today's loyalty, and the other clocks of his people. */
  loyalty?: number;
  away?: { left: number; flipped: number };
  asks?: Partial<{ share: number; most: number; forever: number }>;
  raise?: Partial<{ price: number; adds: number; then: number; most: number }>;
  buffs?: number;
  frenzy?: { multiplier?: number; seconds?: number };
  tributes?: number;
  judges?: number;
  /** Constants that cannot be changed from outside. */
  lab?: Partial<Record<"clickShare" | "sweat" | "quiet" | "catch" | "visitors", number>>;
}
const six = (n: number) => [n, n, n, n, n, n];
export const VARIANTS: Record<string, Variant> = {
  today: {},
  // What turns length and what does not.
  "prices-only-x2": { onlyPrices: 2 },
  "payback-x2": { prices: 2, payback: six(2) },
  "deals-flat": { deals: { good: 1, poor: 1 } },
  "deals-wide": { deals: { good: 3, poor: 0.33 } },
  "spread-1": { spread: 1 },
  "no-upgrades": { upgrade: { times: 1, needs: 99 } },
  "more-steep": { more: { grows: 2.5 } },
  "more-big": { more: { first: 6, adds: 3, grows: 2 } },
  "tail-x3": { ends: 3 },
  now2: {},
  now3: {},
  now4: {},
  p3: { prices: 2, payback: six(2) },
  "ends-x3-pay-x2": { prices: 2, payback: six(2), ends: 3 },
};
