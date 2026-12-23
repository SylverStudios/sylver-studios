import { describe, expect, it } from "vite-plus/test";
import { PROPERTIES } from "./balance.ts";
import {
  AWAY_SECONDS,
  calledBy,
  isAround,
  PEOPLE,
  person,
  seatsIn,
  SEVERANCE,
  SWEAT_SECONDS,
  TRANSITION,
  TROUBLE,
  UNPAID,
} from "./cabinet.ts";
import {
  addEffect,
  advance,
  applicants,
  boost,
  click,
  closeEra,
  createGame,
  estate,
  fire,
  hire,
  member,
  nextUpgrade,
  propertyPrice,
  purchases,
  rates,
  secondsLeft,
  severance,
  standing,
} from "./economy.ts";
import type { GameState, Member } from "./economy.ts";
import { era, ERAS, eraIndex } from "./eras.ts";
import type { EraId } from "./eras.ts";
import type { GameEvent } from "./mechanic.ts";
import { defineMechanic, defineSlot } from "./mechanic.ts";
import { emit, install } from "./mechanics.ts";
import { catchUp, deserialize, serialize } from "./save.ts";
import { heat } from "../mechanics/heat/model.ts";
import { grift } from "../mechanics/grift/model.ts";
import { cabinet, DROPS_OFF } from "../mechanics/cabinet/model.ts";
import { FRENZY } from "../mechanics/posting/model.ts";
import { object } from "valibot";

/** A game in this era with these people in office. */
function office(now: EraId, ...people: ReadonlyArray<[id: string, member?: Partial<Member>]>) {
  const state: GameState = {
    ...createGame(),
    era: now,
    cash: 1000,
    properties: estate({ tenement: 100 }),
    cabinet: Object.fromEntries(
      people.map(([id, with_ = {}]) => [
        id,
        { level: 2, earned: 400, served: 0, away: 0, ...with_ },
      ]),
    ),
    seats: Array.from({ length: seatsIn(now) }, (_, i) => people[i]?.[0] ?? null),
  };
  return state;
}

/** Everything the Cabinet tells the other mechanics while this happens. */
function announced(run: () => void): Array<[string, number | undefined]> {
  const heard: Array<GameEvent> = [];
  const remove = install(
    defineMechanic(defineSlot("ear", {}, object({})), {
      unlock: "trust-fund-kid",
      react(state, event) {
        heard.push(event);
        return state;
      },
    }),
  );
  try {
    run();
  } finally {
    remove();
  }
  return heard.flatMap((event) =>
    event.type === "mechanic" && event.from === "cabinet" ? [[event.what, event.amount]] : [],
  );
}

const TURNED = (id: string) => ({ served: person(id).shelfLife });

/** Half way to a trial, with nothing in the news. */
const hot = (state: GameState): GameState => heat.put(state, { heat: 50, news: 1e6 });

