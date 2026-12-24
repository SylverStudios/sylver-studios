import { describe, expect, it } from "vite-plus/test";
import { advance, click, createGame, rates, restart } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { ERAS } from "../../economy/eras.ts";
import { install } from "../../economy/mechanics.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { object } from "valibot";
import { play } from "../../economy/player.ts";
import { deserialize, serialize } from "../../economy/save.ts";
import { factsOf, quoteFor, VISITORS, visitorsIn } from "./visitors.ts";
import model, { arrive, crossing, press } from "./model.ts";
import { CARDS, FLUSHES, PENGUINS, RULES } from "./rules.ts";
import { FIRST_WAIT, visitors, WALL } from "./slot.ts";
import { notices, tag, visitorTip } from "./words.ts";

const NOON = 12;
const LATE = 2;

const during = (era: EraId, patch: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  era,
  cash: 1_000_000,
  mintTier: 6,
  cabinet: { "fred-trump": { level: 3, earned: 0, served: 40, away: 0 } },
  seats: ["fred-trump", null],
  ...patch,
});
const meet = (id: string, state = during(eraOf(id))): GameState => arrive(state, id);
const eraOf = (id: string): EraId => ERAS.find((era) => factsOf(id).eras.includes(era.id))!.id;
const pressed = (state: GameState, times: number, choice = 0): GameState =>
  Array.from({ length: times }).reduce<GameState>(
    (current) => press(current, choice, NOON) ?? current,
    state,
  );
const gone = (state: GameState): GameState => advance(state, 60);
const told = (state: GameState) => visitors.of(state).told;

describe("what crosses the screen", () => {
  it("has a rule, a label and a source for every visitor, and nothing else", () => {
    expect([...RULES.keys()].toSorted()).toEqual(VISITORS.map(({ id }) => id).toSorted());
    for (const { id, fact, sources, quotes } of VISITORS) {
      expect(visitorTip(id).body, id).not.toBe("");
      expect(tag(id, 0, 0), id).not.toBe("");
      expect(fact, id).not.toBe("");
      expect(sources.length, id).toBeGreaterThan(0);
      for (const url of [...sources, ...quotes.map((quote) => quote.url)]) {
        expect(url, id).toMatch(/^https:/);
      }
    }
  });

  it("starts in the casinos, after a while", () => {
    expect(crossing(advance(during("trust-fund-kid"), 500))).toBeNull();
    const state = during("casinos");
    expect(crossing(advance(state, FIRST_WAIT - 1))).toBeNull();
    let later = state;
    for (let i = 0; i < FIRST_WAIT + 1; i++) {
      later = advance(later, 1);
    }
    expect(crossing(later)).not.toBeNull();
  });

  it("shows everything from the era before anything twice", () => {
    for (const { id: era } of ERAS.slice(1)) {
      const all = visitorsIn(era).map(({ id }) => id);
      let state = during(era);
      const met = all.map(() => {
        state = arrive(state);
        return visitors.of(state).now;
      });
      expect(new Set(met), era).toEqual(new Set(all));
      const last = met.at(-1);
      expect(visitors.of(arrive(state)).now, era).not.toBe(last);
    }
  });

  it("waits while nobody is watching, and does not slow the time away", () => {
    const state = meet("windmill");
    const away = advance(state, 8 * 3600, { watching: false });
    expect(crossing(away)?.progress).toBe(0);
  });

  it("stands still behind a card, and then has the time it had left", () => {
    const met = advance(meet("windmill"), 4);
    const { left } = visitors.of(met);
    const waited = advance(visitors.put(met, { behind: true }), 60);
    const after = visitors.put(waited, { behind: false });
    expect(visitors.of(after)).toMatchObject({ now: "windmill", left });
    expect(crossing(advance(after, left - 0.1))?.id).toBe("windmill");
    expect(crossing(advance(after, left + 0.1))).toBeNull();
  });

  it("sends nobody while a card is in the way, and picks the wait up where it was", () => {
    const soon = visitors.put(during("casinos"), { wait: 5, behind: true });
    const after = advance(soon, 60);
    expect(visitors.of(after)).toMatchObject({ now: null, wait: 5 });
    expect(crossing(advance(visitors.put(after, { behind: false }), 5.1))).not.toBeNull();
  });

  it("costs nothing to miss, except where that is the joke", () => {
    const costly = VISITORS.map(({ id }) => id).filter((id) => {
      const missed = gone(meet(id));
      return told(missed)?.good === false;
    });
    expect(costly.toSorted()).toEqual(["eagle", "served"]);
  });

  it("survives a save", () => {
    const state = pressed(meet("toilet"), 3);
    const back = deserialize(serialize(state, 0))?.state;
    expect(back && visitors.of(back)).toEqual(visitors.of(state));
  });

  it("keeps what has been seen through bankruptcy, but not what is on the wall", () => {
    const after = visitors.of(restart(pressed(meet("time-cover"), 1)));
    expect(after).toMatchObject({ wall: 0, now: null, caught: { "time-cover": 1 } });
  });
});

