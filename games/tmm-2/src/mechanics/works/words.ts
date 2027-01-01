import type { Tip } from "../../content/tips.ts";
import { CLICK } from "../../economy/balance.ts";
import { isAsleep, isStill, rates } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { era } from "../../economy/eras.ts";
import type { EraId } from "../../economy/eras.ts";
import { lastPost } from "../posting/model.ts";
import { appOf, day } from "../posting/words.ts";
import {
  clock,
  money,
  rate,
  roughMoney,
  shortMoney,
  split,
  tightMoney,
  tightRate,
} from "../../economy/format.ts";
import { COUNT, INFAMY, LAST_ERA, PLAYED, RETURN, UPGRADE, WON_2024 } from "./balance.ts";
import { buffOf, frameOf, give, isGood, POSTED, RED, without } from "./buffs.ts";
import type { Buff, Running } from "./buffs.ts";
import { withYears, dilemmaOf, subjectOf } from "./dilemmas.ts";
import { finaleOf, groupsOf, isThing, THINGS, thingOf, thingsOf } from "./things.ts";
import { multiplier } from "./offers.ts";
import type { Offer } from "./offers.ts";
import { upgradeFor } from "./upgrades.ts";
import { paragraphs } from "../../ui/typography.ts";
import type { Group, Kind, Thing } from "./things.ts";
import {
  comeOut,
  dollarsFor,
  forSale,
  leaves,
  onTheTable,
  priceOf,
  restOf,
  fameFrom,
  fameOf,
  infamyOf,
  progress,
  runOf,
  stakeIn,
  works,
  yieldOf,
} from "./model.ts";
import { upClose } from "./pictures.ts";
import { isTribute, JUDGES, tributeOf } from "../second-term/facts.ts";
import type { Tribute } from "../second-term/facts.ts";

const perSecond = (amount: number): string =>
  rate(amount).toLowerCase().replace("/sec", " a second");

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
  body: paragraphs(
    `Everything you own pays ${percent(fameOf(state))} more, for good. The things that happen only once add to it.`,
    infamyOf(state) > 0 &&
      state.era === RETURN.era &&
      `Infamy comes from the cases you lose. Your merchandise pays ${percent(infamyOf(state))} more because of it.`,
  ),
});

/** What a gift does for him, besides any money. */
export const gave = ({ works: more = 0, fame = 0, buff }: Tribute): string =>
  [
    buff && `${buffOf(buff.id).name}, ${buff.seconds} SECONDS`,
    more > 0 && `ALL YOU OWN +${percent(more)}, FOR GOOD`,
    fame > 0 && `FAME +${percent(fame)}`,
  ]
    .filter((part) => typeof part === "string")
    .join("\n");

const KEEPS =
  "What is new is at the top. Under it is what you own. You can put more money into that, and it costs more every time. Put enough into one thing, and its golden upgrade comes up for sale.";
const PASSES = "adds to your fame, and fame makes everything you own pay more, for good.";

/** What a tab has on it, in that era. */
export function groupTip(era: EraId, group: Group): Tip {
  const all = thingsOf(era).filter((thing) => thing.group === group && thing.kind !== "finale");
  const stay = all.filter(({ kind }) => kind === "building").length;
  return {
    title: `${group.charAt(0).toUpperCase()}${group.slice(1)}`,
    body:
      stay === 0
        ? `Each of these happens once. It ${PASSES}`
        : stay === all.length
          ? KEEPS
          : paragraphs(KEEPS, `Whatever happens only once ${PASSES}`),
  };
}

/** For whoever wants the sum done for him: what each dollar brings in, if all of them are back in so many seconds. */
function perDollar(back: number): string {
  const cents = 100 / back;
  return `Every $1 of the price brings in ${cents.toFixed(cents < 0.1 ? 3 : cents < 1 ? 2 : cents < 10 ? 1 : 0)}¢ a second.`;
}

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
      return thing.era === LAST_ERA ? "ONE MORE TIME" : "NEXT ERA";
  }
}

/** What putting more into something of his does, or its upgrade. */
export const adds = ({ how, gain }: Offer): string =>
  `${how === "upgrade" ? `X${UPGRADE.times}: ` : ""}+${tightRate(gain)}`;

/** The same where there is hardly any room. */
export const addsBriefly = ({ how, gain }: Offer): string =>
  `${how === "upgrade" ? `X${UPGRADE.times} ` : ""}+${roughMoney(gain)}`;

