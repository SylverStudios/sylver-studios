import { expect, test } from "vite-plus/test";
import "./set.ts";
import { CON_MAN, DEADBEAT, HAND, HONEST, run } from "./player.ts";
import type { Manners, Run } from "./player.ts";
import { works } from "./model.ts";

/** What each minute found him with. */
function play(manners: Manners, seed: number): Run & { minutes: number; cash: Array<number> } {
  const cash: Array<number> = [];
  const done = run(manners, HAND, seed, (state, seconds) => {
    if (seconds % 60 === 0) {
      cash.push(state.cash);
    }
  });
  return { ...done, cash, minutes: done.eras.reduce((sum, each) => sum + each, 0) };
}

const SEEDS = [1, 2, 3];

/** The question this game asks. A con man who minds the door has to do best, or not paying is no fun. */
test.each(SEEDS)("not paying pays, if he minds the door (%i)", (seed) => {
  const [honest, conMan, deadbeat] = [HONEST, CON_MAN, DEADBEAT].map((each) => play(each, seed));
  expect(conMan!.minutes).toBeLessThan(honest!.minutes * 0.75);
  expect(deadbeat!.minutes).toBeGreaterThan(honest!.minutes);
  expect(conMan!.minutes).toBeGreaterThan(6);
  expect(conMan!.minutes).toBeLessThan(10);
  // At the minute he finishes, neither of the others has anything like as much.
  const minute = conMan!.cash.length - 1;
  expect(conMan!.cash[minute]).toBeGreaterThan(2 * honest!.cash[minute]!);
  expect(conMan!.cash[minute]).toBeGreaterThan(2 * deadbeat!.cash[minute]!);
  expect(honest!.landed).toBe(0);
  expect(deadbeat!.landed).toBeGreaterThan(5);
  expect(works.of(deadbeat!.state).won).not.toBeNull();
});
