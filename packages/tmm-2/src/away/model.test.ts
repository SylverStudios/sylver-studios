import { beforeEach, describe, expect, it } from "vite-plus/test";
import "./set.ts";
import { advance, createGame, hire, rates, restart, upgradeMint } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { catchUp, deserialize, serialize } from "../economy/save.ts";
import { visitors } from "../mechanics/visitors/slot.ts";
import type { EraId } from "../economy/eras.ts";
import { AFTER_VISITOR, COUNT, GARNISH, OPENS_AFTER, PLAYED, QUIET, ROWS } from "./balance.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { THINGS, thingOf, thingsOf } from "./facts.ts";
import {
  admired,
  answer,
  canOrder,
  costOf,
  dollarsFor,
  FINALE,
  gilded,
  holdDown,
  isOpen,
  jobIn,
  luckOf,
  nextIn,
  onTheTable,
  order,
  payingOff,
  peeledOff,
  peeling,
  putAway,
  slipCost,
  stopFor,
  tryState,
  works,
  yieldOf,
} from "./model.ts";
import type { Order } from "./model.ts";

const RICH = 1e15;
let fresh: GameState;

beforeEach(() => {
  fresh = works.put(visitors.put(createGame(), { seed: 7, wait: 1e6 }), { seed: 7 });
});

const must = <T>(value: T | null): T => {
  expect(value).not.toBeNull();
  return value!;
};

/** Lets the clock run, a tick at a time, as it does with somebody watching. */
function wait(state: GameState, seconds: number): GameState {
  let now = state;
  for (let i = 0; i < seconds * 4; i++) {
    now = advance(now, 0.25);
  }
  return now;
}

const build = (state: GameState, which: Order): GameState =>
  wait(must(order(state, which)), nextIn(state, which)!.seconds + 0.25);

/** Everything before a thing in its row is finished, and it is about to be. */
function before(thing: string, state = fresh): GameState {
  const { row, era } = thingOf(thing);
  const list = THINGS.filter((each) => each.row === row);
  const others = THINGS.filter((each) => each.era === era && each.row !== row && each.row);
  const done = [
    ...others.slice(0, 5),
    ...list.slice(
      0,
      list.findIndex(({ id }) => id === thing),
    ),
  ].map(({ id }) => id);
  return works.put(
    { ...state, era, eraStarts: era === "casinos" ? [0, 1] : [0], cash: RICH },
    { done },
  );
}

/** The card about a thing, on the table. */
function asked(thing: string, state?: GameState): GameState {
  const ready = before(thing, state);
  const open = wait(build(ready, thingOf(thing).row!), OPENS_AFTER + 0.5);
  expect(onTheTable(open)?.thing).toBe(thing);
  return open;
}

describe("buying", () => {
  it("needs the money, and takes it at once", () => {
    const { price } = THINGS[0]!;
    expect(order(fresh, "brooklyn")).toBeNull();
    expect(order({ ...fresh, cash: price - 0.01 }, "brooklyn")).toBeNull();
    const paid = must(order({ ...fresh, cash: price + 1 }, "brooklyn"));
    expect(paid.cash).toBeCloseTo(1);
  });

  it("takes time to build, and pays only once it stands", () => {
    const ordered = must(order({ ...fresh, cash: 10 }, "brooklyn"));
    const { seconds, id } = THINGS[0]!;
    const nearly = wait(ordered, seconds - 0.5);
    expect(works.of(nearly).done).toEqual([]);
    expect(rates(nearly).perSecond).toBe(0);
    const stood = wait(nearly, 0.75);
    expect(works.of(stood).done).toEqual([id]);
    expect(rates(stood).perSecond).toBeGreaterThan(0);
  });

  it("does one thing at a time in a row", () => {
    const ordered = must(order({ ...fresh, cash: RICH }, "brooklyn"));
    expect(canOrder(ordered, "brooklyn")).toBe(false);
  });

  it("goes on building while nobody is there, and asks him nothing until he is back", () => {
    const ordered = must(order(before("bonwit-teller"), "manhattan"));
    const { state } = catchUp(ordered, 0, 600_000);
    expect(works.of(state).done).toContain("bonwit-teller");
    expect(onTheTable(state)).toBeNull();
    expect(onTheTable(wait(state, OPENS_AFTER + 0.5))?.thing).toBe("bonwit-teller");
  });
});

