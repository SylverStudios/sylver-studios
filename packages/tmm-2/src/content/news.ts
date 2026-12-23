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
  }),
]);

export type NewsItem = InferOutput<typeof newsSchema>;

/** Reads public/content/news-bank.json. Every entry in it is real and sourced. */
export function readBank(json: unknown): Array<NewsItem> {
  return parse(array(newsSchema), json);
}

let arriving: Promise<Array<string>> | null = null;

/** Fetches the ticker's lines once, behind the game: they are a megabyte that nobody should wait for. Without them it runs the classics. */
export function fetchQuotes(): Promise<Array<string>> {
  arriving ??= fetch("content/news-bank.json")
    .then(async (response) => trumpQuotes(readBank(await response.json())))
    .catch(() => {
      arriving = null;
      return trumpQuotes([]);
    });
  return arriving;
}

/** Marks where a quote was cut. Null when the entry does not say which end is missing. */
export function quoted(item: Extract<NewsItem, { type: "quote" }>): string | null {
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

/** What the ticker runs: the quotes marked for it, all Trump in his own words. */
export function trumpQuotes(bank: ReadonlyArray<NewsItem>): Array<string> {
  return [...bank, ...CLASSICS]
    .filter((item) => item.type === "quote" && item.ticker)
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
