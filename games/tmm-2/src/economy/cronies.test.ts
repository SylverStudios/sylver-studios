import { array, object, string } from "valibot";
import { describe, expect, it } from "vite-plus/test";
import {
  around,
  ASKS,
  AWAY_SECONDS,
  canGo,
  exitOf,
  leavingOf,
  PEOPLE,
  person,
  placesIn,
  RAISE,
  SWEAT_SECONDS,
  TRANSITION,
  UNPAID,
} from "./cronies.ts";
import {
  advance,
  boost,
  candidates,
  closeEra,
  createGame,
  cronyOf,
  estate,
  fire,
  hire,
  dismiss,
  flipCost,
  nextUpgrade,
  personPrice,
  propertyPrice,
  raise,
  raisePrice,
  rates,
  secondsLeft,
  severance,
  standing,
  strengthOf,
  DOZE,
  staysAwake,
} from "./economy.ts";
import type { GameState } from "./economy.ts";
import { era, ERAS } from "./eras.ts";
import type { EraId } from "./eras.ts";
import { defineMechanic, defineSlot } from "./mechanic.ts";
import { install } from "./mechanics.ts";
import { deserialize, serialize } from "./save.ts";
import { heat } from "../mechanics/heat/model.ts";

/** A game in this era with these people at work, for so many seconds. */
const office = (now: EraId, people: Readonly<Record<string, number>> = {}): GameState => ({
  ...createGame(),
  era: now,
  cash: 1000,
  properties: estate({ tenement: 100 }),
  cronies: Object.fromEntries(
    Object.entries(people).map(([id, served]) => [id, { ...cronyOf(createGame(), id), served }]),
  ),
  working: Object.keys(people),
});
const rich = (state: GameState): GameState => ({ ...state, cash: 1e30 });

/** How long he stays awake with these at work. */
const awakeWith = (...ids: ReadonlyArray<string>) =>
  staysAwake(office("exile", Object.fromEntries(ids.map((id) => [id, 0]))));