describe("a dilemma", () => {
  it("opens shortly after its thing is finished, and not at all for a thing without one", () => {
    const stood = build(before("bonwit-teller"), "manhattan");
    expect(works.of(stood).waiting).toEqual(["bonwit-teller"]);
    expect(onTheTable(stood)).toBeNull();
    expect(onTheTable(wait(stood, OPENS_AFTER + 0.5))?.thing).toBe("bonwit-teller");
    expect(dilemmaOf("shore-haven")).toBeUndefined();
    const plain = wait(build({ ...fresh, cash: RICH }, "brooklyn"), 20);
    expect(onTheTable(plain)).toBeNull();
  });

  it("locks everything there is to buy, while money comes in and work goes on", () => {
    const ready = before("bonwit-teller");
    const row = canOrder(ready, "queens") ? "queens" : "staten-island";
    const busy = must(order(ready, row));
    const held = works.put(busy, {
      waiting: ["bonwit-teller"],
      done: [...works.of(busy).done, "bonwit-teller"],
    });
    const open = wait(held, 0.5);
    expect(onTheTable(open)?.thing).toBe("bonwit-teller");
    for (const which of ["brooklyn", "queens", "staten-island", "manhattan", FINALE] as const) {
      expect(order(open, which)).toBeNull();
    }
    expect(upgradeMint(open)).toBeNull();
    expect(hire(open, "fred-trump")).toBeNull();
    const later = wait(open, 2);
    expect(later.cash).toBeGreaterThan(open.cash);
    expect(jobIn(later, row)!.left).toBeCloseTo(jobIn(open, row)!.left - 2);
  });

  it("stays until it is answered, and no other opens meanwhile", () => {
    const open = works.put(asked("bonwit-teller"), { waiting: ["commodore"] });
    const later = wait(open, 300);
    expect(onTheTable(later)?.thing).toBe("bonwit-teller");
    expect(putAway(later)).toBeNull();
    const told = must(answer(later, 1));
    expect(answer(told, 0)).toBeNull();
    expect(onTheTable(wait(told, 60))?.outcome).not.toBeNull();
    const away = must(putAway(told));
    expect(onTheTable(wait(away, QUIET - 1))).toBeNull();
    expect(onTheTable(wait(away, QUIET + 1))?.thing).toBe("commodore");
    expect(canOrder(away, "brooklyn") || canOrder(away, "queens")).toBe(true);
  });

  it("keeps visitors away, and stops the clock that brings them", () => {
    const open = visitors.put(asked("harrahs-trump-plaza"), { wait: 5 });
    const later = wait(open, 60);
    expect(visitors.of(later)).toMatchObject({ wait: 5, now: null });
    const away = must(putAway(must(answer(later, 1))));
    expect(visitors.of(wait(away, 3)).wait).toBeCloseTo(2);
  });

  it("lets a visitor who is on the screen finish first", () => {
    const stood = build(before("harrahs-trump-plaza"), "atlantic-city");
    const crossing = visitors.put(stood, { now: "eagle", left: 9 });
    expect(onTheTable(wait(crossing, 8))).toBeNull();
    expect(visitors.of(wait(crossing, 8)).now).toBe("eagle");
    const gone = wait(crossing, 9.5);
    expect(visitors.of(gone).now).toBeNull();
    expect(onTheTable(gone)).toBeNull();
    expect(onTheTable(wait(gone, AFTER_VISITOR + 0.5))?.thing).toBe("harrahs-trump-plaza");
  });

  it("comes out the same after going back to a save, and not always the same in another game", () => {
    const open = asked("bonwit-teller");
    const back = must(deserialize(serialize(open, 0))).state;
    expect(onTheTable(back)?.thing).toBe("bonwit-teller");
    const came = onTheTable(must(answer(open, 1)))!.said;
    expect(onTheTable(must(answer(back, 1)))!.said).toEqual(came);
    expect(onTheTable(must(answer(wait(back, 30), 1)))!.said).toEqual(came);
    const lucks = Array.from({ length: 40 }, (_, seed) =>
      luckOf(works.put(open, { seed: seed + 1 }), "bonwit-teller"),
    );
    expect(lucks.some((luck) => luck < 0.75)).toBe(true);
    expect(lucks.some((luck) => luck >= 0.75)).toBe(true);
  });
});

