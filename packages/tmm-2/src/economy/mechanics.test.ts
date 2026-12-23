import { number, object } from "valibot";
import { afterEach, describe, expect, it, test } from "vite-plus/test";
import {
  addEffect,
  advance,
  buyProperty,
  click,
  closeEra,
  createGame,
  purchases,
  rates,
  restart,
  spend,
} from "./economy.ts";
import type { GameState } from "./economy.ts";
import { era, ERAS, reached } from "./eras.ts";
import { defineMechanic, defineSlot } from "./mechanic.ts";
import { emit, install, mechanics } from "./mechanics.ts";
import { deserialize, serialize } from "./save.ts";

/** A small mechanic that uses every hook. ARCHITECTURE.md points here, so keep it readable. */
const cans = defineSlot(
  "diet-coke",
  { fizz: 0, drunk: 0, fridges: 0 },
  object({ fizz: number(), drunk: number(), fridges: number() }),
);

/** Three clicks fill the can. Drinking it triples clicks for ten seconds. */
const drink = (state: GameState): GameState | null => {
  const { fizz, drunk } = cans.of(state);
  if (fizz < 3) {
    return null;
  }
  const refreshed = addEffect(state, {
    id: "diet-coke",
    target: "click",
    multiplier: 3,
    secondsLeft: 10,
  });
  return emit(cans.put(refreshed, { fizz: 0, drunk: drunk + 1 }), {
    type: "mechanic",
    from: "diet-coke",
    what: "drunk",
  });
};

const buyFridge = (state: GameState): GameState | null => {
  const paid = spend(state, 100);
  return paid && cans.put(paid, { fridges: cans.of(paid).fridges + 1 });
};

const dietCoke = defineMechanic(cans, {
  unlock: "casinos",
  modifiers: (state) => [{ target: "property", multiplier: 1 + cans.of(state).fridges }],
  income: (state) => cans.of(state).fridges * 2,
  react: (state, { type }) =>
    type === "click" ? cans.put(state, { fizz: cans.of(state).fizz + 1 }) : state,
  advance: (state, seconds, watching) =>
    watching ? cans.put(state, { fizz: Math.max(0, cans.of(state).fizz - seconds / 100) }) : state,
  keep: ({ drunk }) => ({ fizz: 0, drunk, fridges: 0 }),
  purchases: () => [{ id: "fridge", price: 100, buy: buyFridge }],
  autoplay: (state) => drink(state) ?? state,
});

let uninstall = install();
const casinos = (patch: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  era: "casinos",
  eraStarts: [0, 0],
  ...patch,
});

