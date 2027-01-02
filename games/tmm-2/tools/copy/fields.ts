/** Why some words stay as they are. The desk shows the reason. */
export const LOCKS = {
  quote: "He really said this, word for word.",
  post: "He really posted this, letter for letter.",
  who: "Who said or gave this, for the record.",
  date: "When it really was.",
  record: "Who says so. It has to match the sources.",
  name: "A real name.",
  key: "The code also knows it by this word. Changing it takes a change to the code.",
} as const;

/** What becomes of a string in the data: he can edit it, it is there to be read and locked, or it is no copy at all. */
export type Rule = "copy" | keyof typeof LOCKS | "not";

/** A file of data, and what every string in it is, by its name there. `*` stands for one of a list. */
export interface Source {
  /** What the names of its pieces begin with. */
  name: string;
  file: string;
  fields: Readonly<Record<string, Rule>>;
}

const FACT = {
  date: "date",
  source: "not",
  second_source: "not",
  "sources/*": "not",
} as const;

const CARD = {
  thing: "not",
  art: "not",
  year: "date",
  heading: "copy",
  text: "copy",
  costs_job: "not",
  "answers/*/says": "copy",
  "answers/*/claims": "copy",
  "answers/*/outcomes/*/stamp": "copy",
  "answers/*/outcomes/*/result": "copy",
  "answers/*/outcomes/*/effects/also/thing": "not",
  "answers/*/outcomes/*/effects/buff/id": "not",
  "years/*": "date",
  after: "copy",
  byline: "record",
  "sources/*": "not",
} as const;

const WORKS = "src/mechanics/works";
const SECOND = "src/mechanics/second-term";

/** Every file of data with words in it. */
export const DATA: ReadonlyArray<Source> = [
  {
    name: "things",
    file: `${WORKS}/things.json`,
    fields: {
      ...FACT,
      id: "not",
      era: "not",
      kind: "not",
      group: "not",
      deal: "not",
      name: "copy",
      place: "copy",
      year: "date",
      what: "copy",
      text: "copy",
      "story/*": "copy",
      "claimants/*": "not",
      art: "not",
      "lights/*": "not",
      "steps/*": "copy",
    },
  },
  {
    name: "upgrades",
    file: `${WORKS}/upgrades.json`,
    // The date is only on file. Nothing prints it.
    fields: { ...FACT, date: "not", thing: "not", name: "copy", text: "copy" },
  },
  { name: "cards", file: `${WORKS}/dilemmas.json`, fields: CARD },
  {
    name: "cases",
    file: `${WORKS}/cases.json`,
    fields: { ...CARD, era: "not", name: "copy", when: "not" },
  },
  {
    name: "buffs",
    file: `${WORKS}/buffs.json`,
    fields: { id: "not", name: "copy", does: "copy", target: "not" },
  },
  {
    name: "tributes",
    file: `${SECOND}/tributes.json`,
    fields: {
      ...FACT,
      id: "not",
      name: "copy",
      happened: "date",
      line: "copy",
      "checks/*/who": "who",
      "checks/*/sum": "who",
      "buff/id": "not",
      needs: "not",
    },
  },
  {
    name: "fights",
    file: `${SECOND}/fights.json`,
    fields: {
      ...FACT,
      state: "not",
      name: "copy",
      happened: "date",
      line: "copy",
      ended: "copy",
    },
  },
  {
    name: "judges",
    file: `${SECOND}/judges.json`,
    fields: {
      ...FACT,
      id: "not",
      thing: "not",
      who: "name",
      what: "copy",
      did: "copy",
      end: "copy",
      happened: "date",
      text: "copy",
      ended: "copy",
    },
  },
  {
    name: "visitors",
    file: "src/mechanics/visitors/visitors.json",
    fields: {
      ...FACT,
      id: "not",
      name: "copy",
      "eras/*": "not",
      fact: "copy",
      happened: "date",
      "quotes/*/text": "quote",
      "quotes/*/said": "date",
      "quotes/*/url": "not",
      "quotes/*/second_source": "not",
    },
  },
  {
    name: "achievements",
    file: "src/mechanics/achievements/achievements.json",
    fields: {
      ...FACT,
      id: "not",
      era: "not",
      name: "copy",
      hint: "copy",
      fact: "copy",
      art: "not",
    },
  },
  {
    name: "facts",
    file: "src/mechanics/statistics/facts.json",
    fields: { ...FACT, id: "not", text: "copy" },
  },
  {
    name: "posts",
    file: "src/mechanics/posting/posts.json",
    fields: { era: "not", text: "post", posted: "date", url: "not", second_source: "not" },
  },
  {
    name: "ticker",
    file: "public/content/news-bank.json",
    fields: {
      ...FACT,
      text: "quote",
      ...Object.fromEntries(
        [
          "id",
          "type",
          "outlet",
          "speaker",
          "platform",
          "cut",
          "about",
          "source_url",
          "era",
          "topics/*",
          "note",
          "date_note",
          "verified_against",
        ].map((field) => [field, "not"] as const),
      ),
      date: "not",
    },
  },
  {
    name: "changelog",
    file: "src/content/changelog.json",
    fields: { version: "not", date: "date", "lines/*": "copy" },
  },
];

