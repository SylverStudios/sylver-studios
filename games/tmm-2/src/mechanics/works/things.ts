import { array, boolean, number, object, optional, parse, picklist, string } from "valibot";
import { DEALS, ONCE, PLAYED, SPREAD } from "./balance.ts";
import type { EraId } from "../../economy/eras.ts";
import list from "./things.json";

/**
 * A building stands and pays for good, whatever it really was. A product, a stunt and a moment happen
 * once, and make him famous. The finale ends its era.
 */
const KINDS = ["building", "product", "stunt", "moment", "finale"] as const;
export type Kind = (typeof KINDS)[number];

/** Something he really had, and one true line about it. */
export interface Fact {
  id: string;
  era: string;
  kind: Kind;
  /** Whether he did better or worse out of it than out of most. It decides what it pays for its price. */
  deal?: "good" | "poor" | undefined;
  /** Short enough for a shop button. */
  name: string;
  place: string;
  year: string;
  text: string;
  date: string;
  source: string;
  second_source?: string | undefined;
  /** Which picture stands for it. */
  art: string;
  /** Where its picture stands, bottom middle, in pixels of the picture of the table. */
  at: { x: number; y: number };
  /** The parts of the map it fills in. */
  lights: ReadonlyArray<string>;
  /** It only ever paid him because he was the president. */
  office?: boolean | undefined;
  /** What it comes to each time he puts more into it, as far as it ever really went. */
  steps?: ReadonlyArray<string> | undefined;
}

const thing = object({
  id: string(),
  era: string(),
  kind: picklist(KINDS),
  deal: optional(picklist(["good", "poor"])),
  name: string(),
  place: string(),
  year: string(),
  text: string(),
  date: string(),
  source: string(),
  second_source: optional(string()),
  art: string(),
  at: object({ x: number(), y: number() }),
  lights: array(string()),
  office: optional(boolean()),
  /** What it comes to each time he puts more into it, as far as it ever really went. */
  steps: optional(array(string())),
});

const FACTS = parse(array(thing), list);

export interface Thing extends Fact {
  era: EraId;
  price: number;
  /** What it pays a second before anything multiplies it. A product only starts at this. */
  income: number;
  /** What a stunt brings when it is over. */
  lump: number;
  /** How long a stunt lasts, or a product sells. */
  seconds: number;
  /** How many percent more everything he owns pays because of it. */
  fame: number;
}

/** Two figures that matter, as on any bill. */
const round = (amount: number): number => {
  const step = 10 ** (Math.floor(Math.log10(amount)) - 1);
  return Number((Math.round(amount / step) * step).toPrecision(2));
};

const NOTHING = { income: 0, lump: 0, seconds: 0, fame: 0 };

/** One of five grades by the thing's name, evenly spaced around 1. */
function graded(id: string): number {
  let name = 7;
  for (const letter of id) {
    name = (Math.imul(name, 31) + letter.charCodeAt(0)) >>> 0;
  }
  const grade = Math.exp(SPREAD.by * (((name >>> 4) % 5) / 2 - 1));
  return SPREAD.never.includes(id) ? Math.max(1, grade) : grade;
}

/** Everything there is to have, era by era, from the cheapest to what ends it. The list has it in that order. */
export const THINGS: ReadonlyArray<Thing> = PLAYED.flatMap(({ id: era, prices, payback, fame }) => {
  const [first, last, finale] = prices;
  const facts = FACTS.filter((each) => each.era === era);
  const steps = facts.length - 2;
  return facts.map((fact, i): Thing => {
    if (fact.kind === "finale") {
      return { ...fact, ...NOTHING, era, price: finale };
    }
    const price = round(first * (last / first) ** (i / steps));
    const pays = price / (payback[0] * (payback[1] / payback[0]) ** (i / steps));
    if (fact.kind === "building") {
      return { ...fact, ...NOTHING, era, price, income: pays * (fact.deal ? DEALS[fact.deal] : 1) * graded(fact.id) };
    }
    const { product, stunt } = ONCE;
    const famous = { ...fact, ...NOTHING, era, price, fame: fame * ONCE[fact.kind].fame };
    return fact.kind === "product"
      ? { ...famous, income: pays * product.pays, seconds: product.seconds }
      : fact.kind === "stunt"
        ? { ...famous, lump: round(price * stunt.pays), seconds: stunt.seconds }
        : famous;
  });
});

const THINGS_BY_ID = new Map(THINGS.map((each) => [each.id, each]));

export const isThing = (id: string): boolean => THINGS_BY_ID.has(id);

export function thingOf(id: string): Thing {
  const found = THINGS_BY_ID.get(id);
  if (!found) {
    throw new Error(`He never had ${id}`);
  }
  return found;
}

export const thingsOf = (era: EraId): ReadonlyArray<Thing> =>
  THINGS.filter((each) => each.era === era);

export const finaleOf = (era: EraId): Thing | undefined =>
  thingsOf(era).find(({ kind }) => kind === "finale");
