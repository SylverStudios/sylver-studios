import { describe, expect, test } from "vite-plus/test";
import { lockArtScale } from "./lockArt.ts";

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
