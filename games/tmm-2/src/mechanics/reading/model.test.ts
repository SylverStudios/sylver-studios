import { beforeEach, describe, expect, it } from "vite-plus/test";
import { advance, click, createGame, fire, hire, restart } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { deserialize, serialize } from "../../economy/save.ts";
import { AWAY_SECONDS, PEOPLE, person, SWEAT_SECONDS } from "../../economy/cronies.ts";
import { ACHIEVEMENTS } from "../achievements/list.ts";
import { achievements } from "../achievements/slot.ts";
import { VISITORS } from "../visitors/visitors.ts";
import { visitors } from "../visitors/slot.ts";
import { THINGS, thingOf } from "../works/things.ts";
import { buy, putAway, upgrade, works } from "../works/model.ts";
import { UPGRADES } from "../works/upgrades.ts";
import { MOMENT_KINDS, RECEIPT_KINDS } from "./moment-kinds.ts";
import { momentOf } from "./moments.ts";
import { readingOf } from "./readings.ts";
import { slipOf } from "./slips.ts";
import { read, reading, tell } from "./model.ts";
import { FIGHTS, JUDGES, TRIBUTES_GIVEN } from "../second-term/facts.ts";

let fresh: GameState;

beforeEach(() => {
  const seeded = works.put(visitors.put(createGame(), { seed: 7, wait: 1e6 }), { seed: 7 });
  fresh = advance({ ...seeded, cash: 1e6 }, 0.1);
});

const news = (state: GameState) => reading.of(state).news.map(({ id }) => id);
const book = (state: GameState) => reading.of(state).book.map(({ id }) => id);
const own = (state: GameState, thing: string): GameState => buy(state, thingOf(thing))!;

const unread = (state: GameState) => reading.of(state).unread;
const load = (slice: Record<string, Array<string | { id: string; paid: number }>>) => {
  const mechanics = { ...fresh.mechanics, reading: slice };
  return reading.of(deserialize(serialize({ ...fresh, mechanics }, 0))!.state).unread;
};

