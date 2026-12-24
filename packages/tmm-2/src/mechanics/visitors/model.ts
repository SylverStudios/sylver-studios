import { addEffect, click, earn } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { defineMechanic } from "../../economy/mechanic.ts";
import { emit, isHeld } from "../../economy/mechanics.ts";
import { visitorsIn } from "./visitors.ts";
import { RULES } from "./rules.ts";
import type { Outcome, Press } from "./rules.ts";
import { chance, FIRST_WAIT, takings, visitors, WALL } from "./slot.ts";

/** Few things happened to him in the casinos, so they are spread out. */
const WAIT = { few: { least: 105, most: 170 }, many: { least: 60, most: 110 } };
const FEW = 8;
/** After John Barron calls. */
const LEAK_WAIT = 6;
const PEN_CLICKS_PER_SECOND = 8;
export const RESTART = { multiplier: 3, seconds: 15 };

const nextSeed = (seed: number): number => (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;

const timesCaught = (state: GameState, id: string): number => visitors.of(state).caught[id] ?? 0;

/** What is crossing the screen, or null. A visitor this version does not have is nothing. */
export function crossing(state: GameState): { id: string; progress: number } | null {
  const { now, left } = visitors.of(state);
  const rule = now === null ? undefined : RULES.get(now);
  return now !== null && rule ? { id: now, progress: 1 - left / rule.seconds } : null;
}

/** Sends one across. Any that has not been seen yet, before any that has. */
export function arrive(state: GameState, id?: string): GameState {
  const { seed, seen } = visitors.of(state);
  const here = visitorsIn(state.era).map((each) => each.id);
  const fresh = here.filter((each) => !seen.includes(each));
  const pool = fresh.length > 0 ? fresh : here.filter((each) => each !== seen.at(-1));
  const next = id ?? pool[Math.floor(chance(seed) * pool.length)];
  const rule = next === undefined ? undefined : RULES.get(next);
  if (next === undefined || !rule) {
    return visitors.put(state, { wait: FIRST_WAIT });
  }
  const before = fresh.length > 0 ? seen : seen.filter((each) => !here.includes(each));
  return visitors.put(state, {
    seed: nextSeed(seed),
    now: next,
    left: rule.seconds,
    hits: 0,
    taken: 0,
    seen: [...before.filter((each) => each !== next), next],
  });
}

function pay(state: GameState, money: number): GameState {
  return money >= 0
    ? earn(state, money)
    : { ...state, cash: Math.max(0, state.cash - Math.abs(money)) };
}

/** Clears the screen, and sets the clock for the next one. */
function leave(state: GameState, outcome: Outcome | null, wasCaught: boolean): GameState {
  const { now, seed, told, caught, leaked } = visitors.of(state);
  if (now === null) {
    return state;
  }
  const { least, most } = visitorsIn(state.era).length < FEW ? WAIT.few : WAIT.many;
  const times = timesCaught(state, now);
  const doubled = leaked && now !== "john-barron";
  const money = (outcome?.pay ?? 0) * (doubled && (outcome?.pay ?? 0) > 0 ? 2 : 1);
  const cleared = visitors.put(outcome ? pay(outcome.state ?? state, money) : state, {
    now: null,
    left: 0,
    hits: 0,
    taken: 0,
    wait: least + chance(seed) * (most - least),
    seed: nextSeed(seed),
  });
  if (!outcome) {
    return cleared;
  }
  const noted = visitors.put(cleared, {
    told: {
      n: (told?.n ?? 0) + 1,
      id: now,
      words: outcome.words,
      pay: money,
      good: outcome.good ?? true,
      times,
    },
    caught: wasCaught ? { ...caught, [now]: times + 1 } : caught,
    leaked: leaked && !doubled,
  });
  const settled =
    now === "john-barron" ? visitors.put(noted, { leaked: true, wait: LEAK_WAIT }) : noted;
  return wasCaught
    ? emit(settled, { type: "mechanic", from: "visitors", what: "caught" })
    : settled;
}

/**
 * Presses whatever is crossing. `choice` is which button or target, for those with several. Null
 * when there is nothing there to press.
 */
export function press(state: GameState, choice: number, hour: number): GameState | null {
  const slice = visitors.of(state);
  const rule = slice.now === null ? undefined : RULES.get(slice.now);
  if (slice.now === null || !rule) {
    return null;
  }
  const bit = 1 << choice;
  if (rule.targets !== undefined && (slice.taken & bit) !== 0) {
    return null;
  }
  const hit = visitors.put(state, {
    said: "",
    hits: slice.hits + 1,
    taken: rule.targets === undefined ? 0 : slice.taken | bit,
  });
  const about: Press = {
    state: hit,
    hits: slice.hits + 1,
    choice,
    hour,
    progress: 1 - slice.left / rule.seconds,
    luck: chance(slice.seed + 7),
    takings: (seconds) => takings(state, seconds),
  };
  const outcome = rule.press(about);
  if (outcome.more) {
    const doubled = slice.leaked ? 2 : 1;
    const pressed = visitors.put(outcome.state ?? hit, { said: outcome.words });
    return pay(pressed, (outcome.pay ?? 0) * doubled);
  }
  return leave(hit, outcome, true);
}

/** It got away. Mostly that costs nothing, and something half done still counts. */
function escape(state: GameState): GameState {
  const { now, hits } = visitors.of(state);
  const rule = now === null ? undefined : RULES.get(now);
  const missed =
    rule?.miss?.({ state, hits, takings: (seconds) => takings(state, seconds) }) ?? null;
  const half: Outcome | null = hits > 0 ? { words: "" } : null;
  const gone = leave(state, missed ?? half, hits > 0);
  return hits > 0 ? gone : emit(gone, { type: "mechanic", from: "visitors", what: "missed" });
}

/** Signs for him, and so clicks for him. */
function sign(state: GameState, seconds: number): GameState {
  const { pen, ink } = visitors.of(state);
  if (pen <= 0) {
    return state;
  }
  const wet = ink + Math.min(pen, seconds) * PEN_CLICKS_PER_SECOND;
  let signed = visitors.put(state, { pen: Math.max(0, pen - seconds), ink: wet % 1 });
  for (let i = 0; i < Math.floor(wet + 1e-6); i++) {
    signed = click(signed);
  }
  return signed;
}

/** When everything stopped, and when the lawyers want their money back. */
function settle(state: GameState, seconds: number): GameState {
  const { stalled, debt, due } = visitors.of(state);
  let settled = state;
  if (stalled > 0) {
    const left = Math.max(0, stalled - seconds);
    settled = visitors.put(settled, { stalled: left });
    if (left === 0) {
      settled = addEffect(settled, {
        id: "visitors-un-escalator",
        target: "all",
        multiplier: RESTART.multiplier,
        secondsLeft: RESTART.seconds,
      });
    }
  }
  if (due > 0) {
    const left = Math.max(0, due - seconds);
    settled = visitors.put(settled, { due: left });
    if (left === 0) {
      settled = visitors.put(pay(settled, -debt), { debt: 0 });
    }
  }
  return settled;
}

const NOON = 12;
const later = (seconds: number): number => (seconds > 0 ? seconds : Infinity);

export default defineMechanic(visitors, {
  unlock: "casinos",
  modifiers(state) {
    const { now, wall } = visitors.of(state);
    const during = now === null ? undefined : RULES.get(now)?.during;
    const hung = wall > 0 ? [{ target: "all", multiplier: 1 + wall * WALL.each }] : [];
    return during ? [...hung, during] : hung;
  },
  nextChange(state) {
    const { stalled, due, pen } = visitors.of(state);
    return Math.min(later(stalled), later(due), later(pen));
  },
  advance(state, seconds, watching) {
    const current = settle(sign(state, seconds), seconds);
    if (!watching || visitors.of(current).behind || isHeld(current)) {
      return current;
    }
    const { now, wait, left } = visitors.of(current);
    if (now === null) {
      const waited = wait - seconds;
      return waited > 0 ? visitors.put(current, { wait: waited }) : arrive(current);
    }
    const remaining = left - seconds;
    return remaining > 0 && RULES.get(now)
      ? visitors.put(current, { left: remaining })
      : escape(visitors.put(current, { left: 0 }));
  },
  keep: ({ seed, seen, caught }) => ({ ...visitors.initial, seed, seen, caught }),
  autoplay(state) {
    const { now, hits } = visitors.of(state);
    const rule = now === null ? undefined : RULES.get(now);
    return rule ? (press(state, rule.targets ? hits : (rule.sensible ?? 0), NOON) ?? state) : state;
  },
});
