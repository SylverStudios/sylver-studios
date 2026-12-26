import type { VoiceMoment } from "../audio/voice.ts";
import { eraIndex, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import { APPRENTICE_PEOPLE } from "./roster/apprentice.ts";
import { CASINO_PEOPLE } from "./roster/casinos.ts";
import { EXILE_PEOPLE } from "./roster/exile.ts";
import { FIRST_TERM_PEOPLE } from "./roster/first-term.ts";
import { SECOND_TERM_PEOPLE } from "./roster/second-term.ts";
import { TRUST_FUND_KIDS } from "./roster/trust-fund-kid.ts";

type Line = readonly [title: string, note: string];

/** What someone does for you. `label` is the word on the tag they wear. */
export type Job =
  /** Works the trust fund. */
  | { kind: "withdraw" }
  /** Multiplies some income. */
  | {
      kind: "boost";
      target: "click" | "property" | "all";
      times: number;
      /** Gets better the longer they stay. */
      over?: "grows";
      label: string;
    }
  /** Multiplies everything while you are not clicking, or not there at all. */
  | { kind: "sleep"; times: number; label: string }
  /** Divides prices in the shop: property alone, or its upgrades too. */
  | { kind: "cuts"; target: "property" | "all"; times: number; label: string }
  /** Multiplies what firing anybody else pays. */
  | { kind: "bursts"; times: number; label: string };

/** How somebody really left. It happens if you wait too long to fire them, in the era in which it happened. */
export interface Leaving {
  era: EraId;
  /** What it says on their photograph. Short, because the photograph is small. */
  word: string;
  /** What it looks like: bars come down, or they sink, or they walk out. */
  how: "jail" | "sink" | "walk";
  /** The headline and the joke. True to life, and `sources` backs it up. */
  news: Line;
  text: string;
  date: string;
  sources: ReadonlyArray<string>;
}

/** Something that really happened. The note is our telling of it, and the source is the record. */
export interface Deed {
  name: string;
  note: string;
  source: string;
  /** Another record of it, from somebody else. */
  second_source?: string;
}

/** Donald Trump's own words, exactly. */
export interface Quote {
  text: string;
  date: string;
  source: string;
  second_source?: string;
}

export interface PersonDef {
  /** Also names the sprite sheet, `public/art/person-<id>.png`. */
  id: string;
  name: string;
  /** What to call them mid-sentence, and which pronouns to use. */
  first: string;
  they: "he" | "she" | "they";
  /** The era they turn up in, and the last one they were really around for. */
  opens: EraId;
  leaves?: EraId;
  /** Free to use again once whoever had it has left. */
  hotkey: string;
  basePrice: number;
  /** What they want in a later era, where everything costs more. */
  again?: Partial<Record<EraId, number>>;
  job: Job;
  /** Seconds at work before you can fire them, in an era that is full of people. Infinity if you never can. */
  shelfLife: number;
  /** From this era on he holds an office that nobody can fire him from. */
  elected?: EraId;
  /** Family can never be fired. Once their time is up they walk out by themselves, and nobody warns you. */
  family?: true;
  /** The real thing was exactly this long, so it is in every era, and so is the chance to fire them. */
  exact?: true;
  /** Something they keep doing, which adds Heat or takes it off. */
  habit?: { what: "heated" | "leaked" | "hushed"; every: number; amount: number };
  /** What they really did for you, in order. */
  deeds?: ReadonlyArray<Deed>;
  hired: Line;
  /** Why you would fire them. True to life, and `sources` backs it up. Missing, as is `fired`, for those you never can. */
  turned?: Line;
  /** Said under "You're fired". */
  fired?: string;
  /** Missing for those who never left. */
  left?: Leaving;
  /** What Trump has to say when they are hired. */
  bark: VoiceMoment;
  /** What he has to say about them once they are out of the building. Missing if there is no recording that is really about them. */
  farewell?: VoiceMoment;
  /** What he really said about them: on the way in, on the way out, and later. */
  welcome?: Quote;
  quote?: Quote;
  later?: Quote;
  /** How it really ended, for them and for you. Shown when their era closes, or in place of a quote if there is none. */
  ended: { text: string; date: string; sources: ReadonlyArray<string> };
  sources: ReadonlyArray<string>;
}

/** All of his cronies, in the order they turn up. Adding a person is a row in a roster and a sheet. */
export const PEOPLE: ReadonlyArray<PersonDef> = [
  ...TRUST_FUND_KIDS,
  ...CASINO_PEOPLE,
  ...APPRENTICE_PEOPLE,
  ...FIRST_TERM_PEOPLE,
  ...EXILE_PEOPLE,
  ...SECOND_TERM_PEOPLE,
];

/** How many of them can work for him at once. Somebody new can only sit where nobody else does. */
export const CHAIRS = 3;

/** Whoever has no chair to come to waits at the door this long, and then lets the next one try. */
export const PATIENCE = 30;

/** The withdraw job takes one click's worth this often. */
export const SECONDS_PER_WITHDRAWAL = 4;

/** How long you have to fire somebody before they leave by themselves. */
export const CHANCE_SECONDS = 30;

/**
 * Firing somebody pays what you make in a second, for a share of every second they served: `early` until
 * their chance opens, `opens` when it does, and `closes` at the end of it. By then everybody counts as
 * having served at least so long.
 */
export const PAYOFF = { early: 0.06, opens: 0.15, closes: 0.4, least: 70 };

/** With fewer people than this to fire in an era, each of them stays longer, up to so many times as long. */
const PACE = { people: 13, most: 3 };

const BY_ID = new Map(PEOPLE.map((def) => [def.id, def]));

export function person(id: string): PersonDef {
  const def = BY_ID.get(id);
  if (!def) {
    throw new Error(`Nobody called ${id} works here`);
  }
  return def;
}

/** Whether they were really around then. */
export const isAround = ({ opens, leaves }: PersonDef, era: EraId): boolean =>
  reached(era, opens) && (leaves === undefined || eraIndex(era) <= eraIndex(leaves));

/** Whoever answers to a key in this era. */
export const calledBy = (hotkey: string, era: EraId): PersonDef | undefined =>
  around(era).find((def) => def.hotkey === hotkey);

/** Whether you could ever fire them in this era. Those you never can need no chair, or the room would fill up for good. */
export const canGo = ({ shelfLife, family, elected }: PersonDef, era: EraId): boolean =>
  shelfLife < Infinity && family === undefined && !(elected && reached(era, elected));

/** What share of the price in their row they ask, now that there are few chairs and they change hands all the time. */
const ASKS = 0.2;

/** What it takes to hire them in this era, in whole dollars and two figures. */
export function priceIn({ basePrice, again }: PersonDef, era: EraId): number {
  const asked = (again?.[era] ?? basePrice) * ASKS;
  return Math.max(1, Math.round(Number(asked.toPrecision(2))));
}

/** Everyone who can turn up in an era. */
export const around = (era: EraId): ReadonlyArray<PersonDef> =>
  PEOPLE.filter((def) => isAround(def, era));

/** How long somebody works in this era before you can fire them. Nobody comes back, so where there are few of them they stay longer. */
export function stayOf(def: PersonDef, era: EraId): number {
  const { shelfLife, exact, family } = def;
  if (!canGo(def, era) && !family) {
    return Infinity;
  }
  const others = around(era).filter((each) => canGo(each, era)).length;
  return exact ? shelfLife : shelfLife * Math.min(PACE.most, Math.max(1, PACE.people / others));
}

/** How long the chance to fire them lasts. */
export const chanceFor = ({ exact, shelfLife }: PersonDef): number =>
  exact ? shelfLife : CHANCE_SECONDS;

/** How they really left, if it was in this era. */
export const leavingOf = ({ left }: PersonDef, now: EraId): Leaving | undefined =>
  left?.era === now ? left : undefined;