describe("the roster", () => {
  it("dates and sources every quote, every ending and how everybody left", () => {
    for (const { id, quote, later, welcome, ended, left, sources } of PEOPLE) {
      for (const said of [quote, later, welcome]) {
        expect(said?.source ?? "https://", id).toMatch(/^https:\/\//);
        expect(said?.date ?? "2000", id).toMatch(/^\d{4}(-\d\d-\d\d)?$/);
      }
      for (const told of [ended, ...(left ? [left] : [])]) {
        expect(told.date, id).toMatch(/^\d{4}(-\d\d){0,2}$/);
        expect(told.sources.length, id).toBeGreaterThan(0);
        for (const source of [...told.sources, ...sources]) {
          expect(source, id).toMatch(/^https:\/\/(?!en\.wikipedia)/);
        }
      }
      expect(left?.word.length ?? 0, "it has to fit on a small photograph").toBeLessThan(8);
    }
  });

  it("introduces everybody who turns up with a purchase, in two lines with a source", () => {
    for (const { id, comes, intro } of PEOPLE) {
      expect(intro !== undefined, id).toBe(comes !== undefined);
      expect(intro?.text.length ?? 0, id).toBeLessThanOrEqual(70);
      expect(intro?.sources ?? ["https://"], id).not.toEqual([]);
      for (const source of intro?.sources ?? []) {
        expect(source, id).toMatch(/^https:\/\/(?!en\.wikipedia)/);
      }
    }
  });

  it("puts no words in his mouth for those he never disowned", () => {
    expect(person("mike-lindell").quote).toBeUndefined();
    expect(person("the-children").quote).toBeUndefined();
  });

  it("has somebody to fire in every era, and leaves nobody from it in the wrong one", () => {
    for (const { id } of ERAS) {
      expect(around(id).filter(canGo).length).toBeGreaterThan(1);
    }
    for (const def of PEOPLE) {
      expect(def.left ? around(def.left.era) : [def], def.id).toContain(def);
    }
  });
});

describe("what people do", () => {
  const nobody = office("apprentice");

  it("multiplies income, clicks or everything", () => {
    const with_ = (id: string) => rates(office("casinos", { [id]: 0 }));
    const plain = rates(office("casinos"));
    expect(with_("roy-cohn").perSecond).toBeCloseTo(
      plain.perSecond * strengthOf(person("roy-cohn")),
    );
    expect(with_("louise-sunshine").perSecond).toBeCloseTo(
      plain.perSecond * strengthOf(person("louise-sunshine")),
    );
    expect(rates({ ...office("trust-fund-kid", { "john-barron": 0 }) }).perClick).toBeCloseTo(
      0.01 * strengthOf(person("john-barron")),
    );
  });

  it("cuts prices for property, or for everything", () => {
    const allen = office("apprentice", { "allen-weisselberg": 0 });
    const elon = office("second-term", { "elon-musk": 0 });
    const off = boost(allen, person("allen-weisselberg"));
    expect(propertyPrice(allen, "tenement")).toBeCloseTo(propertyPrice(nobody, "tenement") / off);
    expect(nextUpgrade(allen, "tenement")!.price).toBe(nextUpgrade(nobody, "tenement")!.price);
    expect(nextUpgrade(elon, "tenement")!.price).toBeLessThan(
      nextUpgrade(nobody, "tenement")!.price,
    );
  });

  it("has Mike Lindell put him to sleep sooner, and Walt Nauta keep him awake", () => {
    expect(awakeWith("mike-lindell")).toBe(DOZE.after / 2);
    expect(awakeWith("walt-nauta")).toBe(DOZE.after * 2);
    expect(awakeWith("mike-lindell", "walt-nauta")).toBe(DOZE.after);
  });

  it("goes the same way in one step as in many", () => {
    const people = { "jd-vance": 0, "mike-lindell": 0, "pete-hegseth": 0 };
    const start = heat.put(office("golden-age", people), { heat: 50, news: 1e6 });
    let often = start;
    for (let i = 0; i < 280; i++) {
      often = advance(often, 0.1);
    }
    expect(often.cash / advance(start, 28).cash).toBeCloseTo(1, 4);
  });
});

const NOBODY_YET = office("casinos");
/** At work, with this much to their name. */
const earning = (now: EraId, id: string, served: number, earned = 100): GameState => {
  const state = office(now, { [id]: served });
  return { ...state, cronies: { [id]: { ...cronyOf(state, id), earned } } };
};
const last = (id: string): number => person(id).shelfLife;

describe("hiring", () => {
  it("takes whoever he likes, for as long as there is a place", () => {
    const state = rich(office("casinos"));
    const three = ["roy-cohn", "louise-sunshine", "john-barron"].reduce(
      (each, id) => hire(each, id)!,
      state,
    );
    expect(three.working).toHaveLength(placesIn("casinos"));
    expect(hire(three, "fred-trump")).toBeNull();
    expect(hire({ ...state, cash: 0 }, "fred-trump")).toBeNull();
    expect(hire(state, "omarosa")).toBeNull();
  });

  it("asks a share of what they will add, and never more than a minute of all he makes", () => {
    for (const { id: now } of ERAS) {
      for (const { id } of around(now)) {
        const plain = rates(office(now));
        const makes = plain.perSecond + plain.perClick * 3;
        const price = personPrice(office(now), id);
        expect(price, id).toBeLessThanOrEqual(makes * ASKS.most * 1.05);
        // Whoever multiplies what he makes is always worth it, the first time and the fiftieth.
        const { perSecond, perClick } = rates(office(now, { [id]: 0 }));
        const gain = perSecond + perClick * 3 - makes;
        const { job } = person(id);
        if (job.kind === "boost" && !job.over && exitOf(person(id)) !== "fades") {
          expect(gain * Math.min(last(id), 1000), id).toBeGreaterThan(price * 3);
        }
      }
    }
  });

  it("costs the same again, and grows only with what he makes", () => {
    const fired = fire(office("casinos", { "roy-cohn": 9 }), "roy-cohn")!;
    expect(personPrice(fired, "roy-cohn")).toBe(personPrice(NOBODY_YET, "roy-cohn"));
    const bigger = { ...NOBODY_YET, properties: estate({ tenement: 1000 }) };
    expect(personPrice(bigger, "roy-cohn") / personPrice(NOBODY_YET, "roy-cohn")).toBeCloseTo(
      10,
      0,
    );
  });
});

describe("a raise", () => {
  const roy = rich(office("casinos", { "roy-cohn": 9 }));

  it("costs half as much as hiring them, and makes them better for as long as they stay", () => {
    expect(raisePrice(roy, "roy-cohn")! / personPrice(roy, "roy-cohn")).toBeCloseTo(RAISE.price, 1);
    // It follows what he makes with him there.
    expect(personPrice(roy, "roy-cohn")).toBeGreaterThan(personPrice(NOBODY_YET, "roy-cohn") * 1.4);
    const raised = raise(roy, "roy-cohn")!;
    expect(boost(raised, person("roy-cohn"))).toBeGreaterThan(boost(roy, person("roy-cohn")));
    const again = hire(advance(rich(fire(raised, "roy-cohn")!), AWAY_SECONDS.left), "roy-cohn")!;
    expect(cronyOf(again, "roy-cohn").raises).toBe(0);
  });

  it("adds a share of what they were hired for, and less each time", () => {
    const bonus = Array.from({ length: RAISE.most + 1 }, (_, i) =>
      strengthOf(person("roy-cohn"), i),
    );
    const steps = bonus.slice(1).map((each, i) => each - bonus[i]!);
    expect(steps[0]).toBeCloseTo((bonus[0]! - 1) * RAISE.adds);
    // To the nearest percent.
    steps.slice(1).forEach((step, i) => {
      expect(Math.abs(step - steps[i]! * RAISE.then)).toBeLessThan(0.011);
    });
  });

  it("comes five times at most, and never once they have turned", () => {
    let state = roy;
    for (let i = 0; i < RAISE.most; i++) {
      state = raise(state, "roy-cohn")!;
    }
    expect(raise(state, "roy-cohn")).toBeNull();
    expect(raise(rich(office("casinos", { "roy-cohn": last("roy-cohn") })), "roy-cohn")).toBeNull();
  });
});

describe("loyalty", () => {
  const roy = last("roy-cohn");
  const turned = earning("casinos", "roy-cohn", roy);

  it("runs out, and then they work against him", () => {
    const loyal = office("casinos", { "roy-cohn": roy - 1 });
    expect(standing(loyal, "roy-cohn")).toBe("loyal");
    expect(standing(advance(loyal, 1), "roy-cohn")).toBe("turned");
    // Divided by 1.5, in whole percents.
    expect(rates(turned).perSecond / rates(NOBODY_YET).perSecond).toBeCloseTo(0.67);
  });

  it("pays a quarter of what they made him before that, and all of it for as long as they sweat", () => {
    expect(severance(earning("casinos", "roy-cohn", 5), "roy-cohn")).toBe(25);
    expect(severance(turned, "roy-cohn")).toBe(100);
    const late = advance(turned, SWEAT_SECONDS - 1);
    expect(severance(late, "roy-cohn")).toBe(100);
    const fired = fire(late, "roy-cohn")!;
    expect(fired.cash - late.cash).toBeCloseTo(100);
    expect(fired.gone).toEqual([{ id: "roy-cohn", how: "fired" }]);
  });

  it("credits them with what they add", () => {
    const later = advance(office("casinos", { "roy-cohn": 0 }), 10);
    const adds = rates(NOBODY_YET).perSecond * (strengthOf(person("roy-cohn")) - 1);
    const each = adds * 10 * (2 / placesIn("casinos"));
    expect(cronyOf(later, "roy-cohn").earned).toBeCloseTo(each);
  });

  it("ends in a flip that takes it all back, up to half of what he has", () => {
    const { perSecond } = rates(turned);
    const flipped = advance(turned, SWEAT_SECONDS);
    expect(flipped.working).toEqual([]);
    expect(flipped.cash).toBeCloseTo(turned.cash + perSecond * SWEAT_SECONDS - 100);
    expect(flipped.gone).toEqual([{ id: "roy-cohn", how: "left" }]);
    expect(flipCost({ ...turned, cash: 50 }, "roy-cohn")).toBe(25);
  });

  it("brings them back after a while, whoever they are, however often", () => {
    const flipped = rich(advance(turned, SWEAT_SECONDS));
    expect(hire(advance(flipped, AWAY_SECONDS.left), "roy-cohn")).toBeNull();
    const back = hire(advance(flipped, AWAY_SECONDS.flipped), "roy-cohn")!;
    expect(standing(back, "roy-cohn")).toBe("loyal");
    expect(fire(back, "roy-cohn")!.gone).toEqual([{ id: "roy-cohn", how: "left" }]);
  });

  it("waits while nobody is watching", () => {
    const later = advance(turned, 3600, { watching: false });
    expect(cronyOf(later, "roy-cohn").served).toBe(roy);
    expect(later.cash - turned.cash).toBeCloseTo(rates(NOBODY_YET).perSecond * 3600);
  });

  it("never runs out for family, nor for Mike Pence, who served his whole term", () => {
    const state = advance(office("first-term", { "the-children": 0, "mike-pence": 0 }), 5000);
    expect(state.working).toEqual(["the-children", "mike-pence"]);
    expect(fire(state, "mike-pence")).toBeNull();
    const after = closeEra({ ...state, cash: era("first-term").signature!.price })!;
    expect(after.working).toEqual(["the-children"]);
  });

  it("gives Anthony Scaramucci eleven seconds", () => {
    const state = office("first-term", { "anthony-scaramucci": 0 });
    expect(standing(advance(state, 10.9), "anthony-scaramucci")).toBe("loyal");
    expect(standing(advance(state, 11), "anthony-scaramucci")).toBe("turned");
    expect(advance(state, 22).working).toEqual([]);
  });

  it("costs him nothing if a card sends them away", () => {
    const sent = advance(dismiss(turned, "roy-cohn"), 0.1);
    expect(sent.working).toEqual([]);
    expect(sent.cash).toBeGreaterThanOrEqual(turned.cash);
  });
});

describe("other ways to go", () => {
  it("sends Allen Weisselberg to jail, and everybody else is loyal again", () => {
    const allen = last("allen-weisselberg") + SWEAT_SECONDS;
    const before = office("exile", { "allen-weisselberg": allen - 1, "alina-habba": 100 });
    const after = advance(before, 1);
    expect(after.working).toEqual(["alina-habba"]);
    expect(cronyOf(after, "alina-habba").served).toBe(0);
    expect(after.cash).toBeGreaterThan(before.cash);
  });

  it("stiffs Rudy Giuliani, who works on for a while for nothing", () => {
    const rudy = earning("first-term", "rudy-giuliani", last("rudy-giuliani"));
    const stiffed = fire(rudy, "rudy-giuliani")!;
    expect(stiffed.cash - rudy.cash).toBe(100);
    expect(standing(stiffed, "rudy-giuliani")).toBe("unpaid");
    expect(boost(stiffed, person("rudy-giuliani"))).toBeCloseTo(1.07);
    expect(fire(stiffed, "rudy-giuliani")).toBeNull();
    expect(advance(stiffed, UNPAID.seconds).working).toEqual([]);
  });

  it("lets Mike Lindell fade, and never has him flip", () => {
    const mike = office("exile", { "mike-lindell": last("mike-lindell") / 2 });
    expect(boost(mike, person("mike-lindell"))).toBeCloseTo(1.08);
    const spent = advance(mike, 1000);
    expect(spent.working).toEqual(["mike-lindell"]);
    expect(boost(spent, person("mike-lindell"))).toBe(1);
    expect(secondsLeft(spent, "mike-lindell")).toBe(Infinity);
  });

  it("promotes Elon Musk out of the way, and pays for it over a while", () => {
    const state = earning("second-term", "elon-musk", last("elon-musk"));
    const moved = fire(state, "elon-musk")!;
    expect([moved.cash, moved.working]).toEqual([state.cash, []]);
    const later = advance(moved, TRANSITION.seconds + 5);
    const income = rates(moved).perSecond * (TRANSITION.seconds + 5);
    expect(later.cash - moved.cash).toBeCloseTo(income + 100 * TRANSITION.bonus);
  });
});

describe("who turns up with a purchase", () => {
  const bought = defineSlot<{ all: ReadonlyArray<string> }>(
    "shop",
    { all: [] },
    object({ all: array(string()) }),
  );
  install(
    defineMechanic(bought, {
      unlock: "trust-fund-kid",
      owns: (state, thing) => bought.of(state).all.includes(thing),
    }),
  );
  const before = office("casinos");
  const after = bought.put(before, { all: ["taj-mahal"] });

  it("is on offer from then on, and not before", () => {
    expect(standing(before, "robert-trump")).toBe("gone");
    expect(hire(rich(before), "robert-trump")).toBeNull();
    expect(candidates(before).map(({ id }) => id)).not.toContain("robert-trump");
    expect(candidates(after).map(({ id }) => id)).toContain("robert-trump");
    expect(hire(rich(after), "robert-trump")).not.toBeNull();
  });
});

it("tells how somebody really left only in the era in which they did", () => {
  const allen = person("allen-weisselberg");
  expect(leavingOf(allen, "casinos")).toBeUndefined();
  expect(leavingOf(allen, "exile")?.word).toBe("JAILED");
});

it("keeps whoever is still around in a new era, and pays off those it leaves behind", () => {
  const state: GameState = {
    ...office("casinos", { "fred-trump": 9, "allen-weisselberg": 90 }),
    gone: [{ id: "ivana-trump", how: "fired" }],
    cash: era("casinos").signature!.price,
  };
  const { cronies } = state;
  const owed = { ...cronies, "fred-trump": { ...cronies["fred-trump"]!, earned: 100 } };
  const after = closeEra({ ...state, cronies: owed })!;
  expect(after).toMatchObject({ working: ["allen-weisselberg"], gone: [], cash: 25 });
  expect(cronyOf(after, "allen-weisselberg").served).toBe(90);
  expect(standing(after, "fred-trump")).toBe("gone");
});

const heatAfter = (now: EraId, id: string, seconds: number): number =>
  heat.of(advance(heat.put(office(now, { [id]: 0 }), { heat: 50, news: 1e6 }), seconds)).heat;

it("makes a habit of Heat: Cohen hushes it up, Powell stokes it", () => {
  expect(heatAfter("first-term", "michael-cohen", 41)).toBe(40);
  expect(heatAfter("exile", "sidney-powell", 61)).toBe(62);
});

it("carries over an old save: whoever had a seat still works, whoever was away has left", () => {
  const { state } = deserialize(
    JSON.stringify({
      version: 4,
      state: {
        era: "first-term",
        cabinet: {
          "roy-cohn": { level: 9 },
          "mike-pence": { level: 7, earned: 5, served: 40, away: 0 },
          "rudy-giuliani": { level: 2, served: 100, unpaid: 12 },
          "steve-bannon": { level: 3, away: 40 },
          omarosa: { level: 1, away: 0 },
        },
        seats: ["mike-pence", null, "rudy-giuliani", "roy-cohn"],
      },
    }),
  )!;
  expect(state.working).toEqual(["mike-pence", "rudy-giuliani"]);
  expect(state.gone).toEqual([{ id: "steve-bannon", how: "left" }]);
  expect(standing(state, "rudy-giuliani")).toBe("loyal");
  expect(standing(state, "omarosa")).toBe("available");
});

it("starts a save from the three chairs over with everybody loyal, and no more of them than fit", () => {
  const old = {
    era: "first-term",
    cronies: Object.fromEntries(
      ["steve-bannon", "sean-spicer", "omarosa", "michael-cohen", "mike-pence"].map((id) => [
        id,
        { served: 500 },
      ]),
    ),
    working: ["steve-bannon", "sean-spicer", "omarosa", "michael-cohen", "mike-pence"],
    gone: [{ id: "rex-tillerson", how: "fired" }],
    line: { turns: { omarosa: 2 }, seconds: 4 },
  };
  const { state } = deserialize(JSON.stringify({ version: 6, state: old }))!;
  expect(state.working).toEqual(["steve-bannon", "sean-spicer", "omarosa", "mike-pence"]);
  expect(state.working.map((id) => standing(state, id))).toEqual(Array(4).fill("loyal"));
  expect(standing(state, "michael-cohen")).toBe("gone");
  expect(standing(state, "rex-tillerson")).toBe("available");
});

it("remembers everything about them", () => {
  const rudy = fire(earning("first-term", "rudy-giuliani", 5), "rudy-giuliani")!;
  const elon = fire(earning("second-term", "elon-musk", 5), "elon-musk")!;
  for (const state of [rudy, elon]) {
    const { cash, cronies, working } = deserialize(serialize(state, 0))!.state;
    expect({ cash, cronies, working }).toEqual({
      cash: state.cash,
      cronies: state.cronies,
      working: state.working,
    });
  }
});
