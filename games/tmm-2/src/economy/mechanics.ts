import type { GameState } from "./economy.ts";
import { reached } from "./eras.ts";
import type { GameEvent, Mechanic } from "./mechanic.ts";

const modules = import.meta.glob<{ default: Mechanic }>("../mechanics/*/model.ts", { eager: true });

/** They take turns by the name of their folder, but visitors go right after the cronies. The balance depends on it. */
const turn = (path: string): string => path.replace("/visitors/", "/cronies/visitors/");

let installed: ReadonlyArray<Mechanic> | null = null;

/** Every folder in src/mechanics. Read on first use, because the models import the economy too. */
export function mechanics(): ReadonlyArray<Mechanic> {
  installed ??= Object.keys(modules)
    .toSorted((a, b) => (turn(a) < turn(b) ? -1 : 1))
    .map((path) => modules[path]!.default);
  return installed;
}

/** Adds a mechanic that has no folder, and returns a function that takes it out. For tests. */
export function install(...extra: ReadonlyArray<Mechanic>): () => void {
  const before = mechanics();
  installed = [...before, ...extra];
  return () => {
    installed = before;
  };
}

/** Plays with these and no others, for a game that does not use them all. Call it before anything else. */
export function playWith(...chosen: ReadonlyArray<Mechanic>): void {
  installed = chosen;
}

export function openMechanics(state: GameState): ReadonlyArray<Mechanic> {
  return mechanics().filter(({ unlock }) => reached(state.era, unlock));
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