describe("each one does something else", () => {
  it("pays 13 cents, and does not round it up", () => {
    const state = meet("thirteen-cents");
    expect(pressed(state, 1).cash - state.cash).toBeCloseTo(0.13);
  });

  it("takes several swats, and is only over at the last", () => {
    const twice = pressed(meet("served"), 2);
    expect(crossing(twice)?.id).toBe("served");
    expect(crossing(pressed(twice, 1))).toBeNull();
  });

  it("lowers income while the windmill turns, and stops when it does", () => {
    const calm = during("exile");
    const windy = meet("windmill", calm);
    expect(rates(windy).perSecond).toBeCloseTo(rates(calm).perSecond * 0.75);
    expect(rates(pressed(windy, 4)).perSecond).toBeCloseTo(rates(calm).perSecond);
  });

  it("pays better for the battery than the shark", () => {
    const state = meet("shark");
    expect(rates(pressed(state, 1, 1)).perSecond).toBeCloseTo(rates(state).perSecond * 6);
    expect(pressed(state, 1, 0).cash).toBeLessThan(state.cash);
  });

  it("gives extra points only in order", () => {
    const state = meet("five-words");
    const right = CARDS.reduce((current, _, card) => press(current, card, NOON)!, state);
    const wrong = press(press(state, 0, NOON)!, 3, NOON)!;
    expect(told(right)?.pay).toBeGreaterThan(told(wrong)!.pay * 5);
    expect(crossing(wrong)).toBeNull();
  });

  it("taxes each penguin once", () => {
    const one = press(meet("penguins"), 2, NOON)!;
    expect(press(one, 2, NOON)).toBeNull();
    const all = [0, 1, 3, 4].reduce((current, i) => press(current, i, NOON)!, one);
    expect(visitors.of(all).caught.penguins).toBe(1);
    expect(PENGUINS).toBe(5);
  });

  it("wants the five million back, but only what is left of it", () => {
    const state = during("apprentice", { cash: 10, seats: [null, null] });
    const lent = pressed(meet("orangutan", state), 1);
    expect(lent.cash).toBeGreaterThan(1000);
    expect(gone(lent).cash).toBeCloseTo(10);
    expect(gone({ ...lent, cash: 5 }).cash).toBe(0);
  });

  it("stops everything for three seconds, and then runs at three times the speed", () => {
    const state = meet("un-escalator");
    const stopped = pressed(state, 1);
    expect(rates(stopped).perSecond).toBe(0);
    expect(rates(advance(stopped, 3.1)).perSecond).toBeCloseTo(rates(state).perSecond * 3);
    expect(rates(advance(stopped, 19)).perSecond).toBeCloseTo(rates(state).perSecond);
  });

  it("clicks for him while the autopen runs", () => {
    const state = pressed(meet("autopen"), 1);
    expect(advance(state, 20).clicks - state.clicks).toBe(80);
  });

  it("sends the next story at once, and pays double for it", () => {
    const called = pressed(meet("john-barron"), 1);
    expect(crossing(advance(advance(called, 6.1), 0.1))).not.toBeNull();
    const plain = meet("pizza");
    const leaked = arrive(called, "pizza");
    expect(told(pressed(leaked, 1, 1))!.pay).toBeCloseTo(told(pressed(plain, 1, 1))!.pay * 2);
    expect(visitors.of(pressed(leaked, 1, 1)).leaked).toBe(false);
  });

  it("fills the wall and then sells the rest", () => {
    let state = during("first-term");
    for (let i = 0; i < WALL.most + 2; i++) {
      state = pressed(meet("time-cover", state), 1);
    }
    expect(visitors.of(state).wall).toBe(WALL.most);
    expect(told(state)?.pay).toBeGreaterThan(0);
  });

  it("makes the whole Cabinet loyal again", () => {
    const state = during("second-term");
    expect(pressed(meet("jesus", state), 1).cabinet["fred-trump"]?.served).toBe(0);
  });

  it("gives someone in the Cabinet a level for the shoes", () => {
    expect(pressed(meet("shoes"), 1).cabinet["fred-trump"]?.level).toBe(4);
  });

  it("turns Florida gold", () => {
    expect(pressed(meet("statue"), 1).gilded).toContain("Florida");
  });

  it("goes in whether he touches it or not", () => {
    const state = meet("golf-ball", during("exile", { seats: [null, null] }));
    expect(told(gone(state))?.pay).toBe(told(pressed(state, 1))?.pay);
  });

  it("is worth more clicks after midnight", () => {
    const state = meet("fifty-five");
    const clicked = (hour: number): number => press(state, 0, hour)!.clicks;
    expect([clicked(NOON), clicked(LATE)]).toEqual([20, 55]);
  });

  it("says so wherever it changes the money for a while", () => {
    for (const id of [
      "short-fingers",
      "home-alone",
      "sixty-eight",
      "sharpie-map",
      "un-escalator",
    ]) {
      const said = notices(pressed(meet(id), 1));
      expect(said, id).toHaveLength(1);
      expect(said[0]!.tip.body, id).not.toBe("");
    }
  });
});

