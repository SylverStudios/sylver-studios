import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  addEffect,
  advance,
  click,
  createGame,
  cronyOf,
  DOZE,
  hire,
  isAsleep,
  isStill,
  rates,
  restart,
  upgradeMint,
} from "../../economy/economy.ts";
import { person, SWEAT_SECONDS } from "../../economy/cronies.ts";
import type { GameState } from "../../economy/economy.ts";
import { tightMoney } from "../../economy/format.ts";
import { catchUp, deserialize, serialize } from "../../economy/save.ts";
import { visitors } from "../visitors/slot.ts";
import type { EraId } from "../../economy/eras.ts";
import {
  ADMIRED,
  AFTER_VISITOR,
  COUNT,
  INFAMY,
  LEARNED,
  OPENS_AFTER,
  PLAYED,
  QUIET,
  RETURN,
  UPGRADE,
} from "./balance.ts";
import { give, running } from "./buffs.ts";
import { BEFORE_NOON, CASES, dilemmaOf } from "./dilemmas.ts";
import { finaleOf, groupsOf, THINGS, thingOf, thingsOf } from "./things.ts";
import {
  admired,
  answer,
  buy,
  canBuy,
  dollarsFor,
  fameOf,
  forSale,
  gilded,
  holdDown,
  infamyOf,
  luckOf,
  moreOf,
  onTheTable,
  peeledOff,
  peeling,
  putAway,
  putIn,
  slipCost,
  tryState,
  upgrade,
  works,
  yieldOf,
} from "./model.ts";
import { FIGHTS } from "../second-term/facts.ts";
import { pickFight } from "../second-term/model.ts";
import { lesson, moreOffers, rowsOf, take } from "./offers.ts";
import { changes, entails } from "./words.ts";

const RICH = 1e20;
const names = (state: GameState) => moreOffers(state).map(({ id }) => id);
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

const own = (state: GameState, id: string): GameState => must(buy(state, thingOf(id)));

/** In the era of a thing, with a few others and all the money he could want. */
function before(thing: string, state = fresh): GameState {
  const { era } = thingOf(thing);
  const done = thingsOf(era)
    .filter(({ id, kind }) => id !== thing && kind === "building")
    .slice(0, 6)
    .map(({ id }) => id);
  return works.put(
    { ...state, era, eraStarts: era === "casinos" ? [0, 1] : [0], cash: RICH },
    { done },
  );
}

/** The card about a thing, on the table. */
function asked(thing: string, state?: GameState): GameState {
  const open = wait(own(before(thing, state), thing), OPENS_AFTER + 0.5);
  expect(onTheTable(open)?.thing).toBe(thing);
  return open;
}

const income = (state: GameState): number => rates(state).perSecond;

describe("buying", () => {
  it("needs the money, takes it, and pays from that moment", () => {
    const { price } = THINGS[0]!;
    expect(buy({ ...fresh, cash: price - 0.01 }, THINGS[0]!)).toBeNull();
    const paid = must(buy({ ...fresh, cash: price + 1 }, THINGS[0]!));
    expect(paid.cash).toBeCloseTo(1);
    expect(income(paid)).toBeCloseTo(THINGS[0]!.income);
    expect(buy(paid, THINGS[0]!)).toBeNull();
  });

  it("keeps what happens once apart from what he builds", () => {
    const [built, once] = [forSale(fresh, "build"), forSale(fresh, "once")];
    expect(built.every(({ kind }) => kind === "building")).toBe(true);
    expect(once.map(({ id }) => id)).toEqual(["convention-center", "demolition"]);
    expect(built.length + once.length).toBe(thingsOf("trust-fund-kid").length - 1);
  });
});