/** A price where there is hardly any room. */
export const priceBriefly = (price: number): string =>
  price >= 10_000 && price < 1_000_000
    ? roughMoney(price)
    : price < 1e15
      ? tightMoney(price)
      : tightMoney(roundUp(price), 2);

/** To two figures, and never to less than it is. */
function roundUp(price: number): number {
  const step = 10 ** (Math.floor(Math.log10(price)) - 1);
  return Math.ceil(price / step - 1e-6) * step;
}

/** The same where there is hardly any room, as on a phone. The list it is in says what the percentage is. */
export function offersBriefly(state: GameState, thing: Thing): string {
  const famous = `+${percent(thing.fame)}`;
  switch (thing.kind) {
    case "building":
      return `+${roughMoney(wouldPay(state, thing))}`;
    case "moment":
      return famous;
    case "product":
      return `${famous}, ${roughMoney(wouldPay(state, thing))}/S`;
    case "stunt":
      return `${famous}, ${roughMoney(thing.lump)}`;
    default:
      return offers(state, thing);
  }
}

/** What one that lasts a while comes to, now: in dollars, and of what. */
interface Impact {
  amount: number;
  /** For prices, which are a share of whatever he buys next. */
  percent?: number;
  per: "SECOND" | "CLICK" | "PRICE";
}

function impactOf(buff: Buff, off: GameState, on: GameState): Impact {
  const [was, now] = [rates(off), rates(on)];
  if (buff.id === "frenzy") {
    return { amount: was.perSecond * (buff.multiplier - 1), per: "SECOND" };
  }
  if (buff.target === "prices") {
    const next = forSale(on, "build")[0] ?? forSale(on, "once")[0];
    const amount = next ? priceOf(on, next) - priceOf(off, next) : 0;
    return { amount, percent: Math.round((buff.multiplier - 1) * 100), per: "PRICE" };
  }
  return buff.target === "click"
    ? { amount: now.perClick - was.perClick, per: "CLICK" }
    : { amount: now.perSecond - was.perSecond, per: "SECOND" };
}

const loud = (amount: number): string => shortMoney(Math.abs(amount)).toUpperCase();

/** How long what a thing pays stays changed. Whatever he sells fades, and is gone in the end. */
const sells = (thing: string): boolean => isThing(thing) && thingOf(thing).kind === "product";

/** His own money, what he makes, what he sells, or a picture of a buff. */
export type Icon = "bill" | "income" | "tag" | number;

/** One thing that an outcome does to him. */
export interface Change {
  icon: Icon;
  good: boolean;
  /** In dollars, or else in percent. */
  amount: number;
  percent?: boolean;
  per: Impact["per"] | "ONCE" | "MERCHANDISE";
  /** For one that runs out. */
  seconds?: number;
  /** What it is, for the outcome to print over the figure. */
  what: string;
  /** It costs more than he has. */
  red?: boolean;
}

/** What has come of the answer on the table, in the order in which it happened. Nothing until he has answered. */
export function changes(state: GameState): ReadonlyArray<Change> {
  const table = onTheTable(state);
  if (!table?.said || !table.outcome) {
    return [];
  }
  const { thing, outcome } = table;
  const { cash, gain } = table.said;
  const red = works.of(state).answers.at(-1)?.red !== undefined;
  const { infamy = 0, pays, bankrupt, also } = outcome.effects;
  const subject = isThing(thing) ? thingOf(thing) : null;
  const name = also
    ? thingOf(also.thing).name.toUpperCase()
    : subject?.kind === "moment"
      ? "FAME"
      : (subject?.name.toUpperCase() ?? "");
  const lasts = sells(thing) ? "WHILE IT SELLS" : "FOR GOOD";
  const again = `MERCHANDISE SELLS AGAIN, FOR ${infamy * INFAMY}% MORE`;
  const buff = leaves(state);
  const given = buff && buffOf(buff.id);
  const impact = buff && impactOf(buffOf(buff.id), state, give(state, thing, buff));
  const list: ReadonlyArray<Change | false | null> = [
    cash !== 0 && {
      icon: red ? RED : "bill",
      good: cash > 0,
      amount: cash,
      per: "ONCE",
      what: cash > 0 ? "YOU GET" : red ? "YOU PAY, AND ARE IN THE RED" : "YOU PAY",
      red,
    },
    gain !== 0 && {
      icon: infamy > 0 || sells(thing) ? "tag" : "income",
      good: gain > 0,
      amount: gain,
      per: "SECOND",
      what:
        infamy > 0
          ? again
          : pays === 0
            ? `YOU LOSE ${name}`
            : `${bankrupt ? "BANKRUPT. " : ""}${name}, ${lasts}`,
    },
    gain === 0 &&
      infamy > 0 && {
        icon: "tag",
        good: true,
        amount: infamy * INFAMY,
        percent: true,
        per: "MERCHANDISE",
        what: "INFAMY, FOR GOOD",
      },
    given &&
      impact && {
        icon: frameOf(given),
        good: isGood(given),
        amount: impact.percent ?? impact.amount,
        percent: impact.percent !== undefined,
        per: impact.per,
        seconds: buff.seconds,
        what: `${given.name}, FOR ${buff.seconds} SECONDS`,
      },
  ];
  return list.filter((each) => each !== false && each !== null);
}

