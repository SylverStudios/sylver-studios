import achievements from "../mechanics/achievements/model.ts";
import cronies from "../mechanics/cronies/model.ts";
import posting from "../mechanics/posting/model.ts";
import reading from "../mechanics/reading/model.ts";
import secondTerm from "../mechanics/second-term/model.ts";
import statistics from "../mechanics/statistics/model.ts";
import visitors from "../mechanics/visitors/model.ts";
import works from "../mechanics/works/model.ts";
import { playtest } from "../playtest/playtest.ts";
import type { GameState } from "./economy.ts";
import { reached } from "./eras.ts";
import type { GameEvent, Mechanic } from "./mechanic.ts";

let installed: ReadonlyArray<Mechanic> | null = null;

/**
 * What the game is made of. They take turns in this order, and the balance depends on it. The book
 * hears of everything last. Put together on first use, because the models import the economy too.
 */
export function mechanics(): ReadonlyArray<Mechanic> {
  installed ??= [
    cronies,
    visitors,
    posting,
    works,
    secondTerm,
    statistics,
    achievements,
    reading,
    ...(PLAYTEST ? [playtest] : []),
  ];
  return installed;
}

/** Adds a mechanic, and returns a function that takes it out. For tests. */
export function install(...extra: ReadonlyArray<Mechanic>): () => void {
  const before = mechanics();
  installed = [...before, ...extra];
  return () => {
    installed = before;
  };
}

const OPEN = new Map<string, ReadonlyArray<Mechanic>>();
export function openMechanics(state: GameState): ReadonlyArray<Mechanic> {
  const had = OPEN.get(state.era);
  if (had) {
    return had;
  }
  const found = mechanics().filter(({ unlock }) => reached(state.era, unlock));
  OPEN.set(state.era, found);
  return found;
}

/** Whether one of them is holding the game until he has decided something. */
export const isHeld = (state: GameState): boolean =>
  openMechanics(state).some((mechanic) => mechanic.holds?.(state) ?? false);

/** Whether one of them has something to show that is only to be watched. */
export const isShowing = (state: GameState): boolean =>
  openMechanics(state).some((mechanic) => mechanic.shows?.(state) ?? false);

/** Tells every open mechanic what just happened. */
export function emit(state: GameState, event: GameEvent): GameState {
  return openMechanics(state).reduce(
    (current, mechanic) => mechanic.react?.(current, event) ?? current,
    state,
  );
}
