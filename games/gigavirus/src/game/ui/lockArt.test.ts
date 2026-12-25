import { describe, expect, test } from "vite-plus/test";
import { HINT_HOLD_MS, HintHold, lockArtScale } from "./lockArt.ts";

describe("lockArtScale", () => {
  test("draws the 48 px lock at 32 CSS px where an integer scale lands there", () => {
    expect(lockArtScale(3, 400)).toBe(2);
    expect(lockArtScale(1.5, 400)).toBe(1);
  });

  test("never drops under the 24 CSS px floor when a bigger whole scale fits", () => {
    expect(lockArtScale(2.5, 400)).toBe(2);
    expect((48 * lockArtScale(2.5, 400)) / 2.5).toBeGreaterThanOrEqual(24);
  });

  test("keeps the nearest whole scale to 32 CSS px", () => {
    expect(lockArtScale(2, 400)).toBe(1);
    expect(lockArtScale(4, 400)).toBe(3);
  });

  test("stays inside the button", () => {
    expect(lockArtScale(4, 100)).toBe(2);
    expect(lockArtScale(3, 60)).toBe(1);
  });

  test("falls back to scale 1 when nothing bigger fits", () => {
    expect(lockArtScale(1, 30)).toBe(1);
    expect(lockArtScale(1, 400)).toBe(1);
  });
});

describe("HintHold", () => {
  test("shows the unlock line while the lock is focused", () => {
    const h = new HintHold();
    expect(h.shown(0)).toBe(false);
    h.focus(true);
    expect(h.shown(0)).toBe(true);
    h.focus(false);
    expect(h.shown(0)).toBe(false);
  });

  test("keeps it readable for about 2 s after a tap, though the lift drops the focus", () => {
    const h = new HintHold();
    h.focus(true);
    h.tap(1000);
    h.focus(false);
    expect(HINT_HOLD_MS).toBe(2000);
    expect(h.shown(1000)).toBe(true);
    expect(h.shown(2900)).toBe(true);
    expect(h.shown(3000)).toBe(false);
  });

  test("drops it as soon as another control is selected", () => {
    const h = new HintHold();
    h.focus(true);
    h.tap(0);
    h.release();
    expect(h.shown(100)).toBe(false);
  });
});
