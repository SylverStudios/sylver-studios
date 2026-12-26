import { describe, expect, it } from "vite-plus/test";
import { OFFLINE_CAP_SECONDS } from "./balance.ts";
import { BUSY } from "./busy.ts";
import { createGame, estate } from "./economy.ts";
import { duration, money, rate, shortMoney, split, tightMoney, tightRate } from "./format.ts";
import { catchUp, deserialize, pack, serialize, unpack } from "./save.ts";

const landlord = {
  ...createGame(),
  cash: 12.34,
  lifetimeEarned: 50,
  mintTier: 3,
  cronies: { "roy-cohn": { served: 30 } },
  working: ["roy-cohn"],
  gone: [{ id: "fred-trump", how: "fired" } as const],
  gilded: ["New York", "Ohio"],
  properties: { ...estate(), tenement: { owned: 100, revenue: 7, upgrades: 0 } },
  effects: [{ id: "chapter-11", target: "all", multiplier: 1, secondsLeft: null } as const],
};

const load = (state: {
  cabinet: Record<string, { level: number }>;
  seats: Array<string> | string;
}) => deserialize(JSON.stringify({ version: 2, state }))?.state.working;

describe("saving", () => {
  it("round-trips a game", () => {
    expect(deserialize(serialize(landlord, 1000))).toEqual({ state: landlord, savedAt: 1000 });
  });

  it("carries everything every mechanic remembers to another browser", () => {
    const busy = { ...createGame(), era: "golden-age", mechanics: BUSY } as const;
    const { state } = deserialize(serialize(busy, 0))!;
    expect(state.mechanics).toMatchObject(BUSY);
    const code = pack(serialize(state, 1000));
    expect(deserialize(unpack(`\n ${code}\n`))).toEqual({ state, savedAt: 1000 });
  });

  it("refuses junk and unknown versions", () => {
    expect(deserialize(null)).toBeNull();
    expect(deserialize("{nope")).toBeNull();
    expect(deserialize('{"version":99,"state":{}}')).toBeNull();
    expect(deserialize('{"version":0,"state":{"tellers":4}}')).toBeNull();
  });

  it("reads a save from the first evening, when tellers had no names", () => {
    const loaded = deserialize(
      '{"version":1,"savedAt":5,"state":{"cash":1.88,"lifetimeEarned":17.35,"clicks":458,"mintTier":1,"tellers":2,"properties":{"tenement":{"owned":14,"revenue":11.67}},"effects":[]}}',
    );
    expect(loaded?.state).toEqual({
      ...createGame(),
      cash: 1.88,
      lifetimeEarned: 17.35,
      clicks: 458,
      mintTier: 1,
      properties: { ...estate(), tenement: { owned: 14, revenue: 11.67, upgrades: 0 } },
    });
  });

  it("repairs missing and impossible fields", () => {
    const loaded = deserialize(
      '{"version":2,"savedAt":5,"state":{"cash":-4,"mintTier":400,"gilded":["Ohio","Ohio","Narnia"],"cabinet":{"fred-trump":{"level":2.7},"nobody":{"level":1}}}}',
    );
    expect(loaded?.state).toEqual({
      ...createGame(),
      mintTier: 9,
      gilded: ["Ohio"],
      cronies: { "fred-trump": { served: 0 } },
      working: ["fred-trump"],
    });
  });

  it("finds his cronies in a save that still calls them a cabinet", () => {
    const { cronies, ...others } = landlord;
    const state = { ...others, cabinet: cronies, mechanics: { cabinet: { idle: 2 } } };
    expect(deserialize(JSON.stringify({ version: 5, savedAt: 1000, state }))).toEqual({
      state: { ...landlord, mechanics: { cronies: { idle: 2 } } },
      savedAt: 1000,
    });
  });

  it("only keeps people who exist and were hired, once each", () => {
    const seats = ["fred-trump", "fred-trump", "roy-cohn"];
    const cabinet = { "fred-trump": { level: 1 } };
    expect(load({ cabinet, seats })).toEqual(["fred-trump"]);
    expect(load({ cabinet, seats: ["nobody"] })).toEqual([]);
    expect(load({ cabinet, seats: "junk" })).toEqual(["fred-trump"]);
  });
});

const era = (state: string) => deserialize(`{"version":3,"state":${state}}`)?.state;

describe("eras in a save", () => {
  it("starts an older save in the first era", () => {
    const loaded = deserialize('{"version":2,"savedAt":5,"state":{"cash":4}}');
    expect(loaded?.state).toEqual({ ...createGame(), cash: 4 });
  });

  it("repairs an era that does not exist and starts that do not add up", () => {
    expect(era('{"era":"prison"}')?.era).toBe("trust-fund-kid");
    expect(era('{"era":"apprentice","seconds":50,"eraStarts":[9,20,70]}')?.eraStarts).toEqual([
      0, 20, 50,
    ]);
    expect(era('{"era":"casinos","seconds":50}')?.eraStarts).toEqual([0, 50]);
  });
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

describe("offline income", () => {
  it("pays rent for time away, raised by the two gold states", () => {
    const report = catchUp(landlord, 0, 60_000);
    expect(report.seconds).toBe(60);
    expect(report.earned).toBeCloseTo(360 * 1.04);
    expect(report.state.cash).toBeCloseTo(12.34 + 360 * 1.04);
  });

  it("caps a long absence and ignores a clock set backward", () => {
    expect(catchUp(landlord, 0, 1e12).seconds).toBe(OFFLINE_CAP_SECONDS);
    expect(catchUp(landlord, 5000, 0).earned).toBe(0);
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
