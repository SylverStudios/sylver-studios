import { existsSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { CLAIMANTS, THINGS } from "./facts.ts";
import { inShop, onMap, personKey } from "./pictures.ts";

const picture = (key: string): URL => new URL(`../../public/art/${key}.png`, import.meta.url);
const WEB = /^https?:\/\/[^/\s]+\/\S+$/;

describe("everything he had, and everybody he owed", () => {
  it("says when, and where that comes from", () => {
    for (const { id, text, date, source, second_source: second } of THINGS) {
      expect(text && date, id).toBeTruthy();
      expect(source, id).toMatch(WEB);
      expect(second ?? source, id).toMatch(WEB);
    }
    for (const { id, who, text, ended, date, sources } of CLAIMANTS) {
      expect(who && text && ended && date, id).toBeTruthy();
      expect(sources.length, id).toBeGreaterThan(0);
      sources.forEach((source) => expect(source, id).toMatch(WEB));
    }
  });

  it("never rests on an encyclopedia anybody can edit", () => {
    const sources = [
      ...THINGS.flatMap(({ source, second_source: second }) => [source, second ?? ""]),
      ...CLAIMANTS.flatMap((each) => each.sources),
    ];
    expect(sources.filter((source) => source.includes("wikipedia"))).toEqual([]);
  });

  it("has somebody real at the door for everything but what ends an era", () => {
    const known = new Set(CLAIMANTS.map(({ id }) => id));
    for (const { id, row, claimants } of THINGS) {
      expect(claimants.length > 0, id).toBe(row !== null);
      claimants.forEach((each) => expect(known, id).toContain(each));
    }
  });

  it("has each thing once, and a picture of it and of everybody in the line", () => {
    expect(new Set(THINGS.map(({ id }) => id)).size).toBe(THINGS.length);
    const keys = [
      ...THINGS.flatMap(({ art }) => [onMap(art), inShop(art).icon, inShop(art).smallIcon]),
      ...CLAIMANTS.map(({ looks }) => personKey(looks)),
    ].filter((key) => key.startsWith("away/"));
    keys.forEach((key) => expect(existsSync(picture(key)), key).toBe(true));
  });
});
