import { describe, expect, it, test } from "vite-plus/test";
import { OPENING, TRANSITIONS } from "../content/story.ts";
import { works } from "../mechanics/works/model.ts";
import { CLICK, MONEY } from "./balance.ts";
import { CLICKS_PER_WITHDRAWAL, SECONDS_PER_WITHDRAWAL } from "./cronies.ts";
import { advance, billOf, click, createGame, earn, hire, rates, spend } from "./economy.ts";
import type { GameState } from "./economy.ts";

const rich = (patch: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  cash: 1e9,
  ...patch,
});

describe("clicking", () => {
  it("pays a cent at first, and later part of a second's income as well, in every era alike", () => {
    expect(click(createGame())).toMatchObject({ cash: 0.01, lifetimeEarned: 0.01, clicks: 1 });
    for (const era of ["trust-fund-kid", "second-term"] as const) {
      const { perClick, perSecond } = rates(works.put(rich({ era }), { done: ["shore-haven"] }));
      expect(perSecond).toBeGreaterThan(0);
      expect(perClick).toBeCloseTo(CLICK.cent + perSecond * CLICK.share);
    }
  });

  it("throws every kind of money in turn, the next once he has made enough in all", () => {
    expect(billOf(createGame())).toBe(0);
    MONEY.forEach(({ from }, i) => {
      expect(billOf({ ...createGame(), lifetimeEarned: from })).toBe(i);
    });
  });
});

describe("buying", () => {
  it("bounces every purchase you cannot afford", () => {
    expect(hire(createGame(), "fred-trump")).toBeNull();
  });

  it("takes nothing that puts him in the red or any deeper, and lets him earn his way out", () => {
    const [poor, owing] = [rich({ cash: 5 }), rich({ cash: -5 })];
    expect([earn(poor, -9).cash, earn(owing, -9).cash]).toEqual([0, -5]);
    expect(spend(owing, 0)).toBeNull();
    expect(click(owing)).toMatchObject({ cash: -4.99, lifetimeEarned: 0.01 });
  });
});

describe("passive income", () => {
  const owner = works.put({ ...createGame(), working: ["fred-trump"] }, { done: ["shore-haven"] });
  const { perSecond } = rates(owner);
  const rent = rates({ ...owner, working: [] }).perSecond;

  it("adds what Father takes out every four seconds, plus rent", () => {
    const clicked = (CLICK.cent + rent * CLICK.share) * CLICKS_PER_WITHDRAWAL;
    const state = advance(owner, 10);
    expect(state.cash).toBeCloseTo((clicked / SECONDS_PER_WITHDRAWAL + rent) * 10);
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
        working: [],
        effects: [{ id: "lawyer", target: "property", multiplier: 2, secondsLeft: null }],
      },
      1,
    );
    expect(state.cash).toBeCloseTo(rent * 2);
    expect(state.effects).toHaveLength(1);
  });
});

test("every curtain has something he said, and the fact on it and his words have their sources", () => {
  for (const { said, fact } of Object.values(TRANSITIONS)) {
    expect(fact.source).toMatch(/^https:/);
    expect(said.quote.length).toBeLessThan(80);
  }
  for (const { source, where } of [OPENING, ...Object.values(TRANSITIONS).map((it) => it.said)]) {
    expect(source).toMatch(/^https:/);
    expect(where).toMatch(/, .*\d{4}$/);
  }
});