describe("a mechanic", () => {
  afterEach(() => uninstall());

  it("does nothing until its era", () => {
    uninstall = install(dietCoke);
    const early = click({ ...createGame(), mechanics: { "diet-coke": { fridges: 5 } } });
    expect(rates(early).perSecond).toBe(0);
    expect(early.mechanics["diet-coke"]).toEqual({ fridges: 5 });
    expect(purchases(early).map(({ id }) => id)).not.toContain("fridge");
    expect(purchases(casinos()).map(({ id }) => id)).toContain("fridge");
  });

  it("hears what happens, and can start a timed effect", () => {
    uninstall = install(dietCoke);
    const once = click(casinos());
    expect(drink(once)).toBeNull();
    const refreshed = drink(click(click(once)))!;
    expect(rates(refreshed).perClick).toBeCloseTo(0.03);
    expect(rates(advance(refreshed, 10)).perClick).toBeCloseTo(0.01);
  });

  it("adds income of its own and multiplies everybody else's", () => {
    uninstall = install(dietCoke);
    const landlord = casinos({
      cash: 100,
      properties: { ...createGame().properties, tenement: { owned: 10, revenue: 0 } },
    });
    const cooled = buyFridge(landlord)!;
    expect(cooled.cash).toBe(0);
    expect(rates(cooled).mechanics).toEqual({ "diet-coke": 2 });
    expect(rates(cooled).perSecond).toBeCloseTo(2 + 0.6);
    const doubled = addEffect(cooled, {
      id: "ad",
      target: "diet-coke",
      multiplier: 2,
      secondsLeft: null,
    });
    expect(rates(doubled).mechanics).toEqual({ "diet-coke": 4 });
  });

  it("knows whether anybody is watching", () => {
    uninstall = install(dietCoke);
    const fizzy = cans.put(casinos(), { fizz: 2 });
    expect(cans.of(advance(fizzy, 50)).fizz).toBeCloseTo(1.5);
    expect(cans.of(advance(fizzy, 50, { watching: false })).fizz).toBe(2);
  });

  it("saves itself, and a damaged slice starts over without losing the rest", () => {
    uninstall = install(dietCoke);
    const state = cans.put(casinos({ cash: 5 }), { drunk: 4 });
    expect(deserialize(serialize(state, 0))?.state).toEqual(state);
    const broken = { ...state, mechanics: { "diet-coke": { fizz: "flat" }, nobody: {} } };
    expect(deserialize(serialize(broken, 0))?.state).toEqual(casinos({ cash: 5 }));
  });

  it("keeps only what it says it keeps when the run starts over", () => {
    uninstall = install(dietCoke);
    const fresh = restart(cans.put(casinos({ cash: 5 }), { drunk: 4, fridges: 9 }));
    expect(fresh).toMatchObject({ cash: 0, era: "trust-fund-kid" });
    expect(cans.of(fresh)).toEqual({ fizz: 0, drunk: 4, fridges: 0 });
  });
});

describe("every installed mechanic", () => {
  it.each(mechanics().map((mechanic) => [mechanic.slot.id, mechanic] as const))(
    "%s starts out valid, saves and survives a restart",
    (id, { slot, unlock, purchases: sells }) => {
      const state = slot.put({ ...createGame(), era: unlock }, {});
      expect(deserialize(serialize(state, 0))?.state.mechanics[id]).toEqual(slot.initial);
      expect(deserialize(serialize(restart(state), 0))).not.toBeNull();
      expect(advance(state, 3600, { watching: false }).cash).toBeGreaterThanOrEqual(0);
      for (const { price } of sells?.(state) ?? []) {
        expect(price).toBeGreaterThan(0);
      }
    },
  );

  it("has an id of its own", () => {
    const ids = mechanics().map(({ slot }) => slot.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("eras", () => {
  it("end one after another with their signature purchases", () => {
    let state: GameState = { ...createGame(), cash: 1e15 };
    for (const next of ERAS.slice(1)) {
      expect(closeEra({ ...state, cash: 0 })).toBeNull();
      state = closeEra(advance(state, 60))!;
      expect(state.era).toBe(next.id);
    }
    expect(closeEra(state)).toBeNull();
    expect(state.eraStarts).toEqual([0, 60, 120, 180, 240, 300, 360]);
  });

  it("get more expensive, and open in order", () => {
    const prices = ERAS.flatMap(({ signature }) => signature?.price ?? []);
    expect(prices).toEqual(prices.toSorted((a, b) => a - b));
    expect(prices).toHaveLength(ERAS.length - 1);
    expect(era("golden-age").signature).toBeNull();
    expect(reached("casinos", "trust-fund-kid")).toBe(true);
    expect(reached("casinos", "apprentice")).toBe(false);
  });

  it("only count time spent playing", () => {
    expect(advance(createGame(), 90).seconds).toBeCloseTo(90);
    expect(advance(createGame(), 90, { watching: false }).seconds).toBe(0);
  });
});

test("a purchase tells the mechanics what was bought", () => {
  const heard: Array<string> = [];
  uninstall = install(
    defineMechanic(defineSlot("ear", {}, object({})), {
      unlock: "trust-fund-kid",
      react: (state, event) => {
        heard.push(event.type);
        return state;
      },
    }),
  );
  closeEra(buyProperty({ ...createGame(), cash: 1e6 }, "tenement")!);
  uninstall();
  expect(heard).toEqual(["buy", "era"]);
});
