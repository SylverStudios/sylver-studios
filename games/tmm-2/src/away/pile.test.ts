import { beforeEach, describe, expect, it } from "vite-plus/test";
import "./set.ts";
import { advance, click, createGame, fire, hire, restart } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { deserialize, serialize } from "../economy/save.ts";
import { PEOPLE, person, stayOf } from "../economy/cabinet.ts";
import { VISITORS } from "../mechanics/visitors/visitors.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import { THINGS, thingOf } from "./facts.ts";
import { buy, putAway, works } from "./model.ts";
import { putAside, reading, tell } from "./pile.ts";
import { readingOf } from "./readings.ts";

let fresh: GameState;

beforeEach(() => {
  const seeded = works.put(visitors.put(createGame(), { seed: 7, wait: 1e6 }), { seed: 7 });
  fresh = advance({ ...seeded, cash: 1e6 }, 0.1);
});

const pile = (state: GameState) => reading.of(state).pile.map(({ id }) => id);
const book = (state: GameState) => reading.of(state).book.map(({ id }) => id);
const readAll = (state: GameState): GameState => {
  const next = putAside(state);
  return next ? readAll(next) : state;
};
const own = (state: GameState, thing: string): GameState => buy(state, thingOf(thing))!;

describe("the pile", () => {
  it("keeps everything in the order it happened, for as long as it takes, and through a reload", () => {
    const both = own(own(hire(click(fresh), "fred-trump")!, "shore-haven"), "beach-haven");
    const all = ["first-cent", "hired/fred-trump", "thing/shore-haven", "thing/beach-haven"];
    const back = deserialize(serialize(advance(both, 100), 0))!.state;
    expect(pile(back)).toEqual(all);
    const read = putAside(back)!;
    expect([pile(read), book(read)]).toEqual([all.slice(1), all.slice(0, 1)]);
  });

  it("hands nobody the same thing twice in a run, and keeps the scrapbook for the next", () => {
    const once = readAll(tell(fresh, "thing/shore-haven"));
    expect(pile(tell(once, "thing/shore-haven"))).toEqual([]);
    const again = restart(tell(once, "thing/beach-haven"));
    expect(book(again)).toEqual(["thing/shore-haven", "thing/beach-haven"]);
    expect(pile(tell(again, "thing/shore-haven"))).toEqual(["thing/shore-haven"]);
    expect(book(readAll(tell(again, "thing/shore-haven")))).toHaveLength(2);
  });

  it("does not warn about somebody who has gone", () => {
    const hired = readAll(hire(fresh, "fred-trump")!);
    const served = stayOf(person("fred-trump"), hired.era);
    const sweating = { ...hired, cabinet: { "fred-trump": { served } } };
    const warned = tell(tell(sweating, "thing/shore-haven"), "turned/fred-trump");
    const gone = fire(warned, "fred-trump")!;
    expect(pile(gone)).toEqual(["thing/shore-haven", "fired/fred-trump/trust-fund-kid"]);
    expect(book(gone)).toContain("turned/fred-trump");
  });

  it("files a decision once its card is away, and hands out no postcard for it", () => {
    const said = { thing: "trump-village", answer: 0, outcome: 0 };
    const card = { ...said, rate: 1, row: null, said };
    const open = advance(works.put(fresh, { open: card, answers: [said] }), 1);
    expect(book(open)).toEqual([]);
    expect(book(advance(putAway(open)!, 0.1))).toEqual(["decision/trump-village/0/0"]);
    expect(pile(own(fresh, "trump-village"))).toEqual([]);
  });

  it("starts an older save with a scrapbook of what he has, and nothing to read", () => {
    const { reading: _, ...mechanics } = works.put(fresh, { done: ["shore-haven"] }).mechanics;
    const old = advance({ ...fresh, mechanics }, 1);
    expect([pile(old), book(old)]).toEqual([[], ["thing/shore-haven"]]);
  });

  it("says that nothing is saved every time, and does not keep that", () => {
    const read = readAll(tell(fresh, "unsaved"));
    expect(book(read)).toEqual([]);
    expect(pile(tell(read, "unsaved"))).toEqual(["unsaved"]);
  });

  it("has words for everything there is to read", () => {
    const kinds = ["hired", "fired", "left", "goodbye"];
    const ids = [
      ...THINGS.map(({ id }) => `thing/${id}`),
      ...PEOPLE.flatMap(({ id }) => kinds.map((kind) => `${kind}/${id}`)),
      ...PEOPLE.flatMap(({ id, turned, left }) => [
        ...(turned ? [`turned/${id}`] : []),
        ...(left ? [`left/${id}/${left.era}`] : []),
      ]),
      ...VISITORS.flatMap(({ id, quotes }) => [
        `clipping/${id}`,
        ...quotes.map((_, i) => `clipping/${id}/${i}`),
      ]),
    ];
    for (const id of ids) {
      const { title = "", parts = [] } = readingOf({ id, paid: 0 }) ?? {};
      expect(title, id).not.toBe("");
      parts.forEach(({ text }) => expect(text, id).not.toBe(""));
    }
    expect(readingOf({ id: "thing/greenland", paid: 0 })).toBeNull();
  });
});
