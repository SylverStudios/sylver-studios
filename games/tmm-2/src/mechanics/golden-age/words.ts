import type { Tip } from "../../content/tips.ts";
import type { GameState } from "../../economy/economy.ts";
import { clock, money, shortMoney } from "../../economy/format.ts";
import { gildedCount } from "../../economy/territory.ts";
import { bestTime, stiffs } from "../bankruptcy/model.ts";
import ending from "./ending.json";
import lastWords from "./last-words.json";
import { DEALS, deal, goldenAge, isNamed, price, takings } from "./model.ts";

/** One picture of the ending. All of it is on the record. */
export interface Beat {
  id: string;
  picture: string;
  frame: number;
  title: string;
  text: string;
  /** What he said, word for word, held back a moment. */
  answer: string | null;
  where: string | null;
  fate: string | null;
  ms: number;
  sources: ReadonlyArray<string>;
}

export const BEATS: ReadonlyArray<Beat> = ending;
/** The last thing on screen before the bill. His words. */
export const LAST_WORDS: {
  lines: ReadonlyArray<string>;
  where: string;
  sources: ReadonlyArray<string>;
} = lastWords;

export function offerTip(state: GameState, id: string): Tip {
  const { name, state: place } = deal(id);
  const gilds = place ? `Turns ${place} gold. ` : "";
  return {
    title: `Put your name on it: ${name}`,
    body: `${gilds}They pay you ${shortMoney(takings(state, id))} a second for the use of it. ${goldenAge.of(state).crew > 0 ? "First the crew has to finish hanging the last one." : `It costs ${shortMoney(price(id))}, once.`}`,
  };
}

export function stampTip(id: string): Tip {
  const { name, fact, fate } = deal(id);
  return { title: fate ? `${name}: ${fate}` : name, body: fact };
}

export function badgeTip(state: GameState): Tip {
  const { named } = goldenAge.of(state);
  return {
    title: "Your news",
    body: `Your name is on ${named.length} of ${DEALS.length} big things, and on this. They pay you ${shortMoney(takings(state))} a second.`,
  };
}

/** What to do when his name is on everything and America is still not all gold. */
export function leftover(state: GameState): string | null {
  const left = 50 - gildedCount(state.gilded);
  return left > 0 && DEALS.every(({ id }) => isNamed(state, id))
    ? `${left} ${left === 1 ? "STATE HAS" : "STATES HAVE"} NOTHING OF YOURS. BUILD SOMETHING THERE.`
    : null;
}

/** The last screen's two columns. */
export function results(state: GameState): ReadonlyArray<readonly [label: string, value: string]> {
  const { won, named } = goldenAge.of(state);
  const time = won ?? state.seconds;
  const best = bestTime(state);
  const lost = named.filter((id) => deal(id).fate !== null).length;
  return [
    ["AMERICA GILDED IN", clock(time)],
    ...(best === null ? [] : [[best > time ? "OLD RECORD" : "YOUR RECORD", clock(best)] as const]),
    ["MADE ALONG THE WAY", money(state.lifetimeEarned).toUpperCase()],
    ["THINGS WITH YOUR NAME ON", `${named.length}`],
    ["OF THOSE, STUCK OR FELL OFF", `${named.length - lost} / ${lost}`],
    ["CONTRACTORS STILL UNPAID", `${stiffs(state)}`],
  ];
}