describe("the roster", () => {
  it("brings at least two new people in every era", () => {
    for (const { id } of ERAS) {
      expect(PEOPLE.filter(({ opens }) => opens === id).length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it("always has somebody left over, so firing to make room is a real choice", () => {
    for (const { id } of ERAS) {
      expect(PEOPLE.filter((def) => isAround(def, id)).length, id).toBeGreaterThan(seatsIn(id));
    }
  });

  it("gives everybody around a key of their own, which nothing else uses", () => {
    const taken = new Set([
      "m",
      "p",
      "e",
      "x",
      "k",
      "z",
      ...Object.values(PROPERTIES).map(({ hotkey }) => hotkey),
    ]);
    for (const { id } of ERAS) {
      const keys = PEOPLE.filter((def) => isAround(def, id)).map(({ hotkey }) => hotkey);
      expect(new Set(keys).size, id).toBe(keys.length);
      expect(
        keys.filter((key) => taken.has(key)),
        id,
      ).toEqual([]);
    }
    expect(calledBy("b", "trust-fund-kid")?.id).toBe("john-barron");
    expect(calledBy("b", "first-term")?.id).toBe("steve-bannon");
  });

  it("dates and sources every quote and every ending", () => {
    for (const { id, quote, later, welcome, ended } of PEOPLE) {
      for (const said of [quote, later, welcome]) {
        expect(said?.source ?? "https://", id).toMatch(/^https:\/\//);
        expect(said?.date ?? "2000", id).toMatch(/^\d{4}(-\d\d-\d\d)?$/);
      }
      expect(ended.date, id).toMatch(/^\d{4}(-\d\d-\d\d)?$/);
      expect(ended.sources.length, id).toBeGreaterThan(0);
      for (const source of ended.sources) {
        expect(source, id).toMatch(/^https:\/\/(?!en\.wikipedia)/);
      }
    }
  });

  it("puts no words in his mouth for those he never disowned", () => {
    expect(person("mike-lindell").quote).toBeUndefined();
    expect(person("the-children").quote).toBeUndefined();
  });
});

describe("what people do", () => {
  it("cuts prices for property, or for everything", () => {
    const allen = office("apprentice", ["allen-weisselberg"]);
    const elon = office("second-term", ["elon-musk"]);
    const nobody = office("apprentice");
    const off = boost(allen, person("allen-weisselberg"));
    expect(off).toBeGreaterThan(1);
    expect(propertyPrice(allen, "tenement")).toBeCloseTo(propertyPrice(nobody, "tenement") / off);
    expect(nextUpgrade(allen, "tenement")!.price).toBe(nextUpgrade(nobody, "tenement")!.price);
    expect(nextUpgrade(elon, "tenement")!.price).toBeLessThan(
      nextUpgrade(nobody, "tenement")!.price,
    );
  });

  it("keeps everybody else loyal for longer, but not himself", () => {
    const quiet = office("apprentice", ["michael-cohen"], ["omarosa"]);
    const loud = office("apprentice", ["omarosa"]);
    const calm = boost(quiet, person("michael-cohen"));
    expect(secondsLeft(quiet, "omarosa")).toBeCloseTo(secondsLeft(loud, "omarosa") * calm);
    expect(secondsLeft(quiet, "michael-cohen")).toBe(person("michael-cohen").shelfLife);
    const later = advance(quiet, person("omarosa").shelfLife + 1);
    expect(standing(later, "omarosa")).toBe("loyal");
  });

  it("makes every other firing pay more", () => {
    const pete = office("golden-age", ["pete-hegseth"], ["mike-lindell"]);
    const alone = office("golden-age", ["mike-lindell"]);
    expect(severance(pete, "mike-lindell")).toBeCloseTo(severance(alone, "mike-lindell") * 2);
  });

  it("pays while you sleep, and stops when you click", () => {
    const awake = office("exile", ["mike-lindell"]);
    const asleep = advance(awake, DROPS_OFF);
    const times = boost(asleep, person("mike-lindell"));
    expect(times).toBeGreaterThan(1);
    expect(rates(asleep).perSecond).toBeCloseTo(rates(awake).perSecond * times);
    expect(rates(click(asleep)).perSecond).toBeCloseTo(rates(awake).perSecond);
  });

  it("stretches the frenzy after a post", () => {
    const steve = office("first-term", ["steve-bannon"]);
    const frenzied = addEffect(steve, {
      id: "posting",
      target: "all",
      multiplier: FRENZY.multiplier,
      secondsLeft: FRENZY.seconds,
    });
    const posted = emit(frenzied, { type: "mechanic", from: "posting", what: "posted" });
    expect(posted.effects[0]!.secondsLeft).toBe(FRENZY.seconds + 6);
    const unmoved = emit(steve, { type: "mechanic", from: "posting", what: "posted" });
    expect(unmoved.effects).toEqual([]);
  });

  it("gets better or worse with time, for those who do", () => {
    const def = person("jd-vance");
    const fresh = boost(office("golden-age", ["jd-vance"]), def);
    expect(boost(office("golden-age", ["jd-vance", { served: 150 }]), def)).toBeGreaterThan(fresh);
    const mike = person("mike-lindell");
    const old = office("exile", ["mike-lindell", { served: mike.shelfLife * 0.9 }]);
    expect(boost(old, mike)).toBeLessThan(boost(office("exile", ["mike-lindell"]), mike));
  });

  /** Any longer and something may cross the screen, which is up to chance. */
  it("goes the same way in one step as in many", () => {
    const start = hot(office("golden-age", ["jd-vance"], ["mike-lindell"], ["pete-hegseth"]));
    const once = advance(start, 28);
    let often = start;
    for (let i = 0; i < 280; i++) {
      often = advance(often, 0.1);
    }
    expect(often.cash / once.cash).toBeCloseTo(1, 4);
  });
});

describe("the ways to leave", () => {
  it("fires people with a burst of cash, and says so", () => {
    const state = office("first-term", ["mike-pence", TURNED("mike-pence")]);
    const said = announced(() => {
      const after = fire(state, "mike-pence")!;
      expect(after.cash).toBe(1400);
      expect(standing(after, "mike-pence")).toBe("away");
    });
    expect(said).toEqual([["fired", TROUBLE.fired]]);
  });

  it("promotes them instead in the second term, and pays it as a transition", () => {
    const state = {
      ...office("second-term", ["elon-musk", TURNED("elon-musk")]),
      properties: estate(),
    };
    let after = state;
    expect(
      announced(() => {
        after = fire(state, "elon-musk")!;
      }),
    ).toEqual([["promoted", 0]]);
    expect(after.seats).not.toContain("elon-musk");
    expect(after.cash).toBe(1000);
    const paid = 400 * SEVERANCE.turned * TRANSITION.bonus;
    expect(advance(after, TRANSITION.seconds / 2).cash).toBeCloseTo(1000 + paid / 2);
    const done = advance(after, TRANSITION.seconds * 2);
    expect(done.cash).toBeCloseTo(1000 + paid);
    expect(member(done, "elon-musk").transition).toBeUndefined();
  });

  it("lets Allen Weisselberg go to jail for you, at no cost", () => {
    const state = office("exile", ["allen-weisselberg", TURNED("allen-weisselberg")]);
    expect(boost(state, person("allen-weisselberg"))).toBe(1);
    let after = state;
    const said = announced(() => {
      after = advance(state, SWEAT_SECONDS);
    });
    expect(said).toEqual([["took-the-fall", TROUBLE.fall]]);
    expect(after.cash).toBeGreaterThan(state.cash);
    expect(member(after, "allen-weisselberg").away).toBe(AWAY_SECONDS.jailed);
    expect(after.seats).not.toContain("allen-weisselberg");
  });

  it("stiffs Rudy Giuliani, who works on at half strength until he collapses", () => {
    const state = office("first-term", ["rudy-giuliani", TURNED("rudy-giuliani")]);
    const def = person("rudy-giuliani");
    const full = boost(office("first-term", ["rudy-giuliani"]), def);
    const stiffed = fire(state, "rudy-giuliani")!;
    expect(stiffed.cash).toBe(1400);
    expect(standing(stiffed, "rudy-giuliani")).toBe("unpaid");
    expect(boost(stiffed, def)).toBeCloseTo(1 + (full - 1) * UNPAID.strength);
    expect(fire(stiffed, "rudy-giuliani")).toBeNull();
    expect(hire({ ...stiffed, cash: 1e30 }, "rudy-giuliani")).toBeNull();
    let after = stiffed;
    const said = announced(() => {
      after = advance(stiffed, UNPAID.seconds);
    });
    expect(said).toEqual([["collapsed", 0]]);
    expect(after.seats).not.toContain("rudy-giuliani");
  });

  it("never lets the children go", () => {
    const state = office("apprentice", ["the-children"]);
    expect(fire(state, "the-children")).toBeNull();
    expect(severance(state, "the-children")).toBe(0);
    const old = advance(state, 5000);
    expect(standing(old, "the-children")).toBe("loyal");
    expect(old.seats).toContain("the-children");
  });

  it("leaves Mike Lindell with nothing, and still on your side", () => {
    const state = office("exile", ["mike-lindell", TURNED("mike-lindell")]);
    const later = advance(state, 600);
    expect(later.seats).toContain("mike-lindell");
    expect(boost(later, person("mike-lindell"))).toBe(1);
  });

  it("counts a flip as more trouble than a firing", () => {
    const state = office("first-term", ["michael-cohen", TURNED("michael-cohen")]);
    expect(
      announced(() => {
        advance(state, SWEAT_SECONDS);
      }),
    ).toEqual([["flipped", person("michael-cohen").trouble]]);
  });

  it("gives Anthony Scaramucci eleven seconds", () => {
    const state = office("first-term", ["anthony-scaramucci"]);
    expect(standing(advance(state, 10.9), "anthony-scaramucci")).toBe("loyal");
    expect(standing(advance(state, 11), "anthony-scaramucci")).toBe("turned");
    expect(advance(state, 22).seats).not.toContain("anthony-scaramucci");
  });
});

/** How much of it there is after somebody has been here this long. */
const heatAfter = (now: EraId, id: string, seconds: number, member?: Partial<Member>): number =>
  heat.of(advance(hot(office(now, [id, member])), seconds)).heat;

describe("Heat", () => {
  it("comes down when Allen Weisselberg takes the fall, and goes up when others flip", () => {
    const fell = heatAfter(
      "exile",
      "allen-weisselberg",
      SWEAT_SECONDS,
      TURNED("allen-weisselberg"),
    );
    expect(fell).toBe(50 - TROUBLE.fall);
    const pence = heatAfter("first-term", "mike-pence", SWEAT_SECONDS, TURNED("mike-pence"));
    const cohen = heatAfter("first-term", "michael-cohen", SWEAT_SECONDS, TURNED("michael-cohen"));
    expect(pence).toBe(50 + TROUBLE.flipped);
    expect(cohen).toBe(50 + person("michael-cohen").trouble!);
  });

  it("is hushed up by Michael Cohen, and stoked by Sidney Powell and Pete Hegseth", () => {
    expect(heatAfter("first-term", "michael-cohen", 41)).toBe(40);
    expect(heatAfter("exile", "sidney-powell", 61)).toBe(62);
    expect(heatAfter("golden-age", "pete-hegseth", 31)).toBe(56);
  });

  it("does not exist before the First Term", () => {
    expect(heatAfter("apprentice", "michael-cohen", 41)).toBe(50);
  });

  it("goes up when you stiff somebody, who then works on", () => {
    const state = hot(office("first-term", ["rudy-giuliani", TURNED("rudy-giuliani")]));
    expect(heat.of(fire(state, "rudy-giuliani")!).heat).toBe(50 + TROUBLE.stiffed);
  });
});

it("makes grifts pay more too, while Mike Lindell has you asleep", () => {
  const state = grift.put(office("exile", ["mike-lindell"]), { running: { bible: 0 } });
  const asleep = cabinet.put(state, { idle: DROPS_OFF });
  expect(rates(asleep).mechanics.grift!).toBeGreaterThan(rates(state).mechanics.grift! * 2);
});

/** With the price of the next era in hand. */
const rich = (state: GameState): GameState => ({
  ...state,
  cash: era(state.era).signature!.price,
});

describe("a new era", () => {
  it("sees off whoever did not live to see it, and pays you for them", () => {
    const state = rich(office("casinos", ["fred-trump"], ["roy-cohn"]));
    let after = state;
    expect(
      announced(() => {
        after = closeEra(state)!;
      }),
    ).toEqual([
      ["retired", 0],
      ["retired", 0],
    ]);
    expect(after.seats).toEqual([null, null, null]);
    expect(after.cash).toBeCloseTo(2 * 400 * SEVERANCE.loyal);
    expect(standing(after, "fred-trump")).toBe("gone");
    expect(hire({ ...after, cash: 1e30 }, "fred-trump")).toBeNull();
    expect(applicants(after).map(({ id }) => id)).not.toContain("roy-cohn");
    expect(purchases(after).map(({ id }) => id)).not.toContain("roy-cohn");
  });

  it("keeps everybody who was still there, and brings a chair", () => {
    const state = rich(office("apprentice", ["the-children"], ["omarosa"]));
    const after = closeEra(state)!;
    expect(after.seats).toEqual(["the-children", "omarosa", null, null]);
  });

  it("puts nobody from 1975 in the White House", () => {
    for (const { opens, leaves } of PEOPLE) {
      if (opens === "trust-fund-kid") {
        expect(eraIndex(leaves!)).toBeLessThan(eraIndex("first-term"));
      }
    }
  });
});

describe("saves", () => {
  it("keeps those who are unpaid and those who are in transition", () => {
    const state = office("second-term", ["rudy-giuliani", { unpaid: 12 }]);
    const moved = {
      ...state,
      cabinet: {
        ...state.cabinet,
        "elon-musk": {
          level: 1,
          earned: 0,
          served: 0,
          away: 40,
          transition: { left: 5, perSecond: 3 },
        },
      },
    };
    const back = deserialize(serialize(moved, 0))!.state;
    expect(back.cabinet).toEqual(moved.cabinet);
    expect(back.seats).toEqual(moved.seats);
  });

  it("loads a save from before the roster, without the dead", () => {
    const old = JSON.stringify({
      version: 3,
      savedAt: 0,
      state: {
        era: "first-term",
        cabinet: { "roy-cohn": { level: 9 }, "louise-sunshine": { level: 4 } },
        seats: ["roy-cohn", "louise-sunshine"],
      },
    });
    const { state } = deserialize(old)!;
    expect(state.seats).toEqual([null, null, null, null]);
    expect(member(state, "roy-cohn").level).toBe(9);
  });

  it("does not collapse anybody while you are away", () => {
    const state = office("first-term", ["rudy-giuliani", { unpaid: 12 }]);
    expect(standing(catchUp(state, 0, 3_600_000).state, "rudy-giuliani")).toBe("unpaid");
  });
});
