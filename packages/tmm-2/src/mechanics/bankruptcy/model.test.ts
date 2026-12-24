import { describe, expect, it } from "vite-plus/test";
import { advance, createGame, rates, restart } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import { install, mechanics } from "../../economy/mechanics.ts";
import { play } from "../../economy/player.ts";
import { catchUp, deserialize, serialize } from "../../economy/save.ts";
import { object } from "valibot";
import {
  bankruptcy,
  bestTime,
  BONUS,
  bonusFor,
  canDeclare,
  declare,
  HIS_FILINGS,
  nextStiffAt,
  stiffs,
} from "./model.ts";
import { statistics } from "../statistics/model.ts";
import { CONTRACTORS, FILINGS, filingTitle, greeting } from "./words.ts";

const during = (era: GameState["era"], lifetimeEarned = 1e9): GameState => ({
  ...createGame(),
  era,
  lifetimeEarned,
  cash: 5,
  seconds: 600,
});

const ALL_STATES = (await import("../../content/us-map.json")).default.states;

/** What each mechanic lets through a bankruptcy. Everything it does not list must start over. */
const SURVIVES = new Map<string, ReadonlyArray<string>>(
  Object.entries({
    statistics: Object.keys(statistics.initial),
    achievements: ["earned", "fresh", "unread", "backdated"],
    visitors: ["seed", "seen", "caught"],
    posting: ["posts", "nightPosts", "seen"],
    grift: ["collapses"],
    heat: ["landed", "settled", "buried", "delays", "dropped"],
    bankruptcy: ["filings", "stiffed", "runs"],
  }),
);

/** A game that somebody has played for a while, with every mechanic open and used. */
function played(): GameState {
  for (const { state } of play({ clicksPerSecond: 6, firesAfter: 3 })) {
    if (state.era === "exile" && state.seconds > (state.eraStarts.at(-1) ?? 0) + 10) {
      return state;
    }
  }
  throw new Error("Nobody got to exile");
}

/** A run that ended this way. */
const end = (state: GameState, seconds: number, gilded: ReadonlyArray<string>) =>
  restart(declare({ ...state, era: "golden-age", seconds, gilded })!);

describe("declaring bankruptcy", () => {
  it("opens with the casinos", () => {
    expect(canDeclare(during("trust-fund-kid"))).toBe(false);
    expect(declare(during("trust-fund-kid"))).toBeNull();
    expect(canDeclare(during("casinos"))).toBe(true);
  });

  it("pays for what a run made, and always a little more for more", () => {
    const amounts = [0, 1e5, 1e6, 1e8, 1e12, 1e16, 1e20].map((earned) =>
      stiffs(during("casinos", earned)),
    );
    expect(amounts[0]).toBe(0);
    expect(amounts).toEqual(amounts.toSorted((a, b) => a - b));
    expect(amounts.at(-1)).toBeGreaterThan(30);
    const next = nextStiffAt(during("casinos", 1e8));
    expect(stiffs(during("casinos", next * 0.999))).toBe(stiffs(during("casinos", 1e8)));
    expect(stiffs(during("casinos", next * 1.001))).toBe(stiffs(during("casinos", 1e8)) + 1);
  });

  it("only files once, and keeps the terms it was signed on", () => {
    const filed = declare(during("exile", 1e15))!;
    expect(declare(filed)).toBeNull();
    const later = restart({ ...filed, lifetimeEarned: 1e30, seconds: 9999 });
    expect(bankruptcy.of(later)).toMatchObject({
      filings: 1,
      stiffed: stiffs(during("exile", 1e15)),
      runs: [{ seconds: 600, states: 0, finished: false }],
      filing: null,
    });
  });

  it("raises all income from the first second of the next run", () => {
    const next = bankruptcy.put(createGame(), { stiffed: 50 });
    const rich = { ...next, properties: during("casinos").properties };
    expect(bonusFor(50)).toBe(1 + 50 * BONUS);
    expect(rates(next).perClick).toBeCloseTo(0.01 * bonusFor(50));
    expect(rates(rich).perClick).toBeCloseTo(0.01 * bonusFor(50));
  });

  it("adds up over his six, and tells the others which one it was", () => {
    const heard: Array<GameEvent> = [];
    const ear = defineSlot("ear", {}, object({}));
    const uninstall = install(
      defineMechanic(ear, {
        unlock: "trust-fund-kid",
        react: (state, event) => {
          heard.push(event);
          return state;
        },
      }),
    );
    let state = createGame();
    for (let i = 0; i < HIS_FILINGS; i++) {
      state = restart(declare({ ...state, era: "casinos", lifetimeEarned: 1e8, seconds: 60 + i })!);
    }
    uninstall();
    expect(bankruptcy.of(state).filings).toBe(6);
    expect(bankruptcy.of(state).stiffed).toBe(6 * stiffs(during("casinos", 1e8)));
    expect(heard.at(-1)).toEqual({
      type: "mechanic",
      from: "bankruptcy",
      what: "declared",
      amount: 6,
    });
  });

  it("remembers the fastest run that gilded all of America, and no other", () => {
    let state = end(createGame(), 100, ["Ohio"]);
    expect(bestTime(state)).toBeNull();
    state = end(end(state, 2000, ALL_STATES), 1500, ALL_STATES);
    expect(bestTime(state)).toBe(1500);
    expect(bestTime(end(state, 1800, ALL_STATES))).toBe(1500);
  });
});