describe("putting more in", () => {
  const plaza = thingOf("commodore");
  const rich = (more = 0): GameState =>
    works.put(
      { ...fresh, cash: RICH },
      { done: [plaza.id, "bonwit-teller"], more: { commodore: more } },
    );

  it("adds as much as the first time, and costs more every time", () => {
    const [once, first] = [rich(), moreOf(rich(), plaza)];
    const twice = must(putIn(once, plaza));
    const thrice = must(putIn(twice, plaza));
    expect(twice.cash).toBe(RICH - first);
    expect(income(twice) - income(once)).toBeCloseTo(plaza.income);
    expect(income(thrice) - income(twice)).toBeCloseTo(plaza.income);
    expect(moreOf(twice, plaza)).toBeGreaterThan(first);
    expect(putIn({ ...once, cash: first * 0.99 }, plaza)).toBeNull();
  });

  it("is only for what stands and is still his, in this era", () => {
    expect(putIn(rich(), thingOf("grand-hyatt"))).toBeNull();
    expect(putIn(own(rich(), "demolition"), thingOf("demolition"))).toBeNull();
    expect(putIn(works.put(rich(), { shares: { commodore: 0 } }), plaza)).toBeNull();
    expect(putIn({ ...rich(), era: "casinos" }, plaza)).toBeNull();
    expect(putIn(asked("bonwit-teller"), thingOf("shore-haven"))).toBeNull();
  });

  it("puts the upgrade up for sale, which makes that one thing pay more", () => {
    expect(upgrade(rich(UPGRADE.needs - 2), plaza)).toBeNull();
    const ready = rich(UPGRADE.needs - 1);
    const better = must(upgrade(ready, plaza));
    expect(yieldOf(better, plaza)).toBeCloseTo(yieldOf(ready, plaza) * UPGRADE.times);
    const other = thingOf("bonwit-teller");
    expect(yieldOf(better, other)).toBe(yieldOf(ready, other));
    expect(upgrade(better, plaza)).toBeNull();
  });

  it("keeps its place in the shop, by what it cost at first, and gives it to its golden upgrade until he has that", () => {
    const both = ["bonwit-teller", "commodore"];
    expect(names(rich())).toEqual(both);
    const ready = rich(UPGRADE.needs - 1);
    expect(names(ready)).toEqual(["bonwit-teller", "commodore/upgrade"]);
    expect(names(must(take(ready, moreOffers(ready)[1]!)))).toEqual(both);
  });

  it("is under everything new, even something cheap that he has skipped", () => {
    const rows = rowsOf(rich(), "property").map(({ how, thing }) => [how, thing.id]);
    const cheapest = thingsOf("trust-fund-kid").filter(({ kind }) => kind === "building");
    expect(rows).toEqual([
      ...cheapest
        .slice(0, 3)
        .toReversed()
        .map(({ id }) => ["new", id]),
      ["more", "bonwit-teller"],
      ["more", "commodore"],
    ]);
  });

  it("always has something new on every tab with anything left to buy, and never more than fits", () => {
    for (const { id: era } of PLAYED) {
      const all = thingsOf(era);
      for (let had = 0; had < all.length; had++) {
        const state = works.put(during(era), { done: all.slice(0, had).map(({ id }) => id) });
        const tabs = groupsOf(era).map((group) =>
          rowsOf(state, group).filter(({ how }) => how === "new" || how === "mystery"),
        );
        const left = all.slice(had);
        expect(tabs.map(({ length }) => length > 0)).toEqual(
          groupsOf(era).map((group) => left.some((each) => each.group === group)),
        );
        expect(Math.max(...tabs.map(({ length }) => length))).toBeLessThanOrEqual(3);
        expect(tabs.flat().some(({ thing }) => thing === left[0])).toBe(true);
      }
    }
  });

  it("is shown to him while he can pay for it, until he has done it a few times", () => {
    const all = moreOffers(rich());
    const row = lesson(rich(), all)!;
    expect(Math.min(...all.map(({ back }) => back))).toBe(all[row]!.back);
    expect(lesson({ ...rich(), cash: 0 }, all)).toBeNull();
    expect(lesson(rich(LEARNED - 1), all)).not.toBeNull();
    expect(lesson(rich(LEARNED), all)).toBeNull();
  });
});

describe("what happens once", () => {
  it("makes everything he owns pay more, in every era after it", () => {
    const poor = before("walk-of-fame");
    const famous = own(poor, "walk-of-fame");
    const { fame } = thingOf("walk-of-fame");
    expect(fameOf(famous)).toBe(fame);
    expect(income(famous)).toBeCloseTo(income(poor) * (1 + fame / 100));
    const later: GameState = { ...famous, era: "first-term" };
    expect(income(later)).toBeCloseTo(income(famous));
  });

  it("sells a product for a while, for less and less, and leaves the fame", () => {
    const poor = before("trump-steaks");
    const { seconds, income: pays, fame } = thingOf("trump-steaks");
    const times = 1 + fame / 100;
    const start = own(poor, "trump-steaks");
    expect(income(start)).toBeCloseTo((income(poor) + pays) * times);
    const later = wait(start, seconds / 2);
    expect(income(later)).toBeCloseTo((income(poor) + pays / 2) * times);
    expect(income(wait(later, seconds / 2 + 1))).toBeCloseTo(income(poor) * times);
  });

  it("pays for a stunt once, when it is over, whether or not he is there", () => {
    const start = own(before("tyson-spinks"), "tyson-spinks");
    const { seconds, lump } = thingOf("tyson-spinks");
    const steady = (state: GameState, to: number) => state.cash + income(state) * to;
    const still = wait(start, seconds - 1);
    expect(still.cash / steady(start, seconds - 1)).toBeCloseTo(1, 6);
    const state = catchUp({ ...still, cash: 0 }, 0, 600_000);
    expect(state.cash / (lump + income(start) * 600)).toBeCloseTo(1, 6);
  });
});