interface Figure {
  figure: string;
  /** Beside it: millions of what. */
  unit: ReadonlyArray<string>;
}

/** The figure of a change as the outcome prints it. */
export function figureOf({ amount, percent: share = false, per }: Change): Figure {
  const sign = amount < 0 ? "-" : "+";
  const size = Math.abs(amount);
  if (share) {
    const unit = per === "PRICE" ? ["ON WHAT", "YOU BUY"] : ["ON WHAT YOU SELL", "FROM NOW ON"];
    return { figure: `${sign}${size}%`, unit };
  }
  const { figure, word } = split(size);
  return {
    figure: `${sign}${word === "" ? shortMoney(size) : figure}`,
    unit: [word.toUpperCase(), per === "ONCE" ? "" : `A ${per}`].filter((each) => each !== ""),
  };
}

/** One piece of what an answer would do: a picture and a figure. */
export interface Part {
  icon?: Icon;
  text: string;
  /** Null for what is neither good nor bad. */
  good: boolean | null;
  seconds?: number;
}

/** One line under an answer: what is certain, or one of the two things that may come of it. */
export interface Glance {
  mark: "sure" | "maybe" | "or" | null;
  parts: ReadonlyArray<Part>;
}

const SUFFIX = { ONCE: "", SECOND: "/SEC", CLICK: "/CLICK", PRICE: " PRICES", MERCHANDISE: "" };

const partOf = ({ icon, good, amount, percent: share, per, seconds, red }: Change): Part => {
  const size = Math.abs(amount);
  const figure = share ? `${size}%` : tightMoney(size);
  return {
    icon,
    good,
    text: `${amount < 0 ? "-" : "+"}${figure}${SUFFIX[per]}${red ? ", IN THE RED" : ""}`,
    ...(seconds !== undefined && { seconds: Math.ceil(seconds) }),
  };
};

const same = (a: Part, b: Part): boolean =>
  a.icon === b.icon && a.text === b.text && a.seconds === b.seconds;

/**
 * What an answer entails, in pictures and figures. What happens in any case is marked as certain, and the
 * rest as what may. The better of two comes first, whichever is likelier, so the order gives nothing away.
 */
export function entails(state: GameState, thing: string, which: number): ReadonlyArray<Glance> {
  const chosen = dilemmaOf(thing)!.answers[which]!;
  if (chosen.claims !== undefined) {
    return [{ mark: null, parts: [{ text: chosen.claims, good: null }] }];
  }
  const all = chosen.outcomes
    .map(({ good, effects }, outcome) => ({
      good,
      dollars: dollarsFor(state, effects),
      parts: [
        ...(effects.bankrupt ? [{ text: "BANKRUPT", good: false }] : []),
        ...(changes(comeOut(state, { thing, answer: which, outcome })) ?? []).map(partOf),
      ],
    }))
    .toSorted((a, b) => Number(b.good) - Number(a.good) || b.dollars - a.dollars);
  const sure = all[0]!.parts.filter((part) =>
    all.every(({ parts }) => parts.some((each) => same(each, part))),
  );
  const may = all
    .map(({ parts }) => parts.filter((part) => !sure.some((each) => same(each, part))))
    .filter((parts) => parts.length > 0);
  if (sure.length + may.length === 0) {
    return [{ mark: "sure", parts: [{ text: "NOTHING CHANGES", good: null }] }];
  }
  return [
    ...(sure.length > 0 ? [{ mark: "sure" as const, parts: sure }] : []),
    ...may.map((parts, i) => ({ mark: i === 0 ? ("maybe" as const) : ("or" as const), parts })),
  ];
}