it("tells Heat what cools it and what does not", () => {
  const heard: Array<string> = [];
  const undo = install(
    defineMechanic(defineSlot("heat-ear", {}, object({})), {
      unlock: "casinos",
      react(state, event) {
        if (event.type === "mechanic" && event.from === "visitors") {
          heard.push(`${event.what} ${event.amount ?? ""}`.trim());
        }
        return state;
      },
    }),
  );
  pressed(meet("toilet"), FLUSHES);
  gone(meet("served"));
  undo();
  expect(heard).toEqual(["cooled 2", "caught", "heated 1", "missed"]);
});

describe("quotes", () => {
  it("come from the era or before it, if he had said anything by then", () => {
    for (let times = 0; times < 6; times++) {
      expect(quoteFor(factsOf("windmill"), "apprentice", times)?.said).toBe("2012-08-24");
    }
    expect(quoteFor(factsOf("orb"), "first-term", 0)).toBeNull();
  });

  it("change each time", () => {
    const texts = [0, 1, 2].map((times) => quoteFor(factsOf("shark"), "exile", times)?.text);
    expect(new Set(texts).size).toBe(3);
  });
});

/** Set aside for SYL-128: the eras are too short for eight visitors now. Back when the length is settled. */
it.skip("is played by the simulated player, who catches most of what comes", () => {
  const start = visitors.put(createGame(), { seed: 7 });
  for (const { seconds, state } of play({ clicksPerSecond: 5, firesAfter: 3, start })) {
    const caught = Object.keys(visitors.of(state).caught).length;
    if (caught >= 8) {
      return;
    }
    expect(state.era, `${caught} caught`).not.toBe("golden-age");
    expect(seconds, `${caught} caught`).toBeLessThan(3600);
  }
});

const orderFor = (seed: number): string => {
  let state = visitors.put({ ...createGame(), era: "first-term" }, { seed });
  for (let i = 0; i < 8; i++) {
    state = visitors.put(arrive(state), { now: null });
  }
  return visitors.of(state).seen.join();
};

it("comes in a different order in a different game", () => {
  expect(orderFor(7)).toBe(orderFor(7));
  expect(new Set([1, 2, 3, 4].map(orderFor)).size).toBe(4);
});

it("does not mistake a click on him for a click on them", () => {
  const state = meet("escalator");
  expect(crossing(click(state))?.id).toBe("escalator");
  expect(model.slot.id).toBe("visitors");
});
