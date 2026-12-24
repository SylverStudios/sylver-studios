import { describe, expect, it } from "vite-plus/test";
import { advance, createGame, estate, rates, restart } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { emit } from "../../economy/mechanics.ts";
import { frenzy, FULL as TWEET, post, posting } from "../posting/model.ts";
import {
  ANSWER,
  buyImmunity,
  CASES,
  DELAY,
  dossier,
  FULL,
  heat,
  IMMUNITY,
  judgment,
  LAWYERS,
  lawyerPrice,
  love,
  nextTrial,
  payLawyers,
  PENALTIES,
  postpone,
  raise,
  SAFE,
  shout,
  SHOUT,
  shoutPower,
  SPENT,
  startShouting,
} from "./model.ts";

type Slice = Parameters<typeof heat.put>[1];

/** Rich, well housed, and with nothing in the news for a while. */
const during = (era: EraId, slice: Slice = {}): GameState =>
  heat.put(
    {
      ...createGame(),
      era,
      cash: 1e12,
      lifetimeEarned: 1e12,
      properties: estate({ tenement: 50, casino: 20 }),
    },
    { news: 1e6, ...slice },
  );

const tried = (era: EraId, id: string, slice: Slice = {}): GameState =>
  during(era, { heat: FULL, trial: { id, seconds: ANSWER, size: 1, delays: 0 }, ...slice });

const shouts = (state: GameState, times: number): GameState =>
  Array.from({ length: times }).reduce<GameState>(
    (current) => shout(current)!,
    startShouting(state)!,
  );

const sent = (state: GameState) =>
  frenzy(post(posting.put(state, { typed: TWEET }), 12)!)!.multiplier;

const typed = (state: GameState) => posting.of(emit(state, { type: "click" })).typed;

describe("the meter", () => {
  it("does not exist before the First Term", () => {
    const state = during("apprentice");
    expect(heat.of(emit(state, { type: "flip", person: "roy-cohn" })).heat).toBe(0);
  });

  it("goes up for posts, louder ones more, for firings and for people who flip", () => {
    const state = during("first-term");
    const after = (amount: number) =>
      heat.of(emit(state, { type: "mechanic", from: "posting", what: "posted", amount })).heat;
    expect(after(1)).toBeGreaterThan(0);
    expect(after(4)).toBe(after(1) * 4);
    const fired = heat.of(emit(state, { type: "fire", person: "roy-cohn" })).heat;
    const flipped = heat.of(emit(state, { type: "flip", person: "roy-cohn" })).heat;
    expect(flipped).toBeGreaterThan(fired);
  });

  it("lets a promotion go by, since nobody was fired", () => {
    const state = during("second-term", { heat: 50 });
    expect(heat.of(emit(state, { type: "fire", person: "elon-musk" })).heat).toBe(50);
  });

  it("hears what comes across the screen, for better and worse", () => {
    const state = during("exile", { heat: 50 });
    const after = (what: string, amount: number) =>
      heat.of(emit(state, { type: "mechanic", from: "visitors", what, amount })).heat;
    expect(after("cooled", 3)).toBe(44);
    expect(after("cooled", 1)).toBe(48);
    expect(after("heated", 1)).toBe(52);
    const cold = heat.put(state, { heat: 1 });
    const served = emit(cold, { type: "mechanic", from: "visitors", what: "cooled", amount: 3 });
    expect(heat.of(served).heat).toBe(0);
  });

  it("starts with whatever the grifts left behind", () => {
    const opened = emit(during("first-term"), { type: "era", era: "first-term" });
    expect(heat.of(opened).heat).toBeGreaterThan(0);
  });

  it("puts a case in the news now and then, a new one each time", () => {
    const first = advance(during("exile", { news: 1 }), 1);
    const second = advance(heat.put(first, { news: 1, heat: 0 }), 1);
    const { heard } = heat.of(second);
    expect(new Set(heard).size).toBe(2);
    expect(heard.every((id) => dossier(id).eras.includes("exile"))).toBe(true);
  });
});

