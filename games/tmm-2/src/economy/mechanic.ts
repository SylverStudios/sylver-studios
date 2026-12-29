import type { GenericSchema } from "valibot";
import type { EraId } from "./eras.ts";
import type { EffectTarget, GameState } from "./economy.ts";

/** Plain data that JSON can carry, because it all ends up in the save. */
export type Json = string | number | boolean | null | ReadonlyArray<Json> | Slice;
export interface Slice {
  readonly [key: string]: Json;
}

/** What just happened, for mechanics that care. */
export type GameEvent =
  | { type: "click" }
  | { type: "asleep" | "awake" }
  | { type: "mint" }
  | { type: "buy" | "upgrade"; property: string }
  | { type: "hire" | "fire" | "flip"; person: string }
  | { type: "era"; era: EraId }
  /**
   * One mechanic telling the others. `amount` means whatever its sender says it means, `who` is the
   * person it is about, and `paid` is what they left behind.
   */
  | {
      type: "mechanic";
      from: string;
      what: string;
      amount?: number;
      who?: string;
      paid?: number;
    };

/** A multiplier that holds for as long as the mechanic says so. Timed ones go in `state.effects`. */
export interface Modifier {
  target: EffectTarget;
  multiplier: number;
}

/** A mechanic's own corner of the game state and the save. */
export interface Slot<S extends Slice> {
  id: string;
  initial: S;
  /** Reads it back from a save. A slice that does not fit is replaced by `initial`. */
  schema: GenericSchema<unknown, S>;
  of(state: GameState): S;
  put(state: GameState, patch: Partial<S>): GameState;
}

/** Everything a mechanic may do to the game. None of it runs before its era. */
export interface Hooks<S extends Slice> {
  unlock: EraId;
  /** Multiplies other income while this is true. */
  modifiers?(state: GameState): ReadonlyArray<Modifier>;
  /** Income of its own, per second. Multipliers aimed at the mechanic's id or at "all" apply to it. */
  income?(state: GameState): number;
  /** Whether he has bought this. Somebody may turn up with it. */
  owns?(state: GameState, thing: string): boolean;
  /** That income is rent, so whatever multiplies what his properties pay multiplies it too. */
  rent?: true;
  /**
   * Seconds until `modifiers` or `income` would change by themselves, so no step runs past it. Leave
   * out clocks that stand still while nobody is `watching`, or hours away are worked out in tiny steps.
   */
  nextChange?(state: GameState, watching: boolean): number;
  /** Time passing. `watching` is false while the game is closed or behind a card. */
  advance?(state: GameState, seconds: number, watching: boolean): GameState;
  /** Something happened. The state already includes it. */
  react?(state: GameState, event: GameEvent): GameState;
  /** What survives bankruptcy. Nothing, unless given. */
  keep?(slice: S): S;
  /** A save has been read. Finishes anything the game was closed in the middle of. */
  wake?(state: GameState): GameState;
  /** While true, nobody else comes up with anything new, and visitors stay away. Time goes on. */
  holds?(state: GameState): boolean;
  /** While true there is something to watch and nothing to press, so he does not grow tired of waiting. */
  shows?(state: GameState): boolean;
}

export type Mechanic<S extends Slice = Slice> = Hooks<S> & { slot: Slot<S> };

/** Only `put` and the save write slices, and the save has checked them against the schema. */
const written = <S extends Slice>(slice: Slice | undefined): slice is S => slice !== undefined;

export function defineSlot<S extends Slice>(
  id: string,
  initial: S,
  schema: GenericSchema<unknown, S>,
): Slot<S> {
  const of = (state: GameState): S => {
    const slice = state.mechanics[id];
    return written<S>(slice) ? slice : initial;
  };
  return {
    id,
    initial,
    schema,
    of,
    put: (state, patch) => ({
      ...state,
      mechanics: { ...state.mechanics, [id]: { ...of(state), ...patch } },
    }),
  };
}

export function defineMechanic<S extends Slice>(slot: Slot<S>, hooks: Hooks<S>): Mechanic<S> {
  return { ...hooks, slot };
}
