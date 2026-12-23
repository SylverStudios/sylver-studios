import type { VoiceMoment } from "../audio/voice.ts";
import { eraIndex, reached } from "./eras.ts";
import type { EraId } from "./eras.ts";
import { APPRENTICE_PEOPLE } from "./roster/apprentice.ts";
import { CASINO_PEOPLE } from "./roster/casinos.ts";
import { EXILE_PEOPLE } from "./roster/exile.ts";
import { FIRST_TERM_PEOPLE } from "./roster/first-term.ts";
import { GOLDEN_AGE_PEOPLE } from "./roster/golden-age.ts";
import { SECOND_TERM_PEOPLE } from "./roster/second-term.ts";
import { TRUST_FUND_KIDS } from "./roster/trust-fund-kid.ts";

type Line = readonly [title: string, note: string];

/** What someone does for you at each level. `label` is the word beside them on the strip. */
export type Job =
  /** Works the trust fund. */
  | { kind: "withdraw" }
  /** Multiplies some income: by `starts` when they are hired, and by `perLevel` more for each level after that. */
  | {
      kind: "boost";
      target: "click" | "property" | "all";
      perLevel: number;
      /** One and a `perLevel`, unless given. Whoever follows a big name has to start big. */
      starts?: number;
      /** Gets better the longer they stay. */
      over?: "grows";
      label: string;
    }
  /** Multiplies everything while you are not clicking, or not there at all. */
  | { kind: "sleep"; perLevel: number; label: string }
  /** Divides prices in the shop: property alone, or its upgrades too. */
  | { kind: "cuts"; target: "property" | "all"; perLevel: number; label: string }
  /** Keeps everybody else loyal for longer. */
  | { kind: "hush"; perLevel: number; label: string }
  /** Multiplies what firing anybody else pays. */
  | { kind: "bursts"; perLevel: number; label: string }
  /** Makes each frenzy after a post longer, by this many seconds a level. */
  | { kind: "frenzy"; seconds: number; label: string };

/**
 * How somebody's time ends.
 * - `fired`: with an insult. Leave it too long and they flip.
 * - `promoted`: with a compliment and a grander title, paid out as a transition. They can flip too.
 * - `fall`: they never flip. They go to jail for you, and take some Heat with them.
 * - `stiffed`: you stop paying. They work on at half strength until they collapse.
 * - `fades`: they get weaker every day, and are no use by the end. They never turn on you.
 * - `family`: it never does.
 */
export type Exit = "fired" | "promoted" | "fall" | "stiffed" | "fades" | "family";

/** A level that really happened. The note is our telling of it, and the source is the record. */
export interface Deed {
  /** Short, because it shares a small button with a price. */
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
  exit: Exit;
  /** Free to use again once whoever had it has left. */
  hotkey: string;
  basePrice: number;
  priceRatio: number;
  job: Job;
  /** Seconds in office before they turn. */
  shelfLife: number;
  /** Seconds they sweat before they flip. `SWEAT_SECONDS`, unless given. */
  sweats?: number;
  /** Something they keep doing while they are loyal, which adds Heat or takes it off. */
  habit?: { what: "heated" | "leaked" | "hushed"; every: number; amount: number };
  /** How much Heat it is worth when they flip. `TROUBLE`, unless given. */
  trouble?: number;
  /** What a level is called once the deeds run out. */
  level: string;
  /** The first levels by name, in order. */
  deeds?: ReadonlyArray<Deed>;
  hired: Line;
  /** How they turn. True to life, as is how they flip, and `sources` backs both up. */
  turned: Line;
  /** What happens if you wait: they flip, or go to jail, or collapse. */
  flipped: Line;
  /** Said under "You're fired", or under the new title. */
  fired: string;
  /** The grander title for those who are promoted out. */
  promotion?: string;
  milestones: Readonly<Record<number, Line>>;
  /** What Trump has to say when they are hired and at each milestone. */
  bark: VoiceMoment;
  /** What he has to say about them once they are out of the building. */
  farewell: VoiceMoment;
  /** What he really said about them: on the way in, on the way out, and once they had flipped. */
  welcome?: Quote;
  quote?: Quote;
  later?: Quote;
  /** How it really ended. Shown when their era closes, or in place of a quote if there is none. */
  ended: { text: string; date: string; sources: ReadonlyArray<string> };
  sources: ReadonlyArray<string>;
}

/** Everyone who can stand in the Cabinet, in the order they turn up. Adding a person is a row in a roster and a sheet. */
export const PEOPLE: ReadonlyArray<PersonDef> = [
  ...TRUST_FUND_KIDS,
  ...CASINO_PEOPLE,
  ...APPRENTICE_PEOPLE,
  ...FIRST_TERM_PEOPLE,
  ...EXILE_PEOPLE,
  ...SECOND_TERM_PEOPLE,
  ...GOLDEN_AGE_PEOPLE,
];

/** How many can be in office at once. A third chair comes with the boardroom, a fourth with the White House. */
const SEATS: Readonly<Record<EraId, number>> = {
  "trust-fund-kid": 2,
  casinos: 2,
  apprentice: 3,
  "first-term": 4,
  exile: 4,
  "second-term": 4,
  "golden-age": 4,
};

export const seatsIn = (era: EraId): number => SEATS[era];

/** The withdraw job takes one click's worth per level this often. */
export const SECONDS_PER_WITHDRAWAL = 4;

/** Someone who has turned sweats this long before they flip. */
export const SWEAT_SECONDS = 30;

/** Firing pays this share of what someone made you since they were hired. */
export const SEVERANCE = { loyal: 0.25, turned: 1 };

/** Flipping never costs more than this share of your cash. */
export const FLIP_LIMIT = 0.5;

/** How long someone stops taking your calls after they leave. */
export const AWAY_SECONDS = { fired: 45, flipped: 120, jailed: 150, collapsed: 90 };

/** A promotion pays this much more than a firing, but over this many seconds. */
export const TRANSITION = { seconds: 10, bonus: 1.2 };

/** How long someone works on once you have stopped paying them, and how well. */
export const UNPAID = { seconds: 45, strength: 0.5 };

/** The most Cabinet people can take off a price, or slow a clock, by themselves. */
export const MOST = { cuts: 2, hush: 3 };

/** How much Heat people are worth, out of 100. Whoever takes the fall takes this much off. */
export const TROUBLE = { fired: 3, stiffed: 3, flipped: 6, fall: 30 };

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
  PEOPLE.find((def) => def.hotkey === hotkey && isAround(def, era));

export const sweatFor = ({ sweats = SWEAT_SECONDS }: PersonDef): number => sweats;
