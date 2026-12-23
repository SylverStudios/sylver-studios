import type { CoreEvent, Key } from "./contract.ts";
import { BAR, createRun } from "./core.ts";
import type { Run, RunOptions } from "./core.ts";
import type { Coach } from "./lane.ts";

/** A press, and how far the fight had come when it was judged. */
export interface Input {
  beat: number;
  now: number;
  key: Key;
  accepted: boolean;
}
export interface Clip {
  from: number;
  to: number;
  coach: Coach | null;
}

/** The moment that lost the fight, and the pad that would have answered it. */
export function losingMoment(events: ReadonlyArray<CoreEvent>): Clip | null {
  const lost = events.findLast(({ type }) => type === "lost");
  if (lost?.type !== "lost") {
    return null;
  }
  if (lost.why === "outlasted") {
    return { from: lost.beat - BAR - 0.75, to: lost.beat + 2, coach: null };
  }
  const blow = events.findLast(({ type }) => type === "impact");
  const one = Math.floor((lost.beat + 0.01) / BAR) * BAR;
  if (blow?.type === "impact" && blow.why === "filling") {
    return { from: one - BAR - 1.5, to: one + 1.5, coach: { beat: one - BAR, keys: ["q"] } };
  }
  return { from: one - BAR - 0.5, to: one + 1.5, coach: { beat: one, keys: ["w"] } };
}

/** Plays the same fight again up to a beat. Same seed and same presses, so it is the same fight. */
export function createTape(options: RunOptions, inputs: ReadonlyArray<Input>) {
  const run: Run = createRun(options);
  let next = 0;
  return {
    run,
    advance(beat: number) {
      while (next < inputs.length && inputs[next].now <= beat) {
        const { now, key, beat: at } = inputs[next++];
        run.advance(now);
        run.press(key, at);
      }
      run.advance(beat);
    },
  };
}
export type Tape = ReturnType<typeof createTape>;
