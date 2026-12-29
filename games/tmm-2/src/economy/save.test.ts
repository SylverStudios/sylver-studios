import { describe, expect, it } from "vite-plus/test";
import { advance, createGame, rates } from "./economy.ts";
import { RAISE } from "./cronies.ts";
import { duration, money, rate, shortMoney, split, tightMoney, tightRate } from "./format.ts";
import type { Json, Slice } from "./mechanic.ts";
import { catchUp, deserialize, pack, SAVE_VERSION, serialize, unpack } from "./save.ts";

const landlord = {
  ...createGame(),
  cash: 12.34,
  lifetimeEarned: 50,
  mintTier: 3,
  cronies: { "roy-cohn": { served: 30, earned: 4, raises: 1, away: 0 } },
  working: ["roy-cohn"],
  gone: [{ id: "fred-trump", how: "fired" } as const],
  effects: [{ id: "lawyer", target: "all", multiplier: 1, secondsLeft: null } as const],
};

/** Every clock and tally running. */
const BUSY = {
  posting: { typed: 90, posts: 4, nightPosts: 1, seen: ["https://x.com/a"] },
  visitors: {
    seed: 9,
    now: "thirteen-cents",
    left: 5,
    hits: 1,
    pen: 4,
    debt: 50,
    due: 6,
    caught: { "thirteen-cents": 1 },
    told: { n: 1, id: "thirteen-cents", words: "", pay: 1, good: true, times: 0 },
  },
  works: { seed: 3, done: ["shore-haven"], more: { "shore-haven": 2 }, waiting: ["trump-village"] },
  statistics: { clicks: 7, jailed: 1, before: { clicks: 5, earned: 9 } },
  achievements: { earned: { countersue: 5 }, unopened: ["countersue"] },
};

const load = (state: Slice) =>
  deserialize(JSON.stringify({ version: SAVE_VERSION, savedAt: 5, state }))?.state;

describe("saving", () => {
  it("round-trips a game", () => {
    expect(deserialize(serialize(landlord, 1000))).toEqual({ state: landlord, savedAt: 1000 });
  });

  it("carries everything every mechanic remembers to another browser", () => {
    const busy = { ...createGame(), era: "second-term", mechanics: BUSY } as const;
    const { state } = deserialize(serialize(busy, 0))!;
    expect(state.mechanics).toMatchObject(BUSY);
    const code = pack(serialize(state, 1000));
    expect(deserialize(unpack(`\n ${code}\n`))).toEqual({ state, savedAt: 1000 });
  });

  it("refuses junk and unknown versions", () => {
    expect(deserialize(null)).toBeNull();
    expect(deserialize("{nope")).toBeNull();
    expect(deserialize('{"state":{}}')).toBeNull();
    expect(deserialize('{"version":99,"state":{}}')).toBeNull();
  });

  it("repairs missing and impossible fields", () => {
    expect(load({})).toEqual(createGame());
    const cronies = { "fred-trump": { served: "ages", raises: 99 }, nobody: {} };
    const working = ["fred-trump", "fred-trump", "roy-cohn", "nobody"];
    expect(load({ cash: "lots", mintTier: 400, cronies, working })).toEqual({
      ...createGame(),
      mintTier: 9,
      cronies: { "fred-trump": { served: 0, earned: 0, raises: RAISE.most, away: 0 } },
      working: ["fred-trump"],
    });
    expect(load({ cronies, working: "junk" })?.working).toEqual([]);
  });

  it("keeps no more people than fit, and never at the cost of those who stay for good", () => {
    const working = ["steve-bannon", "sean-spicer", "omarosa", "michael-cohen", "mike-pence"];
    const cronies = Object.fromEntries(working.map((id) => [id, {}]));
    expect(load({ era: "first-term", cronies, working })?.working).toEqual([
      "steve-bannon",
      "sean-spicer",
      "omarosa",
      "mike-pence",
    ]);
  });

  it("repairs an era that does not exist and starts that do not add up", () => {
    expect(load({ era: "prison" })?.era).toBe("trust-fund-kid");
    const starts = (state: Slice) => load({ seconds: 50, ...state })?.eraStarts;
    expect(starts({ era: "apprentice", eraStarts: [9, 20, 70] })).toEqual([0, 20, 50]);
    expect(starts({ era: "casinos" })).toEqual([0, 50]);
  });
});

const JUNK: ReadonlyArray<Json> = ["nobody", "constructor", "", -1, 0, 0.01, 1e300, null, [], {}];

