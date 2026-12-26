import type { CoreEvent, Key, Seat } from "./contract.ts";
import { BAR, createRun } from "./core.ts";
import type { Run, RunOptions } from "./core.ts";
import type { Coach } from "./lane.ts";

/** An input going down or up, and how far the fight had come when it was judged. */
export interface Input {
  beat: number;
  now: number;
  key: Key;
  down: boolean;
  accepted: boolean;
  seat?: Seat;
}
export interface Clip {
  from: number;
  to: number;
  coach: Coach | null;
}

/** The moment that lost the fight, and the hand that would have answered it. */
export function losingMoment(events: ReadonlyArray<CoreEvent>): Clip | null {
  const lost = events.findLast(({ type }) => type === "lost");
  if (lost?.type !== "lost") {
    return null;
  }
  if (lost.why === "outlasted") {
    return { from: lost.beat - BAR - 0.75, to: lost.beat + 3, coach: null };
  }
  const one = Math.floor((lost.beat + 0.01) / BAR) * BAR;
  // The stack that was missing had to be built in the bar before.
  return { from: one - BAR - 0.5, to: one + 1.5, coach: { beat: one - BAR, keys: ["guard"] } };
}

/** Plays the same fight again up to a beat. Same seed and same inputs, so it is the same fight. */
export function createTape(options: RunOptions, inputs: ReadonlyArray<Input>) {
  const run: Run = createRun(options);
  let next = 0;
  return {
    run,
    advance(beat: number) {
      while (next < inputs.length && inputs[next].now <= beat) {
        const { now, key, down, beat: at, seat } = inputs[next++];
        run.advance(now);
        if (down) {
          run.press(key, at, seat);
        } else {
          run.release(key, at, seat);
        }
      }
      run.advance(beat);
    },
  };
}
export type Tape = ReturnType<typeof createTape>;
