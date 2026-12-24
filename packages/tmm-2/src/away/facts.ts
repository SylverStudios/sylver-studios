import { array, nullable, number, object, optional, parse, picklist, string } from "valibot";
import type { RowId } from "./balance.ts";
import { FINALES, ROWS } from "./balance.ts";
import type { EraId } from "../economy/eras.ts";
import people from "./claimants.json";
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
  /** Who joins the line when it is finished. Several of them split the bill. */
  claimants: ReadonlyArray<string>;
  /** Which picture stands for it. */
  art: string;
  /** Where its picture stands, bottom middle, in pixels of the picture of the table. */
  at: { x: number; y: number };
  /** The parts of the map it fills in. */
  lights: ReadonlyArray<string>;
}

/** Somebody he really owed. In the end some gave up and some went after him, and here they do the same. */
export interface Claimant {
  id: string;
  /** Under them in the line. */
  label: string;
  who: string;
  /** What they were owed, and what he did about it. */
  text: string;
  /** How it really ended. */
  ended: string;
  kind: "meek" | "fierce";
  /** Which picture stands for them. */
  looks: string;
  date: string;
  sources: ReadonlyArray<string>;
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
  claimants: array(string()),
  art: string(),
  at: object({ x: number(), y: number() }),
  lights: array(string()),
});

const claimantSchema = object({
  id: string(),
  label: string(),
  who: string(),
  text: string(),
  ended: string(),
  owed: optional(nullable(string())),
  kind: picklist(["meek", "fierce"]),
  looks: string(),
  date: string(),
  sources: array(string()),
});

const FACTS = parse(array(thing), list);
export const CLAIMANTS: ReadonlyArray<Claimant> = parse(array(claimantSchema), people);

export interface Thing extends Fact {
  era: EraId;
  /** Null for the one that ends the era. */
  row: RowId | null;
  /** What whoever does the work wants for it. For the last thing, what you have to show. */
  price: number;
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

/** Everything there is to have, row by row, and then what ends each era. */
export const THINGS: ReadonlyArray<Thing> = [
  ...ROWS.flatMap((def) =>
    inRow(def.id).map((fact, i, all): Thing => {
      const share = all.length > 1 ? i / (all.length - 1) : 0;
      const price = round(def.price * def.ratio ** i);
      return {
        ...fact,
        era: def.era,
        row: def.id,
        price,
        seconds: Math.round(between(def.seconds, share)),
        income: price / between(def.payback, share),
      };
    }),
  ),
  ...Object.entries(FINALES).flatMap(([era, { shows, seconds }]) =>
    inRow(`finale-${era}`).map((fact): Thing => ({
      ...fact,
      era: era === "casinos" ? "casinos" : "trust-fund-kid",
      row: null,
      price: shows,
      seconds,
      income: 0,
    })),
  ),
];

const THINGS_BY_ID = new Map(THINGS.map((each) => [each.id, each]));
const CLAIMANTS_BY_ID = new Map(CLAIMANTS.map((each) => [each.id, each]));

/** A bill is named after what it is for and who brought it: "taj-mahal:pianos". */
export const billName = (thing: string, claimant: string): string => `${thing}:${claimant}`;
const parts = (name: string): [thing: string, claimant: string] => {
  const [thing = "", claimant = ""] = name.split(":");
  return [thing, claimant];
};

export const isThing = (id: string): boolean => THINGS_BY_ID.has(id);
export const isBill = (name: string): boolean => {
  const [thing, claimant] = parts(name);
  return THINGS_BY_ID.get(thing)?.claimants.includes(claimant) ?? false;
};

/** A thing by its own name, or by that of any bill for it. */
export function thingOf(name: string): Thing {
  const [id] = parts(name);
  const found = THINGS_BY_ID.get(id);
  if (!found) {
    throw new Error(`He never had ${id}`);
  }
  return found;
}

/** Whoever brought a bill. */
export function claimantOf(name: string): Claimant {
  const [, id] = parts(name);
  const found = CLAIMANTS_BY_ID.get(id);
  if (!found) {
    throw new Error(`He never owed ${id}`);
  }
  return found;
}

export const thingsOf = (era: EraId): ReadonlyArray<Thing> =>
  THINGS.filter((each) => each.era === era);

export const finaleOf = (era: EraId): Thing | undefined =>
  thingsOf(era).find(({ row }) => row === null);