describe("what bankruptcy clears", () => {
  const before = declare(played())!;
  const after = restart(before);

  it("starts the run over", () => {
    expect({ ...after, mechanics: {} }).toEqual(createGame());
    expect(before.gilded.length).toBeGreaterThan(20);
  });

  it("keeps only what each mechanic says it keeps", () => {
    for (const { slot, keep } of mechanics()) {
      const allowed = SURVIVES.get(slot.id) ?? [];
      const slice = slot.of(after);
      for (const [key, value] of Object.entries(slice)) {
        if (!allowed.includes(key)) {
          expect(value, `${slot.id}.${key}`).toEqual(slot.initial[key]);
        } else if (slot.id !== "bankruptcy") {
          expect(value, `${slot.id}.${key}`).toEqual(slot.of(before)[key]);
        }
      }
      expect(keep !== undefined, slot.id).toBe(SURVIVES.has(slot.id));
    }
  });

  it("survives a save, and changes nothing if it happens twice", () => {
    expect(deserialize(serialize(after, 5))?.state).toEqual(after);
    expect(restart(after)).toEqual(after);
  });
});

describe("saves", () => {
  it("finishes a bankruptcy that the game was closed in the middle of", () => {
    const filed = declare(during("golden-age", 1e20))!;
    const loaded = deserialize(serialize(filed, 1000))!;
    const back = catchUp(loaded.state, 1000, 1000 + 3_600_000);
    expect(back.state.era).toBe("trust-fund-kid");
    expect(back.earned).toBe(0);
    expect(bankruptcy.of(back.state)).toEqual(bankruptcy.of(restart(filed)));
    expect(advance(back.state, 1).cash).toBe(0);
  });

  it("loads one from before there was bankruptcy", () => {
    const old = deserialize(
      '{"version":3,"savedAt":5,"state":{"cash":7,"era":"exile","mechanics":{"grift":{"collapses":2}}}}',
    )!;
    expect(bankruptcy.of(old.state)).toEqual(bankruptcy.initial);
    expect(rates(old.state).perClick).toBeGreaterThan(0);
  });
});

describe("the record", () => {
  it("has his six filings in order, and none after them", () => {
    expect(FILINGS).toHaveLength(HIS_FILINGS);
    expect(FILINGS.map(({ year }) => year)).toEqual([1991, 1992, 1992, 1992, 2004, 2009]);
    expect(filingTitle(HIS_FILINGS)).toBe("You stopped at six");
  });

  it("has a source for everyone, and more than Wikipedia for each filing", () => {
    for (const { sources, fact } of [...FILINGS, ...CONTRACTORS]) {
      expect(sources.length).toBeGreaterThan(0);
      expect(sources.every((url) => url.startsWith("https://"))).toBe(true);
      expect(
        sources.some((url) => !url.includes("wikipedia.org")),
        fact,
      ).toBe(true);
      expect(fact.length, fact).toBeLessThanOrEqual(140);
    }
    for (const { quote } of FILINGS) {
      expect(quote?.source ?? "https://").toMatch(/^https:/);
    }
    expect(CONTRACTORS.length).toBeGreaterThanOrEqual(8);
  });

  it("greets only those who have been here before", () => {
    expect(greeting(createGame())).toBeNull();
    expect(greeting(bankruptcy.put(createGame(), { filings: 1, stiffed: 1 }))).toMatch(
      /^1 stiffed: everything pays X1.02/,
    );
  });
});
