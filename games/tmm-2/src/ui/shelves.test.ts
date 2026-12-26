import { expect, it } from "vite-plus/test";
import { share } from "./shelves.ts";

const FINGER = 33;

it("keeps both lists of a tab in sight, and gives a finger enough to hit", () => {
  // Under the tabs of a phone of 390 by 664.
  const { shown, tall, bar } = share(131, 148, { build: 4, more: 9, once: 0 }, FINGER);
  expect(shown).toEqual({ build: 2, more: 1, once: 0 });
  expect(Math.min(tall, bar)).toBeGreaterThanOrEqual(FINGER);
});