/** The row in which the card on the table would stop the work. */
const rowOf = (state: GameState): Order =>
  ROWS.find(({ id }) => id === works.of(state).open?.row)!.id;

/** Answers with whichever seed gives this outcome. */
function comesOut(open: GameState, which: number, outcome: number): GameState {
  for (let seed = 1; seed < 500; seed++) {
    const told = must(answer(works.put(open, { seed }), which));
    if (onTheTable(told)?.said?.outcome === outcome) {
      return told;
    }
  }
  throw new Error("It never comes out like that");
}

describe("what comes of it", () => {
  it("costs what it says, and cannot be chosen without the money if it is certain", () => {
    const open = asked("bonwit-teller");
    const cost = costOf(open, dilemmaOf("bonwit-teller")!.answers[0]!);
    expect(cost).toBeGreaterThan(0);
    expect(answer({ ...open, cash: cost / 2 }, 0)).toBeNull();
    const paid = must(answer(open, 0));
    expect(open.cash - paid.cash).toBeCloseTo(cost, 2);
    expect(stopFor(paid, works.of(open).open!.row!)).toBeGreaterThan(0);
  });

  it("takes what he has not got out of half of what he makes, for a while", () => {
    const open = { ...asked("demolition"), cash: 0 };
    const cost = -dollarsFor(open, dilemmaOf("demolition")!.answers[1]!.outcomes[0]!.effects);
    const told = comesOut(open, 1, 0);
    expect(told.cash).toBe(0);
    expect(rates(told).perSecond).toBeCloseTo(rates(open).perSecond * GARNISH.share);
    const { rate } = works.of(open).open!;
    expect(payingOff(told)).toBeCloseTo(cost / rate / GARNISH.share);
    expect(payingOff(wait(told, GARNISH.longest + 1))).toBe(0);
  });

  it("halves what a casino pays when it goes bankrupt, and leaves everything else alone", () => {
    const open = asked("taj-mahal");
    const told = comesOut(open, 1, 0);
    expect(works.of(told)).toMatchObject({ bankruptcies: 1, shares: { "taj-mahal": 0.5 } });
    expect(works.of(told).done).toEqual(works.of(open).done);
    expect(told.cash).toBe(open.cash);
    expect(rates(told).perSecond).toBeLessThan(rates(open).perSecond);
  });

  it("holds up a row, and then lets it go on", () => {
    const told = comesOut(asked("bonwit-teller"), 1, 1);
    const row = rowOf(told);
    const seconds = stopFor(told, row);
    const away = must(putAway(told));
    expect(canOrder(away, row)).toBe(false);
    expect(canOrder(wait(away, seconds + 0.5), row)).toBe(true);
  });
});

const almost = (state: GameState): GameState =>
  works.put(state, {
    done: thingsOf(state.era).flatMap(({ id, row }) => (row === null ? [] : [id])),
  });
const during = (era: EraId): GameState => ({
  ...fresh,
  era,
  eraStarts: PLAYED.slice(0, PLAYED.findIndex(({ id }) => id === era) + 1).map((_, i) => i),
  cash: RICH,
  lifetimeEarned: RICH,
});

const paying = (state: GameState) =>
  thingsOf("first-term").filter((each) => yieldOf(state, each) > 0);

/** The votes are being counted. */
const counting = (): GameState => {
  const asking = wait(build(almost(during("first-term")), FINALE), OPENS_AFTER + 1);
  return must(putAway(must(answer(asking, 0))));
};

