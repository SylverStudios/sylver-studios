import { describe, expect, it } from "vite-plus/test";
import { ALL_THE_MONEY } from "./balance.ts";
import { advance, canAfford, click, createGame, rates } from "./economy.ts";
import type { GameState } from "./economy.ts";
import { money, shortMoney, split, tightMoney } from "./format.ts";
import { catchUp, deserialize, SAVE_VERSION, serialize } from "./save.ts";

const tycoon: GameState = {
  ...createGame(),
  era: "second-term",
  cash: ALL_THE_MONEY,
  lifetimeEarned: ALL_THE_MONEY,
  effects: [{ id: "windfall", target: "all", multiplier: 1e60, secondsLeft: null }],
};

const absurd = (state: string) =>
  deserialize(`{"version":${SAVE_VERSION},"state":${state}}`)?.state;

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

  it("puts a minus before what he owes, and never before nothing", () => {
    const owed = [money, shortMoney, tightMoney].map((print) => print(-3.27e33));
    expect(owed).toEqual(["-$3.27 decillion", "-$3.27 decillion", "-$3.27DC"]);
    expect([money(-0.001), shortMoney(-1234)]).toEqual(["$0.00", "-$1,234"]);
  });

  it("stops at all the money there is, and goes on working", () => {
    let state = advance(click(tycoon), 60);
    expect(state.cash).toBe(ALL_THE_MONEY);
    state = catchUp(state, 0, 43_200_000);
    expect(state.lifetimeEarned).toBe(ALL_THE_MONEY);
    expect(deserialize(serialize(state, 0))?.state.cash).toBe(ALL_THE_MONEY);
  });

  it("never sells what costs more than that", () => {
    expect(canAfford(tycoon, Infinity)).toBe(false);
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
    const { perClick } = rates(
      absurd('{"mechanics":{"works":{"done":["shore-haven"],"more":{"shore-haven":1e300}}}}')!,
    );
    expect(perClick).toBeGreaterThan(0);
  });
});
