import { person, stayOf } from "../../economy/cabinet.ts";
import { existsSync } from "node:fs";
import { describe, expect, it, test } from "vite-plus/test";
import mapData from "../../content/us-map.json";
import { PROPERTIES } from "../../economy/balance.ts";
import type { PropertyId } from "../../economy/balance.ts";
import {
  advance,
  buyProperty,
  click,
  closeEra,
  createGame,
  fire,
  hire,
  restart,
  upgradeMint,
  upgradeProperty,
} from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { ERAS } from "../../economy/eras.ts";
import { emit } from "../../economy/mechanics.ts";
import { catchUp, deserialize, serialize } from "../../economy/save.ts";
import { declare } from "../bankruptcy/model.ts";
import { arrive, press } from "../visitors/model.ts";
import { PENGUINS } from "../visitors/rules.ts";
import { DEALS, goldenAge, name } from "../golden-age/model.ts";
import { launch } from "../grift/model.ts";
import { heat, payLawyers, raise, shout, startShouting } from "../heat/model.ts";
import { post, posting } from "../posting/model.ts";
import { statistics } from "../statistics/model.ts";
import { ACHIEVEMENTS } from "./list.ts";
import { announced, date, earnedCount, isEarned, read } from "./model.ts";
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
/** Somebody at work, `past` seconds after the chance to fire them has come. */
const sweating = (id: string, era: EraId, past = 0, from = rich(era)): GameState => ({
  ...from,
  cabinet: { [id]: { served: stayOf(person(id), era) + past } },
  working: [id],
});
const leaves = (id: string, era: EraId) => () => tick(sweating(id, era), 30);
const buys = (id: PropertyId) => () => buyProperty(rich(PROPERTIES[id].opens), id);
const catches =
  (id: string, era: EraId, choice = 0) =>
  () =>
    press(arrive(rich(era), id), choice, 12);
const launches = (id: string, era: EraId) => (): GameState | null =>
  launch({ ...rich(era), lifetimeEarned: 1e30 }, id);
const clicked = (times: number) => (): GameState =>
  click(statistics.put(counting(createGame()), { clicks: times - 1 }));

/** Puts one big case in front of him. */
const tried = (id: string, era: EraId, patch: Partial<GameState> = {}): GameState =>
  heat.put(rich(era, { lifetimeEarned: 1e9, ...patch }), {
    heat: 100,
    trial: { id, seconds: 1, size: 1, delays: 0 },
    tried: [id],
  });
const lands = (id: string, era: EraId, patch: Partial<GameState> = {}): GameState =>
  tick(tried(id, era, patch), 1.5);

const filed = (times: number): GameState => {
  let state = rich("casinos");
  for (let i = 1; i < times; i++) {
    state = { ...restart(declare(state)!), era: "casinos" };
  }
  return declare(state)!;
};
const gilded = (): GameState => ({ ...rich("golden-age"), gilded: mapData.states });

