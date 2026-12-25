import type { Tip } from "../content/tips.ts";
import { rates } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { money, rate, shortMoney, split, tightMoney, tightRate } from "../economy/format.ts";
import { COUNT, INFAMY, PLAYED, RETURN } from "./balance.ts";
import { BUFFS, buffOf, give, isGood, running, SHORT } from "./buffs.ts";
import type { Buff, Given, Running } from "./buffs.ts";
import { withYears, dilemmaOf, subjectOf } from "./dilemmas.ts";
import type { Answer, Effects, Outcome } from "./dilemmas.ts";
import { isThing, THINGS, thingOf } from "./facts.ts";
import type { Kind, Thing } from "./facts.ts";
import {
  dollarsFor,
  forSale,
  gainFrom,
  onTheTable,
  priceOf,
  fameFrom,
  fameOf,
  infamyOf,
  progress,
  runOf,
  settle,
  works,
  yieldOf,
} from "./model.ts";
import type { Said } from "./model.ts";
import { upClose } from "./pictures.ts";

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

/** What one that lasts a while comes to, now: in dollars, and of what. */
interface Impact {
  amount: number;
  /** For prices, which are a share of whatever he buys next. */
  percent?: number;
  per: "SECOND" | "CLICK" | "PRICE";
}

function impactOf(buff: Buff, off: GameState, on: GameState): Impact {
  const [was, now] = [rates(off), rates(on)];
  if (buff.target === "prices") {
    const next = forSale(on, "build")[0] ?? forSale(on, "once")[0];
    const amount = next ? priceOf(on, next) - priceOf(off, next) : 0;
    return { amount, percent: Math.round((buff.multiplier - 1) * 100), per: "PRICE" };
  }
  return buff.target === "click"
    ? { amount: now.perClick - was.perClick, per: "CLICK" }
    : { amount: now.perSecond - was.perSecond, per: "SECOND" };
}

const without = (state: GameState, key: string): GameState => ({
  ...state,
  effects: state.effects.filter(({ id }) => id !== key),
});

const size = (amount: number): string => tightMoney(Math.abs(amount));
const loud = (amount: number): string => shortMoney(Math.abs(amount)).toUpperCase();

/** How long what a thing pays stays changed. Whatever he sells fades, and is gone in the end. */
const lasts = (thing: string): string =>
  isThing(thing) && thingOf(thing).kind === "product" ? "WHILE IT SELLS" : "FOR GOOD";

/** What one would do, after "you will": to what he makes, to a click, or to prices. */
function deed(state: GameState, thing: string, given: Given): string {
  const {
    amount,
    percent: share = 0,
    per,
  } = impactOf(buffOf(given.id), state, give(state, thing, given));
  const what =
    per === "PRICE"
      ? `PAY ${Math.abs(share)}% ${share > 0 ? "MORE" : "LESS"} FOR WHAT YOU BUY`
      : `${amount < 0 ? "LOSE" : "GET"} ${size(amount)}${per === "CLICK" ? " MORE".repeat(amount < 0 ? 0 : 1) + " A CLICK" : "/SEC"}`;
  return `${what} FOR ${given.seconds} SECONDS`;
}

/** Everything one outcome would do, each so that it can follow "you will". */
function deeds(state: GameState, said: Said, { effects: all }: Outcome): ReadonlyArray<string> {
  const { bankrupt = false, buff, infamy = 0 } = all;
  const dollars = dollarsFor(state, all);
  const gain = gainFrom(state, said);
  const sum = `${size(gain)}/SEC`;
  return [
    bankrupt && "GO BANKRUPT",
    dollars !== 0 && `${dollars > 0 ? "GET" : "PAY"} ${loud(dollars)}`,
    infamy > 0
      ? `SELL MERCHANDISE AGAIN FOR ${sum}`
      : gain !== 0 &&
        `${gain > 0 ? "GET" : "LOSE"} ${sum}${gain > 0 ? " MORE" : ""} ${lasts(said.thing)}`,
    buff && deed(settle(state, said), said.thing, buff),
  ].filter((part): part is string => typeof part === "string");
}

