import { describe, expect, it } from "vite-plus/test";
import {
  around,
  canGo,
  CHANCE_SECONDS,
  leavingOf,
  PATIENCE,
  PAYOFF,
  PEOPLE,
  person,
  stayOf,
} from "./cronies.ts";
import {
  advance,
  applicants,
  boost,
  closeEra,
  createGame,
  cronyOf,
  estate,
  fire,
  hire,
  nextUpgrade,
  personPrice,
  propertyPrice,
  rates,
  severance,
  standing,
  DOZE,
  staysAwake,
} from "./economy.ts";
import type { GameState } from "./economy.ts";
import { era, ERAS } from "./eras.ts";
import type { EraId } from "./eras.ts";
import { deserialize, SAVE_VERSION } from "./save.ts";
import { heat } from "../mechanics/heat/model.ts";

/** A game in this era with these people at work, for so many seconds. */
const office = (now: EraId, people: Readonly<Record<string, number>> = {}): GameState => ({
  ...createGame(),
  era: now,
  cash: 1000,
  properties: estate({ tenement: 100 }),
  cronies: Object.fromEntries(Object.entries(people).map(([id, served]) => [id, { served }])),
  working: Object.keys(people),
});
const ready = (now: EraId, id: string): number => stayOf(person(id), now);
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

  it("puts no words in his mouth for those he never disowned", () => {
    expect(person("mike-lindell").quote).toBeUndefined();
    expect(person("the-children").quote).toBeUndefined();
  });

  it("has somebody to fire in every era, and leaves nobody from it in the wrong one", () => {
    for (const { id } of ERAS) {
      expect(around(id).filter((def) => canGo(def, id)).length).toBeGreaterThan(1);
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
    expect(with_("roy-cohn").perSecond).toBeCloseTo(plain.perSecond * 2);
    expect(with_("louise-sunshine").perSecond).toBeCloseTo(plain.perSecond * 1.5);
    expect(rates({ ...office("trust-fund-kid", { "john-barron": 0 }) }).perClick).toBeCloseTo(
      0.015,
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

describe("hiring", () => {
  it("offers one at a time, cheapest first, and shows who comes next", () => {
    const state = rich(office("trust-fund-kid"));
    const { offered, next } = applicants(state);
    expect([offered?.id, next?.id]).toEqual(["fred-trump", "roy-cohn"]);
    expect(hire(state, "roy-cohn")).toBeNull();
    expect(hire({ ...state, cash: 0 }, "fred-trump")).toBeNull();
    const hired = hire(state, "fred-trump")!;
    expect(hired.working).toEqual(["fred-trump"]);
    expect(applicants(hired).offered?.id).toBe("roy-cohn");
  });

  const full = rich(office("casinos", { "roy-cohn": 50, "ivana-trump": 50, "john-barron": 50 }));

  it("takes somebody's chair once they are all taken", () => {
    expect(hire(full, "fred-trump")).toBeNull();
    expect(hire(full, "fred-trump", "tony-schwartz")).toBeNull();
    const after = hire(full, "fred-trump", "ivana-trump")!;
    expect(after.working).toEqual(["roy-cohn", "john-barron", "fred-trump"]);
    expect(after.gone).toEqual([{ id: "ivana-trump", how: "fired" }]);
  });

  it("can be paid for with what firing somebody brings in", () => {
    const price = personPrice(full, "fred-trump");
    const short = { ...full, cash: price - severance(full, "ivana-trump") / 2 };
    expect(hire(short, "fred-trump", "ivana-trump")!.cash).toBeCloseTo(
      severance(full, "ivana-trump") / 2,
    );
    expect(
      hire({ ...full, cash: 0, properties: estate() }, "fred-trump", "ivana-trump"),
    ).toBeNull();
  });

  it("leaves a chair for whoever can be fired: the others stand", () => {
    const state = rich(
      office("second-term", {
        "the-children": 0,
        "jd-vance": 0,
        "elon-musk": 0,
        "rudy-giuliani": 0,
      }),
    );
    const { offered } = applicants(state);
    expect(hire(state, offered!.id)?.working).toHaveLength(5);
    const family = rich(office("casinos", { "roy-cohn": 0, "ivana-trump": 0, "fred-trump": 0 }));
    const brother = { ...family, line: { turns: turnsBefore("robert-trump"), seconds: 0 } };
    expect(hire(brother, "robert-trump")?.working).toContain("robert-trump");
  });

  it("lets the next one try after a while, and drops nobody", () => {
    const { offered, next } = applicants(full);
    expect(applicants(advance(full, PATIENCE - 1)).offered).toBe(offered);
    const later = advance(full, PATIENCE);
    expect(applicants(later).offered).toBe(next);
    expect(standing(later, offered!.id)).toBe("available");
  });
});

/** Everybody else of the casinos has already stood at the door. */
const turnsBefore = (id: string): Record<string, number> =>
  Object.fromEntries(
    around("casinos").flatMap((def) => (def.id === id ? [] : [[def.id, 1] as const])),
  );

describe("the chance to fire somebody", () => {
  const roy = ready("casinos", "roy-cohn");
  const open = office("casinos", { "roy-cohn": roy });

  it("comes once they have served long enough, and not a moment before", () => {
    const early = office("casinos", { "roy-cohn": roy - 1 });
    expect(standing(early, "roy-cohn")).toBe("working");
    expect(standing(advance(early, 1), "roy-cohn")).toBe("chance");
  });

  it("pays more the longer they served and the longer you wait, and little before that", () => {
    const { perSecond } = rates(open);
    const early = office("casinos", { "roy-cohn": roy - 1 });
    expect(severance(early, "roy-cohn")).toBeCloseTo(perSecond * (roy - 1) * PAYOFF.early);
    expect(fire(early, "roy-cohn")!.cash - early.cash).toBeCloseTo(severance(early, "roy-cohn"));
    expect(severance(open, "roy-cohn")).toBeCloseTo(perSecond * roy * PAYOFF.opens);
    const late = advance(open, CHANCE_SECONDS - 1);
    expect(severance(late, "roy-cohn")).toBeGreaterThan(severance(open, "roy-cohn") * 2);
    const fired = fire(late, "roy-cohn")!;
    expect(fired.cash - late.cash).toBeCloseTo(severance(late, "roy-cohn"));
    expect(fired.gone).toEqual([{ id: "roy-cohn", how: "fired" }]);
  });

  it("pays nothing once they have walked out, and nobody comes back in that era", () => {
    const { perSecond } = rates(open);
    const left = advance(open, CHANCE_SECONDS);
    expect(left.cash).toBeCloseTo(open.cash + perSecond * CHANCE_SECONDS);
    expect(left.gone).toEqual([{ id: "roy-cohn", how: "left" }]);
    expect(applicants(rich(left)).offered?.id).toBe("fred-trump");
    expect(standing(left, "roy-cohn")).toBe("gone");
  });

  it("waits while nobody is watching", () => {
    const later = advance(open, 3600, { watching: false });
    expect(cronyOf(later, "roy-cohn").served).toBe(roy);
    expect(later.cash - open.cash).toBeCloseTo(rates(open).perSecond * 3600);
  });

  it("never comes for family, nor for Mike Pence, who served his whole term", () => {
    const state = advance(office("first-term", { "the-children": 0, "mike-pence": 0 }), 5000);
    expect(state.working).toEqual(["the-children", "mike-pence"]);
    expect(fire(state, "mike-pence")).toBeNull();
    const after = closeEra({ ...state, cash: era("first-term").signature!.price })!;
    expect(after.working).toEqual(["the-children"]);
  });

  it("never comes for his brother either, who walks out by himself", () => {
    const stay = ready("casinos", "robert-trump");
    const state = office("casinos", { "robert-trump": stay - 1 });
    expect(standing(advance(state, 0.9), "robert-trump")).toBe("working");
    expect(advance(state, 1)).toMatchObject({
      working: [],
      gone: [{ id: "robert-trump", how: "left" }],
    });
  });

  it("gives Anthony Scaramucci eleven seconds", () => {
    const state = office("first-term", { "anthony-scaramucci": 0 });
    expect(standing(advance(state, 10.9), "anthony-scaramucci")).toBe("working");
    expect(standing(advance(state, 11), "anthony-scaramucci")).toBe("chance");
    expect(advance(state, 22).working).toEqual([]);
  });
});

it("tells how somebody really left only in the era in which they did", () => {
  const allen = person("allen-weisselberg");
  expect(leavingOf(allen, "casinos")).toBeUndefined();
  expect(leavingOf(allen, "exile")?.word).toBe("JAILED");
});

it("has everybody hired again in a new era, for more, and pays nothing for those it leaves behind", () => {
  const state: GameState = {
    ...office("casinos", { "fred-trump": 9, "allen-weisselberg": 90 }),
    gone: [{ id: "ivana-trump", how: "fired" }],
    cash: era("casinos").signature!.price,
  };
  const after = closeEra(state)!;
  expect(after).toMatchObject({ working: [], gone: [], cash: 0 });
  expect(standing(after, "allen-weisselberg")).toBe("available");
  expect(personPrice(after, "allen-weisselberg")).toBeGreaterThan(
    personPrice(state, "allen-weisselberg"),
  );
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
  expect(cronyOf(state, "mike-pence")).toEqual({ served: 40 });
  expect(standing(state, "omarosa")).toBe("available");
});

it("throws nobody out of an old save with more people than chairs", () => {
  const people = ["roy-cohn", "ivana-trump", "john-barron", "fred-trump", "louise-sunshine"];
  const { line: _, ...before } = office("casinos", Object.fromEntries(people.map((id) => [id, 5])));
  const { state } = deserialize(JSON.stringify({ version: SAVE_VERSION, state: before }))!;
  expect(advance(state, 40).working).toEqual(people);
  expect(hire(rich(state), applicants(state).offered!.id, "roy-cohn")).toBeNull();
});
