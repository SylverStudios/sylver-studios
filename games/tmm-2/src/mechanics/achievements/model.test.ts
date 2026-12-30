import { person, sweatFor } from "../../economy/cronies.ts";
import { existsSync } from "node:fs";
import { describe, expect, it, test } from "vite-plus/test";
import {
  advance,
  click,
  createGame,
  cronyOf,
  DOZE,
  fire,
  hire,
  moveOn,
  restart,
} from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { ERAS } from "../../economy/eras.ts";
import { emit } from "../../economy/mechanics.ts";
import { deserialize, serialize } from "../../economy/save.ts";
import { arrive, press } from "../visitors/model.ts";
import { post, posting } from "../posting/model.ts";
import { statistics } from "../statistics/model.ts";
import { ACHIEVEMENTS } from "./list.ts";
import { announced, date, earnedCount, isEarned } from "./model.ts";
import { achievements } from "./slot.ts";
import { TRIGGERS } from "./triggers.ts";

/** A game that has been going since there were achievements. */
const counting = (state: GameState): GameState => achievements.put(state, {});

/** Somebody with money to burn, at the start of an era. */
const rich = (era: EraId = "trust-fund-kid", patch: Partial<GameState> = {}): GameState =>
  counting({
    ...createGame(),
    cash: 1e30,
    era,
    eraStarts: ERAS.slice(0, ERAS.findIndex(({ id }) => id === era) + 1).map(() => 0),
    seconds: 1000,
    ...patch,
  });

const tick = (state: GameState, seconds = 0.1): GameState => advance(state, seconds);
/** Somebody at work, `past` seconds after they have turned. */
const sweating = (id: string, era: EraId, past = 0, from = rich(era)): GameState => ({
  ...from,
  cronies: { [id]: { ...cronyOf(from, id), served: person(id).shelfLife + past } },
  working: [id],
});
const served = (id: string, era: EraId, seconds: number): GameState =>
  sweating(id, era, seconds - person(id).shelfLife);
const leaves = (id: string, era: EraId) => () => tick(sweating(id, era), sweatFor(person(id)));
const catches =
  (id: string, era: EraId, choice = 0) =>
  () =>
    press(arrive(rich(era), id), choice);
const clicked = (times: number) => (): GameState =>
  click(statistics.put(counting(createGame()), { clicks: times - 1 }));

/** The least that really earns each one, played through the game's own rules. */
const WAYS = new Map<string, () => GameState | null>(
  Object.entries({
    "self-made": clicked(295),
    "first-in-his-class": () =>
      emit(counting(createGame()), { type: "mechanic", from: "statistics", what: "opened" }),
    countersue: () => hire(hire(rich(), "fred-trump")!, "roy-cohn"),
    "a-small-loan": () => sweating("fred-trump", "trust-fund-kid"),
    "john-barron": leaves("john-barron", "trust-fund-kid"),
    "cheese-sandwiches": () => moveOn(rich()),
    "artistic-merit": () => moveOn(rich()),
    "millionaire-at-eight": () => ({
      ...counting(createGame()),
      lifetimeEarned: 1e6,
      seconds: 890,
    }),
    "thirteen-cents": catches("thirteen-cents", "casinos"),
    "musty-carpet": () => moveOn(rich("casinos")),
    "not-an-orangutan": catches("orangutan", "apprentice"),
    "with-a-squeegee": () => moveOn(rich("apprentice")),
    covfefe: () => post(posting.put(rich("first-term"), { typed: 140 }), 0),
    "learned-it-from-a-tweet": () =>
      fire(
        sweating(
          "steve-bannon",
          "first-term",
          0,
          post(posting.put(rich("first-term"), { typed: 140 }), 12)!,
        ),
        "steve-bannon",
      ),
    "one-scaramucci": leaves("anthony-scaramucci", "first-term"),
    hamberders: catches("hamberders", "first-term"),
    "fall-guy": leaves("allen-weisselberg", "exile"),
    "in-the-mail": () => fire(sweating("rudy-giuliani", "first-term"), "rudy-giuliani"),
    landscaped: () => moveOn(rich("first-term")),
    petfinder: () => moveOn(rich("first-term")),
    "beautiful-blue-eyes": () => tick(click(createGame()), DOZE.after),
    "shark-or-battery": catches("shark", "exile", 1),
    "one-more-than-we-have": clicked(11_780),
    "half-a-scaramucci": () => fire(served("roy-cohn", "casinos", 4), "roy-cohn"),
    "no-such-job": leaves("kristi-noem", "second-term"),
    claims: clicked(30_573),
    "smallest-of-its-kind": () =>
      emit(counting(createGame()), { type: "mechanic", from: "achievements", what: "moth" }),
  }),
);