const QUOTE = { text: "quote", date: "date", source: "not", second_source: "not" } as const;
const quote = (name: string) =>
  Object.fromEntries(Object.entries(QUOTE).map(([field, rule]) => [`${name}/${field}`, rule]));
const PARTING = {
  "turned/*": "copy",
  fired: "copy",
  promotion: "copy",
} as const;

/** The same for somebody in `src/economy/roster`. */
export const PERSON: Source["fields"] = {
  ...PARTING,
  id: "not",
  name: "name",
  first: "name",
  they: "not",
  "intro/text": "copy",
  "intro/date": "date",
  "intro/sources/*": "not",
  opens: "not",
  leaves: "not",
  "comes/*": "not",
  exit: "not",
  hotkey: "not",
  "job/kind": "not",
  "job/target": "not",
  "job/over": "not",
  "job/label": "copy",
  "deeds/*/name": "copy",
  "deeds/*/note": "copy",
  "deeds/*/source": "not",
  "deeds/*/second_source": "not",
  "hired/*": "copy",
  ...Object.fromEntries(
    Object.entries(PARTING).map(([field, rule]) => [`partings/*/${field}`, rule]),
  ),
  "left/era": "not",
  "left/word": "copy",
  "left/how": "not",
  "left/news/*": "copy",
  "left/text": "copy",
  "left/date": "date",
  "left/sources/*": "not",
  bark: "not",
  meets: "not",
  farewell: "not",
  ...quote("welcome"),
  ...quote("quote"),
  ...quote("later"),
  "ended/text": "copy",
  "ended/date": "date",
  "ended/sources/*": "not",
  "sources/*": "not",
};

/** Why each of these is left out, by its name or the beginning of it. */
interface Reasons {
  readonly [name: string]: string;
}

/** JSON in `src` with no words for anybody to read. */
export const NO_WORDS: Reasons = {
  "src/map/maps.json": "where every piece of a map is",
  "src/map/states.json": "the names of the states, which the maps go by",
  "src/mechanics/works/spoken.json": "which recording goes with what",
};

const CURTAINS = ["casinos", "apprentice", "first-term", "exile", "second-term"];

/** What the code says that has to stay as it is, by the beginning of its name. */
export const REAL: ReadonlyArray<readonly [name: string, lock: string]> = [
  ["code/content/news/CLASSICS/text", LOCKS.quote],
  ["code/content/news/CLASSICS/", LOCKS.who],
  ["code/content/story/OPENING/quote", LOCKS.quote],
  ["code/content/story/OPENING/where", LOCKS.who],
  ...CURTAINS.flatMap((era): Array<readonly [string, string]> => [
    [
      `code/content/story/TRANSITIONS/${era}/said/quote`,
      era === "exile" ? LOCKS.post : LOCKS.quote,
    ],
    [`code/content/story/TRANSITIONS/${era}/said/where`, LOCKS.who],
  ]),
  ["code/mechanics/posting/card/Card/constructor/", LOCKS.name],
  ["code/mechanics/reading/readings/readingOf/title", LOCKS.name],
  ["code/mechanics/reading/readings/readingOf/note#2", LOCKS.name],
];

/** Names in the code that the game also prints, though they do not look it, by the beginning of theirs. */
export const NAMED: ReadonlyArray<string> = ["code/mechanics/works/things/GROUPS"];

/** What the code says that is no copy, by the beginning of its name, and why. */
export const NOT_COPY: Reasons = {
  "code/enlarge/": "what the graphics card runs",
  "code/audio/": "names of sounds",
  "code/map/growth/": "pictures drawn in letters",
  "code/mechanics/posting/small-print/": "the letters of a font",
  "code/economy/format/": "how sums, times and dates are written",
  "code/art/": "names of pictures",
  "code/juice/": "names of movements",
  "code/map/map/SHEETS": "names of boroughs, which are painted on the map",
  "code/map/map/SHEET": "names of the pieces of a map",
  "code/map/map/EraMap/peel/": "names of the pieces of a map",
  "code/mechanics/posting/words/MONTHS": "how dates are written",
  "code/mechanics/visitors/words/MONTHS": "how dates are written",
  "code/mechanics/posting/words/clockTime": "how times are written",
  "code/mechanics/posting/words/brief": "how large numbers are written",
  "code/ui/trump/": "names of his poses",
  "code/ui/dusk/": "colors",
  "code/ui/tips/": "puts two pieces on two lines",
  "code/settings/": "asks the browser something",
  "code/session/": "a note to ourselves",
  "code/playtest/player/": "for simulated games only",
  "code/release/": "the version",
  "code/content/news/headline": "puts a quote and its source together",
  "code/content/news/quoted": "puts a quote and its source together",
  "code/content/tips/PRONOUNS": "he, she and they",
  "code/mechanics/works/view/view/deal/now": "a note to ourselves",
  "code/playtest/switch-eras/openEras/eras/here": "marks a button in the page",
  "code/mechanics/works/rows/covert": "question marks for what is still a secret",
};