/** What one that is running does to him now, how long it has left and which decision it came from. */
export function buffTip(state: GameState, { key, buff, thing, left }: Running): Tip {
  const impact = impactOf(buff, without(state, key), state);
  const sign = impact.amount < 0 ? "-" : "+";
  const next = forSale(state, "build")[0] ?? forSale(state, "once")[0];
  const post = key === POSTED ? lastPost(state) : undefined;
  const said = post
    ? undefined
    : works.of(state).answers.findLast((each) => thing === "" || each.thing === thing);
  const card = said && dilemmaOf(said.thing);
  const gift = isTribute(thing);
  const judge = buff.id === "judge" ? JUDGES.find((each) => each.thing === thing) : undefined;
  return {
    title: buff.name,
    body: judge
      ? `${judge.who} blocked ${judge.what}. It pays you nothing until the time is up.`
      : buff.does,
    running: {
      icon: frameOf(buff),
      good: isGood(buff),
      amount:
        impact.per === "PRICE"
          ? next
            ? `${next.name}: ${sign}${loud(impact.amount)}`.toUpperCase()
            : "NOTHING LEFT TO BUY"
          : `${sign}${loud(impact.amount)} A ${impact.per}`,
      left: `${Math.ceil(left)} SECONDS LEFT`,
      from: gift
        ? tributeOf(thing).name.toUpperCase()
        : judge
          ? `${judge.who}, ${judge.happened.slice(0, 4)}`.toUpperCase()
          : card
            ? `${aboutOf(subjectOf(said.thing))}\nYOU: ${withYears(card, card.answers[said.answer]!.says).toUpperCase()}`
            : post
              ? `${appOf(post)}, ${day(post)}\n${post.text.toUpperCase()}`
              : "",
    },
  };
}

const titleOf = ({ name, place, year }: Thing): string =>
  [name, place === name ? "" : place, year].filter((part) => part !== "").join(", ");

/** What a card is about, printed along the top. */
export const aboutOf = ({ name, year }: Pick<Thing, "name" | "year">): string =>
  (name.includes(year) ? name : `${name}, ${year}`).toUpperCase();

/** What the shop says about a thing, by what becomes of it. Its story is on its receipt. */
const TERMS: Readonly<Record<Kind, (state: GameState, thing: Thing) => string>> = {
  building: (state, thing) => `It pays you ${perSecond(wouldPay(state, thing))}.`,
  product: (state, thing) =>
    `It pays you ${perSecond(wouldPay(state, thing))} at first, and fades to nothing in ${thing.seconds} seconds. ${famously(thing)}`,
  stunt: (_, thing) =>
    `It pays you ${shortMoney(thing.lump)} when it is over, in ${thing.seconds} seconds. ${famously(thing)}`,
  moment: (_, thing) => famously(thing),
  finale: (_, { id }) =>
    dilemmaOf(id)
      ? "Then they count the votes."
      : id === finaleOf(LAST_ERA)?.id
        ? "Then you start thinking about the next one."
        : "Then you move up in life.",
};

const famously = ({ fame }: Thing): string =>
  `Your fame makes everything you own pay ${percent(fame)} more, for good.`;

export const shopTip = (state: GameState, thing: Thing, back: number): Tip => ({
  title: titleOf(thing),
  picture: upClose(thing.art),
  body: paragraphs(
    thing.what,
    `${TERMS[thing.kind](state, thing)}${thing.kind === "building" ? ` ${perDollar(back)}` : ""}`,
  ),
});

const things = (count: number): string => `${count} ${count === 1 ? "thing" : "things"}`;

/** What the shop says about what ends the era while it is hidden: what has to come first. */
export function mysteryTip(state: GameState): Tip {
  const { build, once, decide, states } = restOf(state);
  const groups = groupsOf(state.era);
  const left = thingsOf(state.era).filter(
    ({ id, kind }) => kind !== "finale" && !works.of(state).done.includes(id),
  );
  const rest = [
    ...groups.map((group) => {
      const count = left.filter((thing) => thing.group === group).length;
      const where = groups.length > 1 ? ` under ${group.toUpperCase()}` : "";
      return count > 0 && `${things(count)} to buy${where}`;
    }),
    decide && "something to decide",
    states > 0 && `${states} ${states === 1 ? "state" : "states"} to turn gold`,
  ].filter((part) => part !== false);
  const list = new Intl.ListFormat("en-US").format(rest);
  const all = build + once === 0;
  const how = all && !decide ? " Pick a fight with each one on the map." : "";
  return {
    title: "What is this?",
    body: all
      ? `You have bought everything else. You still have ${list}, and then you will see.${how}`
      : `Buy everything else first, and then you will see. You still have ${list}.`,
  };
}