const alone = (state: GameState): GameState => ({ ...state, clicks: 1, idle: 0 });
const rich = (): GameState => own(before("shore-haven"), "shore-haven");

describe("left alone", () => {
  it("falls asleep after 30 seconds, and then everything stands still until he is pressed", () => {
    const start = addEffect(alone(rich()), {
      id: "x",
      target: "all",
      multiplier: 2,
      secondsLeft: DOZE.after + 5,
    });
    const asleep = wait(start, DOZE.after);
    expect(isAsleep(wait(start, DOZE.after - 1))).toBe(false);
    expect(isAsleep(asleep)).toBe(true);
    expect(wait(asleep, 3600)).toEqual(asleep);
    expect(isAsleep(click(asleep))).toBe(false);
    expect(wait(click(asleep), 1).seconds).toBeGreaterThan(asleep.seconds);
  });

  it("never falls asleep before his first press, nor while there is only something to watch", () => {
    expect(wait({ ...rich(), clicks: 0 }, 100).idle).toBe(0);
    const ending = works.put(alone(rich()), { ending: 100 });
    expect(wait(ending, 60).idle).toBe(0);
    expect(isAsleep(catchUp(ending, 0, 3_600_000))).toBe(true);
  });

  it("is not asleep behind a card, but nothing waits longer than that for an answer", () => {
    const open = { ...asked("bonwit-teller"), clicks: 1, idle: 0 };
    const stopped = wait(open, DOZE.after);
    expect(wait(stopped, 3600)).toEqual(stopped);
    expect(isStill(stopped)).toBe(true);
    expect(isAsleep(stopped)).toBe(false);
    expect(answer(stopped, 0) ?? answer(stopped, 1)).not.toBeNull();
  });

  it("starts counting again when a card comes up", () => {
    const bought = alone(own(before("bonwit-teller"), "bonwit-teller"));
    const up = wait({ ...bought, idle: 20 }, OPENS_AFTER + 0.5);
    expect(onTheTable(up)).not.toBeNull();
    expect(up.idle).toBeLessThan(OPENS_AFTER + 1);
  });
});

