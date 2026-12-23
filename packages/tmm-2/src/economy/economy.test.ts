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
  fire,
  flipCost,
  hire,
  member,
  nextSite,
  personPrice,
  propertyPrice,
  rates,
  severance,
  standing,
  upgradeMint,
  upgradeProperty,
} from "./economy.ts";
import { AWAY_SECONDS, PEOPLE, person, SWEAT_SECONDS } from "./cabinet.ts";
import type { GameState, Member } from "./economy.ts";
import { gildedShare, isState } from "./territory.ts";

const rich = (patch: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  cash: 1e9,
  ...patch,
});

const hired = (level: number, patch: Partial<Member> = {}): Member => ({
  level,
  earned: 0,
  served: 0,
  away: 0,
  ...patch,
});

/** Fred takes a seat with ten tenements paying $0.30 a second. */
const withFred = (patch: Partial<Member> = {}): GameState =>
  rich({
    cabinet: { "fred-trump": hired(4, patch) },
    seats: ["fred-trump", null],
    properties: estate({ tenement: 10 }),
  });
const FRED = person("fred-trump");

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
    expect(personPrice(rich({ cabinet: { "fred-trump": hired(2) } }), "fred-trump")).toBe(1.44);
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
    cabinet: { "fred-trump": hired(4) },
    seats: ["fred-trump", null],
    properties: estate({ tenement: 10 }),
  };

  it("adds one click per scheme every four seconds, plus rent", () => {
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
  const landlord = rich({ properties: estate({ tenement: 10 }) });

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

  it("lets John Barron multiply clicks and Louise Sunshine multiply everything", () => {
    const talking = hire(landlord, "john-barron")!;
    expect(rates(talking).perClick).toBeCloseTo(0.015);
    expect(rates(talking).perSecond).toBeCloseTo(0.3);
    const connected = hire(landlord, "louise-sunshine")!;
    expect(rates(connected).perClick).toBeCloseTo(0.015);
    expect(rates(connected).perSecond).toBeCloseTo(0.45);
  });

  it("has fewer seats than people, so someone has to go", () => {
    const full = hire(hire(rich(), "fred-trump")!, "roy-cohn")!;
    expect(PEOPLE.length).toBeGreaterThan(full.seats.length);
    expect(hire(full, "louise-sunshine")).toBeNull();
    const after = hire(fire(full, "fred-trump")!, "louise-sunshine")!;
    expect(after.seats).toEqual(["louise-sunshine", "roy-cohn"]);
  });

  it("does nothing for people who are not in office", () => {
    const unseated = { ...landlord, cabinet: { "roy-cohn": hired(3) } };
    expect(rates(unseated).perSecond).toBeCloseTo(0.3);
  });
});

describe("turning on you", () => {
  const { shelfLife } = FRED;

  it("happens when loyalty runs out, and turns the buff into a cost", () => {
    const loyal = advance(withFred(), shelfLife - 1);
    expect(standing(loyal, FRED.id)).toBe("loyal");
    expect(rates(loyal).perSecond).toBeCloseTo(0.31);
    const turned = advance(loyal, 1);
    expect(standing(turned, FRED.id)).toBe("turned");
    expect(rates(turned).perSecond).toBeCloseTo(0.29);
    expect(hire(turned, FRED.id)).toBeNull();
  });

  it("makes a multiplier divide instead", () => {
    const sour = rich({
      cabinet: { "roy-cohn": hired(2, { served: person("roy-cohn").shelfLife }) },
      seats: ["roy-cohn", null],
      properties: estate({ tenement: 10 }),
    });
    expect(rates(sour).perSecond).toBeCloseTo(0.1);
  });

  it("pays everything they made you if you fire them then, and a quarter if you jump early", () => {
    const early = withFred({ earned: 80 });
    expect(severance(early, FRED.id)).toBeCloseTo(20);
    const turned = withFred({ earned: 80, served: shelfLife });
    expect(severance(turned, FRED.id)).toBeCloseTo(80);
    const after = fire(turned, FRED.id)!;
    expect(after.cash - turned.cash).toBeCloseTo(80);
    expect(after.seats).toEqual([null, null]);
    expect(fire(after, FRED.id)).toBeNull();
  });

  it("stops counting what they made you once they turn", () => {
    const turned = withFred({ earned: 80, served: shelfLife });
    expect(member(advance(turned, 10), FRED.id).earned).toBe(80);
  });

  it("ends in a flip that costs what firing them would have paid", () => {
    const turned = withFred({ earned: 80, served: shelfLife });
    const flipped = advance(turned, SWEAT_SECONDS);
    expect(flipped.seats).toEqual([null, null]);
    expect(flipped.cash).toBeCloseTo(1e9 + 0.29 * SWEAT_SECONDS - 80, 4);
    expect(member(flipped, FRED.id)).toEqual(hired(4, { away: AWAY_SECONDS.flipped }));
  });

  it("never takes more than half of what you have", () => {
    expect(flipCost({ ...withFred({ earned: 80 }), cash: 50 }, FRED.id)).toBe(25);
  });

  it("keeps their level for when they come back, which takes a while", () => {
    const gone = fire(withFred(), FRED.id)!;
    expect(hire(gone, FRED.id)).toBeNull();
    const later = advance(gone, AWAY_SECONDS.fired);
    const back = hire(later, FRED.id)!;
    expect(member(back, FRED.id)).toEqual(hired(5));
    expect(personPrice(later, FRED.id)).toBe(2.07);
  });

  it("goes the same way in one step as in many", () => {
    let stepped = withFred();
    for (let i = 0; i < 1800; i++) {
      stepped = advance(stepped, 0.1);
    }
    const once = advance(withFred(), 180);
    expect(stepped.seats).toEqual(once.seats);
    expect(stepped.cash).toBeCloseTo(once.cash, 1);
  });

  it("waits until you are watching", () => {
    const loyal = advance(withFred(), 3600, { watching: false });
    expect(standing(loyal, FRED.id)).toBe("loyal");
    expect(member(loyal, FRED.id).served).toBe(0);
    const turned = withFred({ served: shelfLife });
    const later = advance(turned, 3600, { watching: false });
    expect(standing(later, FRED.id)).toBe("turned");
    expect(later.cash - turned.cash).toBeCloseTo(1080, 3);
  });

  it("makes hiring and firing on the spot worthless", () => {
    const state = fire(hire(rich(), "fred-trump")!, "fred-trump")!;
    expect(state.cash).toBe(1e9 - 1);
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

  it("gives every property a key, three true stories and sourced places in real states", () => {
    expect(new Set(all.map(({ hotkey }) => hotkey)).size).toBe(all.length);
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

  it("leaves fifteen states for the Golden Age", () => {
    const reachable = new Set(all.flatMap(({ id }) => SITES[id].map(({ state }) => state)));
    expect(gildedShare([...reachable])).toBe(0.7);
  });
});

test("every era after the first opens with his own words", () => {
  for (const { source, quote, fact } of Object.values(TRANSITIONS)) {
    expect(source).toMatch(/^https:/);
    expect(fact.source).toMatch(/^https:/);
    expect(quote.length).toBeLessThan(80);
  }
});
