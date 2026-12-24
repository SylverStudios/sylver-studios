import { describe, expect, it, test } from "vite-plus/test";
import {
  advance,
  buyProperty,
  click,
  createGame,
  fire,
  hire,
  restart,
  upgradeMint,
} from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { emit } from "../../economy/mechanics.ts";
import { play } from "../../economy/player.ts";
import { deserialize, serialize } from "../../economy/save.ts";
import { declare } from "../bankruptcy/model.ts";
import { heat, payLawyers } from "../heat/model.ts";
import facts from "./facts.json";
import { allTime, bestTimes, faced, mostGilded, statistics, thisRun } from "./model.ts";
import { cite, rows, TABS } from "./rows.ts";

test("counts everything he does, across runs", () => {
  let state = click(click({ ...createGame(), cash: 1000 }));
  state = upgradeMint(state)!;
  state = buyProperty(state, "tenement")!;
  state = fire(hire(state, "fred-trump")!, "fred-trump")!;
  const counted = {
    ...statistics.initial,
    clicks: 2,
    minted: 1,
    bought: 1,
    hired: 1,
    fired: 1,
    flipped: 0,
  };
  expect(statistics.of(state)).toEqual(counted);
  expect(statistics.of(click(restart(state)))).toEqual({ ...counted, clicks: 3 });
});

const inEra = (era: EraId): GameState => ({
  ...createGame(),
  cash: 1e30,
  era,
  seats: [null, null, null, null],
});

test("keeps a promotion, a firing and an unpaid lawyer apart", () => {
  const second = inEra("second-term");
  const promoted = statistics.of(fire(hire(second, "kristi-noem")!, "kristi-noem")!);
  expect([promoted.promoted, promoted.fired]).toEqual([1, 0]);
  const first = inEra("first-term");
  const stiffed = statistics.of(fire(hire(first, "rudy-giuliani")!, "rudy-giuliani")!);
  expect([stiffed.stiffed, stiffed.promoted]).toEqual([1, 0]);
});

test("counts a case once, by how it ended", () => {
  const trial = { id: "documents", seconds: 9, size: 1, delays: 0 };
  const settled = payLawyers(heat.put(inEra("exile"), { heat: 50, trial }))!;
  const tally = allTime(settled);
  expect([faced(tally), tally.settled, tally.landed]).toEqual([1, 1, 0]);
});

describe("a bankruptcy", () => {
  let played = createGame();
  for (const { state } of play({ clicksPerSecond: 6, firesAfter: 3 })) {
    played = state;
    if (state.era === "first-term") {
      break;
    }
  }
  const after = restart(declare(played)!);

  it("starts this run over and forgets nothing", () => {
    expect(allTime(after)).toEqual(allTime(played));
    expect(Object.values(thisRun(after)).every((value) => value === 0)).toBe(true);
    expect(allTime(played).earned).toBe(played.lifetimeEarned);
  });

  it("counts the next run on its own, and on top of the last", () => {
    const next = advance(click(click(after)), 10);
    expect(thisRun(next).clicks).toBe(2);
    expect(thisRun(next).seconds).toBeCloseTo(10);
    expect(allTime(next).clicks).toBe(allTime(played).clicks + 2);
    expect(allTime(next).seconds).toBeCloseTo(played.seconds + 10);
  });

  it("adds up over a second one, and through a save", () => {
    const twice = restart(declare({ ...advance(click(after), 5), era: "casinos" })!);
    expect(allTime(twice).clicks).toBe(allTime(played).clicks + 1);
    expect(allTime(twice).seconds).toBeCloseTo(played.seconds + 5);
    expect(allTime(deserialize(serialize(twice, 0))!.state)).toEqual(allTime(twice));
  });

  it("remembers the most states, and calls no run finished before all fifty", () => {
    const gilded = ["Ohio", "Iowa"];
    const over = restart(declare({ ...createGame(), era: "casinos", seconds: 900, gilded })!);
    expect(mostGilded(over)).toBe(2);
    expect(bestTimes(over)).toEqual([]);
  });
});

test("reads a save from before there was so much to count", () => {
  const old = { clicks: 7, minted: 1, bought: 2, hired: 3, fired: 1, flipped: 1 };
  const save = { version: 3, savedAt: 0, state: { cash: 5, mechanics: { statistics: old } } };
  const { state } = deserialize(JSON.stringify(save))!;
  expect(statistics.of(state)).toEqual({ ...statistics.initial, ...old });
  expect(thisRun(state).clicks).toBe(7);
});

test("hears that something got away", () => {
  const missed = emit(createGame(), { type: "mechanic", from: "visitors", what: "missed" });
  expect(statistics.of(missed).missed).toBe(1);
});

test("puts something true, with a source, next to every number", () => {
  const all = TABS.flatMap((tab) => rows(tab, createGame()));
  expect(all.length).toBeGreaterThan(25);
  for (const { label, remark, fact } of all) {
    expect(remark, label).not.toMatch(/NaN|Infinity|undefined/);
    expect(cite(fact), label).toMatch(/\d{4}, [A-Z0-9.-]+$/);
  }
  const used = new Set(all.map(({ fact }) => fact.text));
  expect(facts.filter(({ text }) => !used.has(text))).toEqual([]);
});
