import { expect, test } from "vite-plus/test";
import { Linger, lingerOf } from "./linger.ts";

test("what he says stays while he says it, and then long enough to read again", () => {
  const line = new Linger();
  line.update(20_000, "fired", "You're fired.", false);
  expect(line.said).toEqual({ words: "You're fired.", aloud: true });
  line.update(lingerOf("You're fired.") - 1, null, undefined, false);
  line.update(20_000, null, undefined, true);
  expect(line.said, "held, its time stands still").toEqual({
    words: "You're fired.",
    aloud: false,
  });
  line.update(10, "gold", "Real gold.", false);
  expect(line.said, "a new line takes its place at once").toEqual({
    words: "Real gold.",
    aloud: true,
  });
  line.update(lingerOf("Real gold."), null, undefined, false);
  expect(line.said).toBeNull();
});