/** The least that really earns each one, played through the game's own rules. */
const WAYS = new Map<string, () => GameState | null>(
  Object.entries({
    "self-made": clicked(295),
    "first-in-his-class": () =>
      emit(counting(createGame()), { type: "mechanic", from: "statistics", what: "opened" }),
    countersue: () => hire(hire(rich(), "fred-trump")!, "roy-cohn"),
    "reduce-reuse-re-nail": () => {
      let state = rich();
      for (let i = 0; i < 5; i++) {
        state = buyProperty(state, "tenement")!;
      }
      return upgradeProperty(state, "tenement");
    },
    "a-small-loan": () => sweating("fred-trump", "trust-fund-kid"),
    "john-barron": leaves("john-barron", "trust-fund-kid"),
    "city-money": buys("grand-hyatt"),
    "cheese-sandwiches": () => closeEra(rich()),
    "artistic-merit": () => closeEra(rich()),
    "millionaire-at-eight": () => ({
      ...counting(createGame()),
      lifetimeEarned: 1e6,
      seconds: 470,
    }),
    "eighth-wonder": buys("casino"),
    "nose-first": buys("shuttle"),
    "thirteen-cents": catches("thirteen-cents", "casinos"),
    "floor-68": () => {
      let state = rich();
      for (let i = 0; i < 58; i++) {
        state = buyProperty(state, "tenement")!;
      }
      return state;
    },
    "used-to-winning": () => filed(1),
    "the-analyst-was-right": () => declare(tick(buyProperty(rich("casinos"), "casino")!, 50)),
    "six-times": () => filed(6),
    "musty-carpet": () => closeEra(rich("casinos")),
    "not-his-building": buys("licensed"),
    "goat-farmer": buys("golf"),
    "force-majeure": buys("chicago"),
    "almost-no-steaks": launches("trump-steaks", "apprentice"),
    "not-an-orangutan": catches("orangutan", "apprentice"),
    "with-a-squeegee": () => closeEra(rich("apprentice")),
    "fifty-dollars-a-cheer": buys("rally"),
    "virtually-impenetrable": buys("wall"),
    "own-landlord": buys("dc-hotel"),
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
    "perfect-call": () => {
      const next = heat.put(rich("first-term"), { tried: ["trump-university"] });
      return raise(next, 100);
    },
    "total-exoneration": () => {
      let state = startShouting(tried("impeachment-1", "first-term"))!;
      for (let i = 0; i < 40; i++) {
        state = shout(state)!;
      }
      return tick(state, 6);
    },
    graduate: () => payLawyers(tried("trump-university", "first-term")),
    "four-thousand-lawsuits": () =>
      lands("impeachment-1", "first-term", {
        mechanics: { heat: { ...heat.initial, settled: 10, buried: 9 } },
      }),
    hamberders: catches("hamberders", "first-term"),
    "fall-guy": leaves("allen-weisselberg", "exile"),
    "in-the-mail": () => fire(sweating("rudy-giuliani", "first-term"), "rudy-giuliani"),
    landscaped: () => closeEra(rich("first-term")),
    "boxes-on-the-stage": buys("mar-a-lago"),
    petfinder: () => closeEra(rich("first-term")),
    fundamentals: buys("truth-social"),
    "never-surrender": () =>
      launch({ ...tick(lands("georgia-mugshot", "exile"), 60), lifetimeEarned: 1e30 }, "watches"),
    "printed-in-hangzhou": launches("bible", "exile"),
    "thirty-four": () => lands("hush-money", "exile"),
    "ten-days-before": () => closeEra(tried("documents", "exile")),
    "beautiful-blue-eyes": () => tick(lands("hush-money", "exile"), 9),
    "shark-or-battery": catches("shark", "exile", 1),
    "one-more-than-we-have": clicked(11_780),
    "a-dollar-in-damages": () =>
      lands("civil-fraud", "exile", {
        cash: 1,
        properties: buyProperty(rich("exile"), "mar-a-lago")!.properties,
        lifetimeEarned: 1e30,
      }),
    "ten-percent-on-penguins": () => {
      let state = arrive(rich("second-term"), "penguins");
      for (let i = 0; i < PENGUINS; i++) {
        state = press(state, i, 12)!;
      }
      return state;
    },
    "sold-at-the-top": () => tick(launches("meme-coin", "second-term")()!, 30),
    "one-approved": buys("gold-card"),
    "stupid-escalator": catches("un-escalator", "second-term"),
    "half-a-scaramucci": () => fire(sweating("roy-cohn", "casinos", 4), "roy-cohn"),
    "seventeen-seventy-six": () => payLawyers(tried("epstein", "second-term")),
    "biggest-fan": buys("ballroom"),
    "no-such-job": leaves("kristi-noem", "second-term"),
    "my-name-is-on-it": () => name(rich("golden-age"), DEALS[0]!.id),
    "two-dollars-and-forty-four-cents": () => upgradeMint(rich("golden-age", { mintTier: 9 })),
    "a-fifth-head": () => {
      const before = DEALS.slice(
        0,
        DEALS.findIndex(({ id }) => id === "rushmore"),
      );
      const state = goldenAge.put(rich("golden-age"), { named: before.map(({ id }) => id) });
      return name(state, "rushmore");
    },
    claims: clicked(30_573),
    "not-heaven-bound": () => {
      const almost = goldenAge.put({ ...gilded(), gilded: mapData.states.slice(1) }, { crew: 0 });
      return emit({ ...almost, gilded: mapData.states }, { type: "mint" });
    },
    again: () => restart(declare(gilded())!),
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
    const again = tick(emit(tick(told, 1), { type: "mint" }), 1);
    expect(achievements.of(again).fresh).not.toContain(id);
    expect(achievements.of(again).earned[id]).toBe(1234);
  });
});

test("nobody gets one for nothing", () => {
  const quiet = tick(click(counting(createGame())), 60);
  expect(earnedCount(quiet)).toBe(0);
  expect(earnedCount(tick(rich("golden-age", { gilded: [] }), 1))).toBeLessThan(8);
});

