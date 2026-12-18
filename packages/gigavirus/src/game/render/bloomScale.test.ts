import { describe, expect, it } from "vite-plus/test";
import { quarterBloom } from "./bloomScale.ts";

describe("bloom blur size", () => {
  it("keeps the quarter blur phones and Retina screens already get", () => {
    expect(quarterBloom(1179, 2043, 3)).toBe(true);
    expect(quarterBloom(720, 1280, 2)).toBe(true);
    expect(quarterBloom(3488, 2166, 2)).toBe(true);
  });

  it("blurs a large pixel-ratio-1 canvas at quarter size and leaves smaller windows at full size", () => {
    expect(quarterBloom(1920, 945, 1)).toBe(true);
    expect(quarterBloom(1920, 1080, 1)).toBe(true);
    expect(quarterBloom(1680, 1050, 1)).toBe(true);
    expect(quarterBloom(1107, 906, 1)).toBe(false);
    expect(quarterBloom(1440, 900, 1)).toBe(false);
    expect(quarterBloom(1366, 768, 1)).toBe(false);
  });
});
