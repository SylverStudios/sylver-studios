/**
 * A stand-in player. It presses a set bar at a time into the game's own engine, and the game's own
 * rules score it, so the layers build and fall as they would for a person.
 */
import { createEngine } from "../../src/engine.ts";
import type { GameEvent } from "../../src/engine.ts";
import { createRewards } from "../../src/groove/rewards.ts";
import { score } from "../../src/score.ts";
import type { Scored } from "../../src/score.ts";

export type Way = "clean" | "sloppy" | "rest";

/** Bars in the game's own letters: "x" presses, "=" holds, one letter a half beat. */
const BARS: Record<Way, Array<{ F?: string; J?: string }>> = {
  clean: [
    { F: "x==. ....", J: "..x. .xx." },
    { F: "x=== x==.", J: ".... ..x." },
    { F: "x==. ....", J: "..x. .xx." },
    { J: "x.x. x.x." },
  ],
  // Every attack between the beats.
  sloppy: [{ J: ".x.x .x.x" }],
  rest: [{}],
};

interface Input {
  op: "press" | "release";
  button: "F" | "J";
  beat: number;
  /** The beat a press is held to, as written. */
  to: number;
}

function inputs(bar: number, { F = "", J = "" }) {
  const from = bar * 8;
  return Object.entries({ F, J }).flatMap(([name, text]) => {
    const button = name === "F" ? "F" : "J";
    const row = text.replaceAll(" ", "");
    return Array.from(row).flatMap((step, at): Array<Input> => {
      if (step !== "x") {
        return [];
      }
      let until = at;
      while (row[until + 1] === "=") {
        until++;
      }
      const down = (from + at) / 2;
      const up = until > at ? (from + until) / 2 + 0.2 : down + 0.15;
      return [
        { op: "press", button, beat: down, to: (from + until) / 2 },
        { op: "release", button, beat: up, to: up },
      ];
    });
  });
}

export interface Played {
  event: GameEvent;
  beat: number;
  /** What a finished combo was worth in the mix. */
  reward: Scored | null;
}

export function createPerformer() {
  const engine = createEngine({ hero: "tank" });
  const rewards = createRewards();
  const queue: Array<Input> = [];
  /** The presses still to be heard, for the lane. */
  let ahead: Array<Input> = [];

  return {
    engine,
    rewards,
    plan(bar: number, way: Way) {
      const added = inputs(bar, BARS[way][bar % BARS[way].length]);
      queue.push(...added);
      queue.sort((a, b) => a.beat - b.beat);
      ahead.push(...added.filter(({ op }) => op === "press"));
    },
    coming(beat: number) {
      ahead = ahead.filter((press) => press.beat > beat);
      return ahead;
    },
    /** Makes every press due by this beat and returns what the engine saw. */
    until(beat: number) {
      const out: Array<Played> = [];
      const take = (events: Array<GameEvent>) => {
        for (const event of events) {
          const reward = score(rewards, event);
          out.push({ event, beat: "beat" in event ? event.beat : beat, reward });
        }
      };
      while (queue.length > 0 && queue[0].beat <= beat) {
        const { op, button, beat: at } = queue.shift()!;
        take(engine[op](button, at));
      }
      take(engine.advance(beat));
      return out;
    },
  };
}
export type Performer = ReturnType<typeof createPerformer>;
