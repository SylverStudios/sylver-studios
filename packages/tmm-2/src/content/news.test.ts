import { readFile } from "node:fs/promises";
import { array, boolean, object, optional, parse, string } from "valibot";
import type { InferOutput } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import { CLASSICS, headline, readBank, trumpQuotes } from "./news.ts";

const json: unknown = JSON.parse(
  await readFile(new URL("../../public/content/news-bank.json", import.meta.url), "utf8"),
);
const entrySchema = object({
  id: string(),
  type: string(),
  speaker: optional(string()),
  source_url: string(),
  date: string(),
  verified_against: optional(string()),
  excerpt: optional(boolean()),
  cut: optional(string()),
  ticker: optional(boolean()),
});
const raw = parse(array(entrySchema), json);
const bank = readBank(json);
const line = (id: string) => headline(bank.find((item) => item.id === id)!);

/** What stops an entry from running on the ticker. */
function faults(entry: InferOutput<typeof entrySchema>): Array<string> {
  const checks = {
    type: entry.type === "quote",
    speaker: entry.speaker === "Donald Trump",
    source: /^https:\/\/[^/\s]+\/\S+$/.test(entry.source_url),
    date: /^\d{4}(-\d{2}){0,2}$/.test(entry.date),
    check: Boolean(entry.verified_against),
    cut: !entry.excerpt || Boolean(entry.cut),
  };
  return Object.entries(checks).flatMap(([name, ok]) => (ok ? [] : `${entry.id}: ${name}`));
}

describe("the news bank", () => {
  it("credits quotes and leaves headlines unquoted", () => {
    expect(line("q-20131119-always-borrow-money-from-a")).toBe(
      "“ALWAYS BORROW MONEY FROM A PESSIMIST BECAUSE HE WILL NEVER EXPECT IT TO BE PAID BACK!” – Donald Trump, Twitter, 2013",
    );
    expect(line("h-19731016-u-s-accuses-major-landlord")).toBe(
      "U.S. Accuses Major Landlord of Bias – The New York Times, 1973",
    );
  });

  it("puts an ellipsis on the end that was cut", () => {
    expect(line("q-19900301-the-working-man-likes-me")).toMatch(/^“…the working man .*built\.” –/);
    expect(line("q-20151026-my-father-gave-me-a")).toMatch(/^“My father .*dollars…” –/);
    expect(line("q-20250420-the-golden-rule-of-negotiating")).toMatch(/RULES\.…” –/);
  });

  it("drops an excerpt when nothing says where it was cut", () => {
    const whole = bank.find((item) => item.type === "quote" && item.text === "I love Hispanics!")!;
    expect(headline(whole)).toBeNull();
  });

  it("runs a long, unrepeated list of Trump quotes and nothing else", () => {
    const lines = trumpQuotes(bank);
    expect(lines.length).toBeGreaterThan(1000);
    expect(lines.filter((text) => !/^“.*” – Donald Trump, /.test(text))).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("only marks sourced, dated, checked lines by Trump alone", () => {
    const marked = raw.filter((entry) => entry.ticker);
    expect(marked.length).toBeGreaterThan(1000);
    expect(marked.flatMap(faults)).toEqual([]);
    expect(CLASSICS.flatMap((item) => faults({ ...item, verified_against: "news.ts" }))).toEqual(
      [],
    );
  });

  it.each([
    ["type", { type: "headline" }],
    ["speaker", { speaker: "Donald Trump (with Tony Schwartz)" }],
    ["source", { source_url: "" }],
    ["date", { date: "" }],
    ["check", { verified_against: undefined }],
    ["cut", { excerpt: true, cut: undefined }],
  ])("catches a ticker line with a bad %s", (fault, change) => {
    const good = raw.find((entry) => entry.ticker)!;
    expect(faults({ ...good, ...change })).toEqual([`${good.id}: ${fault}`]);
  });

  it("keeps unmarked quotes off the ticker", () => {
    const plain = bank.find((item) => item.type === "quote" && !item.ticker && !item.excerpt)!;
    expect(trumpQuotes(bank)).not.toContain(headline(plain));
  });

  it("does not repeat a ticker line in other punctuation", () => {
    const words = [...bank, ...CLASSICS].flatMap((item) =>
      item.type === "quote" && item.ticker
        ? item.text.toLowerCase().replaceAll(/[^a-z0-9]/g, "")
        : [],
    );
    expect(words.filter((text, index) => words.indexOf(text) !== index)).toEqual([]);
  });

  it("only uses characters the ticker font can draw", async () => {
    const font = await readFile(new URL("../../public/fonts/title.xml", import.meta.url), "utf8");
    const drawn = new Set([...font.matchAll(/char id="(\d+)"/g)].map(([, code]) => Number(code)));
    const text = [...bank, ...CLASSICS].map(headline).join("");
    expect([...new Set(text)].filter((char) => !drawn.has(char.codePointAt(0)!))).toEqual([]);
  });
});
