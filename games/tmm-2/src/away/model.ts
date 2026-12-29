import {
  array,
  boolean,
  finite,
  integer,
  minValue,
  nullable,
  number,
  object,
  optional,
  pipe,
  record,
  string,
  transform,
} from "valibot";
import {
  addEffect,
  canAfford,
  discount,
  dismiss,
  earn,
  has,
  moveOn,
  rates,
  spend,
  thankCutters,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { defineMechanic, defineSlot } from "../economy/mechanic.ts";
import { emit } from "../economy/mechanics.ts";
import { isPlaytest } from "../playtest.ts";
import { chance, UNDRAWN, visitors } from "../mechanics/visitors/slot.ts";
import {
  ADMIRED,
  AFTER_VISITOR,
  CLICKS,
  COUNT,
  FADES,
  GARNISH,
  INFAMY,
  LAST_ERA,
  OPENS_AFTER,
  PLAYED,
  QUIET,
  RETURN,
  MORE,
  SLIP_COST,
  WON_2024,
  UPGRADE,
} from "./balance.ts";
import { cards, factor, give, MOST, SHORT, without } from "./buffs.ts";
import type { Given } from "./buffs.ts";
import { BEFORE_NOON, CASES, dilemmaOf, isCase, outcomeFor } from "./dilemmas.ts";
import type { Answer, Dilemma, Effects, Outcome } from "./dilemmas.ts";
import { finaleOf, isThing, thingOf, thingsOf } from "./facts.ts";
import usMap from "../content/us-map.json";
import { FIGHTS } from "./second-term/facts.ts";
import { fameBeside, isOffered, secondTerm } from "./second-term/slot.ts";
import type { Thing } from "./facts.ts";
import { upgradeFor } from "./upgrades.ts";

/** What he said to a dilemma, and which of its outcomes came of it. */
export type Said = { thing: string; answer: number; outcome: number };

/** The dilemma on the table. Everything it may cost is settled when it opens, so waiting changes nothing. */
type Open = {
  thing: string;
  /** What he was making in a second. */
  rate: number;
  said: Came | null;
};

/**
 * What he answered and what it did to him, as it happened, so that a card never has to work it out again.
 * A save from before version 0.9.0 has no `gain`, and one from before 0.9.1 no `cash`.
 */
export type Came = {
  answer: number;
  outcome: number;
  /** What it put in his pocket at once, or took out of it. */
  cash?: number | undefined;
  /** What it changed for good, in dollars a second. */
  gain?: number | undefined;
  /** What he had not got: for how many seconds more it comes out of what he makes, and how much a second. */
  owes?: { seconds: number; amount: number } | undefined;
};

/** The count, from the moment he has said what he had to say about it. */
type Count = {
  /** What he was making in a second. Holding on is paid for by it. */
  rate: number;
  seconds: number;
  /** By state, how many seconds of it have come off, and for how many he has held it down. */
  peeled: Record<string, number>;
  held: Record<string, number>;
  /** Which one he is holding down now. */
  holding: string | null;
  /** Seconds since the last one went. */
  after: number;
};

/** He has bought something or put more into it, or a stunt is over and has paid. */
export type News = { n: number; thing: string; what: "bought" | "more" | "upgraded" | "over" };

type Works = {
  /** Decides how every dilemma comes out. Drawn once for each new game. */
  seed: number;
  done: ReadonlyArray<string>;
  /** By thing, how many seconds a stunt still lasts, or a product still sells. */
  runs: Record<string, number>;
  /** By thing, how often he has put more into it since he bought it. */
  more: Record<string, number>;
  /** The things that he has the upgrade for. */
  upgraded: ReadonlyArray<string>;
  /** What a thing pays, as a share of what it used to, where that has changed. */
  shares: Record<string, number>;
  /** Things of his with something to decide, in the order in which he bought them. */
  waiting: ReadonlyArray<string>;
  open: Open | null;
  /** Seconds before another dilemma may open. */
  quiet: number;
  answers: ReadonlyArray<Said>;
  bankruptcies: number;
  /** Seconds until the era ends, once he has bought what ends it. */
  ending: number | null;
  count: Count | null;
  /** Seconds since he won the last election, once he has. */
  returned: number | null;
  /** It is past noon on January 20. */
  left: boolean;
  /** What has just happened, for the screen. */
  news: ReadonlyArray<News>;
  told: number;
  /** How long it took, once it is over. */
  won: number | null;
  /** The best time so far, in seconds, for as many eras as there were then. */
  best: { seconds: number; eras: number } | null;
};

const START: Works = {
  seed: UNDRAWN,
  done: [],
  runs: {},
  more: {},
  upgraded: [],
  shares: {},
  waiting: [],
  open: null,
  quiet: 0,
  answers: [],
  bankruptcies: 0,
  ending: null,
  count: null,
  returned: null,
  left: false,
  news: [],
  told: 0,
  won: null,
  best: null,
};

const amount = pipe(number(), finite(), minValue(0));
const whole = pipe(number(), integer(), minValue(0));
const amounts = optional(record(string(), amount), {});

const isSaid = ({ thing, answer, outcome }: Said): boolean =>
  dilemmaOf(thing)?.answers[answer]?.outcomes[outcome] !== undefined;

const known = array(string());
const said = object({ thing: string(), answer: whole, outcome: whole });
const open = object({
  thing: string(),
  rate: amount,
  said: nullable(
    object({
      answer: whole,
      outcome: whole,
      cash: optional(pipe(number(), finite())),
      gain: optional(pipe(number(), finite())),
      owes: optional(object({ seconds: amount, amount })),
    }),
  ),
});

const count = object({
  rate: amount,
  seconds: amount,
  peeled: amounts,
  held: amounts,
  /** Nobody is holding anything when a game is opened. */
  holding: optional(
    pipe(
      nullable(string()),
      transform(() => null),
    ),
    null,
  ),
  after: amount,
});

/** Until version 0.5.0 it took time to build something. Whatever was being built then is his now. */
function finishJobs({
  jobs,
  ...slice
}: Works & { jobs: Record<string, { thing: string }> }): Works {
  const known = new Set([...slice.done, ...slice.waiting, slice.open?.thing]);
  return Object.values(jobs)
    .filter(({ thing }) => !known.has(thing))
    .reduce((now, { thing }) => own(now, thingOf(thing)), slice);
}

/** What changes when something becomes his. */
function own(slice: Works, { id, era, kind, seconds }: Thing): Works {
  const { done, runs, waiting, ending } = slice;
  const decide = dilemmaOf(id) !== undefined;
  const his = [...done, id];
  const had = his.filter((each) => isThing(each) && thingOf(each).era === era).length;
  const served = CASES.filter((each) => each.era === era && each.served === had);
  return {
    ...slice,
    done: his,
    runs: seconds > 0 ? { ...runs, [id]: seconds } : runs,
    waiting: [...waiting, ...(decide ? [id] : []), ...served.map(({ thing }) => thing)],
    ending: kind === "finale" && !decide ? ADMIRED : ending,
  };
}

export const works = defineSlot<Works>(
  "works",
  START,
  pipe(
    object({
      seed: optional(whole, UNDRAWN),
      done: optional(
        pipe(
          known,
          transform((ids) => ids.filter(isThing)),
        ),
        [],
      ),
      jobs: optional(
        pipe(
          record(string(), object({ thing: string() })),
          transform((jobs) =>
            Object.fromEntries(Object.entries(jobs).filter(([, { thing }]) => isThing(thing))),
          ),
        ),
        {},
      ),
      runs: optional(
        pipe(
          record(string(), amount),
          transform((runs) =>
            Object.fromEntries(Object.entries(runs).filter(([id]) => isThing(id))),
          ),
        ),
        {},
      ),
      more: optional(
        pipe(
          record(string(), whole),
          transform((more) =>
            Object.fromEntries(Object.entries(more).filter(([id]) => isThing(id))),
          ),
        ),
        {},
      ),
      upgraded: optional(
        pipe(
          known,
          transform((ids) => ids.filter((id) => upgradeFor(id) !== undefined)),
        ),
        [],
      ),
      shares: amounts,
      waiting: optional(
        pipe(
          known,
          transform((ids) => ids.filter((id) => dilemmaOf(id) !== undefined)),
        ),
        [],
      ),
      open: optional(
        pipe(
          nullable(open),
          transform((each) =>
            each &&
            dilemmaOf(each.thing) &&
            (!each.said || isSaid({ ...each.said, thing: each.thing }))
              ? each
              : null,
          ),
        ),
        null,
      ),
      quiet: optional(amount, 0),
      answers: optional(
        pipe(
          array(said),
          transform((all) => all.filter(isSaid)),
        ),
        [],
      ),
      bankruptcies: optional(whole, 0),
      ending: optional(nullable(amount), null),
      count: optional(nullable(count), null),
      returned: optional(nullable(amount), null),
      left: optional(boolean(), false),
      /** Whatever was on its way to the screen when the game closed is old news. */
      news: optional(
        pipe(
          array(object({})),
          transform((): ReadonlyArray<News> => []),
        ),
        [],
      ),
      told: optional(whole, 0),
      won: optional(nullable(amount), null),
      /** A time for fewer eras than there are now is not one to beat. */
      best: optional(
        pipe(
          nullable(object({ seconds: amount, eras: optional(whole, 2) })),
          transform((best) => (best?.eras === PLAYED.length ? best : null)),
        ),
        null,
      ),
    }),
    transform((slice): Works => finishJobs(slice)),
  ),
);

const STATE_NAMES = new Set(usMap.states);
const isState = (name: string): boolean => STATE_NAMES.has(name);

/** Absorbs the float drift of adding up frames. */
const DRIFT = 1e-6;
const REMEMBERED = 24;
export const isDone = (state: GameState, id: string): boolean => works.of(state).done.includes(id);

interface Progress {
  done: number;
  of: number;
}

/** How many of an era's things are his, out of how many. */
export function progress(state: GameState, era: EraId = state.era): Progress {
  const all = thingsOf(era);
  return { done: all.filter(({ id }) => isDone(state, id)).length, of: all.length };
}

/** What is for sale is in two lists: what he can build, and what happens only once. */
export type ListId = "build" | "once";

/** What still stands between him and the purchase that ends the era. */
export interface Rest {
  /** How many things are left to buy in each list. */
  build: number;
  once: number;
  decide: boolean;
  /** In the last era the map has to be gold from coast to coast: how many states are not. */
  states: number;
}

export function restOf(state: GameState): Rest {
  const { waiting, open: card } = works.of(state);
  const left = thingsOf(state.era).filter(
    ({ id, kind }) => kind !== "finale" && !isDone(state, id),
  );
  const build = left.filter(({ kind }) => kind === "building").length;
  return {
    build,
    once: left.length - build,
    decide: waiting.length > 0 || card !== null,
    states: state.era === WON_2024.era ? FIGHTS.length - secondTerm.of(state).fights.length : 0,
  };
}

/** What ends the era, for as long as something else has to come first. */
export function hiddenOf(state: GameState): Thing | null {
  const last = finaleOf(state.era);
  const { build, once, decide, states } = restOf(state);
  const early = build + once + states > 0 || decide;
  return last && early && works.of(state).won === null && !isDone(state, last.id) ? last : null;
}

/** What he can buy now, cheapest first. What ends the era comes last of all. */
export function forSale(state: GameState, list: ListId): ReadonlyArray<Thing> {
  if (works.of(state).won !== null) {
    return [];
  }
  const hidden = hiddenOf(state);
  const left = thingsOf(state.era).filter(({ id }) => !isDone(state, id));
  return left.filter(({ kind }) =>
    kind === "finale"
      ? list === "build" && hidden === null
      : (kind === "building" ? "build" : "once") === list,
  );
}

/** What ends the era, while he stands and looks at it. */
export const admired = (state: GameState): Thing | null =>
  works.of(state).ending === null ? null : (finaleOf(state.era) ?? null);

/** What a price is now, with whoever gets him a discount. */
const now = (state: GameState, price: number): number =>
  (price / discount(state, "property")) * factor(state, "prices");

export const priceOf = (state: GameState, { price }: Thing): number => now(state, price);

/** How often he has put money into a thing, the first time included. */
export const stakeIn = (state: GameState, { id }: Thing): number =>
  isDone(state, id) ? 1 + (works.of(state).more[id] ?? 0) : 0;

/** What it costs to put more into something he has. */
export const moreOf = (state: GameState, thing: Thing): number =>
  now(state, round(thing.price * MORE.first * MORE.grows ** (stakeIn(state, thing) - 1)));

export const upgradePrice = (state: GameState, { price }: Thing): number =>
  now(state, round(price * UPGRADE.price));

/** While there is something to decide, or the outcome is still on the table, nothing is for sale. */
export const isHeld = (state: GameState): boolean => works.of(state).open !== null;

const isForSale = (state: GameState, thing: Thing): boolean =>
  forSale(state, "build").includes(thing) || forSale(state, "once").includes(thing);

export const canBuy = (state: GameState, thing: Thing): boolean =>
  isForSale(state, thing) && canAfford(state, priceOf(state, thing));

/** Whether he can put more into a thing: one that stands, in this era, and is still his. */
export const takesMore = (state: GameState, thing: Thing): boolean =>
  thing.kind === "building" &&
  thing.era === state.era &&
  works.of(state).won === null &&
  isDone(state, thing.id) &&
  shareOf(state, thing.id) > 0;

/** Whether the upgrade for a thing is for sale, because he has put enough into it. */
export function takesUpgrade(state: GameState, thing: Thing): boolean {
  const { needs = Infinity } = upgradeFor(thing.id) ?? {};
  return (
    takesMore(state, thing) &&
    !works.of(state).upgraded.includes(thing.id) &&
    stakeIn(state, thing) >= needs
  );
}

const tell = (state: GameState, thing: string, what: News["what"]): GameState => {
  const { news, told } = works.of(state);
  return works.put(state, {
    news: [...news, { n: told + 1, thing, what }].slice(-REMEMBERED),
    told: told + 1,
  });
};

/** Pays for something, and it is his. */
export function buy(state: GameState, thing: Thing): GameState | null {
  const paid = canBuy(state, thing) ? spend(state, priceOf(state, thing)) : null;
  if (!paid) {
    return null;
  }
  const slice = works.of(paid);
  const his = works.put(paid, {
    ...own(slice, thing),
    quiet: dilemmaOf(thing.id) ? Math.max(slice.quiet, OPENS_AFTER) : slice.quiet,
  });
  return emit(tell(thankCutters(his, "property", priceOf(state, thing)), thing.id, "bought"), {
    type: "buy",
    property: thing.id,
  });
}

/** Puts more into something he has. It pays as much again as it did at first. */
export function putIn(state: GameState, thing: Thing): GameState | null {
  const paid = takesMore(state, thing) ? spend(state, moreOf(state, thing)) : null;
  if (!paid) {
    return null;
  }
  const { more } = works.of(paid);
  return tell(
    thankCutters(
      works.put(paid, { more: { ...more, [thing.id]: (more[thing.id] ?? 0) + 1 } }),
      "property",
      moreOf(state, thing),
    ),
    thing.id,
    "more",
  );
}

/** Buys what makes one thing of his pay more, for good. */
export function upgrade(state: GameState, thing: Thing): GameState | null {
  const paid = takesUpgrade(state, thing) ? spend(state, upgradePrice(state, thing)) : null;
  return (
    paid &&
    tell(
      thankCutters(
        works.put(paid, { upgraded: [...works.of(paid).upgraded, thing.id] }),
        "property",
        upgradePrice(state, thing),
      ),
      thing.id,
      "upgraded",
    )
  );
}

/** How long a stunt still lasts or a product still sells, from 1 to 0. */
export const runOf = (state: GameState, { id, seconds }: Thing): number =>
  seconds === 0 ? 0 : (works.of(state).runs[id] ?? 0) / seconds;

const shareOf = (state: GameState, id: string): number => works.of(state).shares[id] ?? 1;

/** What its upgrade multiplies what a thing pays by. */
const timesOf = (state: GameState, id: string): number =>
  works.of(state).upgraded.includes(id) ? UPGRADE.times : 1;

/** What one thing brings in a second, before the multipliers that all of them share. */
export function yieldOf(state: GameState, thing: Thing): number {
  const { id, era, kind, income, office } = thing;
  if (office && works.of(state).left) {
    return 0;
  }
  const sells = kind === "product" ? Math.ceil(runOf(state, thing) * FADES - DRIFT) / FADES : 1;
  const infamous = kind === "product" && era === RETURN.era ? 1 + infamyOf(state) / 100 : 1;
  const sold = kind === "product" ? factor(state, "merchandise") : 1;
  const each = income * sells * shareOf(state, id) * infamous * sold * factor(state, "one", id);
  return each * Math.max(1, stakeIn(state, thing)) * timesOf(state, id);
}

/** How many percent of fame a thing gives him, once it is his. */
export const fameFrom = (state: GameState, { id, kind, fame }: Thing): number =>
  fame * (kind === "moment" ? shareOf(state, id) : 1);

/** How many percent more everything he owns pays, all told. */
export const fameOf = (state: GameState): number =>
  works.of(state).done.reduce((sum, id) => sum + fameFrom(state, thingOf(id)), fameBeside(state));

/** How many percent more his merchandise pays for all the cases he has lost. */
export const infamyOf = (state: GameState): number =>
  INFAMY *
  works
    .of(state)
    .answers.reduce(
      (sum, { thing, answer: which, outcome }) =>
        sum + (dilemmaOf(thing)?.answers[which]?.outcomes[outcome]?.effects.infamy ?? 0),
      0,
    );

/** The dilemma on the table, with what came of it once he has answered. */
export function onTheTable(
  state: GameState,
): (Open & { dilemma: Dilemma; outcome: Outcome | null }) | null {
  const { open: card } = works.of(state);
  const dilemma = card ? dilemmaOf(card.thing) : undefined;
  if (!card || !dilemma) {
    return null;
  }
  const outcome = card.said
    ? (dilemma.answers[card.said.answer]?.outcomes[card.said.outcome] ?? null)
    : null;
  return { ...card, dilemma, outcome };
}

/** Two figures that matter, as on any bill. */
function round(sum: number): number {
  const step = 10 ** (Math.floor(Math.log10(Math.max(0.01, Math.abs(sum)))) - 1);
  return Math.round(sum / step) * step;
}

/** What an outcome is worth in dollars, on the card that is open. Less than nothing is a cost. */
export function dollarsFor(state: GameState, { money = 0, dollars = 0 }: Effects): number {
  const rate = works.of(state).open?.rate ?? 0;
  return (money === 0 ? 0 : round(money * rate)) + dollars;
}

/**
 * What an answer costs whatever happens. It has to be there first, like the price of anything else, except
 * in a case: a court always lets him pay later, so the sensible answer is never out of reach.
 */
export function costOf(state: GameState, { outcomes }: Answer): number {
  const { open } = works.of(state);
  if (open && isCase(open.thing)) {
    return 0;
  }
  const [only] = outcomes;
  return outcomes.length === 1 && only ? Math.max(0, -dollarsFor(state, only.effects)) : 0;
}

/** The same every time for one thing in one game, so going back to a save changes nothing. */
export function luckOf(state: GameState, thing: string): number {
  let name = 7;
  for (let i = 0; i < thing.length; i++) {
    name = (Math.imul(name, 31) + thing.charCodeAt(i)) >>> 0;
  }
  return chance((works.of(state).seed ^ name) >>> 0);
}

/** Seconds for which half of what he makes goes on what he could not pay at once. */
export const payingOff = (state: GameState): number =>
  state.effects.find(({ id }) => id === SHORT)?.secondsLeft ?? 0;

/** Takes what he has got. Whatever is missing comes out of what he makes. */
function charge(state: GameState, sum: number, rate: number): GameState {
  const missing = Math.max(0, sum - state.cash);
  const paid = { ...state, cash: Math.max(0, state.cash - sum) };
  return missing === 0 || rate === 0
    ? paid
    : addEffect(paid, {
        id: SHORT,
        target: "all",
        multiplier: 1 - GARNISH.share,
        secondsLeft: Math.min(GARNISH.longest, payingOff(state) + missing / (rate * GARNISH.share)),
      });
}

/** Whatever has his face on it sells again when he loses a case. */
export const sellsAgain = ({ kind, era }: Thing): boolean =>
  kind === "product" && era === RETURN.era;

/** What an outcome changes for good: what the thing pays, how often he was bankrupt, and his infamy. */
export function settle(state: GameState, { thing, answer: which, outcome }: Said): GameState {
  const slice = works.of(state);
  const {
    pays = 1,
    infamy = 0,
    bankrupt = false,
    also,
  } = dilemmaOf(thing)!.answers[which]!.outcomes[outcome]!.effects;
  const again = slice.done.map(thingOf).filter((each) => sellsAgain(each) && infamy > 0);
  return works.put(state, {
    runs: { ...slice.runs, ...Object.fromEntries(again.map(({ id, seconds }) => [id, seconds])) },
    answers: [...slice.answers, { thing, answer: which, outcome }],
    shares: {
      ...slice.shares,
      ...(pays !== 1 && { [thing]: pays }),
      ...(also && { [also.thing]: shareOf(state, also.thing) * also.pays }),
    },
    bankruptcies: slice.bankruptcies + (bankrupt ? 1 : 0),
  });
}

/** What an outcome would add for good to what he makes in a second. Less than nothing is a loss. */
export const gainFrom = (state: GameState, said: Said): number =>
  rates(settle(state, said)).perSecond - rates(state).perSecond;

/** The card on the table with one of its outcomes on it, and everything that comes with it but the buff. */
export function comeOut(state: GameState, said: Said): GameState {
  const { thing, answer: which, outcome } = said;
  const rate = works.of(state).open?.rate ?? 0;
  const money = dollarsFor(state, dilemmaOf(thing)!.answers[which]!.outcomes[outcome]!.effects);
  const settled = settle(money >= 0 ? earn(state, money) : charge(state, -money, rate), said);
  const seconds = payingOff(settled) - payingOff(state);
  const amount = rates(without(settled, SHORT)).perSecond - rates(settled).perSecond;
  const job = dilemmaOf(thing)!.costs_job;
  return works.put(job ? dismiss(settled, job) : settled, {
    open: {
      thing,
      rate,
      said: {
        answer: which,
        outcome,
        cash: settled.cash - state.cash,
        gain: gainFrom(state, said),
        owes: seconds > 0 ? { seconds, amount } : undefined,
      },
    },
  });
}

/** Answers the dilemma on the table. Null when it is answered already, or he has not got what it costs. */
export function answer(state: GameState, which: number): GameState | null {
  const card = onTheTable(state);
  const chosen = card?.dilemma.answers[which];
  if (!card || !chosen || card.said || !has(state, costOf(state, chosen))) {
    return null;
  }
  const { thing } = card;
  const outcome = outcomeFor(chosen, luckOf(state, thing));
  return comeOut(state, { thing, answer: which, outcome });
}

/** What the outcome on the table leaves behind. Nothing did before version 0.9.0, and it cost more instead. */
export function leaves(state: GameState): Given | null {
  const table = onTheTable(state);
  return table?.said?.gain === undefined ? null : (table.outcome?.effects.buff ?? null);
}

/** He has seen what came of it, and the game goes on. Whatever it leaves behind begins now. */
export function putAway(state: GameState): GameState | null {
  const { done, of } = progress(state);
  const { open: card } = works.of(state);
  if (!card?.said) {
    return null;
  }
  const buff = leaves(state);
  const given = buff ? give(state, card.thing, buff) : state;
  const away = works.put(given, { open: null, quiet: done < of - 1 ? QUIET : OPENS_AFTER });
  if (card.thing !== finaleOf(state.era)?.id) {
    return away;
  }
  return state.era === RETURN.era
    ? works.put(away, { returned: 0 })
    : works.put(away, {
        count: { rate: card.rate, seconds: 0, peeled: {}, held: {}, holding: null, after: 0 },
      });
}

/** The states in which he has something, less the ones that have come off since. */
export function gilded(state: GameState, era: EraId = state.era): ReadonlyArray<string> {
  if (era === WON_2024.era) {
    return [...WON_2024.states, ...secondTerm.of(state).fights];
  }
  if (era !== COUNT.era) {
    return [...lit(state, era), ...RETURN.states.filter((name) => turnedGold(state, name) >= 1)];
  }
  const { left } = works.of(state);
  return left ? [] : lit(state, era).filter((name) => peeledOff(state, name) < 1);
}

/** The states in which he has something. */
const lit = (state: GameState, era: EraId): ReadonlyArray<string> => [
  ...new Set(
    thingsOf(era)
      .filter(({ id }) => isDone(state, id))
      .flatMap(({ lights }) => lights)
      .filter((name) => isState(name)),
  ),
];

/** How much of a state has turned gold by itself since he won, from 0 to 1. */
export function turnedGold(state: GameState, name: string): number {
  const { returned } = works.of(state);
  const { first, every, turns, states } = RETURN;
  return returned === null
    ? 0
    : Math.min(1, Math.max(0, (returned - first - states.indexOf(name) * every) / turns));
}

/** Whether there are votes to look at, so that everything else on the map makes way. */
export const isCounting = (state: GameState): boolean =>
  works.of(state).count !== null || works.of(state).returned !== null;

/** How much of a state's gold has come off in the count, from 0 to 1. */
export const peeledOff = (state: GameState, name: string): number =>
  Math.min(1, (works.of(state).count?.peeled[name] ?? 0) / COUNT.peels);

/** The states that are peeling now, and have not come off yet. */
export function peeling(state: GameState): ReadonlyArray<string> {
  const { count: now } = works.of(state);
  return now
    ? COUNT.states.filter(
        (name, i) => now.seconds >= COUNT.first + i * COUNT.every && peeledOff(state, name) < 1,
      )
    : [];
}

/** How much longer he can hold a state down, from 1 to 0. */
export const gripOn = (state: GameState, name: string): number =>
  1 - Math.min(1, (works.of(state).count?.held[name] ?? 0) / COUNT.holds);

/** Puts his hand on a state that is peeling. Null if there is nothing to hold, or nothing to pay for it with. */
export function holdDown(state: GameState, name: string): GameState | null {
  const { count: now } = works.of(state);
  return now && peeling(state).includes(name) && gripOn(state, name) > 0 && state.cash > 0
    ? works.put(state, { count: { ...now, holding: name } })
    : null;
}

export function letGo(state: GameState): GameState | null {
  const { count: now } = works.of(state);
  return now?.holding ? works.put(state, { count: { ...now, holding: null } }) : null;
}

/** What it costs to press gold on a state that he lost. */
export const slipCost = (state: GameState): number =>
  round(Math.max(0, rates(state).perSecond) * SLIP_COST);

/** The eras with a map of an election, on which gold sticks only to the states that he won. */
export const GOLDEN: ReadonlySet<EraId> = new Set([COUNT.era, RETURN.era]);

/** Pays for a sheet of gold for a state that he lost. That is all it does. */
export const tryState = (state: GameState): GameState | null =>
  GOLDEN.has(state.era) && !isCounting(state) ? spend(state, slipCost(state)) : null;

/** The gold comes off, whatever he does. At noon the rest of it goes, and so does whatever the office paid him. */
function peelAway(state: GameState, seconds: number): GameState {
  const { count: now, open: card, answers, left } = works.of(state);
  if (!now || card) {
    return state;
  }
  const cost = now.rate * COUNT.costs * seconds;
  const holding =
    now.holding !== null && state.cash >= cost && gripOn(state, now.holding) > 0
      ? now.holding
      : null;
  const loose = peeling(state).filter((name) => name !== holding);
  const peeled = {
    ...now.peeled,
    ...Object.fromEntries(loose.map((name) => [name, (now.peeled[name] ?? 0) + seconds])),
  };
  const held = holding ? { ...now.held, [holding]: (now.held[holding] ?? 0) + seconds } : now.held;
  const over = COUNT.states.every((name) => peeledOff(state, name) >= 1);
  const after = over ? now.after + seconds : 0;
  const paid = holding ? { ...state, cash: state.cash - cost } : state;
  const going = { ...now, seconds: now.seconds + seconds, peeled, held, holding, after };
  const asks = left
    ? undefined
    : BEFORE_NOON.find(({ thing }) => !answers.some((each) => each.thing === thing));
  if (asks) {
    return after < COUNT.asks
      ? works.put(paid, { count: going })
      : works.put(paid, {
          count: { ...going, after: 0 },
          open: { thing: asks.thing, rate: now.rate, said: null },
        });
  }
  const next = works.put(paid, { count: going, left: after >= COUNT.waits });
  return after >= COUNT.waits + COUNT.falls ? finish(next) : next;
}

/** The states that he lost come back, one after another, and that is the end of it. */
function comeBack(state: GameState, seconds: number): GameState {
  const returned = (works.of(state).returned ?? 0) + seconds;
  const next = works.put(state, { returned });
  return returned >= COMES_BACK - DRIFT ? finish(next) : next;
}

/** An answer may put him in the red, and leave a buff behind. */
const ANSWER_LEAVES = 2;

/**
 * Puts whatever has waited longest on the table, once whoever is crossing the screen has gone and there is
 * room beside him for whatever it may leave behind.
 */
function deal(state: GameState, seconds: number): GameState {
  const { waiting, open: card, quiet } = works.of(state);
  if (card) {
    return state;
  }
  const busy = visitors.of(state).now !== null || isOffered(state);
  const left = Math.max(busy ? AFTER_VISITOR : 0, quiet - seconds);
  const [next, ...others] = waiting;
  const full = cards(state).length > MOST - ANSWER_LEAVES;
  if (left > DRIFT || next === undefined || full) {
    return works.put(state, { quiet: left > DRIFT ? left : 0 });
  }
  const { perSecond, perClick } = rates(state);
  return works.put(state, {
    waiting: others,
    quiet: 0,
    open: {
      thing: next,
      rate: Math.max(0, perSecond) + perClick * CLICKS,
      said: null,
    },
  });
}

/** The last thing on the map. The era ends, or the game does. */
function finish(state: GameState): GameState {
  const fresh = works.put(state, { quiet: 0, ending: null, count: null, returned: null });
  if (state.era !== LAST_ERA) {
    return moveOn(fresh) ?? fresh;
  }
  const { best } = works.of(fresh);
  const { seconds } = state;
  return works.put(fresh, {
    won: seconds,
    best:
      isPlaytest(state) || (best && best.seconds <= seconds)
        ? best
        : { seconds, eras: PLAYED.length },
  });
}

/** Stunts come to an end and pay, and products are forgotten. */
function run(state: GameState, seconds: number): GameState {
  return Object.entries(works.of(state).runs).reduce((current, [id, was]) => {
    const { [id]: _, ...others } = works.of(current).runs;
    const left = was - seconds;
    if (left > DRIFT) {
      return works.put(current, { runs: { ...others, [id]: left } });
    }
    const over = works.put(current, { runs: others });
    const { lump } = thingOf(id);
    return lump > 0 ? tell(earn(over, lump), id, "over") : over;
  }, state);
}

/** The era ends once somebody has seen what ends it. */
function end(state: GameState, seconds: number): GameState {
  const left = (works.of(state).ending ?? 0) - seconds;
  return left > DRIFT ? works.put(state, { ending: left }) : finish(state);
}

/** Seconds until a stunt is over, or a product pays less than it does now. */
function nextStep([id, left]: [string, number]): number {
  const { kind, seconds } = thingOf(id);
  const step = seconds / FADES;
  return kind === "product" ? left - (Math.ceil(left / step - DRIFT) - 1) * step : left;
}

/** How long it takes until all of them are back and have been looked at. */
const COMES_BACK =
  RETURN.first + (RETURN.states.length - 1) * RETURN.every + RETURN.turns + RETURN.waits;

/** The count goes on in steps no longer than this. */
const COUNT_STEP = 0.25;

const later = (seconds: number): number => (seconds > 0 ? seconds : Infinity);

export default defineMechanic(works, {
  owns: isDone,
  unlock: "trust-fund-kid",
  rent: true,
  income: (state) => works.of(state).done.reduce((sum, id) => sum + yieldOf(state, thingOf(id)), 0),
  modifiers: (state) => [
    { target: works.id, multiplier: 1 + (fameOf(state) * factor(state, "fame")) / 100 },
  ],
  holds: isHeld,
  shows: (state) => isCounting(state) || works.of(state).ending !== null,
  nextChange(state, watching) {
    const { runs, quiet, ending, returned, count: counting } = works.of(state);
    return Math.min(
      Infinity,
      ...Object.entries(runs).map(nextStep),
      watching && !isHeld(state) ? later(quiet) : Infinity,
      watching ? (ending ?? Infinity) : Infinity,
      watching && returned !== null ? COMES_BACK - returned : Infinity,
      watching && counting ? COUNT_STEP : Infinity,
    );
  },
  advance(state, seconds, watching) {
    if (works.of(state).won !== null) {
      return state.era === LAST_ERA ? state : finish(works.put(state, { won: null }));
    }
    const now = run(state, seconds);
    if (!watching) {
      return now;
    }
    const { ending, returned, count: counting } = works.of(now);
    if (returned !== null) {
      return comeBack(now, seconds);
    }
    return ending !== null
      ? end(now, seconds)
      : counting
        ? peelAway(now, seconds)
        : deal(now, seconds);
  },
  keep: ({ best }) => ({ ...START, best }),
});
