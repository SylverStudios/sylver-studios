import { describe, expect, it } from "vite-plus/test";
import { ALL_THE_MONEY } from "./balance.ts";
import {
  advance,
  buyProperty,
  canAfford,
  click,
  createGame,
  estate,
  propertyPrice,
  rates,
} from "./economy.ts";
import { money, split, tightMoney } from "./format.ts";
import { catchUp, deserialize, serialize } from "./save.ts";

const tycoon = {
  ...createGame(),
  era: "golden-age",
  cash: ALL_THE_MONEY,
  lifetimeEarned: ALL_THE_MONEY,
  properties: estate({ ballroom: 400, "gold-card": 400, tenement: 400 }),
} as const;

const absurd = (state: string) => deserialize(`{"version":3,"state":${state}}`)?.state;

describe("money without end", () => {
  it("has a name for every amount there can be", () => {
    for (let power = 6; power < 66; power++) {
      const { figure, word } = split(1.5 * 10 ** power);
      expect(figure, word).toMatch(/^\$\d{1,3}(\.\d+)?$/);
      expect(tightMoney(1.5 * 10 ** power)).toMatch(/^\$[\d.]{1,4}[A-Z]{1,3}$/);
    }
    expect(money(3.27e33)).toBe("$3.27 decillion");
    expect(money(ALL_THE_MONEY)).toBe("$999 vigintillion");
    const short = Array.from({ length: 20 }, (_, i) => tightMoney(1000 ** (i + 2)));
    expect(new Set(short).size).toBe(20);
  });

  it("stops at all the money there is, and goes on working", () => {
    let state = advance(click(tycoon), 60);
    expect(state.cash).toBe(ALL_THE_MONEY);
    state = catchUp(state, 0, 43_200_000).state;
    expect(state.lifetimeEarned).toBe(ALL_THE_MONEY);
    expect(deserialize(serialize(state, 0))?.state.cash).toBe(ALL_THE_MONEY);
  });

  it("never sells what costs more than that", () => {
    const greedy = { ...tycoon, properties: estate({ tenement: 1e6 }) };
    expect(propertyPrice(greedy, "tenement")).toBe(Infinity);
    expect(canAfford(greedy, Infinity)).toBe(false);
    expect(buyProperty(greedy, "tenement")).toBeNull();
  });

  it("reads absurd numbers in a save as all the money, or not at all", () => {
    expect(absurd('{"cash":1e999,"lifetimeEarned":1e300}')).toMatchObject({
      cash: ALL_THE_MONEY,
      lifetimeEarned: ALL_THE_MONEY,
    });
    const effects = Array.from({ length: 9 }, (_, i) => ({
      id: String(i),
      target: "all",
      multiplier: 1e60,
      secondsLeft: null,
    }));
    expect(absurd(JSON.stringify({ effects }))).toBeUndefined();
    expect(
      rates(absurd('{"mechanics":{"bankruptcy":{"stiffed":1e300}}}')!).perClick,
    ).toBeGreaterThan(0);
  });
});
