import { existsSync, readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { describe, expect, it } from "vite-plus/test";
import { PLAYED } from "./balance.ts";
import { DILEMMAS, outcomeFor } from "./dilemmas.ts";
import { isThing, THINGS, thingOf } from "./facts.ts";
import { inShop, onMap, upClose } from "./pictures.ts";

const picture = (key: string): URL => new URL(`../../public/art/${key}.png`, import.meta.url);
const WEB = /^https?:\/\/[^/\s]+\/\S+$/;

describe("everything he had", () => {
  it("says when, and where that comes from", () => {
    for (const { id, text, date, source, second_source: second } of THINGS) {
      expect(text && date, id).toBeTruthy();
      expect(source, id).toMatch(WEB);
      expect(second ?? source, id).toMatch(WEB);
    }
  });

  it("never rests on an encyclopedia anybody can edit", () => {
    const sources = [
      ...THINGS.flatMap(({ source, second_source: second }) => [source, second ?? ""]),
      ...DILEMMAS.flatMap((each) => each.sources),
    ];
    expect(sources.filter((source) => source.includes("wikipedia"))).toEqual([]);
  });

  it("has each thing once, and a picture of it", () => {
    expect(new Set(THINGS.map(({ id }) => id)).size).toBe(THINGS.length);
    const keys = THINGS.flatMap(({ art }) => [onMap(art), inShop(art).icon, upClose(art)]);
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

  it("takes longer to build what costs more", () => {
    for (const { id: era } of PLAYED) {
      const all = THINGS.filter((each) => each.era === era).toSorted((a, b) => a.price - b.price);
      const seconds = all.map((each) => each.seconds);
      expect(seconds).toEqual(seconds.toSorted((a, b) => a - b));
      expect(seconds.at(-1)).toBeGreaterThan(2 * seconds[0]!);
    }
  });
});

describe("what he has to decide", () => {
  it("is about something he had, once each, and says who tells what really happened", () => {
    expect(new Set(DILEMMAS.map(({ thing }) => thing)).size).toBe(DILEMMAS.length);
    for (const { thing, heading, text, after, byline, sources } of DILEMMAS) {
      expect(isThing(thing), thing).toBe(true);
      expect(heading && text && after && byline, thing).toBeTruthy();
      expect(sources.length, thing).toBeGreaterThan(0);
      sources.forEach((source) => expect(source, thing).toMatch(WEB));
    }
  });

  it("has two or three answers, and one of them is what he really did", () => {
    for (const { thing, answers } of DILEMMAS) {
      expect([2, 3], thing).toContain(answers.length);
      expect(answers.filter(({ really }) => really).length, thing).toBe(1);
    }
  });

  it("has odds that add up, and lean toward what really came of it", () => {
    for (const { thing, answers } of DILEMMAS) {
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

  it("prints the odds on one card, and lies about them there", () => {
    const printed = DILEMMAS.filter(
      (each) => each.shows_odds || each.answers.some(({ claims }) => claims),
    );
    expect(printed.map(({ thing }) => thing)).toEqual(["election-2020"]);
    expect(printed[0]!.shows_odds).toBe(true);
    expect(printed[0]!.answers.every(({ claims }) => claims === "100%: YOU WIN")).toBe(true);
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
    expect(JSON.stringify(DILEMMAS).toLowerCase()).not.toContain("dilemma");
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