describe("the First Term", () => {
  it("turns a state gold with the first thing he finishes in it, and never one that he lost", () => {
    const rich = during("first-term");
    expect(gilded(rich)).toEqual([]);
    expect(gilded(works.put(rich, { done: ["convention"] }))).toEqual(["Ohio"]);
    expect(gilded(almost(rich))).toHaveLength(30);
    const tried = must(tryState(almost(rich)));
    expect(tried.cash).toBe(RICH - slipCost(almost(rich)));
    expect(gilded(tried)).toHaveLength(30);
  });

  it("loses five states in the count, while money still comes in", () => {
    const start = counting();
    expect(peeling(start)).toEqual([]);
    const { first, every, peels, states } = COUNT;
    const going = wait(start, first + 0.5);
    expect(peeling(going)).toEqual(["Arizona"]);
    expect(going.cash).toBeGreaterThan(start.cash);
    const done = wait(start, first + every * 4 + peels + 1);
    expect(gilded(done)).toHaveLength(25);
    expect(states.filter((name) => gilded(done).includes(name))).toEqual([]);
  });

  it("lets him hold one down for money every second, and then it lets go anyway", () => {
    const going = wait(counting(), COUNT.first + 1);
    expect(holdDown(going, "Georgia")).toBeNull();
    const held = must(holdDown(going, "Arizona"));
    const later = wait(held, 2);
    expect(peeledOff(later, "Arizona")).toBe(peeledOff(held, "Arizona"));
    expect(later.cash).toBeLessThan(wait(going, 2).cash);
    const slipped = wait(held, COUNT.holds + 1);
    expect(peeledOff(slipped, "Arizona")).toBeGreaterThan(peeledOff(held, "Arizona"));
    expect(holdDown(slipped, "Arizona")).toBeNull();
    expect(works.of(wait({ ...held, cash: 0 }, 0.25)).count?.holding).toBeNull();
  });

  it("stops paying for the office at noon, and for nothing else", () => {
    const start = counting();
    const noon = wait(start, 45);
    expect(works.of(noon)).toMatchObject({ left: true, won: null });
    expect(gilded(noon)).toEqual([]);
    const stopped = paying(start).filter((each) => !paying(noon).includes(each));
    expect(stopped.map(({ id }) => id).toSorted()).toEqual([
      "dc-hotel",
      "g7",
      "inauguration",
      "stopover",
    ]);
  });
});

describe("the last thing in an era", () => {
  it("is for sale once the rest is finished and decided, for money like anything else", () => {
    expect(isOpen(fresh, FINALE)).toBe(false);
    const state = almost(fresh);
    expect(isOpen(works.put(state, { waiting: ["bonwit-teller"] }), FINALE)).toBe(false);
    expect(canOrder(state, FINALE)).toBe(false);
    const rich = { ...state, cash: RICH };
    expect(must(order(rich, FINALE)).cash).toBe(RICH - thingOf("trump-tower").price);
  });

  it("moves him on", () => {
    const ordered = must(order(almost({ ...fresh, cash: RICH }), FINALE));
    expect(admired(wait(ordered, thingOf("trump-tower").seconds - 1))?.id).toBe("trump-tower");
    expect(wait(ordered, thingOf("trump-tower").seconds + 0.25).era).toBe("casinos");
  });

  it("is over after the last era, and starts again with only the best time", () => {
    const over = wait(counting(), 80);
    const { won, best } = works.of(over);
    expect(won).toBeGreaterThan(0);
    expect(best?.seconds).toBe(won);
    const again = restart(over);
    expect(again.era).toBe("trust-fund-kid");
    expect(works.of(again)).toMatchObject({ done: [], won: null, best });
  });

  it("goes on from a save that ended when there were fewer eras, and forgets its time", () => {
    const old = works.put(almost(during("casinos")), { won: 900 });
    const text = serialize(old, 0).replace('"best":null', '"best":{"seconds":900}');
    const on = advance(must(deserialize(text)).state, 0.25);
    expect(on.era).toBe("apprentice");
    expect(works.of(on)).toMatchObject({ won: null, best: null });
  });
});

it("comes back from a save as it was, without whatever this version has never heard of", () => {
  const state = must(answer(asked("bonwit-teller"), 1));
  const back = must(deserialize(serialize(state, 0))).state;
  expect(works.of(back)).toEqual({ ...works.of(state), news: [] });
  const odd = works.put(state, {
    done: ["nowhere"],
    waiting: ["nowhere", "shore-haven"],
    jobs: { brooklyn: { thing: "nowhere", left: 3 } },
    answers: [{ thing: "bonwit-teller", answer: 9, outcome: 0 }],
    open: { thing: "bonwit-teller", rate: 1, row: "manhattan", said: { answer: 9, outcome: 0 } },
  });
  const cleaned = works.of(must(deserialize(serialize(odd, 0))).state);
  expect(cleaned).toMatchObject({ done: [], waiting: [], jobs: {}, answers: [], open: null });
});
