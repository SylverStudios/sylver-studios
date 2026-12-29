import { existsSync, readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { describe, expect, it } from "vite-plus/test";
import { PLAYED } from "./balance.ts";
import { CASES, DILEMMAS, outcomeFor, withYears } from "./dilemmas.ts";
import { isThing, THINGS, thingOf, thingsOf } from "./things.ts";
import { UPGRADES } from "./upgrades.ts";
import { inShop, onMap, upClose } from "./pictures.ts";

const picture = (key: string): URL => new URL(`../../../public/art/${key}.png`, import.meta.url);
const WEB = /^https?:\/\/[^/\s]+\/\S+$/;

const CARDS = [...DILEMMAS, ...CASES];

describe("everything he had", () => {
  it("says when, and where that comes from", () => {
    const upgrades = UPGRADES.map((each) => ({ ...each, id: each.name }));
    for (const { id, text, date, source, second_source: second } of [...THINGS, ...upgrades]) {
      expect(text && date, id).toBeTruthy();
      expect(source, id).toMatch(WEB);
      expect(second ?? source, id).toMatch(WEB);
    }
  });

  it("never rests on an encyclopedia anybody can edit", () => {
    const sources = [
      ...[...THINGS, ...UPGRADES].flatMap(({ source, second_source: second }) => [
        source,
        second ?? "",
      ]),
      ...DILEMMAS.flatMap((each) => each.sources),
    ];
    expect(sources.filter((source) => source.includes("wikipedia"))).toEqual([]);
  });

  it("has at most one upgrade for a thing, and only for what stands", () => {
    const things = UPGRADES.map(({ thing }) => thing);
    expect(new Set(things).size).toBe(things.length);
    expect(things.filter((id) => thingOf(id).kind !== "building")).toEqual([]);
  });

  it("has each thing once, and a picture of it", () => {
    expect(new Set(THINGS.map(({ id }) => id)).size).toBe(THINGS.length);
    const keys = [
      ...THINGS.flatMap(({ art }) => [onMap(art), inShop(art).icon, upClose(art)]),
      ...CARDS.flatMap(({ art }) => (art ? [inShop(art).icon, upClose(art)] : [])),
    ];
    keys.forEach((key) => expect(existsSync(picture(key)), key).toBe(true));
  });

  it("can all be seen on a finished map", () => {
    for (const { id: era } of PLAYED) {
      const shown = new Map<string, string>();
      const painted = THINGS.filter((each) => each.era === era)
        .toSorted((a, b) => a.at.y - b.at.y)
        .map(({ id, art, at }) => {
          const { width, height, data } = PNG.sync.read(readFileSync(picture(onMap(art))));
          let count = 0;
          for (let i = 0; i < width * height; i++) {
            if (data[i * 4 + 3]! > 0) {
              const x = at.x - Math.floor(width / 2) + (i % width);
              shown.set(`${x},${at.y - height + Math.floor(i / width)}`, id);
              count++;
            }
          }
          return { id, count };
        });
      const seen = [...shown.values()];
      for (const { id, count } of painted) {
        expect(seen.filter((each) => each === id).length / count, id).toBeGreaterThan(0.4);
      }
    }
  });

  it("goes from the cheapest to what ends the era", () => {
    for (const { id: era } of PLAYED) {
      const all = thingsOf(era);
      expect(all.map(({ price }) => price)).toEqual(
        all.map(({ price }) => price).toSorted((a, b) => a - b),
      );
      expect(all.filter(({ kind }) => kind === "finale")).toEqual([all.at(-1)]);
    }
  });
});

describe("what he has to decide", () => {
  it("is about something he had, once each, and says who tells what really happened", () => {
    expect(new Set(CARDS.map(({ thing }) => thing)).size).toBe(CARDS.length);
    expect(DILEMMAS.filter(({ thing }) => !isThing(thing))).toEqual([]);
    for (const { thing, heading, text, after, byline, sources } of CARDS) {
      expect(heading && text && after && byline, thing).toBeTruthy();
      expect(sources.length, thing).toBeGreaterThan(0);
      sources.forEach((source) => expect(source, thing).toMatch(WEB));
    }
  });

  it("never shows a real sum without its year, so that nobody takes it for his own", () => {
    for (const card of CARDS) {
      const { thing, text, after, answers } = card;
      const outcomes = answers.flatMap((each) => each.outcomes);
      const words = [
        text,
        after,
        ...answers.map(({ says }) => says),
        ...outcomes.flatMap(({ stamp, result }) => [stamp, result]),
      ];
      const sums = words
        .flatMap((each) => withYears(card, each).split(/(?<=[.!?]) /))
        .filter((each) => each.includes("$"));
      sums.forEach((each) => expect(each, thing).toMatch(/\b(19|20)\d\d/));
    }
  });

  it("has two or three answers, and one of them is what he really did", () => {
    for (const { thing, answers } of CARDS) {
      expect([2, 3], thing).toContain(answers.length);
      expect(answers.filter(({ really }) => really).length, thing).toBe(1);
    }
  });

  it("has odds that add up, and lean toward what really came of it", () => {
    for (const { thing, answers } of CARDS) {
      for (const { outcomes, really } of answers) {
        expect(
          outcomes.reduce((sum, { odds }) => sum + odds, 0),
          thing,
        ).toBe(100);
        const [real, ...others] = outcomes.filter((each) => each.really);
        expect(others, thing).toEqual([]);
        expect(real !== undefined, thing).toBe(really);
        if (real) {
          expect(real.odds, thing).toBe(Math.max(...outcomes.map(({ odds }) => odds)));
        }
      }
    }
  });

  it("prints the odds of the two elections, and lies about them there", () => {
    const printed = CARDS.filter(
      (each) => each.shows_odds || each.answers.some(({ claims }) => claims),
    );
    const claims = printed.map(({ thing, answers }) => [
      thing,
      ...new Set(answers.map((each) => each.claims)),
    ]);
    expect(claims).toEqual([
      ["election-2020", "100%: YOU WIN"],
      ["election-2024", "49 IN 100"],
    ]);
    expect(printed.every((each) => each.shows_odds)).toBe(true);
    expect(printed[1]!.answers.every(({ outcomes }) => outcomes.length === 1)).toBe(true);
  });

  it("serves him his cases in order, one at a time, before he has everything", () => {
    for (const era of ["exile", "second-term"] as const) {
      const served = CASES.flatMap((each) => (each.era === era ? (each.served ?? []) : []));
      expect(served).toEqual([...new Set(served)].toSorted((a, b) => a - b));
      expect(served.at(-1)).toBeLessThan(thingsOf(era).length);
    }
  });

  it("never pays him for E. Jean Carroll, whatever he says", () => {
    const { answers } = CASES.find(({ thing }) => thing === "case-carroll")!;
    for (const { effects } of answers.flatMap(({ outcomes }) => outcomes)) {
      expect(effects).toEqual({ money: expect.any(Number) });
      expect(effects.money).toBeLessThan(0);
    }
  });

  it("goes bankrupt only in the casinos", () => {
    const bankrupt = DILEMMAS.filter(({ answers }) =>
      answers.some(({ outcomes }) => outcomes.some(({ effects }) => effects.bankrupt)),
    );
    expect(bankrupt.map(({ thing }) => thing)).toEqual([
      "trumps-castle",
      "taj-mahal",
      "plaza-hotel",
    ]);
    bankrupt.forEach(({ thing }) => expect(thingOf(thing).era).toBe("casinos"));
  });

  it("never says our word for it", () => {
    expect(JSON.stringify(CARDS).toLowerCase()).not.toContain("dilemma");
  });

  it("comes out as often as the odds say", () => {
    const answer = DILEMMAS.flatMap(({ answers }) => answers).find(
      ({ outcomes }) => outcomes[0]?.odds === 75,
    )!;
    const picks = Array.from({ length: 100 }, (_, i) => outcomeFor(answer, i / 100));
    expect(picks.filter((pick) => pick === 0)).toHaveLength(75);
    expect(outcomeFor(answer, 1)).toBe(1);
  });
});