describe("the ones that are easy to get wrong", () => {
  it("only fires somebody in five seconds if the chance has only just come", () => {
    const late = fire(sweating("roy-cohn", "casinos", 6), "roy-cohn")!;
    expect(isEarned(late, "half-a-scaramucci")).toBe(false);
  });

  it("wakes him up with a click", () => {
    const court = lands("hush-money", "exile");
    expect(isEarned(tick(click(tick(court, 5)), 5), "beautiful-blue-eyes")).toBe(false);
  });

  it("does not count a casino from the run before", () => {
    const soon = declare(tick(buyProperty(rich("casinos"), "casino")!, 70))!;
    expect(isEarned(soon, "the-analyst-was-right")).toBe(false);
    const next = { ...restart(soon), era: "casinos" as const };
    expect(isEarned(declare(next)!, "the-analyst-was-right")).toBe(false);
  });

  it("does not give sandwiches to anyone who improved something", () => {
    let state = rich();
    for (let i = 0; i < 5; i++) {
      state = buyProperty(state, "tenement")!;
    }
    expect(isEarned(closeEra(upgradeProperty(state, "tenement")!)!, "cheese-sandwiches")).toBe(
      false,
    );
  });
});

/** A save from before there were achievements. */
const old = (): string => {
  const { mechanics: _, ...run } = buyProperty(
    buyProperty(rich("exile", { mintTier: 9 }), "casino")!,
    "wall",
  )!;
  return JSON.stringify({
    version: 3,
    savedAt: 1000,
    state: {
      ...run,
      cabinet: { "fred-trump": { level: 20 } },
      mechanics: {
        statistics: { clicks: 5000 },
        visitors: { caught: { hamberders: 2 } },
        heat: { landed: 1, tried: ["impeachment-1"] },
      },
    },
  });
};

describe("saves and bankruptcy", () => {
  it("gives an old save what it has plainly done, without a storm", () => {
    const state = tick(deserialize(old())!.state);
    const { earned, fresh, unread, backdated } = achievements.of(state);
    const ids = "self-made eighth-wonder virtually-impenetrable hamberders perfect-call";
    for (const id of [...ids.split(" "), "artistic-merit", "musty-carpet", "landscaped"]) {
      expect(earned[id], id).toBe(0);
    }
    expect(fresh).toEqual([]);
    expect(unread).toEqual([]);
    expect(backdated).toBe(Object.keys(earned).length);
    expect(date(state, 5)).toBeNull();
    expect(achievements.of(tick(state, 1)).fresh).toEqual([]);
  });

  it("says so only once", () => {
    const state = tick(deserialize(old())!.state);
    const said = achievements.put(state, { backdated: 0 });
    expect(achievements.of(tick(deserialize(serialize(said, 5))!.state)).backdated).toBe(0);
  });

  it("announces what was earned while the game was closed", () => {
    const save = serialize(rich("casinos", { lifetimeEarned: 5 }), 1000);
    const { state } = deserialize(save)!;
    const away = catchUp(heat.put(state, {}), 1000, 61_000).state;
    expect(earnedCount(state)).toBe(0);
    expect(achievements.of(away).fresh).toEqual(["artistic-merit"]);
    expect(achievements.of(away).backdated).toBe(0);
  });

  it("keeps them, and the queue, through a bankruptcy", () => {
    const before = declare(rich("casinos"))!;
    const after = restart(before);
    expect(achievements.of(after).fresh).toContain("used-to-winning");
    expect(achievements.of(after).earned).toEqual(achievements.of(before).earned);
    const back = deserialize(serialize(after, 5))!.state;
    expect(achievements.of(back)).toEqual(achievements.of(after));
    expect(read(after)).not.toBeNull();
    expect(read(read(after)!)).toBeNull();
  });

  it("drops anything this version does not have", () => {
    const save = `{"version":3,"savedAt":5,"state":{"mechanics":{"achievements":{"earned":{"modesty":5,"countersue":7},"fresh":["modesty"]}}}}`;
    const { earned, fresh } = achievements.of(deserialize(save)!.state);
    expect(earned).toEqual({ countersue: 7 });
    expect(fresh).toEqual([]);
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

  it("has some for every era and every property", () => {
    for (const { id } of ERAS) {
      expect(ACHIEVEMENTS.filter(({ era }) => era === id).length, id).toBeGreaterThanOrEqual(6);
    }
    for (const { id } of Object.values(PROPERTIES)) {
      const first =
        id === "tenement" ? WAYS.get("reduce-reuse-re-nail")!()! : tick(buys(id)()!, 0.1);
      expect(earnedCount(first), id).toBeGreaterThan(
        earnedCount(tick(rich(PROPERTIES[id].opens), 0.1)),
      );
    }
  });

  it("keeps a handful secret", () => {
    const hidden = ACHIEVEMENTS.filter((each) => each.hidden).length;
    expect(hidden).toBeGreaterThanOrEqual(5);
    expect(hidden).toBeLessThanOrEqual(10);
  });
});