const times = (count: number): string => (count === 1 ? "once more" : `${count} more times`);

/** What it has come to, now that he has put more into it. */
export function grewTo(state: GameState, thing: Thing): string {
  const stake = stakeIn(state, thing);
  return (thing.steps?.[stake - 1] ?? `${thing.name} X${stake}`).toUpperCase();
}

/** What the shop says about putting more into something of his, or about its upgrade. */
export function moreTip(state: GameState, { thing, how, gain, back }: Offer): Tip {
  const { name, needs = 0 } = upgradeFor(thing.id) ?? {};
  if (how === "upgrade") {
    return {
      title: `${name}, ${thing.name}`,
      body: `${thing.name} pays twice as much, for good. That is ${perSecond(gain)} more. ${perDollar(back)}`,
    };
  }
  const has = stakeIn(state, thing);
  const step = thing.steps?.[has];
  const real = step ? `Next is ${step}, as it really was.` : "";
  const next =
    has < needs
      ? `Put money in ${times(needs - has)}, and a golden upgrade comes up for sale.`
      : "";
  return {
    title: `More of ${thing.name}`,
    body: paragraphs(
      `You have put money in ${has === 1 ? "once" : `${has} times`}. Each time adds ${perSecond(gain)}, and the next costs more. ${perDollar(back)}`,
      [real, next].filter(Boolean).join(" "),
    ),
  };
}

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
            ? "It is not yours anymore."
            : "";
    case "product":
      return left > 0
        ? `It pays ${perSecond(pays)}, and less all the time. ${fame}`
        : `Nobody buys it anymore. ${fame}`;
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

/** What the map says about something of his. A press on it opens its story, so that is told here only if there is nothing else to say. */
export function mapTip(state: GameState, thing: Thing): Tip {
  const has = stakeIn(state, thing);
  const now = [doesNow(state, thing), has > 1 ? `You have put money in ${has} times.` : ""];
  return { title: titleOf(thing), body: now.filter(Boolean).join(" ") || thing.text };
}

export function signTip(state: GameState): Tip {
  const { done, of } = progress(state);
  return {
    title: PLAYED.find(({ id }) => id === state.era)?.map ?? "",
    body: paragraphs(
      `You have ${done} of ${of}. When you have the rest, the last one comes up for sale.`,
      state.era === COUNT.era
        ? "Gold only sticks to the 30 states that you won."
        : state.era === RETURN.era
          ? "Gold only sticks to the 25 states that you kept."
          : state.era === WON_2024.era
            ? "Every state that you lost turns gold when you pick a fight with it."
            : "",
    ),
  };
}

export function rateTip(state: GameState): Tip {
  const { perSecond: total, perClick, withdrawal, mechanics } = rates(state);
  const rent = mechanics[works.id] ?? 0;
  const title = "Income without clicking";
  if (isStill(state)) {
    const why = isAsleep(state) ? "You are asleep." : "Everything waits for your answer.";
    return { title, body: `None for now. ${why}` };
  }
  if (total === 0 && rent === 0) {
    return { title, body: "None yet. Buy something, and money comes in on its own." };
  }
  const parts = [
    rent > 0 && `${perSecond(rent)} from what you own`,
    withdrawal !== 0 && `the rest from Father`,
  ].filter((part) => part !== false);
  const click = `Each click on yourself pays ${shortMoney(perClick)}: a cent and ${Math.round(CLICK.share * 100)}% of a second's income.`;
  return { title, body: paragraphs(`${parts.join(", and ")}.`, click) };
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

/** The nameplate: what moves him on, and how long it has taken so far. */
export function eraTip(state: GameState): Tip {
  const { name, years } = era(state.era);
  const last = finaleOf(state.era);
  const next = last
    ? `Buy ${last.name} for ${shortMoney(priceOf(state, last))} to move on to the next part of your life.`
    : "";
  return {
    title: `${name}, ${years}`,
    body: paragraphs(next, `You are ${clock(state.seconds)} into the run.`),
  };
}
