import { expect, test } from "vite-plus/test";
import { Linger, lingerOf } from "./linger.ts";

test("what he says stays while he says it, and then long enough to read again", () => {
  const line = new Linger();
  line.update(20_000, "fired", "You're fired.", false);
  expect(line.said).toEqual({ words: "You're fired.", left: null });
  line.update(lingerOf("You're fired.") / 2, null, undefined, false);
  expect(line.said?.left).toBeCloseTo(0.5);
  line.update(20_000, null, undefined, true);
  expect(line.said?.left, "held, its time stands still").toBeCloseTo(0.5);
  line.update(10, "gold", "Real gold.", false);
  expect(line.said, "a new line takes its place at once").toEqual({
    words: "Real gold.",
    left: null,
  });
  line.update(lingerOf("Real gold."), null, undefined, false);
  expect(line.said).toBeNull();
});
