import {
  array,
  boolean,
  literal,
  object,
  optional,
  parse,
  picklist,
  string,
  variant,
} from "valibot";
import type { InferOutput } from "valibot";
import type { EraId } from "../economy/eras.ts";

const shared = {
  id: string(),
  text: string(),
  /** A year, a year and month, or a full date. */
  date: string(),
  source_url: string(),
  era: picklist(["trust-fund-kid", "casinos", "apprentice", "first-term", "exile", "second-term"]),
  topics: array(string()),
};

const newsSchema = variant("type", [
  object({ ...shared, type: literal("headline"), outlet: string() }),
  object({
    ...shared,
    type: literal("quote"),
    speaker: string(),
    platform: optional(string()),
    excerpt: optional(boolean(), false),
    /** Which end of an excerpt is missing. */
    cut: optional(picklist(["start", "end", "both"])),
    /** Absurd enough for the ticker. Plain, boastful and political quotes stay off it. */
    ticker: optional(boolean(), false),
    /** The era he was looking back on, when he said it in another one. The ticker runs it in both. */
    about: optional(picklist(["trust-fund-kid"])),
  }),
]);

export type NewsItem = InferOutput<typeof newsSchema>;
type Quote = Extract<NewsItem, { type: "quote" }>;

/** Reads public/content/news-bank.json. Every entry in it is real and sourced. */
export function readBank(json: unknown): Array<NewsItem> {
  return parse(array(newsSchema), json);
}

let arriving: Promise<Array<NewsItem>> | null = null;

/** Fetches the bank once, behind the game: it is a megabyte that nobody should wait for. Empty if it fails, and the next call tries again. */
export function fetchBank(): Promise<Array<NewsItem>> {
  arriving ??= fetch("content/news-bank.json")
    .then(async (response) => readBank(await response.json()))
    .catch(() => {
      arriving = null;
      return [];
    });
  return arriving;
}

/** Marks where a quote was cut. Null when the entry does not say which end is missing. */
export function quoted(item: Quote): string | null {
  const { text, excerpt, cut } = item;
  if (!excerpt) {
    return `“${text}”`;
  }
  return cut ? `“${cut === "end" ? "" : "…"}${text}${cut === "start" ? "" : "…"}”` : null;
}

export function headline(item: NewsItem): string | null {
  const year = item.date.slice(0, 4);
  if (item.type === "headline") {
    return `${item.text} – ${item.outlet}, ${year}`;
  }
  const words = quoted(item);
  const where = item.platform ? `${item.platform}, ` : "";
  return words && `${words} – ${item.speaker}, ${where}${year}`;
}

/**
 * The first day of each era and the first day after it, from the years in `ERAS`. The 2016 campaign, which falls between
 * two of them, counts as First Term. First Term and Exile share 2021, which turns on the inauguration. The Golden Age is
 * "Now", so it has all of his current term.
 */
const SPANS: Readonly<Record<EraId, readonly [from: string, until: string]>> = {
  "trust-fund-kid": ["1968", "1983"],
  casinos: ["1983", "2004"],
  apprentice: ["2004", "2016"],
  "first-term": ["2016", "2021-01-20"],
  exile: ["2021-01-20", "2025"],
  "second-term": ["2025", "2027"],
  "golden-age": ["2025", "9999"],
};

/** Whether he said it in that era. It goes by the date alone, because an item's own `era` is a looser tag. */
export function saidIn(era: EraId, date: string): boolean {
  const [from, until] = SPANS[era];
  // A bare "2021" could be either side of the inauguration, so it is neither.
  return date >= from && date < until && !until.startsWith(date);
}

/** Whether a quote belongs on an era's ticker: he said it then, or said it later about then and it is marked so. */
function belongs(era: EraId, { about, date }: Quote): boolean {
  return about === era || saidIn(era, date);
}

/** What the ticker runs: the quotes marked for it, all Trump in his own words, from one era or from all of them. */
export function trumpQuotes(bank: ReadonlyArray<NewsItem>, era?: EraId): Array<string> {
  return [...bank, ...CLASSICS]
    .filter((item) => item.type === "quote" && item.ticker && (!era || belongs(era, item)))
    .flatMap((item) => headline(item) ?? []);
}

/** Lines from the 2019 game that are not in the bank, checked against their sources. */
export const CLASSICS: ReadonlyArray<NewsItem> = [
  {
    type: "quote",
    id: "classic-rosie",
    text: "If I were running The View, I'd fire Rosie. I'd look her right in that fat, ugly face of hers and I'd say, 'Rosie, you're fired.'",
    speaker: "Donald Trump",
    platform: "Entertainment Tonight",
    date: "2006",
    source_url:
      "https://www.etonline.com/news/166384_can_donald_trump_pull_off_a_presidential_campaign_an_inside_look_at_his_strategy",
    era: "apprentice",
    topics: [],
    excerpt: false,
    ticker: true,
  },
  {
    type: "quote",
    id: "classic-flirted",
    text: "All of the women on The Apprentice flirted with me - consciously or unconsciously. That's to be expected.",
    speaker: "Donald Trump",
    platform: "How to Get Rich",
    date: "2004",
    source_url: "https://www.pbs.org/newshour/politics/trump-offensive-comments-women",
    era: "apprentice",
    topics: [],
    excerpt: false,
    ticker: true,
  },
  {
    type: "quote",
    id: "classic-very-rich",
    text: "part of the beauty of me is that I'm very rich.",
    speaker: "Donald Trump",
    platform: "Good Morning America",
    date: "2011-03-17",
    source_url:
      "https://abcnews.com/Politics/donald-trump-president-trump-weighs-sheen-palin-obama/story?id=13154163",
    era: "apprentice",
    topics: [],
    excerpt: true,
    cut: "start",
    ticker: true,
  },
  {
    type: "quote",
    id: "classic-ivanka",
    text: "I've said if Ivanka weren't my daughter, perhaps I'd be dating her.",
    speaker: "Donald Trump",
    platform: "The View",
    date: "2006",
    source_url: "https://www.today.com/popculture/trump-jokes-he-d-date-daughter-wbna11714379",
    era: "apprentice",
    topics: [],
    excerpt: false,
    ticker: true,
  },
  {
    type: "quote",
    id: "classic-fingers",
    text: "My fingers are long and beautiful, as, it has been well documented, are various other parts of my body.",
    speaker: "Donald Trump",
    platform: "New York Post",
    date: "2011",
    source_url: "https://nypost.com/2011/04/03/trump-card/",
    era: "apprentice",
    topics: [],
    excerpt: false,
    ticker: true,
  },
  {
    type: "quote",
    id: "classic-twitter",
    text: "My twitter has become so powerful that I can actually make my enemies tell the truth.",
    speaker: "Donald Trump",
    platform: "Twitter",
    date: "2012-10-17",
    source_url: "https://x.com/realDonaldTrump/status/258584864163500033",
    era: "apprentice",
    topics: [],
    excerpt: false,
    ticker: true,
  },
];
