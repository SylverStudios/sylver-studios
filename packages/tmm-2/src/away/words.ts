import type { Tip } from "../content/tips.ts";
import { rates } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { money, rate, shortMoney, tightMoney } from "../economy/format.ts";
import { DELAY, FILINGS, LANDED, PENALTY, ROWS } from "./balance.ts";
import type { RowId } from "./balance.ts";
import { claimantOf, thingOf } from "./facts.ts";
import type { Claimant, Thing } from "./facts.ts";
import {
  billFor,
  comingDue,
  FINALE,
  isCollecting,
  isWary,
  jobIn,
  owedAtTheDoor,
  priceOf,
  progress,
  rowToFile,
  shutFor,
  waitingIn,
  works,
  yieldOf,
} from "./model.ts";
import type { Claim, Order } from "./model.ts";

export const claimantFor = (thing: string): Claimant => claimantOf(thing);

export const perSecond = (amount: number): string =>
  rate(amount).toLowerCase().replace("/sec", " a second");

const people = (count: number): string => `${count} ${count === 1 ? "person" : "people"}`;

/** What a thing pays, with whatever multiplies every rent. */
export function paysNow(state: GameState, thing: Thing): number {
  const { done } = works.of(state);
  const plain = done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  const total = rates(state).mechanics["works"] ?? 0;
  return thing.income * (plain > 0 ? total / plain : 1);
}

/** The small line under the money. */
export function owing(state: GameState): string {
  const [door, due, debt] = [owedAtTheDoor(state), comingDue(state), works.of(state).debt];
  return [
    door > 0 && `OWED ${tightMoney(door)}`,
    due > 0 && `DUE ${tightMoney(due)}`,
    debt > 0 && `JUDGE ${tightMoney(debt)}`,
  ]
    .filter((part) => part !== false)
    .join("  ");
}

export function owingTip(state: GameState): Tip {
  const [door, due, debt] = [owedAtTheDoor(state), comingDue(state), works.of(state).debt];
  const { length } = works.of(state).line;
  const parts = [
    door > 0 && `${people(length)} at the door ${length === 1 ? "is" : "are"} owed ${money(door)}.`,
    due > 0 && `Work under way will cost ${money(due)}.`,
    debt > 0 &&
      `A judge takes ${LANDED.garnish * 100}% of what comes in until he has ${money(debt)}. Until then everybody wants cash up front.`,
  ].filter((part) => part !== false);
  return { title: "What you owe", body: `${parts.join(" ")} None of it is gone until you pay it.` };
}

export function rowTip(state: GameState, order: Order, thing: Thing): Tip {
  const { name, place, year, text } = thing;
  const title = [name, place === name ? "" : place, year].filter((part) => part !== "").join(", ");
  if (order === FINALE) {
    return {
      title,
      body: `${text} The lenders want to see ${shortMoney(thing.price)}. You keep it. The era ends when the work is done.`,
    };
  }
  const price = billFor(state, thing);
  const shut = shutFor(state, order);
  const terms =
    shut > 0
      ? `A judge has stopped work here for ${Math.ceil(shut)} seconds.`
      : jobIn(state, order)
        ? `They will want ${shortMoney(price)} when it is done.`
        : isWary(state, order)
          ? isCollecting(state)
            ? "Everybody knows about the judge. Cash up front."
            : `You owe ${waitingIn(state, order)} people ${whereOf(order)}. Cash up front, or settle with one of them.`
          : `Nothing to pay until it is done.`;
  return { title, body: `${text} ${terms}` };
}

export const whereOf = (row: RowId): string => ROWS.find(({ id }) => id === row)!.where;

export function claimTip(state: GameState, claim: Claim): Tip {
  const { who, text, kind } = claimantFor(claim.thing);
  const price = priceOf(state, claim);
  const seconds = Math.ceil(claim.left);
  const next =
    kind === "meek"
      ? `Gives up in ${seconds} seconds.`
      : seconds > 0
        ? `Comes after you in ${seconds} seconds.`
        : "Has had enough of waiting.";
  return { title: who, body: `${text} ${next} Pay ${shortMoney(price)}, or don't.` };
}

export const mapTip = (state: GameState, thing: Thing): Tip => {
  const { name, place, year, text, id } = thing;
  const title = [name, place === name ? "" : place, year].filter((part) => part !== "").join(", ");
  const done = works.of(state).done.includes(id);
  return {
    title,
    body:
      done && thing.income > 0
        ? `${text} It pays ${perSecond(paysNow(state, thing) * (yieldOf(state, thing) / thing.income))}.`
        : text,
  };
};

export function signTip(state: GameState): Tip {
  const { done, of } = progress(state);
  return {
    title: state.era === "casinos" ? "The East Coast" : "Fred's New York",
    body: `You have ${done} of ${of}. When you have the rest, the last one comes up for sale.`,
  };
}

export function rateTip(state: GameState): Tip {
  const { perSecond: total, withdrawal, mechanics } = rates(state);
  const rent = mechanics["works"] ?? 0;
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

export const fileTip = (state: GameState): Tip => ({
  title: "Chapter 11",
  body: `Everybody at the door goes home with nothing. You have ${FILINGS.most - works.of(state).filings} filings left, for good.`,
});

/** What it says when it is over, for each way of leaving with nothing. */
export const STAMPS = {
  shouted: "FAKE NEWS",
  lawyers: "LAWYERED",
  blamed: "NOT YOUR FAULT",
  settled: "PAID UP",
  landed: "PAY UP",
  delayed: "COME BACK LATER",
} as const;

export const gotAway = (amount: number): string => `You got away with ${shortMoney(amount)}.`;

export const landedNote = (thing: Thing): string =>
  thing.row === null
    ? ""
    : `A judge makes it ${PENALTY.judge} times as much, and stops your work ${whereOf(thing.row)} for ${LANDED.padlock} seconds.`;

export const delayNote = `Back in ${DELAY.seconds} seconds, for ${DELAY.grows} times as much.`;

export const filingLoss = (state: GameState): string => {
  const { name } = ROWS.find(({ id }) => id === rowToFile(state))!;
  return `HALF OF ${name.toUpperCase()}`;
};
