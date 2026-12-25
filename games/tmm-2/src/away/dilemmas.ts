import { array, boolean, number, object, optional, parse, string } from "valibot";
import list from "./dilemmas.json";

/** What an outcome does to the game. Whatever is left out stays as it is. */
export interface Effects {
  /** Seconds of everything he was making when the card opened. Less than nothing is a cost. */
  money?: number | undefined;
  /** Exactly this many dollars. */
  dollars?: number | undefined;
  /** Seconds that work stops in a row of the shop. */
  stops?: number | undefined;
  /** What the thing pays from now on, as a share of what it did. */
  pays?: number | undefined;
  /** It went through bankruptcy court to get there. */
  bankrupt?: boolean | undefined;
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
  heading: string;
  text: string;
  /** Prints the odds under every answer. No other card says anything about them. */
  shows_odds?: boolean | undefined;
  answers: ReadonlyArray<Answer>;
  /** What really happened, and who says so. */
  after: string;
  byline: string;
  sources: ReadonlyArray<string>;
}

const schema = object({
  thing: string(),
  heading: string(),
  text: string(),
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
            stops: optional(number()),
            pays: optional(number()),
            bankrupt: optional(boolean()),
          }),
          really: optional(boolean(), false),
        }),
      ),
      really: optional(boolean(), false),
    }),
  ),
  after: string(),
  byline: string(),
  sources: array(string()),
});

export const DILEMMAS: ReadonlyArray<Dilemma> = parse(array(schema), list);
const BY_THING = new Map(DILEMMAS.map((each) => [each.thing, each]));

/** What there is to decide about a thing. Most have nothing. */
export const dilemmaOf = (thing: string): Dilemma | undefined => BY_THING.get(thing);

/** Which of an answer's outcomes a piece of luck from 0 to 1 picks. */
export function outcomeFor({ outcomes }: Answer, luck: number): number {
  let left = luck * 100;
  const found = outcomes.findIndex(({ odds }) => (left -= odds) < 0);
  return found < 0 ? outcomes.length - 1 : found;
}
