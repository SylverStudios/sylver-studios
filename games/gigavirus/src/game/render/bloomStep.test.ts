import { describe, expect, it } from "vite-plus/test";
import { SLOW_WINDOW_MS } from "../telemetry/display.ts";
import { BloomStep } from "./bloomStep.ts";

function play(
  step: BloomStep,
  frames: number,
  rawMs: number,
  gameplay = true,
): Array<{ rawFps: number; s: number }> {
  const out = [];
  for (let i = 0; i < frames; i++) {
    const row = step.frame(rawMs, gameplay);
    if (row) {
      out.push(row);
    }
  }
  return out;
}

describe("bloom step down", () => {
  it("steps once, after five seconds of gameplay under 30 fps, and never steps back", () => {
    const step = new BloomStep();
    expect(play(step, 60, 66)).toHaveLength(0);
    expect(step.stepped).toBe(false);
    const rows = play(step, 20, 66);
    expect(rows).toHaveLength(1);
    expect(step.stepped).toBe(true);
    expect(Number(rows[0]?.rawFps)).toBeLessThan(30);
    expect(Number(rows[0]?.s) * 1000).toBeGreaterThanOrEqual(SLOW_WINDOW_MS);
    expect(play(step, 600, 16.7)).toHaveLength(0);
    expect(play(step, 600, 100)).toHaveLength(0);
    expect(step.stepped).toBe(true);
  });

  it("restarts the measurement on any menu, pause, draft or hidden frame", () => {
    const step = new BloomStep();
    for (let k = 0; k < 10; k++) {
      expect(play(step, 60, 66)).toHaveLength(0);
      expect(play(step, 1, 66, false)).toHaveLength(0);
    }
    expect(step.stepped).toBe(false);
    expect(play(step, 400, 200, false)).toHaveLength(0);
    expect(step.stepped).toBe(false);
  });

  it("does not take one long stall for five slow seconds", () => {
    const step = new BloomStep();
    for (let k = 0; k < 20; k++) {
      expect(play(step, 1, 6000)).toHaveLength(0);
      expect(play(step, 120, 16.7)).toHaveLength(0);
    }
    expect(step.stepped).toBe(false);
  });

  it("leaves a device that keeps 30 fps or better alone", () => {
    const step = new BloomStep();
    for (let i = 0; i < 3000; i++) {
      expect(step.frame(i % 5 === 0 ? 50 : 25, true)).toBeNull();
    }
    expect(step.stepped).toBe(false);
  });
});
