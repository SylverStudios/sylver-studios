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
      /** Starts with all of its bonus, goes up in whole times and reads as X11, not as a percent. */
      burst?: true;
      label: string;
    }
  /** Divides prices in the shop: property alone, or its upgrades too. */
  | { kind: "cuts"; target: "property" | "all"; times: number; label: string }
  /** Multiplies what firing anybody else pays. */
  | { kind: "bursts"; times: number; label: string };

/**
 * How somebody's time ends.
 * - `fired`: with an insult. Leave it too long and they flip.
 * - `promoted`: with a compliment and a grander title, paid out over a while. They can flip too.
 * - `fall`: they never flip. They go to jail for you, and everybody else is loyal again.
 * - `stiffed`: you stop paying. They work on at half strength until they collapse.
 * - `fades`: they get weaker all the time, and are no use by the end. They never turn on you.
 * - `family` and `elected`: it never does.
 */
export type Exit = "fired" | "promoted" | "fall" | "stiffed" | "fades" | "family" | "elected";

/** How somebody really left. It is told the first time they go in the era in which it happened. */
export interface Leaving {
  era: EraId;
  /** What it says beside their name in RECEIPTS. */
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

/** Our words, and the record they are taken from. */
export interface Intro {
  text: string;
  date: string;
  sources: ReadonlyArray<string>;
}

/** Donald Trump's own words, exactly. */
export interface Quote {
  text: string;
  date: string;
  source: string;
  second_source?: string;
}

/** Why you would let somebody go, and what you say then. True to life, and `sources` backs it up. Missing for those you never can. */
interface Parting {
  turned?: Line;
  /** Said under "You're fired", or under the new title. */
  fired?: string;
  /** The grander title for those who are promoted out. */
  promotion?: string;
}

export interface PersonDef extends Parting {
  /** Also names the sprite sheet, `public/art/person-<id>.png`. */
  id: string;
  name: string;
  /** What to call them mid-sentence, and which pronouns to use. */
  first: string;
  they: "he" | "she" | "they";
  /** Who they are, for somebody who has never heard of them, said to him. Two lines on a phone. For whoever turns up with a purchase. */
  intro?: Intro;
  /** The era they turn up in, and the last one they were really around for. */
  opens: EraId;
  leaves?: EraId;
  /** By era, the thing they turn up with once you buy it. In any other era they are there from the start. */
  comes?: Partial<Record<EraId, string>>;
  /** `fired`, unless given. */
  exit?: Exit;
  /** Free to use again once whoever had it has left. */
  hotkey: string;
  /** Multiplies how long he stays awake when he is left alone. */
  wakes?: number;
  job: Job;
  /** Seconds at work before they turn. Infinity if they never do. */
  shelfLife: number;
  /** Seconds they sweat before they flip. `SWEAT_SECONDS`, unless given. */
  sweats?: number;
  /** Something they keep doing, which adds Heat or takes it off. */
  habit?: { what: "heated" | "leaked" | "hushed"; every: number; amount: number };
  /** What they really did for you, in order. */
  deeds?: ReadonlyArray<Deed>;
  /** `{times}` stands for what they multiply by on the first day, and `{more}` for that as a percent. */
  hired: Line;
  /** How they turn and go in an era where that is another story. */
  partings?: Partial<Record<EraId, Parting>>;
  /** Missing for those who never left. */
  left?: Leaving;
  /** What Trump has to say when they are hired. */
  bark: VoiceMoment;
  /** What he says when they turn up. Missing if there is no recording that is really about them. */
  meets?: VoiceMoment;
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

/** How many of them can work for him at once. */
const PLACES: Readonly<Record<EraId, number>> = {
  "trust-fund-kid": 2,
  casinos: 3,
  apprentice: 3,
  "first-term": 4,
  exile: 4,
  "second-term": 4,
  "golden-age": 4,
};

export const placesIn = (era: EraId): number => PLACES[era];

/** The withdraw job takes one click's worth this often. */
export const SECONDS_PER_WITHDRAWAL = 4;

/** Someone who has turned sweats this long before they flip. */
export const SWEAT_SECONDS = 30;

/** Firing pays this share of what someone made you since they were hired. */
export const SEVERANCE = { loyal: 0.25, turned: 1 };

/** Flipping never costs more than this share of your cash. */
export const FLIP_LIMIT = 0.5;

/** How long someone stops taking your calls after they leave, and after they flipped on you. */
export const AWAY_SECONDS = { left: 45, flipped: 90 };

/** A promotion pays this much more than a firing, but over this many seconds. */
export const TRANSITION = { seconds: 10, bonus: 1.2 };

/** How long someone works on once you have stopped paying them, and how well. */
export const UNPAID = { seconds: 45, strength: 0.5 };

/**
 * What hiring somebody costs: this share of what they will add while they stay, in seconds of all that you
 * make, and never more than `most` of those. Those who never go are priced as if they stayed `forever`.
 */
export const ASKS = { share: 0.2, most: 60, forever: 200 };

/**
 * What cheaper things and better firings are worth, as a share of all that you make. Neither shows in the
 * income. Money that is saved is spent on something that pays, so it counts for more than itself.
 */
export const UNSEEN = { cuts: 1.5, bursts: 0.15 };

/** How much of the bonus in their job, which is the original's, somebody brings on the first day. A burst brings all of it. */
export const START = { share: 0.5 };

/**
 * A raise costs this share of what hiring them would. The first adds this share of the bonus they were
 * hired for, every other one adds so much of what the one before it did, and there are only so many.
 */
export const RAISE = { price: 0.5, adds: 0.5, then: 0.5, most: 5 };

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

/** Whether they ever turn, or can be fired. Those who do not keep their place for good. */
export const canGo = ({ shelfLife }: PersonDef): boolean => shelfLife < Infinity;

/** Everyone who can turn up in an era. */
export const around = (era: EraId): ReadonlyArray<PersonDef> =>
  PEOPLE.filter((def) => isAround(def, era));

export const sweatFor = ({ sweats = SWEAT_SECONDS }: PersonDef): number => sweats;

export const exitOf = ({ exit = "fired" }: PersonDef): Exit => exit;

/** How they really left, if it was in this era. */
export const leavingOf = ({ left }: PersonDef, now: EraId): Leaving | undefined =>
  left?.era === now ? left : undefined;

export const partingOf = (def: PersonDef, now: EraId): Parting => def.partings?.[now] ?? def;
