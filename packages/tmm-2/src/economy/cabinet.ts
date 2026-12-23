import type { VoiceMoment } from "../audio/voice.ts";
import type { EffectTarget } from "./economy.ts";

type Line = readonly [title: string, note: string];

/** What someone does for you at each level: work the trust fund, or multiply some other income. */
type Job =
  | { kind: "withdraw" }
  | { kind: "boost"; target: EffectTarget; perLevel: number; label: string };

/** A level that really happened. The note is our telling of it, and the source is the record. */
interface Deed {
  /** Short, because it shares a small button with a price. */
  name: string;
  note: string;
  source: string;
}

export interface PersonDef {
  /** Also names the sprite sheet, `public/art/person-<id>.png`. */
  id: string;
  name: string;
  /** What to call them mid-sentence, and which pronouns to use. */
  first: string;
  they: "he" | "she";
  hotkey: string;
  basePrice: number;
  priceRatio: number;
  job: Job;
  /** Seconds in office before they turn. */
  shelfLife: number;
  /** What a level is called once the deeds run out. */
  level: string;
  /** The first levels by name, in order. */
  deeds?: ReadonlyArray<Deed>;
  hired: Line;
  /** How they turn. True to life, as is how they flip, and `sources` backs both up. */
  turned: Line;
  flipped: Line;
  /** Said under "You're fired". */
  fired: string;
  milestones: Readonly<Record<number, Line>>;
  /** What Trump has to say when they are hired and at each milestone. */
  bark: VoiceMoment;
  /** What he has to say about them once they are out of the building. */
  farewell: VoiceMoment;
  sources: ReadonlyArray<string>;
}

const TIMES =
  "https://www.nytimes.com/interactive/2018/10/02/us/politics/donald-trump-tax-schemes-fred-trump.html";

/** Fred's real channels for moving money to his son. */
const SCHEMES: ReadonlyArray<Deed> = [
  {
    name: "Allowance",
    note: "$200,000 a year in today's money. You are three.",
    source: TIMES,
  },
  { name: "Trust", note: "The first of three trust funds. One is never enough.", source: TIMES },
  {
    name: "Laundry",
    note: "The coins from the washing machines in his buildings go to you.",
    source: TIMES,
  },
  { name: "Xmas", note: "A $10,000 check, from Santa's accountant.", source: TIMES },
  {
    name: "Units",
    note: "Part of a 52-unit apartment building, by the time you are 17.",
    source: TIMES,
  },
  { name: "Salary", note: "You work for Dad. Attendance is not taken.", source: TIMES },
  { name: "Advice", note: "Dad pays you again, for advice about Dad.", source: TIMES },
  { name: "Car", note: "He pays for it. You pay for nothing.", source: TIMES },
  {
    name: "Office",
    note: "Your first Manhattan office, and then the renovation of it.",
    source: TIMES,
  },
  {
    name: "Co-sign",
    note: "He guarantees half of the Grand Hyatt's $70 million construction loan.",
    source:
      "https://www.politico.com/magazine/story/2016/05/donald-trump-2016-father-artifice-of-the-deal-213888",
  },
  {
    name: "Loan",
    note: "The small ones came to at least $60.7 million. Many were never repaid.",
    source:
      "https://www.cnbc.com/2018/10/02/trumps-small-loan-from-his-father-was-more-like-60point7-million-nyt.html",
  },
  {
    name: "Chips",
    note: "He buys $3.5 million in chips at your casino and does not play them.",
    source: TIMES,
  },
  {
    name: "Palace",
    note: "He buys into Trump Palace for $15.5 million and sells for $10,000.",
    source:
      "https://therealdeal.com/new-york/2018/10/02/how-the-trumps-bilked-the-irs-out-of-hundreds-of-millions-in-taxes-on-their-real-estate-empire-nyt-report/",
  },
  {
    name: "Boilers",
    note: "All County Building Supply bills Dad extra for boilers. The family keeps the extra.",
    source: TIMES,
  },
  {
    name: "GRAT",
    note: "His empire, passed on at $41.4 million. Banks later said nearly $900 million.",
    source:
      "https://web.archive.org/web/20200711080021/www.nytimes.com/2018/10/02/us/politics/donald-trump-wealth-fred-trump.html",
  },
];

