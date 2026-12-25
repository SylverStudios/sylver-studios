import { describe, expect, it, test } from "vite-plus/test";
import { SITES } from "../content/sites.ts";
import { FACTS, TRANSITIONS } from "../content/story.ts";
import { CLICK_SHARE, DENOMINATIONS, PROPERTIES, UPGRADES } from "./balance.ts";
import {
  advance,
  buyProperty,
  click,
  createGame,
  estate,
  hire,
  nextSite,
  propertyPrice,
  rates,
  upgradeMint,
  upgradeProperty,
} from "./economy.ts";
import type { GameState } from "./economy.ts";
import { gildedShare, isState } from "./territory.ts";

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
    expect(hire(broke, "fred-trump")).toBeNull();
    expect(upgradeMint(broke)).toBeNull();
    expect(buyProperty(broke, "tenement")).toBeNull();
  });

  it("raises prices by the original game's ratios", () => {
    const one = buyProperty(rich(), "tenement")!;
    expect(propertyPrice(one, "tenement")).toBe(0.54);
    expect(one.cash).toBe(1e9 - 0.5);
  });

  it("stops upgrading the mint at the hundred", () => {
    let state: GameState | null = rich();
    for (let i = 1; i < DENOMINATIONS.filter(({ opens }) => !opens).length; i++) {
      state = upgradeMint(state!);
    }
    expect(rates(state!).perClick).toBe(100);
    expect(upgradeMint(state!)).toBeNull();
  });
});

describe("passive income", () => {
  const owner = {
    ...createGame(),
    cabinet: { "fred-trump": { served: 0 } },
    working: ["fred-trump"],
    properties: estate({ tenement: 10 }),
  };

  it("adds one click of Father's every four seconds, plus rent", () => {
    const state = advance(owner, 10);
    expect(state.cash).toBeCloseTo(0.025 + 3);
    expect(state.properties.tenement.revenue).toBeCloseTo(3);
    expect(state.clicks).toBe(0);
  });

  it("ends a timed effect partway through a long step", () => {
    const state = advance(
      { ...owner, effects: [{ id: "frenzy", target: "all", multiplier: 7, secondsLeft: 2 }] },
      10,
    );
    expect(state.cash).toBeCloseTo(0.3025 * (2 * 7 + 8));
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
    expect(state.cash).toBeCloseTo(0.0025 + 0.6);
    expect(state.effects).toHaveLength(1);
    expect(rates(state).perClick).toBe(0.01);
  });
});

const rent = (gilded: ReadonlyArray<string>): number =>
  rates(rich({ properties: estate({ casino: 2 }), gilded: [...gilded] })).perSecond;

describe("gilding America", () => {
  it("turns a state gold when something of his was really there, one new state at a time", () => {
    let state = rich();
    for (let i = 0; i < 12; i++) {
      state = buyProperty(state, "tenement")!;
    }
    expect(state.gilded).toEqual(["Ohio", "New York", "Virginia", "Maryland", "Pennsylvania"]);
    expect(gildedShare(state.gilded)).toBe(0.1);
  });

  it("raises every rent a little for each gold state, but not for the capital", () => {
    expect(rent(["Ohio", "Alaska", "District of Columbia"])).toBeCloseTo(rent([]) * 1.04);
  });

  it("skips to somewhere new when another property got there first", () => {
    const state = rich({ gilded: ["Ohio", "New York"] });
    expect(nextSite(state, "tenement").state).toBe("Virginia");
  });

  it("takes rallies to new states in each era", () => {
    const early = rich({ era: "first-term" });
    const late = rich({ era: "exile", gilded: SITES.rally.slice(0, 5).map((site) => site.state) });
    expect(nextSite(early, "rally").state).toBe("Tennessee");
    expect(nextSite(late, "rally").state).toBe("South Carolina");
  });
});

describe("the property ladder", () => {
  const all = Object.values(PROPERTIES);

  it("only sells what its era has reached", () => {
    expect(buyProperty(rich(), "casino")).toBeNull();
    expect(buyProperty(rich({ era: "casinos" }), "casino")?.properties.casino.owned).toBe(1);
  });

  it("sells each upgrade once you own enough, and multiplies that property alone", () => {
    const four = rich({ properties: estate({ tenement: 4, "grand-hyatt": 1 }) });
    expect(upgradeProperty(four, "tenement")).toBeNull();
    const five = buyProperty(four, "tenement")!;
    const better = upgradeProperty(five, "tenement")!;
    expect(five.cash - better.cash).toBeCloseTo(PROPERTIES.tenement.basePrice * UPGRADES[0]!.cost);
    expect(rates(better).properties.tenement).toBeCloseTo(rates(five).properties.tenement * 2);
    expect(rates(better).properties["grand-hyatt"]).toBe(rates(five).properties["grand-hyatt"]);
    expect(upgradeProperty(better, "tenement")).toBeNull();
  });

  it("pays part of a second's income for each click once he is famous", () => {
    const owned = { properties: estate({ casino: 10 }), cash: 0 };
    const { perClick, perSecond } = rates(rich({ ...owned, era: "apprentice" }));
    expect(perClick).toBeCloseTo(0.01 + perSecond * CLICK_SHARE * 2);
  });

  it("gives every property three true stories and sourced places in real states", () => {
    for (const { id } of all) {
      const { paid, upgrades } = FACTS[id];
      expect(upgrades).toHaveLength(UPGRADES.length);
      expect(upgrades.filter(({ name }) => name.length > 15)).toEqual([]);
      for (const { source } of [paid, ...upgrades, ...SITES[id]]) {
        expect(source, id).toMatch(/^https:/);
      }
      expect(
        SITES[id].every(({ state }) => isState(state)),
        id,
      ).toBe(true);
    }
  });
});

test("every era after the first opens with his own words", () => {
  for (const { source, quote, fact } of Object.values(TRANSITIONS)) {
    expect(source).toMatch(/^https:/);
    expect(fact.source).toMatch(/^https:/);
    expect(quote.length).toBeLessThan(80);
  }
});
