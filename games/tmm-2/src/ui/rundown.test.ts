import { describe, expect, it } from "vite-plus/test";
import { Rundown } from "./rundown.ts";

const take = (rundown: Rundown, count: number) =>
  Array.from({ length: count }, () => rundown.next());

describe("the ticker's rundown", () => {
  it("runs every line before any comes round again", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`);
    const rundown = new Rundown();
    rundown.change(lines);
    for (let pass = 0; pass < 5; pass++) {
      expect(new Set(take(rundown, 40))).toEqual(new Set(lines));
    }
  });

  it("never runs a line twice in a row, even with only two", () => {
    const rundown = new Rundown();
    rundown.change(["a", "b"]);
    const run = take(rundown, 50);
    expect(run.filter((line, i) => line === run[i - 1])).toEqual([]);
  });

  it("repeats a line that is all it has, and runs nothing when it has none", () => {
    const rundown = new Rundown();
    expect(rundown.next()).toBeUndefined();
    rundown.change(["a"]);
    expect(take(rundown, 3)).toEqual(["a", "a", "a"]);
  });

  it("drops the old lines at once and remembers which of the new ones have run", () => {
    const rundown = new Rundown();
    rundown.change(["a", "b"]);
    take(rundown, 2);
    rundown.change([]);
    expect(rundown.next()).toBeUndefined();
    rundown.change(["c", "d", "e"]);
    const first = rundown.next();
    rundown.change(["c", "d", "e", "f"]);
    expect(new Set([first, ...take(rundown, 3)])).toEqual(new Set(["c", "d", "e", "f"]));
  });
});
