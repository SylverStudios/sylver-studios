import { describe, expect, it } from "vite-plus/test";
import { DENOMINATIONS } from "./balance.ts";
import {
  advance,
  buyProperty,
  click,
  createGame,
  fire,
  hire,
  member,
  personPrice,
  propertyPrice,
  rates,
  severance,
  upgradeMint,
} from "./economy.ts";
import type { GameState } from "./economy.ts";
import { gildedShare } from "./territory.ts";

const rich = (patch: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  cash: 1e9,
  ...patch,
});

const seat = (level: number, earned = 0) => ({ level, earned, firings: 0 });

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
    expect(hire(broke, "fred-trump")).toBeNull();
    expect(upgradeMint(broke)).toBeNull();
    expect(buyProperty(broke, "tenement")).toBeNull();
  });

  it("raises prices by the original game's ratios", () => {
    expect(personPrice(rich({ cabinet: { "fred-trump": seat(2) } }), "fred-trump")).toBe(1.44);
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
    cabinet: { "fred-trump": seat(4) },
    properties: { tenement: { owned: 10, revenue: 0 } },
  };

  it("adds one click per loan every four seconds, plus rent", () => {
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

describe("the Cabinet", () => {
  const landlord = rich({ properties: { tenement: { owned: 10, revenue: 0 } } });

  it("lets Roy Cohn multiply the rent and nothing else", () => {
    const lawyered = hire(landlord, "roy-cohn")!;
    expect(rates(lawyered).perSecond).toBeCloseTo(0.6);
    expect(rates(lawyered).perClick).toBe(0.01);
    expect(rates(hire(lawyered, "roy-cohn")!).perSecond).toBeCloseTo(0.9);
  });

  it("credits each person with what they alone brought in", () => {
    let state = hire(hire(landlord, "roy-cohn")!, "fred-trump")!;
    state = click(advance(state, 40));
    expect(member(state, "fred-trump").earned).toBeCloseTo(0.1);
    expect(member(state, "roy-cohn").earned).toBeCloseTo(12);
  });

  it("pays half of that on firing, empties the seat and raises the next asking price", () => {
    const before = advance(hire(landlord, "roy-cohn")!, 40);
    expect(severance(before, "roy-cohn")).toBeCloseTo(6);
    const after = fire(before, "roy-cohn")!;
    expect(after.cash - before.cash).toBeCloseTo(6);
    expect(member(after, "roy-cohn")).toEqual({ level: 0, earned: 0, firings: 1 });
    expect(rates(after).perSecond).toBeCloseTo(0.3);
    expect(personPrice(after, "roy-cohn")).toBe(75);
    expect(fire(after, "roy-cohn")).toBeNull();
  });

  it("makes hiring and firing on the spot worthless", () => {
    const state = fire(hire(rich(), "fred-trump")!, "fred-trump")!;
    expect(state.cash).toBe(1e9 - 1);
  });
});

describe("gilding America", () => {
  it("turns a state gold the first time you build in it", () => {
    let state = rich();
    for (let i = 0; i < 72; i++) {
      state = buyProperty(state, "tenement")!;
    }
    expect(state.gilded.slice(0, 2)).toEqual(["New York", "Ohio"]);
    expect(new Set(state.gilded).size).toBe(state.gilded.length);
    expect(gildedShare(state.gilded)).toBe(0.64);
  });
});
