import { describe, expect, it, test } from "vite-plus/test";
import { object } from "valibot";
import mapData from "../../content/us-map.json";
import { SITES } from "../../content/sites.ts";
import { DENOMINATIONS } from "../../economy/balance.ts";
import {
  advance,
  buyProperty,
  createGame,
  nextDenomination,
  rates,
  restart,
  upgradeMint,
} from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { install } from "../../economy/mechanics.ts";
import { catchUp, deserialize, serialize } from "../../economy/save.ts";
import { gildedCount } from "../../economy/territory.ts";
import { bankruptcy, bestTime, declare } from "../bankruptcy/model.ts";
import { CREW_SECONDS, DEALS, goldenAge, name, offers, OWN_FACE, watched } from "./model.ts";
import { BEATS, LAST_WORDS, leftover, results } from "./words.ts";

const FIFTY = mapData.states.filter((state) => state !== "District of Columbia");
const MINE = DEALS.flatMap(({ state }) => (state ? [state] : []));
const THEIRS = FIFTY.filter((state) => !MINE.includes(state));
const HUNDRED = DENOMINATIONS.findIndex(({ id }) => id === "hundred");

const door = (): GameState => ({
  ...createGame(),
  era: "golden-age",
  cash: 1e30,
  seconds: 1800,
  mintTier: HUNDRED,
  gilded: THEIRS,
});

/** Signs the next deal, once the last crew has finished. */
const sign = (state: GameState): GameState =>
  name(advance(state, CREW_SECONDS), offers(state)[0]!.id)!;

const signAll = (state: GameState): GameState => DEALS.reduce(sign, state);

const fees = (state: GameState): number => rates(state).mechanics["golden-age"] ?? 0;

/** Closes the game and comes back an hour later. */
const load = (state: GameState): GameState =>
  catchUp(deserialize(serialize(state, 1000))!.state, 1000, 3_600_000).state;

describe("naming rights", () => {
  it("finishes exactly the states no property can reach", () => {
    const reachable = new Set(
      Object.values(SITES).flatMap((sites) => sites.map(({ state }) => state)),
    );
    expect(new Set(MINE)).toEqual(new Set(FIFTY.filter((state) => !reachable.has(state))));
    expect(MINE).toHaveLength(15);
    expect(gildedCount(signAll(door()).gilded)).toBe(50);
  });

  it("sells one at a time, in order, for good", () => {
    const [first, second] = offers(door());
    const signed = name(door(), first!.id)!;
    expect(signed.gilded).toContain(first!.state);
    expect(signed.cash).toBeLessThan(door().cash);
    expect(name(signed, second!.id), "the crew is busy").toBeNull();
    expect(name(advance(signed, CREW_SECONDS), first!.id), "sold already").toBeNull();
    expect(name(door(), DEALS.at(-1)!.id), "not on offer yet").toBeNull();
    expect(name({ ...door(), cash: 1 }, first!.id), "bounced").toBeNull();
  });

  it("pays a fee for each, more for the later ones", () => {
    const one = sign(door());
    const two = sign(one);
    expect(fees(door())).toBe(0);
    expect(fees(two)).toBeGreaterThan(fees(one) * 2);
  });

  it("says where to build when the names have run out and a state is missing", () => {
    expect(leftover(door())).toBeNull();
    expect(leftover(signAll({ ...door(), gilded: THEIRS.slice(1) }))).toMatch(/^1 STATE HAS/);
  });
});

describe("money with his own face on it", () => {
  it("waits for the Golden Age", () => {
    expect(nextDenomination({ ...door(), era: "second-term" })).toBeNull();
    expect(nextDenomination(door())?.id).toBe("trump-dollar");
  });

  it("is worth less than the bill before it, and makes everything pay more", () => {
    const rich = sign(door());
    const minted = upgradeMint(rich)!;
    expect(DENOMINATIONS[minted.mintTier]!.value).toBe(1);
    expect(rates(minted).perSecond).toBeCloseTo(rates(rich).perSecond * OWN_FACE, -12);
    expect(nextDenomination(upgradeMint(minted)!)).toBeNull();
  });
});