describe("every achievement", () => {
  it("has a trigger, and a way to pull it", () => {
    const ids = ACHIEVEMENTS.map(({ id }) => id).toSorted();
    expect([...TRIGGERS.keys()].toSorted()).toEqual(ids);
    expect([...WAYS.keys()].toSorted()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(ACHIEVEMENTS.map(({ id }) => id))("%s is earned by playing, and once", (id) => {
    const done = WAYS.get(id)!();
    expect(done, "the check bounced").not.toBeNull();
    const state = tick(done!);
    expect(isEarned(state, id)).toBe(true);
    expect(achievements.of(state).fresh.filter((each) => each === id)).toEqual([id]);

    const told = announced(date(state, 1234)!, achievements.of(state).fresh);
    expect(achievements.of(told).earned[id]).toBe(1234);
    const again = tick(emit(tick(told, 1), { type: "click" }), 1);
    expect(achievements.of(again).fresh).not.toContain(id);
    expect(achievements.of(again).earned[id]).toBe(1234);
  });
});

test("nobody gets one for nothing", () => {
  const quiet = tick(click(counting(createGame())), DOZE.after - 1);
  expect(earnedCount(quiet)).toBe(0);
  expect(earnedCount(tick(rich("second-term"), 1))).toBeLessThan(8);
});

describe("the ones that are easy to get wrong", () => {
  it("only fires somebody in five seconds if the chance has only just come", () => {
    const late = fire(served("roy-cohn", "casinos", 6), "roy-cohn")!;
    expect(isEarned(late, "half-a-scaramucci")).toBe(false);
  });
});

describe("saves and starting over", () => {
  it("keeps them, and the queue, when he starts over", () => {
    const before = tick(rich("casinos"));
    const after = restart(before);
    expect(achievements.of(after).fresh).toContain("artistic-merit");
    expect(achievements.of(after).earned).toEqual(achievements.of(before).earned);
    const back = deserialize(serialize(after, 5))!.state;
    expect(achievements.of(back)).toEqual(achievements.of(after));
  });

  it("drops anything it does not have", () => {
    const shelf = {
      earned: { modesty: 5, countersue: 7 },
      fresh: ["modesty"],
      unopened: ["modesty"],
    };
    const save = serialize({ ...createGame(), mechanics: { achievements: shelf } }, 5);
    expect(achievements.of(deserialize(save)!.state)).toEqual({
      earned: { countersue: 7 },
      fresh: [],
      unopened: [],
    });
  });
});

describe("what the gallery says", () => {
  it("has a source for every fact, and a picture", () => {
    for (const { id, fact, sources, art, era, hint } of ACHIEVEMENTS) {
      expect(sources.length, id).toBeGreaterThan(0);
      expect(sources.every((url) => url.startsWith("https://"))).toBe(true);
      expect(fact.length, id).toBeLessThanOrEqual(215);
      expect(hint.length, id).toBeLessThanOrEqual(70);
      expect(
        ERAS.some((each) => each.id === era),
        id,
      ).toBe(true);
      const file = new URL(`../../../public/art/${art}.png`, import.meta.url);
      expect(existsSync(file), art).toBe(true);
    }
  });

  it("has some for every era", () => {
    for (const { id } of ERAS) {
      expect(ACHIEVEMENTS.filter(({ era }) => era === id).length, id).toBeGreaterThan(0);
    }
  });

  it("keeps a handful secret", () => {
    expect(ACHIEVEMENTS.filter(({ hidden }) => hidden).length).toBeGreaterThan(2);
  });
});
