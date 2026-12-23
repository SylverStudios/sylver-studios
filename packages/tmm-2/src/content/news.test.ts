import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vite-plus/test";
import { CLASSICS, headline, readBank, trumpQuotes } from "./news.ts";

const bank = readBank(
  JSON.parse(
    await readFile(new URL("../../public/content/news-bank.json", import.meta.url), "utf8"),
  ),
);
const line = (id: string) => headline(bank.find((item) => item.id === id)!);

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
    expect(lines.length).toBeGreaterThan(200);
    expect(lines.filter((text) => !/^“.*” – Donald Trump, /.test(text))).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("only uses characters the ticker font can draw", async () => {
    const font = await readFile(new URL("../../public/fonts/title.xml", import.meta.url), "utf8");
    const drawn = new Set([...font.matchAll(/char id="(\d+)"/g)].map(([, code]) => Number(code)));
    const text = [...bank, ...CLASSICS].map(headline).join("");
    expect([...new Set(text)].filter((char) => !drawn.has(char.codePointAt(0)!))).toEqual([]);
  });
});
