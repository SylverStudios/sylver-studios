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
  era: picklist([
    "trust-fund-kid",
    "casinos",
    "apprentice",
    "first-term",
    "exile",
    "second-term",
    "space",
  ]),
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
  }),
]);

export type NewsItem = InferOutput<typeof newsSchema>;

/** Reads public/content/news-bank.json. Every entry in it is real and sourced. */
export function readBank(json: unknown): Array<NewsItem> {
  return parse(array(newsSchema), json);
}

/** Excerpts that read as whole sentences, where the source shows the post carried on. */
const CUT_AT_END = new Set(["q-20250420-the-golden-rule-of-negotiating"]);

/** Marks where a quote was cut. Null when the entry does not say which end is missing. */
export function quoted(item: Extract<NewsItem, { type: "quote" }>): string | null {
  const { id, text, excerpt } = item;
  if (!excerpt) {
    return `“${text}”`;
  }
  const start = /^[a-z]/.test(text);
  const end = CUT_AT_END.has(id) || !/[.!?]["”’)]*$/.test(text);
  return start || end ? `“${start ? "…" : ""}${text}${end ? "…" : ""}”` : null;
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

const SLICE_TOPICS = new Set(["tenements", "housing-suit", "currency"]);

/** Lines about money and ego that fit any era. */
const ANY_ERA = new Set([
  "h-19840408-the-expanding-empire-of-donald",
  "q-1987-i-prefer-to-own-slot",
  "q-1987-i-call-it-truthful-hyperbole",
  "q-1987-sometimes-it-pays-to-be",
  "q-1987-the-point-is-that-you",
  "q-19900301-props-for-the-show",
  "q-19900301-the-show-is-trump-and",
  "q-19900301-i-sometimes-use-flash-which",
  "q-19900301-every-building-casts-a-shadow",
  "q-19900301-far-greater-egos-than-you",
  "h-19900606-trump-khashoggi-tie-for-honors",
  "h-19900625-trump-allowance-450-000-a",
  "h-19900626-quick-whod-have-trouble-living",
  "q-20131119-always-borrow-money-from-a",
  "h-20150723-lets-remember-the-time-donald",
  "h-20180420-ex-forbes-writer-trump-lied",
  "h-20190507-decade-in-the-red-trump",
  "h-20040319-trump-seeks-trademark-to-put",
  "h-20040830-fired-topped-by-hired-at",
  "q-2007-my-net-worth-fluctuates-and",
  "q-20121014-i-have-never-seen-a",
  "q-20121119-it-makes-me-feel-so",
  "q-20130508-im-giving-away-money-11am",
  "q-20141231-to-everyone-including-all-haters",
  "q-20150616-im-not-using-donors-i",
  "q-20150616-i-hire-people-they-do",
  "h-20160601-exclusive-trumps-3-500-lawsuits",
  "h-20160609-usa-today-exclusive-hundreds-allege",
  "h-20160622-trump-im-the-king-of",
  "q-20160926-that-makes-me-smart",
  "q-20160926-thats-called-business-by-the",
  "q-20250420-the-golden-rule-of-negotiating",
  "h-20250620-after-years-of-lying-trump",
  "q-20250928-make-crime-illegal-again",
  "q-20260417-anyone-sick-of-winning-yet",
  "q-20260913-massively-expensive-but-free-of",
  "h-20261025-trump-on-high-gas-prices",
]);

/** What the ticker runs while the game is a trust fund, a mint, a father, a lawyer and tenements. */
export function newsForSlice(bank: ReadonlyArray<NewsItem>): Array<string> {
  const fitting = bank.filter(
    (item) =>
      item.era === "trust-fund-kid" ||
      ANY_ERA.has(item.id) ||
      item.topics.some((topic) => SLICE_TOPICS.has(topic)),
  );
  return [...fitting, ...CLASSICS].flatMap((item) => headline(item) ?? []);
}

/** Lines from the 2019 game that are not in the bank, checked against their sources. */
export const CLASSICS: ReadonlyArray<NewsItem> = [
  {
    type: "quote",
    id: "classic-rosie",
    text: "If I were running The View, I'd fire Rosie. I'd look her right in that fat, ugly face of hers and say, 'Rosie, you're fired.'",
    speaker: "Donald Trump",
    platform: "Entertainment Tonight",
    date: "2006",
    source_url:
      "https://www.theguardian.com/us-news/2016/oct/08/trumps-misogyny-problem-how-donald-has-repeatedly-targeted-women",
    era: "apprentice",
    topics: [],
    excerpt: false,
  },
  {
    type: "quote",
    id: "classic-flirted",
    text: "All of the women on The Apprentice flirted with me - consciously or unconsciously. That's to be expected.",
    speaker: "Donald Trump",
    platform: "How to Get Rich",
    date: "2004",
    source_url: "https://en.wikiquote.org/wiki/Donald_Trump",
    era: "apprentice",
    topics: [],
    excerpt: false,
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
  },
  {
    type: "quote",
    id: "classic-fingers",
    text: "My fingers are long and beautiful, as, it has been well documented, are various other parts of my body.",
    speaker: "Donald Trump",
    platform: "Page Six",
    date: "2011",
    source_url: "https://nypost.com/2011/04/03/trump-card/",
    era: "apprentice",
    topics: [],
    excerpt: false,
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
  },
];
