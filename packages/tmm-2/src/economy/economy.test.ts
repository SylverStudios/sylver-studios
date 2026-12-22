import { describe, expect, it } from "vite-plus/test";
import { DENOMINATIONS } from "./balance.ts";
import {
  advance,
  buyProperty,
  buyTeller,
  click,
  createGame,
  propertyPrice,
  rates,
  tellerPrice,
  upgradeMint,
} from "./economy.ts";
import type { GameState } from "./economy.ts";

const rich = (patch: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  cash: 1e9,
  ...patch,
});

describe("clicking", () => {
  it("pays the current denomination", () => {
    const state = click(createGame());
    expect(state).toMatchObject({ cash: 0.01, lifetimeEarned: 0.01, clicks: 1 });
    expect(click({ ...state, mintTier: 9 }).cash).toBeCloseTo(100.01);
  });

  it("lets fifty pennies buy a tenement despite float drift", () => {
    let state = createGame();
    for (let i = 0; i < 50; i++) {
      state = click(state);
    }
    const bought = buyProperty(state, "tenement");
    expect(bought?.properties.tenement.owned).toBe(1);
    expect(bought?.cash).toBeGreaterThanOrEqual(0);
  });
});

describe("buying", () => {
  it("bounces every purchase you cannot afford", () => {
    const broke = createGame();
    expect(buyTeller(broke)).toBeNull();
    expect(upgradeMint(broke)).toBeNull();
    expect(buyProperty(broke, "tenement")).toBeNull();
  });

  it("raises prices by the original game's ratios", () => {
    expect(tellerPrice(rich({ tellers: 2 }))).toBe(1.44);
    const one = buyProperty(rich(), "tenement")!;
    expect(propertyPrice(one, "tenement")).toBe(0.54);
    expect(one.cash).toBe(1e9 - 0.5);
  });

  it("stops upgrading the mint at the hundred", () => {
    let state: GameState | null = rich();
    for (let i = 1; i < DENOMINATIONS.length; i++) {
      state = upgradeMint(state!);
    }
    expect(rates(state!).perClick).toBe(100);
    expect(upgradeMint(state!)).toBeNull();
  });
});

describe("passive income", () => {
  const owner = {
    ...createGame(),
    tellers: 4,
    properties: { tenement: { owned: 10, revenue: 0 } },
  };

  it("adds one click per teller every four seconds, plus rent", () => {
    const state = advance(owner, 10);
    expect(state.cash).toBeCloseTo(0.1 + 3);
    expect(state.properties.tenement.revenue).toBeCloseTo(3);
    expect(state.clicks).toBe(0);
  });

  it("earns the same in one step as in many", () => {
    let stepped: GameState = owner;
    for (let i = 0; i < 600; i++) {
      stepped = advance(stepped, 1 / 60);
    }
    expect(stepped.cash).toBeCloseTo(advance(owner, 10).cash);
  });

  it("ends a timed effect partway through a long step", () => {
    const state = advance(
      { ...owner, effects: [{ id: "frenzy", target: "all", multiplier: 7, secondsLeft: 2 }] },
      10,
    );
    expect(state.cash).toBeCloseTo(0.31 * (2 * 7 + 8));
    expect(state.effects).toEqual([]);
  });

  it("keeps permanent effects and aims them at one source", () => {
    const state = advance(
      {
        ...owner,
        effects: [{ id: "lawyer", target: "tenement", multiplier: 2, secondsLeft: null }],
      },
      1,
    );
    expect(state.cash).toBeCloseTo(0.01 + 0.6);
    expect(state.effects).toHaveLength(1);
    expect(rates(state).perClick).toBe(0.01);
  });
});
