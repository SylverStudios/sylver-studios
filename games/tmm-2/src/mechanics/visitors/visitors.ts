import type { EraId } from "../../economy/eras.ts";
import { ERAS } from "../../economy/eras.ts";
import list from "./visitors.json";

/** Something he really said, word for word. */
export interface Quote {
  text: string;
  /** The day, or as much of it as the source gives: "2017-05-31", "2015" or "2025-12". */
  said: string;
  url: string;
}

/** Something that really happened to him, and now crosses the screen. */
export interface VisitorFacts {
  id: string;
  name: string;
  eras: ReadonlyArray<string>;
  fact: string;
  happened: string;
  sources: ReadonlyArray<string>;
  /** Empty where he never spoke about it. The fact is shown instead. */
  quotes: ReadonlyArray<Quote>;
}

export const VISITORS: ReadonlyArray<VisitorFacts> = list;

export function factsOf(id: string): VisitorFacts {
  const found = VISITORS.find((each) => each.id === id);
  if (!found) {
    throw new Error(`No visitor called ${id}`);
  }
  return found;
}

let staysAway: (id: string, era: EraId) => boolean = () => false;

/** Keeps some of them out of an era, for a game that tells the same story there in another way. Call it before anything else. */
export function keepOut(era: EraId, ...ids: ReadonlyArray<string>): void {
  staysAway = (id, now) => now === era && ids.includes(id);
}

export const visitorsIn = (era: EraId): ReadonlyArray<VisitorFacts> =>
  VISITORS.filter(({ id, eras }) => eras.includes(era) && !staysAway(id, era));

const lastYear = (era: EraId): number =>
  Number(/\d{4}$/.exec(ERAS.find(({ id }) => id === era)!.years)?.[0] ?? Infinity);

/** A different one each time, from those he had already said by then if there are any. */
export function quoteFor({ quotes }: VisitorFacts, era: EraId, times: number): Quote | null {
  const spoken = quotes.filter(({ said }) => Number(said.slice(0, 4)) <= lastYear(era));
  const fitting = spoken.length > 0 ? spoken : quotes;
  return fitting[times % fitting.length] ?? null;
}
