import type { Tip } from "../content/tips.ts";
import { rates } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { money, rate, shortMoney, tightMoney, tightRate } from "../economy/format.ts";
import { COUNT, PLAYED, RETURN } from "./balance.ts";
import { dilemmaOf } from "./dilemmas.ts";
import type { Answer, Effects } from "./dilemmas.ts";
import { isThing, THINGS, thingOf } from "./facts.ts";
import type { Kind, Thing } from "./facts.ts";
import {
  dollarsFor,
  fameFrom,
  fameOf,
  infamyOf,
  progress,
  runOf,
  works,
  yieldOf,
} from "./model.ts";

const perSecond = (amount: number): string =>
  rate(amount).toLowerCase().replace("/sec", " a second");

/** Whatever multiplies the income of everything he owns, his fame included. */
function multiplier(state: GameState): number {
  const plain = works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0);
  const total = rates(state).mechanics[works.id] ?? 0;
  return plain > 0 ? total / plain : 1 + fameOf(state) / 100;
}

/** What something of his pays now. */
export const paysNow = (state: GameState, thing: Thing): number =>
  yieldOf(state, thing) * multiplier(state);

/** What a thing would pay from the moment he buys it. */
const wouldPay = (state: GameState, { income }: Thing): number => income * multiplier(state);

const percent = (points: number): string => `${Math.round(points)}%`;

/** The line under his income. */
export function fameLine(state: GameState): string {
  const fame = fameOf(state);
  const infamy = infamyOf(state);
  return [
    fame > 0 && `FAME +${percent(fame)}`,
    infamy > 0 && state.era === RETURN.era && `INFAMY +${percent(infamy)}`,
  ]
    .filter((part) => part !== false)
    .join("  ");
}

export const fameTip = (state: GameState): Tip => ({
  title: "Fame",
  body: `Everything you own pays ${percent(fameOf(state))} more, for good. The things that happen only once add to it.${infamyOf(state) > 0 && state.era === RETURN.era ? ` Infamy comes from the cases you lose. Your merchandise pays ${percent(infamyOf(state))} more because of it.` : ""}`,
});

export const ONCE_TIP: Tip = {
  title: "Publicity",
  body: "Each of these happens once. It adds to your fame, and fame makes everything you own pay more, for good.",
};

/** What a thing does, as the shop says it. */
export function offers(state: GameState, thing: Thing): string {
  const { kind, lump, fame } = thing;
  const famous = `FAME +${percent(fame)}`;
  switch (kind) {
    case "building":
      return `+${tightRate(wouldPay(state, thing))}`;
    case "product":
      return `${famous}, ${tightMoney(wouldPay(state, thing))}/S`;
    case "stunt":
      return `${famous}, ${tightMoney(lump)}`;
    case "moment":
      return famous;
    case "finale":
      return "NEXT ERA";
  }
}

const roughly = (amount: number): string =>
  amount >= 10_000 && amount < 1_000_000 ? `$${Math.round(amount / 1000)}K` : tightMoney(amount, 2);

/** The same where there is hardly any room, as on a phone. The list it is in says what the percentage is. */
export function offersBriefly(state: GameState, thing: Thing): string {
  const famous = `+${percent(thing.fame)}`;
  switch (thing.kind) {
    case "product":
      return `${famous}, ${roughly(wouldPay(state, thing))}/S`;
    case "stunt":
      return `${famous}, ${roughly(thing.lump)}`;
    default:
      return offers(state, thing);
  }
}