describe("the base", () => {
  it("pays more for grifts and posts the hotter it gets, while the respectable leave", () => {
    const cold = during("exile", { heat: 0 });
    const hot = during("exile", { heat: 90 });
    expect(love(cold, "grifts")).toBe(1);
    expect(love(hot, "grifts")).toBeGreaterThan(1.5);
    expect(rates(hot).properties.casino).toBeLessThan(rates(cold).properties.casino);
    expect(sent(hot)).toBeGreaterThan(sent(cold));
  });
});

describe("a case", () => {
  it("is called when the meter fills, and a different one is called next", () => {
    const called = raise(during("exile", { heat: 95 }), 10);
    const { trial, tried: before } = heat.of(called);
    expect(trial?.id).toBe("documents");
    expect(before).toEqual(["documents"]);
    expect(nextTrial(called)).toBe("georgia-mugshot");
  });

  it("lands if he does nothing, and lets the Heat out", () => {
    const over = advance(tried("exile", "civil-fraud"), ANSWER);
    expect(heat.of(over)).toMatchObject({ trial: null, landed: 1, heat: SPENT });
  });

  it("waits for as long as nobody is watching", () => {
    const away = advance(tried("exile", "civil-fraud"), 3600, { watching: false });
    expect(heat.of(away).trial?.seconds).toBe(ANSWER);
  });
});

const landed = (state: GameState): GameState =>
  advance(heat.put(state, { trial: { ...heat.of(state).trial!, seconds: 0.01 } }), 0.01);

describe("what lands", () => {
  it("takes a judgment from his cash, and garnishes him for the rest", () => {
    const state = tried("exile", "civil-fraud");
    const due = judgment(state, 1);
    expect(state.cash - landed(state).cash).toBeCloseTo(due, -9);
    const broke = landed({ ...state, cash: 0 });
    expect(heat.of(broke).owed).toBeGreaterThan(0);
    const free = heat.put(broke, { owed: 0 });
    expect(rates(broke).perSecond).toBeCloseTo(rates(free).perSecond / 2);
    expect(heat.of(advance(broke, 3600)).owed).toBe(0);
  });

  it("freezes his best property", () => {
    const over = landed(tried("exile", "documents"));
    const { frozen, frozenFor } = heat.of(over);
    expect(frozen).toBe("casino");
    expect(rates(over).properties.casino).toBe(0);
    expect(rates(advance(over, frozenFor)).properties.casino).toBeGreaterThan(0);
  });

  it("takes his phone away", () => {
    const over = landed(tried("exile", "gag-order"));
    expect(posting.of(over).hushed).toBeCloseTo(PENALTIES.gag, 0);
    expect(typed(over)).toBe(0);
    expect(typed(advance(over, PENALTIES.gag))).toBeGreaterThan(0);
  });

  it("halves everything while he sits in court", () => {
    const over = landed(tried("exile", "hush-money"));
    const { court } = heat.of(over);
    expect(court).toBeGreaterThan(0);
    const free = heat.put(over, { court: 0 });
    expect(rates(over).perSecond).toBeCloseTo(rates(free).perSecond / 2);
  });

  it("turns the base, for the one they will not drop", () => {
    const over = landed(tried("second-term", "epstein"));
    expect(love(over, "grifts")).toBeLessThan(1);
    expect(love(advance(over, PENALTIES.base), "grifts")).toBeGreaterThanOrEqual(1);
  });

  it("costs half as much with immunity", () => {
    const state = { ...tried("exile", "civil-fraud"), cash: IMMUNITY.price * 2 };
    expect(judgment(buyImmunity(state)!, 1)).toBeCloseTo(judgment(state, 1) / 2);
    expect(buyImmunity(during("first-term"))).toBeNull();
  });
});

describe("lawyers", () => {
  it("settle it and cool things down, for more each time", () => {
    const state = tried("exile", "documents");
    const after = payLawyers(state)!;
    expect(heat.of(after)).toMatchObject({
      trial: null,
      settled: 1,
      heat: FULL - LAWYERS.cools,
    });
    const again = heat.put(after, { heat: FULL, trial: heat.of(state).trial });
    expect(lawyerPrice(again)).toBeCloseTo(lawyerPrice(state) * LAWYERS.dearer);
    expect(payLawyers({ ...state, cash: 1 })).toBeNull();
  });

  it("never ask for more than what he brings in could pay", () => {
    const state = tried("exile", "documents", { bills: 50 });
    const fallen = { ...state, lifetimeEarned: 1e30 };
    expect(lawyerPrice(fallen) / rates(fallen).perSecond).toBeLessThan(180);
  });
});

