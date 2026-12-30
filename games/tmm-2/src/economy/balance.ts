/** The money there is, smallest first. It is only what flies about: whatever a click pays is paid in the largest of these that fits. */
export const DENOMINATIONS = [0.01, 0.05, 0.1, 0.25, 1, 5, 10, 20, 50, 100];
/** From here on it is a bill, which sounds like one. */
export const SMALLEST_BILL = 1;

/** A click pays a cent and this share of what he makes in a second, in every era. */
export const CLICK = { cent: 0.01, share: 0.03 };

/** There is no more money than this. It is where the names for it end, in `format.ts`. */
export const ALL_THE_MONEY = 9.99e65;
