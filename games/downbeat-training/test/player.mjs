/** Plays rows of "x" and "=" the way a combo is written, a little early or late on request. */
import { LESSONS } from "../src/lesson.ts";

export { LESSONS };

/**
 * The presses and releases for a pattern that starts at a tick (half a beat). `late` shifts every
 * press by that many beats.
 */
export function inputs({ F = "", J = "" }, from = 0, late = 0) {
  return Object.entries({ F, J }).flatMap(([button, text]) => {
    const row = text.replaceAll(" ", "");
    return Array.from(row).flatMap((step, at) => {
      if (step !== "x") {
        return [];
      }
      let until = at;
      while (row[until + 1] === "=") {
        until++;
      }
      const down = (from + at) / 2 + late;
      const up = until > at ? (from + until) / 2 + 0.2 : down + 0.15;
      return [
        { op: "press", button, beat: down },
        { op: "release", button, beat: up },
      ];
    });
  });
}

/** Feeds an engine the way frames would: the clock creeps on and the inputs arrive in order. */
export function run(engine, list, until) {
  const events = [];
  let clock = -1;
  const creep = (to) => {
    while (clock < to) {
      clock = Math.min(to, clock + 1 / 32);
      events.push(...engine.advance(clock));
    }
  };
  for (const { op, button, beat } of list.toSorted((a, b) => a.beat - b.beat)) {
    creep(beat);
    events.push(...engine[op](button, beat));
  }
  creep(until ?? clock + 6);
  return events;
}

export const combos = (events) => events.filter(({ type }) => type === "combo").map(({ id }) => id);
export const presses = (events) => events.filter(({ type }) => type === "press");
export const dealt = (events) =>
  presses(events).reduce((total, { damage }) => total + damage.reduce((a, b) => a + b, 0), 0);
