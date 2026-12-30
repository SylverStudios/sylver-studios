import type { GameState } from "../../src/economy/economy.ts";
import type { Offer } from "../../src/mechanics/works/offers.ts";

type Take = (state: GameState, offer: Offer) => GameState | null;

let seen: (before: GameState, offer: Offer) => void = () => {};

/** Says who hears of every purchase in the shop from now on. */
export const watchTake = (listener: typeof seen): void => {
  seen = listener;
};

/** Stands in for `take` in offers.ts. Whoever buys anything there does it through that. */
export const watched =
  (take: Take): Take =>
  (state, offer) => {
    const after = take(state, offer);
    if (after) {
      seen(state, offer);
    }
    return after;
  };