const isSlice = (value: Json): value is Slice =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every copy of it with one thing replaced by junk, or one more thing in it than there should be. */
function* damaged(value: Json): Generator<Json> {
  yield* JUNK;
  if (isSlice(value)) {
    yield { ...value, nobody: 1 };
    for (const [key, each] of Object.entries(value)) {
      for (const worse of damaged(each)) {
        yield { ...value, [key]: worse };
      }
    }
  } else if (Array.isArray(value)) {
    yield [...value, "nobody"];
  }
}

const SAVES = Object.entries(BUSY).flatMap(([id, slice]) =>
  [...damaged(slice)].map((worse) => ({ ...BUSY, [id]: worse })),
);

/** Before most mechanics open, once he can post, and once everything is open. */
it.each(["trust-fund-kid", "exile", "second-term"])(
  "plays on from any damaged save in %s",
  (era) => {
    for (const mechanics of SAVES) {
      const state = { cash: 1e6, lifetimeEarned: 1e9 };
      const raw = JSON.stringify({
        version: SAVE_VERSION,
        savedAt: 0,
        state: { ...state, era, mechanics },
      });
      const loaded = deserialize(raw);
      const played = loaded && advance(advance(loaded.state, 1), 15);
      const what = JSON.stringify(mechanics);
      expect(played && rates(played).perSecond, what).toBeGreaterThanOrEqual(0);
      expect(played?.cash, what).toBeGreaterThanOrEqual(0);
    }
  },
);

it("works out half a day away in a blink, whatever was going on", () => {
  const state = load({ era: "second-term", mechanics: BUSY })!;
  const start = performance.now();
  expect(catchUp(state, 0, 12 * 3_600_000).cash).toBeGreaterThan(state.cash);
  expect(performance.now() - start).toBeLessThan(500);
});

describe("carrying a save by hand", () => {
  it("packs it as plain text and unpacks the same thing", () => {
    const raw = serialize(landlord, 1000);
    expect(pack(raw)).toMatch(/^[\w+/=]+$/);
    expect(unpack(` ${pack(raw)}\n`)).toBe(raw);
  });

  it("refuses anything that is not a save", () => {
    expect(unpack("covfefe")).toBeNull();
    expect(unpack(pack('{"version":99}'))).toBeNull();
  });
});

describe("formatting", () => {
  it("keeps the number still as it climbs past each new word", () => {
    expect([999_999, 1e6, 12_345_678, 123_456_789, 1e9, 4.2e15].map((n) => split(n, 4))).toEqual([
      { figure: "$999,999", word: "" },
      { figure: "$1.000", word: "million" },
      { figure: "$12.34", word: "million" },
      { figure: "$123.4", word: "million" },
      { figure: "$1.000", word: "billion" },
      { figure: "$4.200", word: "quadrillion" },
    ]);
  });

  it("reads like money at every size", () => {
    expect([0.29, 1234.5, 250_000, 1_234_567, 9.99e12].map(money)).toEqual([
      "$0.29",
      "$1,234.50",
      "$250,000",
      "$1.23 million",
      "$9.99 trillion",
    ]);
    expect([0.05, 1, 8.99, 3799.99].map(shortMoney)).toEqual(["$0.05", "$1", "$8.99", "$3,799"]);
    expect([0, 0.0025, 0.03, 0.25, 0.9, 12.5].map(rate)).toEqual([
      "$0/SEC",
      "$0.003/SEC",
      "$0.03/SEC",
      "$0.25/SEC",
      "$0.90/SEC",
      "$12.50/SEC",
    ]);
    expect([42, 600, 3700].map(duration)).toEqual(["42 seconds", "10 min", "1 hr 1 min"]);
  });
});

it("writes every tight amount one way, with fewer digits where there is less room", () => {
  const amounts = [950, 7.6e10, 2.96e15, 6.48e17, 5e18, 3.128e21];
  expect(amounts.map((amount) => tightMoney(amount))).toEqual([
    "$950",
    "$76B",
    "$2.96QA",
    "$648QA",
    "$5QI",
    "$3.12SX",
  ]);
  expect(amounts.map((amount) => tightMoney(amount, 2))).toEqual([
    "$950",
    "$76B",
    "$2.9QA",
    "$648QA",
    "$5QI",
    "$3.1SX",
  ]);
  expect(amounts.map((amount) => tightMoney(amount, 1))).toEqual([
    "$950",
    "$76B",
    "$3QA",
    "$648QA",
    "$5QI",
    "$4SX",
  ]);
  expect([0.03, 39_600, 1.32e22].map(tightRate)).toEqual([
    "$0.03/SEC",
    "$39,600/SEC",
    "$13.2SX/SEC",
  ]);
});
