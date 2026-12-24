import type { GameState } from "../economy/economy.ts";
import { canAfford, nextDenomination, propertyPrice } from "../economy/economy.ts";
import { era } from "../economy/eras.ts";
import { bankruptcy } from "../mechanics/bankruptcy/model.ts";

/** What the pointer points at, and what it says there. */
export interface Nudge {
  at: "him" | "tenement" | "fred" | "mint" | "upgrades" | "signature";
  says: string;
  /** How long he may dither before he is told. */
  afterMs: number;
}

/** Enough to know what a click does. */
const CLICKS = 3;

/**
 * The next thing a new player has never done and could do now. It covers the first era of the first
 * run and says each thing until it has been done once. After that he is on his own.
 */
export function nudge(
  state: GameState,
  upgradable: boolean,
  verb: "CLICK" | "TAP" = "CLICK",
  asked = false,
): Nudge | null {
  if (state.era !== "trust-fund-kid" || bankruptcy.of(state).filings > 0) {
    return null;
  }
  if (state.clicks < CLICKS) {
    return { at: "him", says: state.clicks === 0 ? `${verb} YOURSELF` : "AGAIN", afterMs: 700 };
  }
  const { tenement } = state.properties;
  if (tenement.owned === 0) {
    return canAfford(state, propertyPrice(state, "tenement"))
      ? { at: "tenement", says: "BUY IT", afterMs: 900 }
      : { at: "him", says: `KEEP ${verb}${verb === "TAP" ? "P" : ""}ING`, afterMs: 5000 };
  }
  if (Object.keys(state.cabinet).length === 0 && canAfford(state, 1)) {
    return { at: "fred", says: "HIRE FATHER", afterMs: 2500 };
  }
  const next = nextDenomination(state);
  if (state.mintTier === 0 && next && canAfford(state, next.price)) {
    return { at: "mint", says: "BIGGER MONEY", afterMs: 3500 };
  }
  if (verb === "TAP" && !asked) {
    return { at: "tenement", says: "HOLD TO ASK", afterMs: 3000 };
  }
  if (upgradable && Object.values(state.properties).every(({ upgrades }) => upgrades === 0)) {
    return { at: "upgrades", says: "MAKE IT WORSE", afterMs: 5000 };
  }
  const { signature } = era(state.era);
  if (signature && canAfford(state, signature.price)) {
    return { at: "signature", says: "MOVE UP IN LIFE", afterMs: 6000 };
  }
  return null;
}