describe("the fiftieth state", () => {
  const heard: Array<GameEvent> = [];
  const listening = (run: () => void): ReadonlyArray<GameEvent> => {
    heard.length = 0;
    const uninstall = install(
      defineMechanic(defineSlot("ear", {}, object({})), {
        unlock: "trust-fund-kid",
        react: (state, event) => {
          heard.push(event);
          return state;
        },
      }),
    );
    run();
    uninstall();
    return heard;
  };

  it("wins once, and tells the others how long it took", () => {
    const events = listening(() => {
      const won = signAll(door());
      advance(upgradeMint(won)!, 60);
    });
    const wins = events.filter((event) => event.type === "mechanic" && event.what === "won");
    expect(wins).toHaveLength(1);
    expect(wins[0]).toMatchObject({ from: "golden-age", amount: 1800 + 25 * CREW_SECONDS });
    const named = events.filter((event) => event.type === "mechanic" && event.what === "named");
    expect(named.at(-1)).toMatchObject({ amount: DEALS.length });
  });

  it("tells the others once that the ending has been watched", () => {
    const events = listening(() => watched(watched(signAll(door()))));
    const ends = events.filter((event) => event.type === "mechanic" && event.what === "watched");
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ from: "golden-age", amount: 1800 + 25 * CREW_SECONDS });
  });

  it("wins with a building too, if that is the one that was missing", () => {
    const almost = signAll({ ...door(), gilded: THEIRS.filter((state) => state !== "Ohio") });
    expect(goldenAge.of(almost).won).toBeNull();
    const built = buyProperty(almost, "tenement")!;
    expect(built.gilded).toContain("Ohio");
    expect(goldenAge.of(built).won).not.toBeNull();
  });

  it("loads on the ending, whether or not it had been watched", () => {
    const won = signAll(door());
    expect(goldenAge.of(load(won))).toMatchObject({ seen: false, won: 1800 + 25 * CREW_SECONDS });
    expect(goldenAge.of(load(watched(won))).seen).toBe(true);
  });

  it("leaves bankruptcy as the only way on, and records the run", () => {
    const next = restart(declare(watched(signAll(door())))!);
    expect(goldenAge.of(next)).toEqual(goldenAge.initial);
    expect(next.gilded).toEqual([]);
    expect(bankruptcy.of(next).runs).toMatchObject([{ states: 50, finished: true }]);
    expect(bestTime(next)).toBe(1800 + 25 * CREW_SECONDS);
  });
});

describe("saves", () => {
  it("loads one from before there were naming rights", () => {
    const old = deserialize('{"version":3,"savedAt":5,"state":{"cash":7,"era":"golden-age"}}')!;
    expect(goldenAge.of(old.state)).toEqual(goldenAge.initial);
  });

  it("drops a deal that no longer exists", () => {
    const odd = goldenAge.put(door(), { named: ["greenland", DEALS[0]!.id] });
    expect(goldenAge.of(deserialize(serialize(odd, 5))!.state).named).toEqual([DEALS[0]!.id]);
  });
});

describe("the record", () => {
  const all = [...DEALS, ...BEATS, LAST_WORDS];

  it("rests on more than Wikipedia, every time", () => {
    for (const { sources } of all) {
      expect(sources.length).toBeGreaterThan(0);
      expect(sources.every((url) => /^https:\/\/(?!.*wikipedia)/.test(url))).toBe(true);
    }
  });

  it("fits on its plaque", () => {
    for (const { fact, joke, name: title } of DEALS) {
      expect(fact.length, title).toBeLessThanOrEqual(130);
      expect(joke.length, title).toBeLessThanOrEqual(50);
      expect(title.length, title).toBeLessThanOrEqual(18);
    }
  });
});

test("the bill lists what stuck and what fell off", () => {
  const rows = new Map(results(signAll(door())));
  expect(rows.get("THINGS WITH YOUR NAME ON")).toBe("25");
  expect(rows.get("OF THOSE, STUCK OR FELL OFF")).toBe("10 / 15");
});
