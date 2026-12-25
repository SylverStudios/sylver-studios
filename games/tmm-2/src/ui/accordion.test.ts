import { expect, test } from "vite-plus/test";
import { Accordion } from "./accordion.ts";

const FRAME = 1000 / 60;

/** Where his hands are on every frame, while he talks and until they have come down. */
function play(hands: Accordion, talkMs: number, calm = false): Array<number> {
  const seen: Array<number> = [];
  for (let ms = 0; ms < talkMs + 2000; ms += FRAME) {
    const reach = hands.update(FRAME, ms < talkMs, calm);
    if (reach !== null) {
      seen.push(reach);
    }
  }
  expect(hands.update(FRAME, false, calm)).toBeNull();
  return seen;
}

test("his hands stay down until he talks", () => {
  expect(new Accordion().update(FRAME, false, false)).toBeNull();
});

test("even his shortest line gets one whole squeeze", () => {
  const seen = play(new Accordion(), 510);
  expect(seen.indexOf(0)).toBeGreaterThan(0);
  expect(seen.indexOf(3)).toBeGreaterThan(seen.indexOf(0));
  expect(seen.indexOf(3) * FRAME).toBeLessThan(510);
});

test("a line cut off at once still brings them home", () => {
  const seen = play(new Accordion(), 20);
  expect(seen).toContain(3);
  expect(seen.length * FRAME).toBeLessThan(900);
});

test("they go through every width in between, up and down included", () => {
  const seen = play(new Accordion(), 8000);
  expect(seen[0]).toBe(2);
  expect(seen.at(-1)).toBe(2);
  seen.slice(1).forEach((reach, i) => {
    expect(Math.abs(reach - seen[i]!)).toBeLessThan(2);
  });
});

test("he pumps all the way through a long line, and never to a metronome", () => {
  const seen = play(new Accordion(), 8000);
  const turns = seen.flatMap((reach, i) => (i > 0 && reach < 2 && seen[i - 1]! >= 2 ? [i] : []));
  const gaps = turns.slice(1).map((at, i) => at - turns[i]!);
  expect(turns.length).toBeGreaterThan(8);
  expect(Math.max(...gaps) * FRAME).toBeLessThan(1100);
  expect(new Set(gaps).size).toBeGreaterThan(2);
});

test("a line right behind another keeps them up", () => {
  const hands = new Accordion();
  for (let ms = 0; ms < 3000; ms += FRAME) {
    const between = ms > 1000 && ms < 1120;
    expect(hands.update(FRAME, !between, false)).not.toBeNull();
  }
});

test("with less motion they go up and stay still", () => {
  expect(new Set(play(new Accordion(), 3000, true))).toEqual(new Set([2]));
});
