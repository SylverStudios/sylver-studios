import { expect, test, vi } from "vite-plus/test";
import { Roll } from "./roll.ts";

test("a finger on an answer moves the card or presses the answer, and never both", () => {
  const roll = new Roll();
  roll.fit(50);
  const answer = vi.fn();
  roll.grab(1, 300, 0, answer);
  roll.drag(1, 270, 200);
  roll.drag(1, 250, 300);
  roll.lift(1, 500);
  expect(roll.at).toBe(20);
  expect(answer).not.toHaveBeenCalled();
  roll.grab(1, 300, 600, answer);
  roll.drag(1, 304, 650);
  roll.lift(1, 700);
  expect(answer).toHaveBeenCalledOnce();
  expect(roll.at, "and no further than its ends").toBe(20);
  roll.by(500);
  roll.update(2000);
  expect(roll.at).toBe(50);
});
