import { describe, expect, it } from "vite-plus/test";
import { Rng, formatSeed, hashString, parseSeed } from "./rng.ts";

describe("Rng", () => {
  it("is deterministic for a seed", () => {
    const a = new Rng(1234);
    const b = new Rng(1234);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it("differs across seeds and stays in [0, 1)", () => {
    const a = new Rng(1);
    const b = new Rng(2);
    let same = 0;
    for (let i = 0; i < 100; i++) {
      const x = a.next();
      const y = b.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      if (x === y) {
        same++;
      }
    }
    expect(same).toBeLessThan(3);
  });

  it("forks independent deterministic streams", () => {
    const a = new Rng(99).fork("director");
    const b = new Rng(99).fork("director");
    const c = new Rng(99).fork("draft");
    expect(a.next()).toBe(b.next());
    expect(new Rng(99).fork("director").next()).not.toBe(c.next());
  });

  it("int covers the inclusive range", () => {
    const r = new Rng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      seen.add(r.int(1, 4));
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });

  it("round-trips seeds through the display format", () => {
    for (const seed of [0, 1, 123_456_789, 0xff_ff_ff_ff, hashString("gigavirus")]) {
      const text = formatSeed(seed);
      expect(text).toMatch(/^[0-9A-Z]{3}-[0-9A-Z]{4}$/);
      expect(parseSeed(text)).toBe(seed >>> 0);
    }
  });
});
