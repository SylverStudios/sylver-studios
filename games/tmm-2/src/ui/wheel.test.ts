import { expect, test } from "vite-plus/test";
import { Ratchet } from "./wheel.ts";

/** How many rows of 40 a list goes, with two pixels of the page to one of the game. */
function rows(steps: ReadonlyArray<number>, every: number): number {
  const ratchet = new Ratchet();
  return steps.reduce(
    (sum, deltaY, i) => sum + ratchet.rows({ deltaY, deltaMode: 0 }, 0.5, 40, i * every),
    0,
  );
}

test("a list goes a row for each notch of a mouse, and as far as a trackpad says", () => {
  const slowing = Array.from({ length: 60 }, (_, i) => 90 * 0.93 ** i);
  const far = slowing.reduce((sum, by) => sum + by, 0) / 2 / 40;
  expect(rows([100, 100, 100], 400), "slow notches").toBe(3);
  expect(rows([100, 100, 100, -100], 20), "fast ones, and one back").toBe(2);
  expect(rows([4, 9, 20, ...slowing], 16), "a push and its momentum").toBe(
    Math.floor(far + 33 / 80),
  );
  expect(
    Math.abs(rows(slowing, 16) - far),
    "a push that begins as hard as a notch",
  ).toBeLessThanOrEqual(1);
  expect(rows([30, 30, -30, -30], 16), "back before it made a row").toBe(0);
});