describe("a dilemma", () => {
  it("opens shortly after he buys its thing, and not at all for a thing without one", () => {
    const bought = own(before("bonwit-teller"), "bonwit-teller");
    expect(onTheTable(bought)).toBeNull();
    expect(onTheTable(wait(bought, OPENS_AFTER + 0.5))?.thing).toBe("bonwit-teller");
    expect(onTheTable(wait(own({ ...fresh, cash: RICH }, "shore-haven"), 20))).toBeNull();
  });

  it("waits until somebody is there to ask", () => {
    const state = catchUp(own(before("bonwit-teller"), "bonwit-teller"), 0, 600_000);
    expect(onTheTable(state)).toBeNull();
    expect(onTheTable(wait(state, OPENS_AFTER + 0.5))?.thing).toBe("bonwit-teller");
  });

  it("locks everything there is to buy, while money comes in", () => {
    const open = asked("bonwit-teller");
    expect(forSale(open, "build").some((thing) => canBuy(open, thing))).toBe(false);
    expect(upgradeMint(open)).toBeNull();
    expect(hire(open, "fred-trump")).toBeNull();
    expect(wait({ ...open, cash: 0 }, 2).cash).toBeGreaterThan(0);
  });

  it("keeps his cronies where they are until it is put away", () => {
    const served = {
      "fred-trump": { ...cronyOf(fresh, "fred-trump"), served: person("fred-trump").shelfLife },
    };
    const card = { ...asked("bonwit-teller"), cronies: served, working: ["fred-trump"] };
    const later = wait(card, 300);
    expect([later.cronies, later.gone]).toEqual([served, []]);
    expect(wait(must(putAway(must(answer(later, 1)))), SWEAT_SECONDS + 1).gone).toHaveLength(1);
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
    expect(canBuy(away, forSale(away, "build")[0]!)).toBe(true);
  });

  it("keeps visitors away, and stops the clock that brings them", () => {
    const open = visitors.put(asked("harrahs-trump-plaza"), { wait: 5 });
    const later = wait(open, 60);
    expect(visitors.of(later)).toMatchObject({ wait: 5, now: null });
    const away = must(putAway(must(answer(later, 1))));
    expect(visitors.of(wait(away, 3)).wait).toBeCloseTo(2);
  });

  it("lets a visitor who is on the screen finish first", () => {
    const stood = own(before("harrahs-trump-plaza"), "harrahs-trump-plaza");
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
  it("costs what it says, and leaves him in the red if he has not got it", () => {
    const open = asked("bonwit-teller");
    const cost = -dollarsFor(open, dilemmaOf("bonwit-teller")!.answers[0]!.outcomes[0]!.effects);
    const costs = (cash: number) => entails({ ...open, cash }, "bonwit-teller", 0)[0]!.parts;
    expect(must(answer({ ...open, cash: cost * 2 }, 0)).cash).toBeCloseTo(cost);
    expect(costs(cost)).toMatchObject([{ text: `-${tightMoney(cost)}` }]);
    expect(costs(cost / 2)).toMatchObject([{ text: `-${tightMoney(cost)}, IN THE RED` }]);
    const told = must(answer({ ...open, cash: cost / 2 }, 0));
    expect(told.cash).toBeCloseTo(-cost / 2);
    expect(rates(told)).toEqual(rates(open));
    expect(changes(told)).toMatchObject([{ amount: -cost, red: true }]);
    const back = must(deserialize(serialize(must(putAway(told)), 0))).state;
    expect(back.cash).toBe(told.cash);
    expect(canBuy(back, forSale(back, "build")[0]!)).toBe(false);
    expect(restart(back).cash).toBe(0);
  });

  it("does to his income what the answer and the outcome said it would, until its time is up", () => {
    const open = asked("trump-soho");
    const told = comesOut(open, 1, 0);
    const { id, seconds } = onTheTable(told)!.outcome!.effects.buff!;
    const [paid, lasting] = changes(told);
    expect(told.cash - open.cash).toBeCloseTo(paid!.amount);
    const away = must(putAway(told));
    const lost = rates(told).perSecond - rates(away).perSecond;
    expect(lost).toBeCloseTo(rates(told).perSecond / 2);
    expect(-lasting!.amount).toBeCloseTo(lost);
    expect(entails(open, "trump-soho", 1).at(-1)).toMatchObject({
      mark: "or",
      parts: [
        { icon: "bill", text: `-${tightMoney(-paid!.amount)}` },
        { text: `-${tightMoney(lost)}/SEC`, seconds },
      ],
    });
    const later = must(deserialize(serialize(wait(away, seconds - 1), 0))).state;
    expect(running(later)).toMatchObject([{ thing: "trump-soho", buff: { id }, left: 1 }]);
    expect(running(wait(later, 1.5))).toEqual([]);
  });

  it("asks nothing while there might be no room for what comes of it", () => {
    const cards = ["baja", "trump-soho", "jupiter", "doral", "chicago", "erie"];
    const full = cards.reduce(
      (now, thing) => give(now, thing, { id: "refunds", seconds: 60 }),
      before("palos-verdes"),
    );
    const bought = own(full, "palos-verdes");
    expect(onTheTable(wait(bought, OPENS_AFTER + 1))).toBeNull();
    expect(onTheTable(wait(bought, 61))?.thing).toBe("palos-verdes");
  });

  it("halves what a casino pays when it goes bankrupt, and leaves everything else alone", () => {
    const open = asked("taj-mahal");
    const told = comesOut(open, 1, 0);
    expect(works.of(told)).toMatchObject({ bankruptcies: 1, shares: { "taj-mahal": 0.5 } });
    expect(works.of(told).done).toEqual(works.of(open).done);
    expect(told.cash).toBe(open.cash);
    expect(rates(told).perSecond).toBeLessThan(rates(open).perSecond);
  });
});

const almost = (state: GameState): GameState =>
  works.put(state, {
    done: thingsOf(state.era).flatMap(({ id, kind }) => (kind === "finale" ? [] : [id])),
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
  const asking = wait(own(almost(during("first-term")), "election-2020"), OPENS_AFTER + 1);
  return must(putAway(must(answer(asking, 0))));
};

/** Every state is gone, and he has done what he really did about it. */
const lastCalls = (start: GameState): GameState =>
  BEFORE_NOON.reduce((state, { thing }) => {
    const asking = wait(state, state === start ? 40 : COUNT.asks + 0.5);
    expect(onTheTable(asking)?.thing).toBe(thing);
    expect(works.of(wait(asking, 60)).left).toBe(false);
    return must(putAway(must(answer(asking, 1))));
  }, start);

describe("the First Term", () => {
  it("turns a state gold with the first thing he has in it, and never one that he lost", () => {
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

  it("sells more of his winery for good when he brings it up", () => {
    const open = works.put(during("first-term"), {
      done: ["winery", "charlottesville"],
      shares: { winery: 1.4 },
      waiting: ["charlottesville"],
    });
    const told = comesOut(wait(open, OPENS_AFTER + 1), 1, 0);
    expect(works.of(told).shares).toEqual({ winery: 1.4 * 50 });
    expect(changes(told)[0]!.what).toBe("TRUMP WINERY, FOR GOOD");
  });

  it("never pays him for what he did at the border", () => {
    const { answers } = dilemmaOf("the-jacket")!;
    for (const { effects } of answers.flatMap(({ outcomes }) => outcomes)) {
      expect(effects.money ?? 0).toBeLessThanOrEqual(0);
      expect(effects.pays ?? 1).toBeLessThanOrEqual(1);
      expect(effects.infamy).toBeUndefined();
    }
  });

  it("stops paying for the office at noon, and for nothing else", () => {
    const start = counting();
    const noon = wait(lastCalls(start), COUNT.waits + 1);
    expect(works.of(noon)).toMatchObject({ left: true, won: null });
    expect(gilded(noon)).toEqual([]);
    const stopped = paying(start).filter((each) => !paying(noon).includes(each));
    expect(stopped.map(({ id }) => id).toSorted()).toEqual(["dc-hotel", "stopover"]);
  });
});

const asExile = (done: ReadonlyArray<string>, waiting: ReadonlyArray<string>): GameState =>
  works.put(during("exile"), { done, waiting });

/** He has won, and the states are on their way back. */
/** Everything in his second term but the hat, and every fight picked. */
const second = (): GameState => {
  const rich = { ...almost(during("second-term")), cash: 1e30 };
  const picked = FIGHTS.reduce((state) => must(pickFight(state)), rich);
  return works.put(picked, { waiting: [] });
};

const returning = (): GameState => {
  const asking = wait(own(almost(during("exile")), "election-2024"), OPENS_AFTER + 1);
  return must(putAway(must(answer(asking, 0))));
};

/** The Tape is on the table with these people at work, and he says sorry. */
const sorry = (working: ReadonlyArray<string>): GameState => {
  const taped = works.put(during("first-term"), { waiting: ["the-tape"] });
  const said = must(answer(wait({ ...taped, working: [...working] }, OPENS_AFTER + 1), 0));
  expect(said.working).toEqual(working);
  return advance(must(putAway(said)), 0.1);
};

it("costs a crony his job when the card says so, and only if he works there", () => {
  const out = sorry(["mike-pence", "billy-bush"]);
  expect(out.working).toEqual(["mike-pence"]);
  expect(out.gone).toEqual([{ id: "billy-bush", how: "left" }]);
  expect(sorry(["mike-pence"]).gone).toEqual([]);
});

describe("Exile", () => {
  it("serves a case when he has enough, whatever he bought", () => {
    const first = CASES.find(({ era }) => era === "exile");
    const some = ["fund", "cullman", "casper", "oman", "selma"].slice(0, first!.served! - 1);
    const next = own(asExile(some, []), "photo-book");
    expect(works.of(next).waiting).toEqual([first!.thing]);
  });

  it("sells his merchandise all over again for more when he loses a case, and for no other reason", () => {
    const sold = asExile(["photo-book", "trading-cards"], ["case-boxes"]);
    const open = wait(sold, OPENS_AFTER + 1);
    const book = thingOf("photo-book");
    expect(yieldOf(open, book)).toBeCloseTo(0);
    const lost = comesOut(open, 1, 0);
    expect(infamyOf(lost)).toBe(INFAMY);
    expect(yieldOf(lost, book)).toBeCloseTo(book.income * (1 + INFAMY / 100));
    expect(yieldOf(comesOut(open, 0, 0), book)).toBeCloseTo(0);
  });

  it("keeps the gold to the 25 states he held, until six come back by themselves", () => {
    expect(gilded(almost(during("exile")))).toHaveLength(25);
    const start = returning();
    expect(tryState(start)).toBeNull();
    const { first, every, turns, states, waits } = RETURN;
    expect(gilded(wait(start, first + turns + 0.1))).toContain(states[0]);
    const back = wait(start, first + every * (states.length - 1) + turns + 0.1);
    expect(gilded(back)).toHaveLength(31);
    expect(back.era).toBe("exile");
    expect(wait(back, waits).era).toBe("second-term");
  });
});

/** From the start of each era to where only what ends it is left, and what may still be in the way. */
const early = () =>
  PLAYED.flatMap(({ id }) => {
    const all = almost({ ...during(id), cash: 1e30 });
    const [first] = works.of(all).done;
    return [
      { ...during(id), cash: 1e30 },
      works.put(all, { done: works.of(all).done.slice(1) }),
      works.put(all, { waiting: [first!] }),
      ...(id === "second-term" ? [all] : []),
    ];
  });
const due = () =>
  PLAYED.map(({ id }) => ({
    ...(id === "second-term" ? second() : almost(during(id))),
    cash: 1e30,
  }));
/** The tab with what ends the era. */
const lastTab = (state: GameState) => rowsOf(state, finaleOf(state.era)!.group);
const isHidden = (state: GameState) => lastTab(state).some(({ how }) => how === "mystery");

describe("the last thing in an era", () => {
  it("has a row that hides it, once there is room, for exactly as long as it is not for sale", () => {
    const few = early().filter((state) => forSale(state, "build").length < 3);
    expect(few.length).toBeGreaterThan(PLAYED.length);
    expect(few.filter((state) => !isHidden(state))).toEqual([]);
    for (const state of due()) {
      const last = finaleOf(state.era)!;
      expect(isHidden(state)).toBe(false);
      expect(forSale(state, "build")).toEqual([last]);
      expect(lastTab(own(state, last.id)).filter(({ how }) => how === "new")).toEqual([]);
    }
  });

  it("cannot be bought while it is hidden", () => {
    expect(early().filter((state) => buy(state, finaleOf(state.era)!))).toEqual([]);
  });

  it("stands there to be looked at, and moves him on", () => {
    const bought = own(almost({ ...fresh, cash: RICH }), "trump-tower");
    expect(admired(wait(bought, ADMIRED - 0.5))?.id).toBe("trump-tower");
    expect(wait(bought, ADMIRED + 0.5).era).toBe("casinos");
  });

  it("is over after the last era, and starts again with only the best time", () => {
    const over = wait(own(second(), "hat-2028"), ADMIRED + 0.5);
    const { won, best } = works.of(over);
    expect(won).toBeGreaterThan(0);
    expect(best).toBe(won);
    const again = restart(over);
    expect(again.era).toBe("trust-fund-kid");
    expect(works.of(again)).toMatchObject({ done: [], won: null, best });
    // One that was played by other prices, or saved before there was a pace, is no record.
    const { pace: _, ...before } = works.of(second());
    const save = { ...second(), mechanics: { works: { ...before, best: 60 } } };
    expect(works.of(deserialize(serialize(save, 0))!.state).best).toBeNull();
  });

  it("comes in his second term with all 50 states gold, 19 of them from fights", () => {
    expect(gilded(almost(during("second-term")))).toHaveLength(31);
    expect(gilded(second())).toHaveLength(50);
  });
});

it("comes back from a save as it was, without whatever it has never heard of", () => {
  const state = works.put(must(answer(asked("bonwit-teller"), 1)), {
    more: { commodore: 3 },
    upgraded: ["commodore"],
  });
  const back = must(deserialize(serialize(state, 0))).state;
  expect(works.of(back)).toEqual({ ...works.of(state), news: [] });
  const odd = works.put(state, {
    done: ["nowhere"],
    waiting: ["nowhere", "shore-haven"],
    runs: { nowhere: 3 },
    more: { nowhere: 3 },
    upgraded: ["nowhere", "nautilus-hall"],
    answers: [{ thing: "bonwit-teller", answer: 9, outcome: 0 }],
    open: { thing: "bonwit-teller", rate: 1, said: { answer: 9, outcome: 0, cash: 0, gain: 0 } },
  });
  const cleaned = works.of(must(deserialize(serialize(odd, 0))).state);
  expect(cleaned).toMatchObject({ done: [], waiting: [], runs: {}, answers: [], open: null });
  expect(cleaned).toMatchObject({ more: {}, upgraded: [] });
});