describe("receipts", () => {
  it("shows whatever happens at once, and keeps what belongs in the book through a reload", () => {
    const both = own(own(hire(click(fresh), "fred-trump")!, "shore-haven"), "beach-haven");
    const kept = ["hired/fred-trump", "thing/shore-haven", "thing/beach-haven"];
    expect(news(both)).toEqual(["first-cent", ...kept]);
    const back = deserialize(serialize(both, 0))!.state;
    expect([news(back), book(back), reading.of(back).unread]).toEqual([[], kept, kept]);
  });

  it("keeps an achievement new until its own story is read", () => {
    const state = achievements.put(fresh, { unopened: ["countersue", "self-made"] });
    const { unopened } = achievements.of(read(state, "achievement/self-made"));
    expect(unopened).toEqual(["countersue"]);
  });

  it("says nothing twice in a run, and keeps the book for the next", () => {
    const once = tell(tell(fresh, "thing/shore-haven"), "thing/shore-haven");
    expect(news(once)).toEqual(["thing/shore-haven"]);
    const again = tell(restart(once), "thing/shore-haven");
    expect([news(again), book(again)]).toEqual([["thing/shore-haven"], ["thing/shore-haven"]]);
  });

  it("prints a golden upgrade once, on the line of its thing", () => {
    const { thing, needs } = UPGRADES[0]!;
    const done = works.put({ ...fresh, cash: 1e12 }, { done: [thing], more: { [thing]: needs } });
    const golden = upgrade(tell(done, `thing/${thing}`), thingOf(thing))!;
    expect(news(golden)).toEqual([`thing/${thing}`, `golden/${thing}`]);
    expect(unread(golden), "with the last word on it").toEqual([`golden/${thing}`]);
  });

  it("tells how somebody went the first time in an era, and not again", () => {
    const hired = hire(fresh, "roy-cohn")!;
    const fired = fire(hired, "roy-cohn")!;
    const back = hire({ ...advance(fired, AWAY_SECONDS.left), cash: 1e6 }, "roy-cohn")!;
    const flipped = advance(back, person("roy-cohn").shelfLife + SWEAT_SECONDS);
    expect(flipped.working).toEqual([]);
    expect(book(flipped)).toEqual(["hired/roy-cohn", "fired/roy-cohn/trust-fund-kid"]);
  });

  it("announces no card, and files its thing at once and the decision once it is away", () => {
    const said = { thing: "trump-village", answer: 0, outcome: 0 };
    const card = { ...said, rate: 1, row: null, said: { ...said, cash: 0, gain: 0 } };
    const open = advance(works.put(fresh, { open: card, answers: [{ ...said, red: 90 }] }), 1);
    expect(book(open)).toEqual([]);
    const away = advance(putAway(open)!, 0.1);
    expect(readingOf(reading.of(away).book[0]!)?.note).toBe("YOU PAID $90, AND WERE IN THE RED");
    expect([news(away), book(away)]).toEqual([[], ["decision/trump-village/0/0"]]);
    const asks = own(fresh, "trump-village");
    expect([news(asks), book(asks)]).toEqual([[], ["thing/trump-village"]]);
  });

  it("keeps something new until its story is read, on its page or on a card", () => {
    const met = tell(tell(fresh, "thing/shore-haven"), "hired/fred-trump");
    const lost = tell(met, "fired/fred-trump/trust-fund-kid");
    expect(unread(lost), "one line for him, with the last word on him").toEqual([
      "thing/shore-haven",
      "fired/fred-trump/trust-fund-kid",
    ]);
    expect(unread(read(lost, "hired/fred-trump")), "which is not what this was").toHaveLength(2);
    const left = read(lost, "fired/fred-trump/trust-fund-kid");
    expect(unread(restart(left)), "the book and what is new in it outlast a run").toEqual([
      "thing/shore-haven",
    ]);

    const said = { thing: "trump-village", answer: 0, outcome: 0 };
    const asked = tell(fresh, "thing/trump-village");
    const card = { ...said, rate: 1, row: null, said: { ...said, cash: 0, gain: 0 } };
    const open = advance(works.put(asked, { open: card, answers: [said] }), 1);
    expect(unread(open)).toEqual(["thing/trump-village"]);
    expect(unread(advance(putAway(open)!, 0.1))).toEqual([]);
  });

  it("lights up nothing that is not in the book", () => {
    const book = [{ id: "thing/shore-haven", paid: 0 }];
    expect(load({ book, unread: ["thing/greenland", "thing/shore-haven"] })).toEqual([
      "thing/shore-haven",
    ]);
  });

  it("has words for everything that can happen", () => {
    const printed = [
      ...THINGS.map(({ id }) => `thing/${id}`),
      ...UPGRADES.map(({ thing }) => `golden/${thing}`),
      ...VISITORS.flatMap(({ id, quotes }) => [
        `clipping/${id}`,
        ...quotes.map((_, i) => `clipping/${id}/${i}`),
      ]),
      ...TRIBUTES_GIVEN.map(({ id }) => `tribute/${id}`),
      ...FIGHTS.map(({ state }) => `fight/${state}`),
      ...JUDGES.map(({ id }) => `ruled/${id}`),
    ];
    const told = [
      ...PEOPLE.flatMap(({ id, left }) => [
        ...["hired", "fired", "left", "goodbye"].map((kind) => `${kind}/${id}`),
        ...(left ? [`left/${id}/${left.era}`] : []),
      ]),
      ...JUDGES.map(({ id }) => `blocked/${id}`),
      ...ACHIEVEMENTS.map((each) => `achievement/${each.id}`),
    ];
    for (const id of [...printed, ...told]) {
      const { title = "", parts = [], sources = [] } = readingOf({ id, paid: 0 }) ?? {};
      expect(title, id).not.toBe("");
      expect(parts.length, `${id} has more to say than its moment`).toBeGreaterThan(0);
      parts.forEach(({ text }) => expect(text, id).not.toBe(""));
      expect(sources.length, `${id} can be looked up`).toBeGreaterThan(0);
    }
    const brief = ["first-cent", "woken", "unsaved"];
    for (const id of printed) {
      const { name = "", text = "" } = slipOf({ id, paid: 0 }) ?? {};
      expect([name, text], id).not.toContain("");
    }
    for (const id of [...told, ...brief]) {
      const { name = "", words = "" } = momentOf(fresh, { id, paid: 0 }) ?? {};
      expect(name, id).not.toBe("");
      expect(words.length, `${id}: ${words}`).toBeLessThan(90);
    }
    const kinds = new Set([...printed, ...told, ...brief].map((id) => id.split("/")[0]));
    expect(kinds, "every kind is looked at here").toEqual(
      new Set([...MOMENT_KINDS, ...RECEIPT_KINDS]),
    );
    expect(readingOf({ id: "thing/greenland", paid: 0 })).toBeNull();
  });
});
