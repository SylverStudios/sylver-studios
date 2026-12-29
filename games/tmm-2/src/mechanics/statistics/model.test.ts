import { person } from "../../economy/cronies.ts";
import { describe, expect, it, test } from "vite-plus/test";
import {
  advance,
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
import { deserialize, serialize } from "../../economy/save.ts";
import { buy } from "../works/model.ts";
import { thingOf } from "../works/things.ts";
import facts from "./facts.json";
import { allTime, statistics, thisRun } from "./model.ts";
import { cite, rows, TABS } from "./rows.ts";

test("counts everything he does, across runs", () => {
  let state = click(click({ ...createGame(), cash: 1000 }));
  state = upgradeMint(state)!;
  state = buy(state, thingOf("shore-haven"))!;
  state = advance(hire(state, "fred-trump")!, person("fred-trump").shelfLife);
  state = fire(state, "fred-trump")!;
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
  expect(statistics.of(click(restart(state)))).toMatchObject({
    ...counted,
    clicks: 3,
    before: { clicks: 2 },
  });
});

const inEra = (era: EraId): GameState => ({
  ...createGame(),
  cash: 1e30,
  era,
});

describe("starting over", () => {
  const played = advance(click(click(upgradeMint(inEra("first-term"))!)), 100);
  const after = restart(played);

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
    const twice = restart(advance(click(after), 5));
    expect(allTime(twice).clicks).toBe(allTime(played).clicks + 1);
    expect(allTime(twice).seconds).toBeCloseTo(played.seconds + 5);
    expect(allTime(deserialize(serialize(twice, 0))!.state)).toEqual(allTime(twice));
  });
});

test("hears that something got away", () => {
  const missed = emit(createGame(), { type: "mechanic", from: "visitors", what: "missed" });
  expect(statistics.of(missed).missed).toBe(1);
});

test("puts something true, with a source, next to every number", () => {
  const all = TABS.flatMap((tab) => rows(tab, createGame()));
  expect(all.length).toBe(14);
  for (const { label, remark, fact } of all) {
    expect(remark, label).not.toMatch(/NaN|Infinity|undefined/);
    expect(cite(fact), label).toMatch(/\d{4}, [A-Z0-9.-]+$/);
  }
  const used = new Set(all.map(({ fact }) => fact.text));
  expect(facts.filter(({ text }) => !used.has(text))).toEqual([]);
});
