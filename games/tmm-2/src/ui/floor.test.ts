import { beforeEach, describe, expect, test } from "vite-plus/test";
import { Floor } from "./floor.ts";
import type { Turn } from "./floor.ts";

describe("the floor", () => {
  let floor: Floor;
  let up: Array<string>;

  const turn = (kind: string, rank: Turn["rank"], more: Partial<Turn> = {}): Turn => ({
    kind,
    rank,
    lasts: 4000,
    show: () => up.push(kind),
    hide: () => {
      up = up.filter((each) => each !== kind);
    },
    ...more,
  });
  const pass = (ms: number): void => {
    for (let t = 0; t < ms; t += 50) {
      floor.update(50);
      expect(up.length).toBeLessThanOrEqual(1);
    }
  };

  beforeEach(() => {
    floor = new Floor();
    up = [];
  });

  test("one card at a time, and the next one waits for it", () => {
    expect(floor.ask(turn("clipping", "chatter"))).toBe(true);
    expect(floor.ask(turn("obituary", "chatter"))).toBe(false);
    expect(up).toEqual(["clipping"]);
    pass(4400);
    expect(up).toEqual(["obituary"]);
    pass(4400);
    expect(up).toEqual([]);
  });

  test("a case outranks everything, and nothing outranks a case", () => {
    floor.ask(turn("plaque", "deed"));
    floor.ask(turn("case", "court", { lasts: Infinity, fresh: Infinity }));
    expect(up).toEqual(["case"]);
    floor.ask(turn("clipping", "chatter"));
    floor.ask(turn("post", "deed", { now: true, fresh: 0 }));
    floor.ask(turn("sweat", "alarm"));
    pass(3000);
    expect(up).toEqual(["case"]);
    floor.done("case");
    pass(300);
    expect(up).toEqual(["sweat"]);
  });

  test("one cut off before it could be read comes back, and one that was read does not", () => {
    floor.ask(turn("plaque", "deed"));
    pass(400);
    floor.ask(turn("case", "court", { lasts: 1000 }));
    pass(1400);
    expect(up).toEqual(["plaque"]);
    pass(2000);
    floor.ask(turn("case", "court", { lasts: 1000 }));
    pass(1400);
    expect(up).toEqual([]);
  });

  test("a line said now does not wait for its equals", () => {
    floor.ask(turn("milestone", "deed"));
    floor.ask(turn("fired", "deed", { now: true }));
    expect(up).toEqual(["fired"]);
    pass(4400);
    expect(up).toEqual([]);
  });

  test("old news is dropped, and a hint is not", () => {
    floor.ask(turn("case", "court", { lasts: 20_000 }));
    floor.ask(turn("clipping", "chatter"));
    floor.ask(turn("hint", "chatter", { fresh: Infinity }));
    pass(20_400);
    expect(up).toEqual(["hint"]);
    pass(4400);
    expect(up).toEqual([]);
  });

  test("only the newest of a kind waits, but never in place of a hint", () => {
    const shown: Array<string> = [];
    const banner = (text: string, more: Partial<Turn> = {}): Turn =>
      turn("banner", "deed", { ...more, show: () => shown.push(text), hide: () => {} });
    floor.ask(banner("nickel"));
    floor.ask(banner("dime"));
    floor.ask(banner("quarter"));
    pass(1800);
    expect(shown).toEqual(["nickel", "quarter"]);
    floor.ask(banner("he has a phone", { fresh: Infinity }));
    floor.ask(banner("dollar"));
    pass(8000);
    expect(shown).toContain("he has a phone");
  });

  test("the room is cleared for the curtain, and an open case comes back after it", () => {
    floor.ask(turn("case", "court", { lasts: Infinity, fresh: Infinity }));
    floor.ask(turn("clipping", "chatter"));
    floor.clear();
    floor.closed = true;
    expect(up).toEqual([]);
    expect(floor.ask(turn("post", "deed", { now: true, fresh: 0 }))).toBe(false);
    pass(5000);
    expect(up).toEqual([]);
    floor.closed = false;
    pass(300);
    expect(up).toEqual(["case"]);
    floor.done("case");
    pass(1000);
    expect(up).toEqual([]);
  });

  test("a case settled before it comes back stays settled", () => {
    floor.ask(turn("case", "court", { lasts: Infinity, fresh: Infinity }));
    floor.clear();
    floor.ask(turn("case", "court", { now: true, lasts: 3000, fresh: Infinity }));
    pass(3500);
    expect(up).toEqual([]);
  });

  test("a card in use does not run out", () => {
    let held = true;
    floor.ask(turn("case", "chatter", { held: () => held }));
    pass(6000);
    expect(up).toEqual(["case"]);
    held = false;
    pass(100);
    expect(up).toEqual([]);
  });
});
