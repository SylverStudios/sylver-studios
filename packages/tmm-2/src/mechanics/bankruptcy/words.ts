import contractors from "./contractors.json";
import filings from "./filings.json";
import type { Tip } from "../../content/tips.ts";
import type { GameState } from "../../economy/economy.ts";
import { clock, factor, shortMoney } from "../../economy/format.ts";
import { bankruptcy, bestTime, bonusFor, HIS_FILINGS, nextStiffAt, stiffs } from "./model.ts";

/** One of his six, from the record. */
export interface Filing {
  /** The company that filed, as it was called in court. */
  name: string;
  year: number;
  /** What happened, in our words. */
  fact: string;
  /** What he said about it, word for word. `when` is what the screen says after his name. */
  quote?: { text: string; when: string; date: string; source: string };
  sources: ReadonlyArray<string>;
}

/** Someone he really did not pay in full. */
export interface Contractor {
  /** Who, or what they made for him. */
  name: string;
  /** What happened, in our words. It is only up for a moment, so it is short. */
  fact: string;
  sources: ReadonlyArray<string>;
}

export const FILINGS: ReadonlyArray<Filing> = filings;
export const CONTRACTORS: ReadonlyArray<Contractor> = contractors;

/** The filing that a bankruptcy re-enacts, counting from 0. After his six, there are none left. */
export const filingFor = (index: number): Filing | null => FILINGS[index] ?? null;

export const plural = (count: number): string => `${count} contractor${count === 1 ? "" : "s"}`;

/** Above the name of the filing. */
export const filingLine = (index: number): string =>
  index < HIS_FILINGS ? `FILING NO. ${index + 1} OF ${HIS_FILINGS}` : `FILING NO. ${index + 1}`;

export function filingTitle(index: number): string {
  const filing = filingFor(index);
  return filing ? `${filing.name}, ${filing.year}` : "You stopped at six";
}

export const filingFact = (index: number): string =>
  filingFor(index)?.fact ?? "Until now. There are no more of yours to re-enact.";

export function stiffedTip(state: GameState): Tip {
  const { stiffed, filings: times } = bankruptcy.of(state);
  const best = bestTime(state);
  const fastest = best === null ? "" : ` Fastest America gilded: ${clock(best)}.`;
  return {
    title: `${plural(stiffed)} stiffed`,
    body: `Never paid, in ${times} ${times === 1 ? "bankruptcy" : "bankruptcies"}. Everything pays ${factor(bonusFor(stiffed))} because of them, for good.${fastest}`,
  };
}

export function declareTip(state: GameState): Tip {
  const { stiffed } = bankruptcy.of(state);
  const now = stiffs(state);
  return {
    title: "Declare bankruptcy",
    body: `Lose everything and start again, but keep what you saved by not paying ${plural(now)}: everything pays ${factor(bonusFor(stiffed + now))}, for good. It asks first.`,
  };
}

/** The petition's two columns, for what declaring now would do. */
export function terms(state: GameState): ReadonlyArray<readonly [label: string, value: string]> {
  const { stiffed } = bankruptcy.of(state);
  const now = stiffs(state);
  return [
    ["YOU LOSE", "EVERYTHING"],
    ["CONTRACTORS LEFT UNPAID", `+${now}`],
    ["EVERYTHING PAYS, NOW", factor(bonusFor(stiffed))],
    ["EVERYTHING PAYS, AFTER", factor(bonusFor(stiffed + now))],
    ["ONE MORE UNPAID AT", `${shortMoney(nextStiffAt(state)).toUpperCase()} EARNED`],
  ];
}

export function greeting(state: GameState): string | null {
  const { filings: times, stiffed } = bankruptcy.of(state);
  return times === 0
    ? null
    : `${stiffed} stiffed: everything pays ${factor(bonusFor(stiffed))}. Father has left you a trust fund. Again.`;
}
