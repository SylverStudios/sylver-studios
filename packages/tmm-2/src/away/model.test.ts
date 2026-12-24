import { beforeEach, describe, expect, it } from "vite-plus/test";
import "./set.ts";
import { advance, createGame, hire, rates, restart } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { deserialize, serialize } from "../economy/save.ts";
import { DELAY, FILINGS, LANDED, PATIENCE, PENALTY, WARY } from "./balance.ts";
import { claimantOf, THINGS, thingsOf } from "./facts.ts";
import {
  caller,
  canFile,
  canOrder,
  comingDue,
  delay,
  file,
  FINALE,
  gotAwayWith,
  isOpen,
  isWary,
  letThemFall,
  lineOf,
  nextIn,
  order,
  owedAtTheDoor,
  pay,
  sendLawyers,
  shout,
  shoutsNeeded,
  startShouting,
  works,
} from "./model.ts";
import type { Claim, Order } from "./model.ts";

const RICH = 1e12;
let fresh: GameState;

beforeEach(() => {
  fresh = createGame();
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

/** Puts somebody in the line who has had this much patience left. */
function owes(state: GameState, thing: string, owed: number, left: number): GameState {
  const meek = claimantOf(thing).kind === "meek";
  const one: Claim = { thing, owed, left, meek, delays: 0 };
  return works.put(state, { line: [...works.of(state).line, one] });
}

const inCasinos = (): GameState => ({
  ...fresh,
  era: "casinos",
  eraStarts: [0, 1],
  cash: RICH,
  lifetimeEarned: RICH,
});

const FIERCE = "trump-village:new-york-state";
const MEEK = "park-briar:irs-park-briar";
const called = (owed = 100): GameState => {
  const state = wait(owes({ ...fresh, cash: RICH }, FIERCE, owed, 0.25), 0.5);
  expect(caller(state)?.thing).toBe(FIERCE);
  return state;
};

describe("building now", () => {
  it("costs nothing to order, and pays and is owed for once it stands", () => {
    const ordered = must(order(fresh, "brooklyn"));
    const { price, seconds, claimants, id } = THINGS[0]!;
    expect(ordered.cash).toBe(0);
    expect(comingDue(ordered)).toBe(price);
    expect(rates(ordered).perSecond).toBe(0);
    const stood = wait(ordered, seconds + 0.25);
    expect(works.of(stood).done).toEqual([id]);
    expect(rates(stood).perSecond).toBeGreaterThan(0);
    expect(owedAtTheDoor(stood)).toBeCloseTo(price);
    expect(lineOf(stood)).toHaveLength(claimants.length);
  });

  it("does one thing at a time in a row", () => {
    expect(canOrder(must(order(fresh, "brooklyn")), "brooklyn")).toBe(false);
  });

  it("splits the bill among everybody who did the work", () => {
    const taj = THINGS.find(({ id }) => id === "taj-mahal")!;
    const before = thingsOf("casinos").filter(({ row }) => row === "atlantic-city");
    const state = works.put(inCasinos(), {
      done: before.slice(0, before.indexOf(taj)).map(({ id }) => id),
    });
    const stood = build(state, "atlantic-city");
    expect(lineOf(stood)).toHaveLength(taj.claimants.length);
    expect(owedAtTheDoor(stood)).toBeCloseTo(taj.price);
  });

  it("wants cash up front in a row that is owed too much, and has no bill for it", () => {
    const bills = [
      "shore-haven:justice-department",
      "beach-haven:prince-georges",
      "trump-village:new-york-state",
    ];
    expect(bills).toHaveLength(WARY);
    const wary = bills.reduce((state, thing) => owes(state, thing, 1, 40), fresh);
    expect(isWary(wary, "brooklyn")).toBe(true);
    expect(isWary(wary, "queens")).toBe(false);
    expect(order(wary, "brooklyn")).toBeNull();
    const rich = { ...wary, cash: RICH };
    const prepaid = must(order(rich, "brooklyn"));
    expect(prepaid.cash).toBeLessThan(RICH);
    expect(comingDue(prepaid)).toBe(0);
  });
});

describe("the line", () => {
  it("stands in the order they will lose patience", () => {
    const state = owes(owes(fresh, MEEK, 5, 30), FIERCE, 5, 10);
    expect(lineOf(state).map(({ thing }) => thing)).toEqual([FIERCE, MEEK]);
  });

  it("sends the first one ever home with nothing", () => {
    const stood = build(fresh, "brooklyn");
    const after = wait(stood, PATIENCE.first + 1);
    expect(lineOf(after)).toEqual([]);
    expect(gotAwayWith(after).people).toBe(1);
  });

  it("gives up if that is what they really did, and otherwise comes after him", () => {
    const meek = wait(owes(fresh, MEEK, 5, 1), 1.5);
    expect(works.of(meek).tally["gave-up"]?.people).toBe(1);
    expect(caller(wait(owes(fresh, FIERCE, 5, 1), 1.5))?.thing).toBe(FIERCE);
  });

  it("takes what is owed from what he has, and only then", () => {
    const state = owes({ ...fresh, cash: 100 }, FIERCE, 60, 30);
    expect(state.cash).toBe(100);
    const paid = must(pay(state, FIERCE));
    expect(paid.cash).toBe(40);
    expect(gotAwayWith(paid).people).toBe(0);
    expect(pay(owes(fresh, FIERCE, 60, 30), FIERCE)).toBeNull();
  });
});

describe("whoever comes through the door", () => {
  it("wants more than they were owed", () => {
    expect(must(pay(called(), FIERCE)).cash).toBeCloseTo(RICH - 100 * PENALTY.pay);
  });

  it("goes away if he shouts enough, sends lawyers or blames somebody", () => {
    let loud = must(startShouting(called()));
    for (let i = shoutsNeeded(loud); i > 0; i--) {
      loud = must(shout(loud));
    }
    expect(works.of(loud).tally["shouted"]?.people).toBe(1);
    expect(works.of(must(sendLawyers(called()))).tally["lawyers"]?.people).toBe(1);
    const staffed = must(hire(called(), "roy-cohn"));
    const fallen = must(letThemFall(staffed));
    expect(works.of(fallen).tally["blamed"]?.people).toBe(1);
    expect(fallen.seats).not.toContain("roy-cohn");
  });

  it("comes back for more after a delay", () => {
    const later = must(delay(called()));
    expect(caller(later)).toBeNull();
    expect(owedAtTheDoor(later)).toBeCloseTo(100 * DELAY.grows);
  });

  it("goes to a judge if nobody answers, who takes more and stops the work there", () => {
    const state = wait({ ...called(100), cash: 1000 }, 21);
    expect(state.cash).toBeCloseTo(1000 - 100 * PENALTY.judge);
    expect(works.of(state).padlocks["brooklyn"]).toBeGreaterThan(LANDED.padlock - 5);
  });

  it("is owed the rest by a judge when he has not got it all", () => {
    const broke = wait({ ...called(100), cash: 50 }, 21);
    expect(broke.cash).toBe(0);
    expect(works.of(broke).debt).toBeCloseTo(100 * PENALTY.judge - 50);
    expect(isWary(broke, "queens")).toBe(true);
  });
});

const owing = (): GameState => owes(inCasinos(), "taj-mahal:pianos", 500, 30);

describe("bankruptcy", () => {
  it("comes with the casinos", () => {
    expect(canFile({ ...fresh, cash: RICH })).toBe(false);
    expect(canFile(owing())).toBe(true);
  });

  it("empties the line, costs half of one row, and leaves everything else alone", () => {
    const state = works.put(owing(), { done: ["harrahs-trump-plaza"] });
    const filed = must(file(state));
    expect(lineOf(filed)).toEqual([]);
    expect(filed.cash).toBe(state.cash);
    expect(works.of(filed).done).toEqual(works.of(state).done);
    expect(rates(filed).perSecond).toBeCloseTo(rates(state).perSecond * FILINGS.keeps);
  });

  it("works six times and no more", () => {
    expect(FILINGS.most).toBe(6);
    expect(canFile(works.put(owing(), { filings: 6 }))).toBe(false);
  });
});

const almost = (state: GameState): GameState =>
  works.put(state, {
    done: thingsOf(state.era).flatMap(({ id, row }) => (row === null ? [] : [id])),
  });

describe("the last thing in an era", () => {
  it("opens when the rest is finished, and only wants to see the money", () => {
    expect(isOpen(fresh, FINALE)).toBe(false);
    const state = almost(fresh);
    expect(canOrder(state, FINALE)).toBe(false);
    const rich = { ...state, cash: RICH };
    expect(must(order(rich, FINALE)).cash).toBe(RICH);
  });

  it("moves him on, and remembers whom he left standing there", () => {
    const state = owes(almost({ ...fresh, cash: RICH }), "grand-hyatt:subway-stairs", 700, 500);
    const next = build(state, FINALE);
    expect(next.era).toBe("casinos");
    expect(lineOf(next)).toEqual([]);
    expect(works.of(next).leftBehind).toEqual([{ thing: "grand-hyatt:subway-stairs", owed: 700 }]);
    expect(gotAwayWith(next).people).toBe(1);
  });

  it("is over after The Apprentice, and starts again with only the best time", () => {
    const over = build(almost(inCasinos()), FINALE);
    const { won, best } = works.of(over);
    expect(won).toBeGreaterThan(0);
    expect(best?.seconds).toBe(won);
    const again = restart(over);
    expect(again.era).toBe("trust-fund-kid");
    expect(works.of(again)).toMatchObject({ done: [], won: null, best });
  });
});

it("comes back from a save as it was, without whatever this version has never heard of", () => {
  const state = owes(must(order(build(fresh, "brooklyn"), "brooklyn")), FIERCE, 9, 20);
  const back = must(deserialize(serialize(state, 0))).state;
  expect(works.of(back)).toEqual({ ...works.of(state), news: [] });
  const odd = works.put(owes(state, FIERCE, 1, 1), {
    line: [{ thing: "nowhere:nobody", owed: 1, left: 1, meek: true, delays: 0 }],
    done: ["nowhere"],
  });
  const cleaned = works.of(must(deserialize(serialize(odd, 0))).state);
  expect([cleaned.line, cleaned.done]).toEqual([[], []]);
});
