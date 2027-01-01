import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createGame, DOZE, isAsleep, rates } from "./economy/economy.ts";
import type { GameState } from "./economy/economy.ts";
import { deserialize, pack, serialize } from "./economy/save.ts";
import { works } from "./mechanics/works/model.ts";
import { Session } from "./session.ts";

const SAVE = "tmm2.game";
const rich = {
  ...works.put(createGame(), { done: ["shore-haven"] }),
  cash: 1e6,
  lifetimeEarned: 1e7,
  era: "casinos",
  eraStarts: [0, 0],
} as const;

const AWAKE = { watching: true, dozes: true };

let kept: Map<string, string>;
let full: boolean;

function open(): Session {
  const session = new Session();
  session.load();
  return session;
}

const savedCash = (): number | undefined => deserialize(kept.get(SAVE)!)?.state.cash;

beforeEach(() => {
  kept = new Map();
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
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a browser that will not save", () => {
  it("still plays where storage is blocked, and can carry a save in by hand", () => {
    vi.stubGlobal("localStorage", undefined);
    const session = open();
    session.click();
    session.save();
    expect(session.unsaved).toBe(true);
    expect(session.import(pack(serialize(rich, Date.now())))).toBe(true);
    session.load();
    expect(session.state.cash).toBe(1e6);
  });

  it("says so when storage is full, and stops saying so when there is room", () => {
    const session = open();
    full = true;
    session.save();
    expect(session.unsaved).toBe(true);
    full = false;
    session.save();
    expect(session.unsaved).toBe(false);
  });

  it("does not undo starting over when it could not save that", () => {
    kept.set(SAVE, serialize(rich, Date.now()));
    const session = open();
    full = true;
    session.restart();
    session.load();
    expect(session.returning).toBe(false);
    expect(session.state.cash).toBe(0);
  });
});

describe("two tabs", () => {
  it("leaves the save to the one opened last", () => {
    kept.set(SAVE, serialize(rich, Date.now()));
    const older = open();
    const newer = open();
    newer.act((state) => ({ ...state, cash: 5e6 }));
    older.save();
    expect(older.displaced).toBe(true);
    expect(newer.displaced).toBe(false);
    expect(savedCash()).toBe(5e6);
  });

  it("starts saving again when the browser's storage has been cleared", () => {
    const session = open();
    kept.clear();
    session.save();
    expect(kept.has(SAVE)).toBe(true);
  });
});

describe("a save that cannot be read", () => {
  it("is put aside, and the game starts over", () => {
    kept.set(SAVE, '{"version":99}');
    expect(open().state).toEqual(createGame());
    expect(kept.get("tmm2.game.unreadable")).toBe('{"version":99}');
  });

  it("changes nothing when it is pasted in", () => {
    const session = open();
    session.act((state) => ({ ...state, cash: 7 }));
    expect(session.import("covfefe")).toBe(false);
    expect(session.import(pack('{"version":99}'))).toBe(false);
    expect(savedCash()).toBe(7);
  });
});

it("neither pays nor charges for a clock that is set back", () => {
  kept.set(SAVE, serialize(rich, Date.now()));
  const session = open();
  vi.setSystemTime(1e12 - 3_600_000);
  session.tick(AWAKE);
  expect(session.state.cash).toBe(1e6);
  vi.setSystemTime(1e12 - 3_599_000);
  session.tick(AWAKE);
  expect(session.state.cash).toBeGreaterThan(1e6);
});

const paid = (state: GameState): GameState => ({ ...state, cash: 7 });
const same = (state: GameState): GameState => ({ ...state });

const left = (hours: number): Session => {
  kept.set(SAVE, serialize({ ...rich, clicks: 1 }, Date.now() - hours * 3_600_000));
  return open();
};

describe("left alone", () => {
  it("comes back to him asleep, with nothing paid since he dropped off", () => {
    const { state } = left(5);
    expect(isAsleep(state)).toBe(true);
    expect(state.cash).toBeCloseTo(1e6 + rates(state).perSecond * DOZE.after);
    expect(left(0.5).state.cash).toBe(state.cash);
  });

  it("falls asleep in a tab that is out of sight, even behind the curtain", () => {
    const session = left(0);
    vi.setSystemTime(1e12 + 3_600_000);
    session.tick({ watching: false, dozes: false });
    expect(isAsleep(session.state)).toBe(true);
  });

  it("does nothing for him while he is asleep but write down what he reads", () => {
    const session = left(1);
    expect(session.act(paid)).toBe(false);
    expect(session.note(paid)).toBe(true);
    expect(isAsleep(session.state)).toBe(true);
    session.click();
    expect(session.act(paid)).toBe(true);
  });

  it("is kept awake by what he does and opens to read, and not by bookkeeping", () => {
    const session = left(0);
    session.state = { ...session.state, idle: 20 };
    session.note(same);
    expect(session.state.idle).toBe(20);
    session.act(same);
    expect(session.state.idle).toBe(0);
    session.state = { ...session.state, idle: 20 };
    session.reads(same);
    expect(session.state.idle).toBe(0);
    const asleep = left(DOZE.after);
    asleep.reads(same);
    expect(isAsleep(asleep.state)).toBe(true);
  });
});