/** What she really got him. */
const FAVORS: ReadonlyArray<Deed> = [
  {
    name: "Plates",
    note: "She got him his DJT license plate. He hired her for it.",
    source:
      "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
  },
  {
    name: "Taxes",
    note: "Forty years of tax abatement for the Grand Hyatt.",
    source: "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
  },
  {
    name: "Bonwit's",
    note: "She introduced him to the man behind Bonwit Teller. Trump Tower stands there now.",
    source:
      "https://www.yahoo.com/news/donald-trumps-original-apprentice-louise-sunshine-recalls-her-magical-years-and-the-not-so-happy-ending-090040690.html",
  },
];

/** Everyone who can stand in the Cabinet, in the order they turn up. Adding a person is a row here and a sheet. */
export const PEOPLE: ReadonlyArray<PersonDef> = [
  {
    id: "fred-trump",
    name: "Fred Trump",
    first: "Fred",
    they: "he",
    hotkey: "f",
    basePrice: 1,
    priceRatio: 1.2,
    job: { kind: "withdraw" },
    shelfLife: 120,
    level: "Scheme",
    deeds: SCHEMES,
    hired: ["DAD'S IN", "HE OPENS THE TRUST FUND SO YOU DON'T HAVE TO."],
    turned: ["FRED READ THE WILL", "YOU HAD IT REWRITTEN. HE NOTICED. FIRE HIM BEFORE HE FLIPS!"],
    flipped: ["FRED FLIPPED!", "HE HIRED NEW LAWYERS TO PROTECT HIS MONEY FROM YOU."],
    fired: "YOUR OWN FATHER. HE'S ALMOST PROUD.",
    milestones: {
      10: ["10 SCHEMES", "ALL OF THE LOANS WERE SMALL."],
      25: ["25 SCHEMES", "NONE OF IT REPAID."],
      50: ["50 SCHEMES", "SELF-MADE."],
    },
    bark: "father",
    farewell: "farewell-dad",
    sources: [
      "https://www.seattletimes.com/nation-world/donald-trump-facing-financial-ruin-sought-control-of-his-elderly-fathers-estate-leading-to-an-epic-family-fight/",
      "https://www.businessinsider.com/nyt-trump-tried-change-fred-trump-will-2018-10",
    ],
  },
  {
    id: "roy-cohn",
    name: "Roy Cohn",
    first: "Roy",
    they: "he",
    hotkey: "r",
    basePrice: 25,
    priceRatio: 7,
    job: { kind: "boost", target: "property", perLevel: 1, label: "RENT" },
    shelfLife: 150,
    level: "Suit",
    hired: ["LAWYERED UP", "THE GOVERNMENT SUED. HE SUED IT BACK. RENT DOUBLES."],
    turned: [
      "ROY IS BEING DISBARRED",
      "YOU HAVE STARTED CALLING OTHER LAWYERS. FIRE HIM BEFORE HE FLIPS!",
    ],
    flipped: ["ROY FLIPPED!", "DISBARRED FOR UNETHICAL CONDUCT. HE BILLED YOU FOR THE HEARING."],
    fired: "YOU DROPPED HIM. HE TAUGHT YOU THAT.",
    milestones: { 5: ["5 LAWSUITS", "THE TENANTS' LAWYER NOW HAS A LAWYER."] },
    bark: "hire",
    farewell: "good-riddance",
    sources: [
      "https://www.nytimes.com/1973/12/13/archives/realty-company-asks-100million-bias-damages-no-names-or-addresses.html",
      "https://www.nytimes.com/1986/06/24/nyregion/new-york-court-disbars-roy-cohn-on-charges-of-unethical-conduct.html",
      "https://www.washingtonpost.com/politics/trump-cohen-and-cohn-when-my-attorney-becomes-just-one-of-my-lawyers/2018/04/18/03c3bcd2-4255-11e8-ad8f-27a8c409298b_story.html",
    ],
  },
  {
    id: "john-barron",
    name: "John Barron",
    first: "Barron",
    they: "he",
    hotkey: "b",
    basePrice: 150,
    priceRatio: 10,
    job: { kind: "boost", target: "click", perLevel: 0.5, label: "CLICKS" },
    shelfLife: 100,
    level: "Call",
    hired: ["MEET YOUR SPOKESMAN", "HE SOUNDS JUST LIKE YOU. CLICKS PAY 1.5 TIMES AS MUCH."],
    turned: ["BARRON GOT A SUBPOENA", "HE HAS TO SWEAR TO WHO HE IS. FIRE HIM BEFORE HE FLIPS!"],
    flipped: ["BARRON FLIPPED!", "UNDER OATH, HE ADMITTED THAT HE IS YOU."],
    fired: "YOU FIRED YOURSELF. YOU TOOK IT WELL.",
    milestones: { 5: ["5 CALLS", "FORBES HAS PUT YOU ON THE LIST."] },
    bark: "hire",
    farewell: "farewell-self",
    sources: [
      "https://www.seattletimes.com/nation-world/trumps-old-spokesman-john-barron-was-actually-donald-trump-himself/",
      "https://www.cnbc.com/2018/04/20/trump-used-fake-persona-to-lie-about-his-wealth-ex-forbes-reporter-says.html",
    ],
  },
  {
    id: "louise-sunshine",
    name: "Louise Sunshine",
    first: "Louise",
    they: "she",
    hotkey: "l",
    basePrice: 600,
    priceRatio: 10,
    job: { kind: "boost", target: "all", perLevel: 0.5, label: "ALL" },
    shelfLife: 180,
    level: "Favor",
    deeds: FAVORS,
    hired: [
      "CONNECTED",
      "THE GOVERNOR'S FUNDRAISER WORKS FOR YOU. EVERYTHING PAYS 1.5 TIMES AS MUCH.",
    ],
    turned: [
      "LOUISE GOT HER TAX BILL",
      "YOUR ACCOUNTING LEFT HER OWING $1 MILLION. FIRE HER BEFORE SHE FLIPS!",
    ],
    flipped: ["LOUISE FLIPPED!", "SHE CALLED A BILLIONAIRE. YOU BOUGHT HER OUT FOR $2.7 MILLION."],
    fired: "SHE KNEW EVERYONE. NOW YOU'VE NEVER MET.",
    milestones: { 5: ["5 FAVORS", "ALBANY HAS STOPPED ASKING WHAT THEY'RE FOR."] },
    bark: "hire",
    farewell: "farewell-her",
    sources: [
      "https://www.vanityfair.com/magazine/2015/07/donald-ivana-trump-divorce-prenup-marie-brenner",
      "https://www.pbs.org/wgbh/frontline/article/the-frontline-interview-louise-sunshine/",
    ],
  },
];

/** How many can be in office at once. */
export const SEATS = 2;

/** The withdraw job takes one click's worth per level this often. */
export const SECONDS_PER_WITHDRAWAL = 4;

/** Someone who has turned sweats this long before they flip. */
export const SWEAT_SECONDS = 30;

/** Firing pays this share of what someone made you since they were hired. */
export const SEVERANCE = { loyal: 0.25, turned: 1 };

/** Flipping never costs more than this share of your cash. */
export const FLIP_LIMIT = 0.5;

/** How long someone stops taking your calls after they leave. */
export const AWAY_SECONDS = { fired: 45, flipped: 120 };

export function person(id: string): PersonDef {
  const def = PEOPLE.find((candidate) => candidate.id === id);
  if (!def) {
    throw new Error(`Nobody called ${id} works here`);
  }
  return def;
}