/** What an outcome does, short enough for a button. */
function effects(state: GameState, effect: Effects): string {
  const { open } = works.of(state);
  const what =
    open && isThing(open.thing) && thingOf(open.thing).kind === "moment" ? "FAME" : "PAYS";
  const { pays = 1, bankrupt = false } = effect;
  const dollars = dollarsFor(state, effect);
  const parts = [
    bankrupt && "BANKRUPTCY",
    dollars !== 0 && `${dollars > 0 ? "+" : "-"}${tightMoney(Math.abs(dollars))}`,
    pays === 0 ? "YOU LOSE IT" : pays !== 1 && `${what} ${pays === 0.5 ? "HALF" : `X${pays}`}`,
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
export const aboutOf = ({ name, year }: Pick<Thing, "name" | "year">): string =>
  (name.includes(year) ? name : `${name}, ${year}`).toUpperCase();

/** What the shop says about a thing, by what becomes of it. */
const TERMS: Readonly<Record<Kind, (state: GameState, thing: Thing) => string>> = {
  building: (state, thing) => `It pays you ${perSecond(wouldPay(state, thing))}.`,
  product: (state, thing) =>
    `It pays you ${perSecond(wouldPay(state, thing))} at first, and fades to nothing in ${thing.seconds} seconds. ${famously(thing)}`,
  stunt: (_, thing) =>
    `It pays you ${shortMoney(thing.lump)} when it is over, in ${thing.seconds} seconds. ${famously(thing)}`,
  moment: (_, thing) => famously(thing),
  finale: (_, { id }) =>
    dilemmaOf(id) ? "Then they count the votes." : "Then you move up in life.",
};

const famously = ({ fame }: Thing): string =>
  `Your fame makes everything you own pay ${percent(fame)} more, for good.`;

export const shopTip = (state: GameState, thing: Thing): Tip => ({
  title: titleOf(thing),
  body: `${thing.text} ${TERMS[thing.kind](state, thing)}`,
});

/** What something of his does for him now. */
function doesNow(state: GameState, thing: Thing): string {
  const { id, kind, seconds, lump, office } = thing;
  const left = Math.ceil(runOf(state, thing) * seconds);
  const pays = paysNow(state, thing);
  const fame = `It gave you ${percent(fameFrom(state, thing))} fame.`;
  switch (kind) {
    case "building":
      return pays > 0
        ? `It pays ${perSecond(pays)}.`
        : office && works.of(state).left
          ? "It stopped paying at noon on January 20."
          : works.of(state).shares[id] === 0
            ? "It is not yours any more."
            : "";
    case "product":
      return left > 0
        ? `It pays ${perSecond(pays)}, and less all the time. ${fame}`
        : `Nobody buys it any more. ${fame}`;
    case "stunt":
      return left > 0
        ? `It pays you ${shortMoney(lump)} in ${left} seconds. ${fame}`
        : `It is over. ${fame}`;
    case "moment":
      return fame;
    case "finale":
      return "";
  }
}

export const mapTip = (state: GameState, thing: Thing): Tip => ({
  title: titleOf(thing),
  body: `${thing.text} ${doesNow(state, thing)}`.trim(),
});

export function signTip(state: GameState): Tip {
  const { done, of } = progress(state);
  return {
    title: PLAYED.find(({ id }) => id === state.era)?.map ?? "",
    body: `You have ${done} of ${of}. When you have the rest, the last one comes up for sale.${state.era === COUNT.era ? " Gold only sticks to the 30 states that you won." : state.era === RETURN.era ? " Gold only sticks to the 25 states that you kept." : ""}`,
  };
}

export function rateTip(state: GameState): Tip {
  const { perSecond: total, withdrawal, mechanics } = rates(state);
  const rent = mechanics[works.id] ?? 0;
  const title = "Income without clicking";
  if (total === 0 && rent === 0) {
    return { title, body: "None yet. Build something, and money comes in on its own." };
  }
  const parts = [
    rent > 0 && `${perSecond(rent)} from what you own`,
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
    ["FAME, INFAMY", `+${percent(fameOf(state))}, +${percent(infamyOf(state))}`],
    ["DECISIONS MADE", `${answers.length}`],
    ["BANKRUPTCIES", `${bankruptcies}`],
    ["MONEY MADE", shortMoney(state.lifetimeEarned).toUpperCase()],
    ["MONEY LEFT", money(state.cash).toUpperCase()],
  ];
}
