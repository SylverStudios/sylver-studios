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
  more?: { first?: number; grows?: number; adds?: number; crowds?: number };
  spread?: number;
  /** Whatever brings a crony along is never one of the poor ones. */
  bringers?: boolean;
  /** By era, what ends it, in times its price. */
  finale?: ReadonlyArray<number>;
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
  /** What cards cost and pay, in seconds of income, times this. */
  cards?: number;
  frenzy?: { multiplier?: number; seconds?: number };
  tributes?: number;
  judges?: number;
  /** Constants that cannot be changed from outside. */
  lab?: Partial<Record<"clickShare" | "sweat" | "quiet" | "catch" | "visitors", number>>;
}
const six = (n: number) => [n, n, n, n, n, n];
/** Every clock that goes with the pace, at this many times today's. */
const clocks = (n: number): Variant => ({
  loyalty: n, away: { left: 45 * n, flipped: 90 * n }, asks: { most: 60 * n, forever: 200 * n }, buffs: n, cards: n, frenzy: { seconds: 12 * n },
  product: { seconds: 120 * n }, stunt: { seconds: 30 * n }, tributes: n, judges: n, lab: { visitors: n, quiet: 12 * n, sweat: 30 },
});
/** The clocks as proposed: his people twice as long, and the rest only where it goes with the pace. */
const proposed: Variant = {
  loyalty: 2, away: { left: 90, flipped: 180 }, asks: { most: 120, forever: 400 }, buffs: 1.5,
  product: { seconds: 240 }, stunt: { seconds: 60 }, tributes: 1.75, judges: 1.5, lab: { visitors: 1.5, quiet: 20, sweat: 45 },
};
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
  x1: { prices: 2, payback: six(3), loyalty: 2 },
  x2: { prices: 2, payback: six(3), loyalty: 2, spread: 1 },
  x3: { prices: 2, payback: six(3), loyalty: 2, more: { first: 4, grows: 2 } },
  x4: { prices: 2, payback: six(3), loyalty: 2, more: { first: 4, grows: 2 }, spread: 1 },
  x5: { prices: 2, payback: six(3), loyalty: 2, more: { first: 6, grows: 2.5 }, spread: 1 },
  x6: { prices: 2, payback: six(3), loyalty: 2, more: { first: 4, grows: 1.5 }, spread: 1.5 },
  x7: { prices: 2, payback: six(3), loyalty: 2, more: { first: 6, adds: 2, grows: 2 }, spread: 1 },
  x8: { prices: 2, payback: six(3), loyalty: 2, more: { first: 4, grows: 2 }, spread: 1, upgrade: { price: 30, times: 8 } },
  x9: { prices: 2, payback: six(3), loyalty: 2, more: { first: 4, grows: 2 }, spread: 1, ends: 3 },
  x10: { prices: 2, payback: six(3), loyalty: 2, more: { first: 8, grows: 2 }, spread: 1.5 },
  a0: { ...clocks(2), prices: 2, payback: six(2) },
  a1: { ...clocks(2), prices: 2, payback: [2.3, 2.2, 2.3, 3.5, 2.4, 2] },
  b1: { ...clocks(2), prices: 2, payback: [2.8, 2.3, 3, 4, 2.8, 2.3], spread: 0.7 },
  b2: { ...clocks(2), prices: 2, payback: [3, 2.3, 3.8, 4.5, 3.2, 2.5], spread: 1.3 },
  b3: { ...clocks(2), prices: 2, payback: [3, 2.3, 3.8, 4.5, 3.2, 2.5], spread: 1.3, ends: 2 },
  b4: { ...clocks(2), prices: 2, payback: [2.5, 2, 3.2, 4, 2.6, 2.2], spread: 1.3, more: { first: 3, grows: 1.5 }, upgrade: { price: 20, times: 6 } },
  a2: { ...clocks(2), prices: 2, payback: [2.3, 2.4, 2.6, 5, 3.5, 2.4] },
  c1: { ...clocks(2), prices: 2, payback: [1.6, 2.3, 2.3, 7, 4, 3.4] },
  d1: { ...clocks(2), prices: 2, payback: [2.2, 2.6, 4, 7, 4.5, 4], spread: 1.3, ends: 2 },
  d2: { ...clocks(2), prices: 2, payback: [2.2, 2.6, 4, 7, 4.5, 4], spread: 1.3, ends: 2, more: { first: 5, adds: 2, grows: 2 } },
  d3: { ...clocks(2), prices: 2, payback: [2.2, 2.6, 4, 7, 4.5, 4], spread: 1.6, more: { first: 4, grows: 1.6 } },
  d4: { ...clocks(2), prices: 2, payback: [2.2, 2.6, 4, 7, 4.5, 4], spread: 1, ends: 3, more: { first: 6, adds: 2, grows: 2.5 }, upgrade: { price: 24, times: 5 } },
  d5: { ...clocks(2), prices: 2, payback: [2.2, 2.6, 4, 7, 4.5, 4], spread: 1.3, ends: 2, raise: { most: 3 } },
  e1: { ...clocks(2), prices: 2, payback: [2.7, 2.2, 3.2, 5, 3.3, 2.9], spread: 0.7, more: { first: 3, grows: 1.6 } },
  e2: { ...clocks(2), prices: 2, payback: [3.2, 2.4, 5, 6, 4.2, 4], spread: 1.6 },
  e3: { ...clocks(2), prices: 2, payback: [3, 2.4, 5, 6, 4.2, 3.6], spread: 1.6, upgrade: { price: 24, times: 8 } },
  e4: { ...clocks(2), prices: 2, payback: [1.9, 2.3, 4.2, 8, 3.8, 5], spread: 1.6, ends: 2, more: { first: 5, adds: 2, grows: 2 } },
  e5: { ...clocks(2), prices: 2, payback: [1.9, 2.3, 4.2, 8, 3.8, 5], spread: 1.6, ends: 1.5, more: { first: 4, adds: 2, grows: 1.5 } },
  e6: { ...clocks(2), prices: 2, payback: [1.9, 2.3, 4.2, 8, 3.8, 5], spread: 1.3, more: { first: 5, adds: 2, grows: 2 } },
  f0: { more: { crowds: 1.1 } },
  f1: { ...clocks(2), prices: 2, payback: [2.3, 2.4, 2.6, 5, 3.5, 2.4], more: { crowds: 1.06 } },
  f2: { ...clocks(2), prices: 2, payback: [2.3, 2.4, 2.6, 5, 3.5, 2.4], more: { crowds: 1.12 } },
  f3: { ...clocks(2), prices: 2, payback: [2.3, 2.4, 3, 5, 3.5, 2.6], more: { crowds: 1.12, grows: 1.25 }, spread: 1 },
  f4: { ...clocks(2), prices: 2, payback: [2.3, 2.4, 3, 5, 3.5, 2.6], more: { crowds: 1.2, grows: 1.2 }, spread: 1 },
  f5: { ...clocks(2), prices: 2, payback: [2.3, 2.4, 3, 5, 3.5, 2.6], more: { crowds: 1.2, grows: 1.2, first: 3, adds: 2 }, spread: 1 },
  // The packages, as proposed.
  A: { ...proposed, prices: 2, payback: [2.1, 2.4, 2.4, 4.6, 3.3, 2.2] },
  B1: { ...proposed, prices: 2, payback: [2.1, 2, 2.6, 4.8, 3.4, 2.4], spread: 0.5, more: { grows: 1.4, crowds: 1.05 } },
  B2: { ...proposed, prices: 2, payback: [2.1, 1.9, 3, 5, 3.7, 2.5], spread: 1, more: { grows: 1.25, crowds: 1.15 } },
  C: { ...proposed, prices: 2, payback: [1.5, 2, 2.1, 6.3, 3.7, 3.1] },
  D: { ...proposed, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], spread: 1, more: { grows: 1.2, crowds: 1.16 } },
  now5: {},
  "D-loyal1": { ...proposed, loyalty: 1, away: { left: 45, flipped: 90 }, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], spread: 1, more: { grows: 1.2, crowds: 1.16 } },
  "D-frenzy24": { ...proposed, frenzy: { seconds: 24 }, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], spread: 1, more: { grows: 1.2, crowds: 1.16 } },
  "D-spread": { ...proposed, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], spread: 1 },
  "D-crowds": { ...proposed, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], more: { grows: 1.2, crowds: 1.16 } },
  "D-click": { ...proposed, lab: { ...proposed.lab, clickShare: 0.015 }, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], spread: 1, more: { grows: 1.2, crowds: 1.16 } },
  "D-cards2": { ...proposed, cards: 2, prices: 2, payback: [1.5, 1.7, 3, 6.5, 4, 3.1], spread: 1, more: { grows: 1.2, crowds: 1.16 } },
  R1: { ...proposed, lab: { ...proposed.lab, clickShare: 0.015 }, prices: 2, spread: 1, bringers: true, more: { grows: 1.2, crowds: 1.15 }, payback: [1.6, 1.8, 3.2, 6, 3.8, 2.6], finale: [1, 1, 1, 1, 0.5, 0.6] },
  R2: { ...proposed, lab: { ...proposed.lab, clickShare: 0.015 }, prices: 2, spread: 1, bringers: true, more: { grows: 1.2, crowds: 1.15 }, payback: [1.7, 2, 3.4, 6.5, 4.2, 2.6], finale: [1, 1, 1, 1, 0.4, 0.5] },
  R3: { ...proposed, lab: { ...proposed.lab, clickShare: 0.015 }, prices: 2, spread: 1, bringers: true, more: { grows: 1.2, crowds: 1.15 }, payback: [1.6, 1.8, 3.2, 6, 3.8, 2.6], finale: [0.8, 0.8, 0.8, 0.7, 0.3, 0.4] },
};
