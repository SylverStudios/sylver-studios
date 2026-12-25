import { describe, expect, it } from "vite-plus/test";
import { MIN_TOUCH_CSS, unitsFor } from "./touch.ts";

describe("touch targets", () => {
  it("sizes a button to at least 44 CSS px on every phone density", () => {
    for (const dpr of [1, 1.5, 2, 2.625, 3, 3.5, 4]) {
      for (const ui of [2, 3, 4, 5, 6, 7, 8]) {
        const css = (unitsFor(MIN_TOUCH_CSS, dpr, ui) * ui) / dpr;
        expect(css, `dpr ${dpr} ui ${ui}`).toBeGreaterThanOrEqual(MIN_TOUCH_CSS);
        expect(css, `dpr ${dpr} ui ${ui}`).toBeLessThan(MIN_TOUCH_CSS + ui / dpr);
      }
    }
  });

  it("catches the 27 and 33 CSS px buttons measured at 390x844 DPR 2", () => {
    expect((18 * 3) / 2).toBeLessThan(MIN_TOUCH_CSS);
    expect((22 * 3) / 2).toBeLessThan(MIN_TOUCH_CSS);
    expect((Math.max(18, unitsFor(MIN_TOUCH_CSS, 2, 3)) * 3) / 2).toBeGreaterThanOrEqual(
      MIN_TOUCH_CSS,
    );
  });
});
