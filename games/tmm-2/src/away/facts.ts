import { array, boolean, number, object, optional, parse, string } from "valibot";
import { PLAYED, ROWS, secondsFor } from "./balance.ts";
import type { RowId } from "./balance.ts";
import type { EraId } from "../economy/eras.ts";
import list from "./things.json";

/** Something he really had, and one true line about it. */
export interface Fact {
  id: string;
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
}

const thing = object({
  row: string(),
  id: string(),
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
});

const FACTS = parse(array(thing), list);

export interface Thing extends Fact {
  era: EraId;
  /** Null for the one that ends the era. */
  row: RowId | null;
  price: number;
  /** How long it takes to build. */
  seconds: number;
  /** What it pays a second once it stands, before anything multiplies it. */
  income: number;
}

/** Two figures that matter, as on any bill. */
const round = (amount: number): number => {
  const step = 10 ** (Math.floor(Math.log10(amount)) - 1);
  return Number((Math.round(amount / step) * step).toPrecision(2));
};

const between = ([first, last]: readonly [number, number], share: number): number =>
  first + (last - first) * share;

const inRow = (id: string): ReadonlyArray<Fact> => FACTS.filter(({ row }) => row === id);

/** Everything there is to have, era by era: row by row, and then what ends it. */
export const THINGS: ReadonlyArray<Thing> = PLAYED.flatMap((era) => [
  ...ROWS.filter((def) => def.era === era.id).flatMap((def) =>
    inRow(def.id).map((fact, i, all): Thing => {
      const share = all.length > 1 ? i / (all.length - 1) : 0;
      const price = round(def.price * def.ratio ** i);
      return {
        ...fact,
        era: era.id,
        row: def.id,
        price,
        seconds: secondsFor(era, price),
        income: price / between(def.payback, share),
      };
    }),
  ),
  ...inRow(`finale-${era.id}`).map((fact): Thing => {
    const [, price] = era.prices;
    return {
      ...fact,
      era: era.id,
      row: null,
      price,
      seconds: secondsFor(era, price),
      income: 0,
    };
  }),
]);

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
  thingsOf(era).find(({ row }) => row === null);
