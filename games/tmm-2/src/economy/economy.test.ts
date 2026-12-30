import { describe, expect, it, test } from "vite-plus/test";
import { TRANSITIONS } from "../content/story.ts";
import { works } from "../mechanics/works/model.ts";
import { CLICK_SHARE, DENOMINATIONS } from "./balance.ts";
import { advance, click, createGame, earn, hire, rates, spend, upgradeMint } from "./economy.ts";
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

  it("lets 300 pennies buy a nickel despite float drift", () => {
    let state = createGame();
    for (let i = 0; i < 300; i++) {
      state = click(state);
    }
    const bought = upgradeMint(state);
    expect(bought?.mintTier).toBe(1);
    expect(bought?.cash).toBeGreaterThanOrEqual(0);
  });

  it("pays part of a second's income for each click once he is famous", () => {
    const owner = works.put(rich({ era: "apprentice" }), { done: ["shore-haven"] });
    const { perClick, perSecond } = rates(owner);
    expect(perSecond).toBeGreaterThan(0);
    expect(perClick).toBeCloseTo(0.01 + perSecond * CLICK_SHARE * 2);
  });
});

describe("buying", () => {
  it("bounces every purchase you cannot afford", () => {
    expect(hire(createGame(), "fred-trump")).toBeNull();
    expect(upgradeMint(createGame())).toBeNull();
  });

  it("takes nothing that puts him in the red or any deeper, and lets him earn his way out", () => {
    const [poor, owing] = [rich({ cash: 5 }), rich({ cash: -5 })];
    expect([earn(poor, -9).cash, earn(owing, -9).cash]).toEqual([0, -5]);
    expect(spend(owing, 0)).toBeNull();
    expect(click(owing)).toMatchObject({ cash: -4.99, lifetimeEarned: 0.01 });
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
  const owner = works.put({ ...createGame(), working: ["fred-trump"] }, { done: ["shore-haven"] });
  const { perSecond } = rates(owner);
  const rent = rates({ ...owner, working: [] }).perSecond;

  it("adds one click of Father's every four seconds, plus rent", () => {
    const state = advance(owner, 10);
    expect(state.cash).toBeCloseTo(0.025 + rent * 10);
    expect(state.clicks).toBe(0);
  });

  it("ends a timed effect partway through a long step", () => {
    const state = advance(
      { ...owner, effects: [{ id: "frenzy", target: "all", multiplier: 7, secondsLeft: 2 }] },
      10,
    );
    expect(state.cash).toBeCloseTo(perSecond * (2 * 7 + 8));
    expect(state.effects).toEqual([]);
  });

  it("keeps permanent effects and aims them at one source", () => {
    const state = advance(
      {
        ...owner,
        effects: [{ id: "lawyer", target: "property", multiplier: 2, secondsLeft: null }],
      },
      1,
    );
    expect(state.cash).toBeCloseTo(0.0025 + rent * 2);
    expect(state.effects).toHaveLength(1);
    expect(rates(state).perClick).toBe(0.01);
  });
});

test("every era after the first opens with a fact, and anything he wrote has its source", () => {
  for (const { post, fact } of Object.values(TRANSITIONS)) {
    expect(fact.source).toMatch(/^https:/);
    if (post) {
      expect(post.source).toMatch(/^https:/);
      expect(post.quote.length).toBeLessThan(80);
    }
  }
});
