import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { Hearing } from "./hearing.ts";

class Context extends EventTarget {
  state: AudioContextState = "running";

  turn(state: AudioContextState): void {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

let context: Context;
let hearing: Hearing;
let over: Array<number | null>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  context = new Context();
  over = [];
  hearing = new Hearing(context, (before) => over.push(before));
});

afterEach(() => {
  hearing.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("nothing is heard while the sound is off, unless a press is about to bring it back", () => {
  context.turn("interrupted");
  expect([hearing.on, hearing.soon]).toEqual([false, false]);
  window.dispatchEvent(new Event("pointerdown"));
  expect(hearing.soon).toBe(true);
  vi.advanceTimersByTime(1500);
  expect(hearing.soon).toBe(false);
});

test("what was playing is over after a real silence, and not after a hiccup", () => {
  context.turn("suspended");
  vi.advanceTimersByTime(20);
  context.turn("running");
  const left = performance.now();
  context.turn("suspended");
  vi.advanceTimersByTime(9000);
  context.turn("interrupted");
  vi.advanceTimersByTime(1000);
  context.turn("running");
  expect(over).toEqual([null, left]);
});
