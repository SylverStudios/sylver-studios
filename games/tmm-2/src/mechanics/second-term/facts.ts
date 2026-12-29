import { array, number, object, optional, parse, string } from "valibot";
import fights from "./fights.json";
import judges from "./judges.json";
import tributes from "./tributes.json";

const REAL = {
  /** The day, or as much of it as is known. */
  happened: string(),
  sources: array(string()),
};

/** Something that somebody really gave him. */
const tribute = object({
  ...REAL,
  id: string(),
  name: string(),
  line: string(),
  /** How long it takes to cross the room. */
  seconds: number(),
  /** The thing of his that it is about. Nobody brings it before he has that. */
  needs: optional(string()),
  /** Seconds of what he makes, at once. */
  money: optional(number()),
  /** Several come at once, each with a check to be taken. Each brings the money, and the last one twice that. */
  checks: optional(array(object({ who: string(), sum: string() }))),
  /** What it leaves behind for a while. */
  buff: optional(object({ id: string(), seconds: number() })),
  /** How many percent more everything he owns pays for good, and how much fame it brings. */
  works: optional(number()),
  fame: optional(number()),
});
export const TRIBUTES_GIVEN = parse(array(tribute), tributes);
export type Tribute = (typeof TRIBUTES_GIVEN)[number];

/** A fight he really picked with a state that he lost. */
const fight = object({
  ...REAL,
  state: string(),
  name: string(),
  line: string(),
  ended: string(),
});
/** In the order in which they are there to be picked. */
export const FIGHTS = parse(array(fight), fights);
export type Fight = (typeof FIGHTS)[number];

/** A judge who really blocked something of his. */
const judge = object({
  ...REAL,
  id: string(),
  thing: string(),
  who: string(),
  /** What was blocked, in a sentence. */
  what: string(),
  /** In capitals, on the screen. */
  did: string(),
  /** Seconds from buying it until the judge has heard of it. */
  waits: number(),
  seconds: number(),
  /** With this many seconds left somebody lifts it. Missing where nobody has. */
  lifts: optional(number()),
  /** How it stands in court, in capitals, when it pays again. A block that still holds says so, and as of when. */
  end: string(),
  text: string(),
  ended: string(),
});
export const JUDGES = parse(array(judge), judges);
export type Judge = (typeof JUDGES)[number];

export const isTribute = (id: string): boolean => TRIBUTES_GIVEN.some((each) => each.id === id);

export function tributeOf(id: string): Tribute {
  const found = TRIBUTES_GIVEN.find((each) => each.id === id);
  if (!found) {
    throw new Error(`Nobody ever gave him ${id}`);
  }
  return found;
}

export const fightWith = (state: string): Fight | undefined =>
  FIGHTS.find((each) => each.state === state);

export const judgeOf = (id: string): Judge | undefined => JUDGES.find((each) => each.id === id);
