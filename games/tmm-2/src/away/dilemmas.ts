import { array, boolean, number, object, optional, parse, picklist, record, string } from "valibot";
import type { EraId } from "../economy/eras.ts";
import { BUFFS } from "./buffs.ts";
import type { Given } from "./buffs.ts";
import caseList from "./cases.json";
import list from "./dilemmas.json";
import { thingOf } from "./facts.ts";
import type { Thing } from "./facts.ts";

/** What an outcome does to the game. Whatever is left out stays as it is. */
export interface Effects {
  /** Seconds of everything he was making when the card opened. Less than nothing is a cost. */
  money?: number | undefined;
  /** Exactly this many dollars. */
  dollars?: number | undefined;
  /** What the thing pays from now on, as a share of what it did. For a moment, which pays nothing, its fame. */
  pays?: number | undefined;
  /** Steps of infamy. More than none, and his merchandise sells all over again. */
  infamy?: number | undefined;
  /** What something else of his pays from now on, as a share of what it does. */
  also?: { thing: string; pays: number } | undefined;
  /** It went through bankruptcy court to get there. */
  bankrupt?: boolean | undefined;
  /** What it leaves behind for a while, from the moment he puts the card away. */
  buff?: Given | undefined;
}

export interface Outcome {
  /** Out of 100. The outcomes of an answer add up to it. */
  odds: number;
  /** What comes down on the card. */
  stamp: string;
  good: boolean;
  /** Said in our words. Only what really happened is ever told as fact. */
  result: string;
  effects: Effects;
  /** How it really went. */
  really: boolean;
}

export interface Answer {
  /** What he would say or do. */
  says: string;
  /** What the card says the odds are, when that is a lie. Only a card with `shows_odds` prints it. */
  claims?: string | undefined;
  outcomes: ReadonlyArray<Outcome>;
  /** What he really did. */
  really: boolean;
}

/** A card about one of his things that holds the game until it is answered. The word is never on the screen. */
export interface Dilemma {
  thing: string;
  /** Its own picture and year, where they are not those of its thing. */
  art?: string | undefined;
  year?: string | undefined;
  heading: string;
  text: string;
  /** Whichever crony loses his job over it, whatever the answer. */
  costs_job?: string | undefined;
  /** Prints the odds under every answer. No other card says anything about them. */
  shows_odds?: boolean | undefined;
  answers: ReadonlyArray<Answer>;
  /** Real sums on the card, and when each of them was real, where its sentence does not say. */
  years?: Readonly<Record<string, string>> | undefined;
  /** What really happened, and who says so. */
  after: string;
  byline: string;
  sources: ReadonlyArray<string>;
}

/** Something that is served on him. He never buys it, and nothing on the map stands for it. */
export interface Case extends Dilemma {
  era: EraId;
  name: string;
  year: string;
  /** Which picture hangs on the card. */
  art: string;
  /** It comes when he has this many of the things of its era. */
  served?: number | undefined;
  /** Or when this happens: "gift/jet", "hired/pete-hegseth", "gone/elon-musk", "fights/8". */
  when?: string | undefined;
}

const card = {
  thing: string(),
  art: optional(string()),
  year: optional(string()),
  heading: string(),
  text: string(),
  costs_job: optional(string()),
  shows_odds: optional(boolean()),
  answers: array(
    object({
      says: string(),
      claims: optional(string()),
      outcomes: array(
        object({
          odds: number(),
          stamp: string(),
          good: boolean(),
          result: string(),
          effects: object({
            money: optional(number()),
            dollars: optional(number()),
            pays: optional(number()),
            infamy: optional(number()),
            also: optional(object({ thing: string(), pays: number() })),
            bankrupt: optional(boolean()),
            buff: optional(object({ id: picklist(BUFFS.map(({ id }) => id)), seconds: number() })),
          }),
          really: optional(boolean(), false),
        }),
      ),
      really: optional(boolean(), false),
    }),
  ),
  years: optional(record(string(), string())),
  after: string(),
  byline: string(),
  sources: array(string()),
};

/** The cards that come with something he bought. */
export const DILEMMAS: ReadonlyArray<Dilemma> = parse(array(object(card)), list);
/** The cases, in the order in which they are served. */
export const CASES: ReadonlyArray<Case> = parse(
  array(
    object({
      ...card,
      era: picklist(["first-term", "exile", "second-term"]),
      name: string(),
      year: string(),
      art: string(),
      served: optional(number()),
      when: optional(string()),
    }),
  ),
  caseList,
);
const BY_THING = new Map([...DILEMMAS, ...CASES].map((each) => [each.thing, each]));
const CASE_BY_ID = new Map(CASES.map((each) => [each.thing, each]));

/** What happens to him after the votes are counted and before he has to go, in order. */
export const BEFORE_NOON: ReadonlyArray<Case> = CASES.filter(
  ({ served, when }) => served === undefined && when === undefined,
);

export const caseOf = (id: string): Case | undefined => CASE_BY_ID.get(id);
export const isCase = (id: string): boolean => CASE_BY_ID.has(id);

/** What a card is about: one of his things, or a case. */
export function subjectOf(id: string): Pick<Thing, "name" | "year" | "art"> {
  const { name, year, art } = CASE_BY_ID.get(id) ?? thingOf(id);
  const own = dilemmaOf(id);
  return { name, year: own?.year ?? year, art: own?.art ?? art };
}

/** What there is to decide about a thing or in a case. Most things have nothing. */
export const dilemmaOf = (thing: string): Dilemma | undefined => BY_THING.get(thing);

/** Which of an answer's outcomes a piece of luck from 0 to 1 picks. */
export function outcomeFor({ outcomes }: Answer, luck: number): number {
  let left = luck * 100;
  const found = outcomes.findIndex(({ odds }) => (left -= odds) < 0);
  return found < 0 ? outcomes.length - 1 : found;
}

/** Real money never stands on a card without its year, so that nobody takes it for his in the game. */
export const withYears = ({ years = {} }: Pick<Dilemma, "years">, words: string): string =>
  words.replaceAll(/\$[\d.,]*\d(?: [mb]illion)?/gi, (sum) => {
    const year = years[sum.toLowerCase()];
    return year === undefined ? sum : `${sum} (${year})`;
  });
