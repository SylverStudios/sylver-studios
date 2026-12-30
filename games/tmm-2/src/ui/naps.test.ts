import { expect, test } from "vite-plus/test";
import { NAPS } from "../art/art.ts";
import { DOZE } from "../economy/economy.ts";
import { Naps, noddingAt } from "./naps.ts";

test("he sinks into sleep a frame at a time, and never comes up again", () => {
  const seen = Array.from({ length: 121 }, (_, i) => noddingAt((DOZE.shows + 1) * (1 - i / 120)));
  expect(seen.filter((frame, i) => frame !== seen[i - 1])).toEqual([
    null,
    "droop",
    "low",
    "yawn",
    "nod",
    "dip",
  ]);
});

test.each([0, 0.37, 0.999, null])(
  "he sleeps every way before one comes back, and never the same twice running (%s)",
  (fixed) => {
    const naps = new Naps(fixed === null ? Math.random : () => fixed);
    const all = Array.from({ length: 60 }, () => naps.next());
    for (let from = 0; from < all.length; from += NAPS.length) {
      expect(new Set(all.slice(from, from + NAPS.length)).size).toBe(NAPS.length);
    }
    all.slice(1).forEach((nap, i) => expect(nap).not.toBe(all[i]));
  },
);
