import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import "./set.ts";
import { advance, createGame, rates, restart } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { pack, serialize } from "../economy/save.ts";
import { achievements } from "../mechanics/achievements/slot.ts";
import { frenzy, isBanned, posting } from "../mechanics/posting/model.ts";
import { asPlaytest, isPlaytest } from "../playtest.ts";
import { Session } from "../session.ts";
import { PLAYED } from "./balance.ts";
import { thingsOf } from "./facts.ts";
import { works } from "./model.ts";
import { landingIn } from "./switch-eras.ts";
import { reading } from "./receipts.ts";

const kept = new Map<string, string>();
let full = false;

beforeEach(() => {
  kept.clear();
  full = false;
  vi.useFakeTimers({ now: 1e12 });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem(key: string, value: string) {
      if (full) {
        throw new Error("QuotaExceededError");
      }
      kept.set(key, value);
    },
    removeItem: (key: string) => kept.delete(key),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const best = { seconds: 1500, eras: PLAYED.length };
const earned = { countersue: 5 };
const mine: GameState = [
  (state: GameState) => works.put(state, { seed: 7, done: ["shore-haven"], best }),
  (state: GameState) => achievements.put(state, { earned }),
].reduce((state, change) => change(state), { ...createGame(), cash: 77, lifetimeEarned: 99 });

function open(): Session {
  const session = new Session("tmm2.away");
  session.load();
  return session;
}

function playing(): Session {
  kept.set("tmm2.away.save", serialize(mine, Date.now()));
  return open();
}

it.each(PLAYED.map(({ id }, i) => ({ id, i })))(
  "starts $id with everything from the eras before it, and only his own honors",
  ({ id, i }) => {
    const session = playing();
    expect(session.tryOut(asPlaytest(landingIn(id, session.state)))).toBe(true);
    const { state } = session;
    const before = PLAYED.slice(0, i).flatMap((each) => thingsOf(each.id));
    expect(state.era).toBe(id);
    expect(works.of(state).done.toSorted()).toEqual(before.map((each) => each.id).toSorted());
    expect(reading.of(state).book.map((each) => each.id)).toEqual(
      expect.arrayContaining(before.map((each) => `thing/${each.id}`)),
    );
    expect(rates(state).perSecond > 0).toBe(i > 0);
    expect(achievements.of(advance(state, 5)).earned).toEqual(earned);
    expect(works.of(state).best).toEqual(best);
    expect([posting.of(state).typed, frenzy(state)]).toEqual([0, null]);
    expect(isBanned(state)).toBe(id === "exile");
  },
);

it("sets no best time", () => {
  const session = playing();
  const last = PLAYED.at(-1)!.id;
  session.tryOut(asPlaytest({ ...mine, era: last, seconds: 9 }));
  const over = advance(works.put(session.state, { ending: 1 }), 2);
  expect(works.of(over).won).not.toBeNull();
  expect(works.of(over).best).toEqual(best);
  expect(isPlaytest(restart(over))).toBe(true);
});

it("gives him back his own game as it was, however often he jumps or loads another", () => {
  const session = playing();
  const { state: own } = session;
  session.tryOut(asPlaytest({ ...mine, cash: 1 }));
  session.tryOut(asPlaytest({ ...mine, cash: 2 }));
  expect(session.import(pack(serialize({ ...mine, cash: 3 }, 0)))).toBe(true);
  expect(isPlaytest(session.state)).toBe(true);
  vi.advanceTimersByTime(3_600_000);
  const later = open();
  expect(later.own).toEqual(own);
  expect(later.goBack()).toBe(true);
  expect(later.state).toEqual(own);
  expect(later.own).toBeNull();
  expect(open().state).toEqual(own);
});

it("puts his own game aside for a playtest that he loads from somewhere else", () => {
  const other = playing();
  other.tryOut(asPlaytest({ ...mine, cash: 1 }));
  const code = other.export();
  const session = playing();
  session.import(code);
  expect(session.own?.cash).toBe(77);
});

it("does not jump when his own game cannot be kept", () => {
  const session = playing();
  full = true;
  expect(session.tryOut(asPlaytest({ ...mine, cash: 1 }))).toBe(false);
  expect(session.state.cash).toBe(77);
});

it("brings his own game back by itself once the game is no longer an alpha", () => {
  playing().tryOut(asPlaytest({ ...mine, cash: 1 }));
  vi.stubGlobal("PLAYTEST", false);
  expect(open().state.cash).toBe(77);
});
