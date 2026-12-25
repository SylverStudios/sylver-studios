import type { Tip } from "../content/tips.ts";
import { rates } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { money, rate, shortMoney, tightMoney } from "../economy/format.ts";
import { COUNT, PLAYED, ROWS } from "./balance.ts";
import { dilemmaOf } from "./dilemmas.ts";
import type { Answer, Effects } from "./dilemmas.ts";
import { THINGS, thingOf } from "./facts.ts";
import type { Thing } from "./facts.ts";
import {
  dollarsFor,
  FINALE,
  isDone,
  jobIn,
  priceOf,
  progress,
  stopFor,
  works,
  yieldOf,
} from "./model.ts";
import type { Order } from "./model.ts";

const perSecond = (amount: number): string =>
  rate(amount).toLowerCase().replace("/sec", " a second");

/** What a thing pays once it stands, with whatever multiplies every rent. */
export function paysNow(state: GameState, thing: Thing): number {
  const plain = works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  const total = rates(state).mechanics[works.id] ?? 0;
  return yieldOf(state, thing) * (plain > 0 ? total / plain : 1);
}

const rowName = (id: string): string | undefined => ROWS.find((row) => row.id === id)?.name;

/** What an outcome does, short enough for a button. */
function effects(state: GameState, effect: Effects): string {
  const { row = null } = works.of(state).open ?? {};
  const { stops = 0, pays = 1, bankrupt = false } = effect;
  const dollars = dollarsFor(state, effect);
  const parts = [
    bankrupt && "BANKRUPTCY",
    dollars !== 0 && `${dollars > 0 ? "+" : "-"}${tightMoney(Math.abs(dollars))}`,
    pays === 0 ? "YOU LOSE IT" : pays !== 1 && `PAYS ${pays === 0.5 ? "HALF" : `X${pays}`}`,
    stops > 0 && row !== null && `${rowName(row)?.toUpperCase()} STOPS ${stops}S`,
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(", ") : "NO COST";
}

/** The odds, as a card that shows them prints them under an answer. */
export const oddsOf = (state: GameState, { outcomes, claims }: Answer): ReadonlyArray<string> =>
  claims === undefined
    ? outcomes.map((each) =>
        outcomes.length === 1
          ? `FOR CERTAIN: ${effects(state, each.effects)}`
          : `${each.odds}%: ${effects(state, each.effects)}`,
      )
    : [claims];

const titleOf = ({ name, place, year }: Thing): string =>
  [name, place === name ? "" : place, year].filter((part) => part !== "").join(", ");

/** What a card is about, printed along the top. */
export const aboutOf = ({ name, year }: Thing): string =>
  (name.includes(year) ? name : `${name}, ${year}`).toUpperCase();

export function rowTip(state: GameState, order: Order, thing: Thing): Tip {
  const [job, stop] = [jobIn(state, order), stopFor(state, order)];
  const terms =
    stop > 0
      ? `Work has stopped here for ${Math.ceil(stop)} more seconds.`
      : job
        ? "Paid for. It pays you once it is finished."
        : `${shortMoney(priceOf(state, thing))} now, and ${thing.seconds} seconds to finish.`;
  const last =
    order !== FINALE
      ? ""
      : dilemmaOf(thing.id)
        ? " Then they count the votes."
        : " Then you move up in life.";
  return { title: titleOf(thing), body: `${thing.text} ${terms}${last}` };
}

export function mapTip(state: GameState, thing: Thing): Tip {
  const { text, id, income } = thing;
  const pays = isDone(state, id) && income > 0 ? paysNow(state, thing) : null;
  return {
    title: titleOf(thing),
    body:
      pays === null
        ? text
        : pays === 0
          ? `${text} ${thing.office && works.of(state).left ? "It stopped paying at noon on January 20." : "It is not yours any more."}`
          : `${text} It pays ${perSecond(pays)}.`,
  };
}

export function signTip(state: GameState): Tip {
  const { done, of } = progress(state);
  return {
    title: PLAYED.find(({ id }) => id === state.era)?.map ?? "",
    body: `You have ${done} of ${of}. When you have the rest, the last one comes up for sale.${state.era === COUNT.era ? " Gold only sticks to the 30 states that you won." : ""}`,
  };
}

export function rateTip(state: GameState): Tip {
  const { perSecond: total, withdrawal, mechanics } = rates(state);
  const rent = mechanics[works.id] ?? 0;
  const title = "Income without clicking";
  if (total === 0 && rent === 0) {
    return { title, body: "None yet. Have something built, and money comes in on its own." };
  }
  const parts = [
    rent > 0 && `${perSecond(rent)} from what you have built`,
    withdrawal !== 0 && `the rest from Father`,
  ].filter((part) => part !== false);
  return { title, body: `${parts.join(", and ")}.` };
}

/** How it all went, for the last page. */
export function reckoning(state: GameState): ReadonlyArray<readonly [string, string]> {
  const { done, answers, bankruptcies, shares } = works.of(state);
  const lost = Object.values(shares).filter((share) => share === 0).length;
  return [
    ["BUILT OR BOUGHT", `${done.length} OF ${THINGS.length}`],
    ["LOST AGAIN", `${lost}`],
    ["DECISIONS MADE", `${answers.length}`],
    ["BANKRUPTCIES", `${bankruptcies}`],
    ["MONEY MADE", shortMoney(state.lifetimeEarned).toUpperCase()],
    ["MONEY LEFT", money(state.cash).toUpperCase()],
  ];
}