const listed = (parts: ReadonlyArray<string>): string =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} AND ${parts.at(-1)}`;

/**
 * What an answer entails, in one line. What happens in any case is said outright, and the rest as what
 * might. The better of two comes first, whichever is likelier, so the order gives nothing away.
 */
export function entails(state: GameState, thing: string, which: number): string {
  const { outcomes } = dilemmaOf(thing)!.answers[which]!;
  const all = outcomes
    .map((outcome, i) => ({
      good: outcome.good,
      dollars: dollarsFor(state, outcome.effects),
      parts: deeds(state, { thing, answer: which, outcome: i }, outcome),
    }))
    .toSorted((a, b) => Number(b.good) - Number(a.good) || b.dollars - a.dollars);
  const [first, second] = all;
  if (!first || !second) {
    return listed(first?.parts ?? []) || "NOTHING CHANGES";
  }
  const sure = first.parts.filter((part) => second.parts.includes(part));
  const [one = "", other = ""] = all.map(({ parts }) =>
    listed(parts.filter((part) => !sure.includes(part))),
  );
  if (sure.length > 0) {
    return `${listed(sure)}. MIGHT ALSO ${[one, other].filter((each) => each !== "").join(", OR ")}`;
  }
  return one === "" || other === ""
    ? `MIGHT GET AWAY WITH IT, OR ${one || other}`
    : `MIGHT ${one}, OR ${other}`;
}

/** One thing that came of an answer, for the card to print large. */
export interface Change {
  good: boolean;
  /** What it is, in small capitals. */
  what: string;
  /** In the lettering of his money. */
  figure: string;
  /** Beside the figure: millions of what. */
  unit: ReadonlyArray<string>;
  /** Which picture of the sheet, for one that lasts a while. The rest have his own bill. */
  icon?: number;
}

const change = (amount: number, per: string): Pick<Change, "good" | "figure" | "unit"> => {
  const { figure, word } = split(Math.abs(amount));
  const sign = amount < 0 ? "-" : "+";
  return {
    good: amount >= 0,
    figure: `${sign}${word === "" ? shortMoney(Math.abs(amount)) : figure}`,
    unit: [word.toUpperCase(), per].filter((each) => each !== ""),
  };
};

const lasting = (
  { id, name }: Buff,
  { amount, percent: share, per }: Impact,
  seconds: number,
): Change => ({
  ...(share === undefined
    ? change(amount, `A ${per}`)
    : { figure: `${share > 0 ? "+" : ""}${share}%`, unit: ["ON WHAT", "YOU BUY"] }),
  good: isGood(buffOf(id)),
  what: `${name}, FOR ${Math.ceil(seconds)} SECONDS`,
  icon: BUFFS.findIndex((each) => each.id === id),
});

/** What came of the answer on the table, one line for each thing that changed. */
export function changes(state: GameState): ReadonlyArray<Change> {
  const table = onTheTable(state);
  if (!table?.said || !table.outcome) {
    return [];
  }
  const { thing, outcome } = table;
  const { gain = 0 } = table.said;
  const { buff, infamy = 0, pays, bankrupt } = outcome.effects;
  const dollars = dollarsFor(state, outcome.effects);
  const owed = running(state).find(({ key }) => key === SHORT);
  const subject = isThing(thing) ? thingOf(thing) : null;
  return [
    dollars !== 0 && {
      ...change(dollars, ""),
      what:
        dollars > 0
          ? "YOU GET"
          : owed
            ? `YOU PAY IT OFF: -${size(impactOf(owed.buff, without(state, owed.key), state).amount)}/SEC FOR ${Math.ceil(owed.left)} SECONDS`
            : "YOU PAY",
    },
    gain !== 0 && {
      ...change(gain, "A SECOND"),
      what:
        infamy > 0
          ? `MERCHANDISE SELLS AGAIN, FOR ${infamy * INFAMY}% MORE`
          : pays === 0
            ? `YOU LOSE ${subject?.name.toUpperCase()}`
            : `${bankrupt ? "BANKRUPT. " : ""}${subject?.kind === "moment" ? "FAME" : subject?.name.toUpperCase()}, ${lasts(thing)}`,
    },
    buff &&
      lasting(
        buffOf(buff.id),
        impactOf(buffOf(buff.id), state, give(state, thing, buff)),
        buff.seconds,
      ),
  ].filter((each): each is Change => Boolean(each));
}

/** What one that is running does to him now, how long it has left and which decision it came from. */
export function buffTip(state: GameState, { key, buff, thing, left }: Running): Tip {
  const impact = impactOf(buff, without(state, key), state);
  const sign = impact.amount < 0 ? "-" : "+";
  const next = forSale(state, "build")[0] ?? forSale(state, "once")[0];
  const said = works.of(state).answers.findLast((each) => thing === "" || each.thing === thing);
  const card = said && dilemmaOf(said.thing);
  return {
    title: buff.name,
    body: buff.does,
    running: {
      icon: BUFFS.indexOf(buff),
      good: isGood(buff),
      amount:
        impact.per === "PRICE"
          ? next
            ? `${next.name}: ${sign}${loud(impact.amount)}`.toUpperCase()
            : "NOTHING LEFT TO BUY"
          : `${sign}${loud(impact.amount)} A ${impact.per}`,
      left: `${Math.ceil(left)} SECONDS LEFT`,
      from: card
        ? `${aboutOf(subjectOf(said.thing))}\nYOU: ${withYears(card, card.answers[said.answer]!.says).toUpperCase()}`
        : "",
    },
  };
}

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
  picture: upClose(thing.art),
  body: `${thing.text}\n\n${TERMS[thing.kind](state, thing)}`,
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
