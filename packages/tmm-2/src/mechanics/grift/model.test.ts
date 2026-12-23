import { describe, expect, it } from "vite-plus/test";
import { advance, createGame, rates, restart } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { heat } from "../heat/model.ts";
import {
  DEARER,
  grift,
  haul,
  hype,
  isFull,
  isRunning,
  known,
  launch,
  launches,
  price,
  product,
  PRODUCTS,
  STALLS,
  termsOf,
} from "./model.ts";
import { stampOf } from "./words.ts";

const rich = (era: EraId): GameState => ({
  ...createGame(),
  era,
  cash: 1e24,
  lifetimeEarned: 1e24,
});

const sold = (state: GameState, ...ids: ReadonlyArray<string>): GameState =>
  ids.reduce((current, id) => launch(current, id)!, state);

describe("the shelf", () => {
  it("opens with The Apprentice, and shows a product once he is nearly rich enough", () => {
    expect(known(rich("casinos"), "ties")).toBe(false);
    expect(known(rich("apprentice"), "ties")).toBe(true);
    const poor = { ...rich("apprentice"), lifetimeEarned: termsOf("ties").price * 0.1 };
    expect(known(poor, "ties")).toBe(false);
  });

  it("brings something new in every era, and takes away what nobody remembers", () => {
    expect(known(rich("first-term"), "bible")).toBe(false);
    expect(known(rich("exile"), "bible")).toBe(true);
    expect(known(rich("first-term"), "trump-steaks")).toBe(true);
    expect(known(rich("exile"), "trump-steaks")).toBe(false);
  });

  it("has terms, a stamp, a source and a price that climbs for everything on it", () => {
    let last = 0;
    for (const { id, launched, ended, era } of PRODUCTS) {
      const terms = termsOf(id);
      expect(terms.opens, id).toBe(era);
      expect(terms.price, id).toBeGreaterThan(last);
      last = terms.price;
      expect(stampOf(id), id).not.toBe("GONE");
      expect(ended.length, id).toBeGreaterThan(0);
      for (const { text, date, sources } of [launched, ...ended]) {
        expect(text.length, text).toBeLessThanOrEqual(150);
        expect(date, text).toMatch(/^\d{4}(-\d\d){0,2}$/);
        expect(sources.length, text).toBeGreaterThan(0);
        expect(
          sources.every((source) => source.startsWith("https://")),
          text,
        ).toBe(true);
      }
    }
  });
});

describe("a launch", () => {
  it("pays back more than it cost the first time, and less each time after that", () => {
    for (const { id } of PRODUCTS) {
      const state = rich(termsOf(id).opens);
      const before = price(state, id);
      expect(haul(id, 1), id).toBeGreaterThan(before);
      expect(price(sold(state, id), id)).toBe(before * DEARER);
      expect(haul(id, 1), id).toBeLessThan(before * DEARER);
    }
  });

  it("pays most at the start, and what it promised in the end", () => {
    const state = { ...sold(rich("apprentice"), "ties"), lifetimeEarned: 0 };
    const { lasts } = termsOf("ties");
    const early = rates(state).mechanics.grift!;
    const late = rates(advance(state, lasts * 0.8)).mechanics.grift!;
    expect(late).toBeLessThan(early * 0.1);
    const made = advance(state, lasts).lifetimeEarned;
    expect(made / haul("ties", 1)).toBeCloseTo(1, 1);
  });

  it(`needs a free stall, and there are ${STALLS}`, () => {
    const full = sold(rich("apprentice"), "ties", "trump-ice", "baja");
    expect(isFull(full)).toBe(true);
    expect(launch(full, "trump-vodka")).toBeNull();
    expect(launch(sold(rich("apprentice"), "ties"), "ties")).toBeNull();
  });

  it("bounces without the money", () => {
    expect(launch({ ...rich("apprentice"), cash: 5 }, "ties")).toBeNull();
  });
});

describe("a collapse", () => {
  it("comes when the hype runs out, and leaves Heat", () => {
    const state = sold(rich("first-term"), "foundation");
    const { lasts, heat: left } = termsOf("foundation");
    const before = advance(state, lasts - 1);
    expect(hype(before, "foundation")).toBeGreaterThan(0);
    const quiet = heat.put(before, { news: 1000 });
    const after = advance(quiet, 1);
    expect(isRunning(after, "foundation")).toBe(false);
    expect(grift.of(after).collapses).toBe(1);
    expect(heat.of(after).heat - heat.of(quiet).heat).toBeCloseTo(left);
  });

  it("waits for somebody to watch it", () => {
    const state = sold(rich("apprentice"), "ties");
    const away = advance(state, 3600, { watching: false });
    expect(isRunning(away, "ties")).toBe(true);
    expect(rates(away).mechanics.grift ?? 0).toBe(0);
    expect(isRunning(advance(away, 0.1), "ties")).toBe(false);
  });

  it("is all that bankruptcy remembers", () => {
    const after = restart(advance(sold(rich("apprentice"), "ties"), 60));
    expect(grift.of(after)).toEqual({ launches: {}, running: {}, collapses: 1 });
    expect(launches(after, "ties")).toBe(0);
  });
});

it("never sells anything it has not heard of", () => {
  expect(() => product("trump-airlines")).toThrow();
});