describe("FAKE NEWS", () => {
  const enough = Math.ceil((FULL - SAFE) / shoutPower(during("exile")));

  it("buries a case if he gets the Heat down in time", () => {
    const over = advance(shouts(tried("exile", "documents"), enough), SHOUT.seconds);
    expect(heat.of(over)).toMatchObject({ trial: null, buried: 1, landed: 0 });
  });

  it("does not, if he stops too soon", () => {
    const over = advance(shouts(tried("exile", "documents"), enough - 2), SHOUT.seconds);
    expect(heat.of(over)).toMatchObject({ trial: null, buried: 0, landed: 1 });
  });

  it("works less well every time", () => {
    const over = advance(shouts(during("exile", { heat: 50 }), 3), SHOUT.seconds);
    expect(shoutPower(over)).toBeLessThan(shoutPower(during("exile")));
    expect(startShouting(over)).toBeNull();
    expect(startShouting(advance(over, SHOUT.rest))).not.toBeNull();
  });

  it("only makes the Epstein files worse", () => {
    const state = shouts(tried("second-term", "epstein"), 10);
    expect(heat.of(state).heat).toBe(FULL);
    expect(heat.of(state).trial!.size).toBeGreaterThan(1);
  });
});

describe("delay", () => {
  it("keeps the base paying, and brings it back worse", () => {
    const put = postpone(tried("exile", "documents"))!;
    expect(heat.of(put)).toMatchObject({ trial: null, heat: FULL });
    expect(startShouting(put)).toBeNull();
    const back = heat.of(advance(put, DELAY.seconds));
    expect(back.trial).toMatchObject({ id: "documents", size: DELAY.grows, delays: 1 });
  });

  it("runs out", () => {
    const worn = tried("exile", "documents", {
      trial: { id: "documents", seconds: ANSWER, size: 3, delays: DELAY.most },
    });
    expect(postpone(worn)).toBeNull();
  });

  it("pays off if he wins the election first, as it did", () => {
    const put = postpone(tried("exile", "documents"))!;
    const won = emit({ ...put, era: "second-term" }, { type: "era", era: "second-term" });
    expect(heat.of(won)).toMatchObject({ pending: null, heat: 0, dropped: 1 });
    const fined = postpone(tried("exile", "carroll-2"))!;
    const owes = emit({ ...fined, era: "second-term" }, { type: "era", era: "second-term" });
    expect(heat.of(owes).pending?.id).toBe("carroll-2");
  });
});

describe("the record", () => {
  it("gives every case a number, a dated fact and its sources", () => {
    for (const { id, number, means, fact, answer } of CASES) {
      expect(number && means, id).toBeTruthy();
      expect(fact.date, id).toMatch(/^\d{4}(-\d\d){0,2}$/);
      expect(fact.sources.length, id).toBeGreaterThan(0);
      expect(fact.text.length, id).toBeLessThanOrEqual(160);
      if (answer) {
        expect(answer.source, id).toMatch(/^https:/);
        expect(answer.date, id).toMatch(/^\d{4}(-\d\d){0,2}$/);
      }
    }
  });

  it("rests every case that gets a trial on more than Wikipedia", () => {
    for (const { id, fact, penalty } of CASES.filter((each) => each.penalty)) {
      expect(
        fact.sources.some((source) => !source.includes("wikipedia.org")),
        id,
      ).toBe(true);
      expect(Object.keys(PENALTIES), id).toContain(penalty);
    }
  });
});

it("forgets everything in bankruptcy but the tally", () => {
  const after = restart(advance(tried("exile", "civil-fraud"), ANSWER));
  expect(heat.of(after)).toEqual({ ...heat.initial, landed: 1 });
});
