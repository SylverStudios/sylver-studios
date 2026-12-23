import type { VoiceMoment } from "../audio/voice.ts";
import type { EffectTarget } from "./economy.ts";

type Line = [title: string, note: string];

/** What someone does for you at each level: work the trust fund, or multiply some other income. */
type Job =
  | { kind: "withdraw" }
  | { kind: "boost"; target: EffectTarget; perLevel: number; label: string };

export interface PersonDef {
  /** Also names the sprite sheet, `public/art/person-<id>.png`. */
  id: string;
  name: string;
  hotkey: string;
  basePrice: number;
  priceRatio: number;
  job: Job;
  /** What each level is called. The first is the hire. */
  level: string;
  hired: Line;
  /** Said under "You're fired". */
  fired: string;
  milestones: Readonly<Record<number, Line>>;
  /** What Trump has to say when they are hired and at each milestone. */
  bark: VoiceMoment;
}

/** Everyone who can stand in the Cabinet, in the order they turn up. Adding a person is a row here and a sheet. */
export const PEOPLE: ReadonlyArray<PersonDef> = [
  {
    id: "fred-trump",
    name: "Fred Trump",
    hotkey: "f",
    basePrice: 1,
    priceRatio: 1.2,
    job: { kind: "withdraw" },
    level: "Loan",
    hired: ["DAD'S IN", "HE OPENS THE TRUST FUND SO YOU DON'T HAVE TO."],
    fired: "YOUR OWN FATHER. HE'S ALMOST PROUD.",
    milestones: {
      10: ["10 LOANS", "ALL OF THEM SMALL."],
      25: ["25 LOANS", "NONE OF THEM REPAID."],
      50: ["50 LOANS", "SELF-MADE."],
    },
    bark: "father",
  },
  {
    id: "roy-cohn",
    name: "Roy Cohn",
    hotkey: "r",
    basePrice: 25,
    priceRatio: 4,
    job: { kind: "boost", target: "property", perLevel: 1, label: "RENT" },
    level: "Suit",
    hired: ["LAWYERED UP", "THE TENANTS SUED. HE SUED THEM BACK. RENT DOUBLES."],
    fired: "YOU DROPPED HIM. HE TAUGHT YOU THAT.",
    milestones: { 5: ["5 LAWSUITS", "THE TENANTS' LAWYER NOW HAS A LAWYER."] },
    bark: "hire",
  },
];

/** The withdraw job takes one click's worth per level this often. */
export const SECONDS_PER_WITHDRAWAL = 4;

/** Firing pays this share of what someone made you since they were hired. */
export const SEVERANCE_SHARE = 0.5;

/** Word gets around: each firing multiplies what that person asks for next time. */
export const GRUDGE = 3;

export function person(id: string): PersonDef {
  const def = PEOPLE.find((candidate) => candidate.id === id);
  if (!def) {
    throw new Error(`Nobody called ${id} works here`);
  }
  return def;
}
