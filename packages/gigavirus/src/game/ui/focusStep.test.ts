import { describe, expect, test } from "vite-plus/test";
import { stepFocus } from "./focusStep.ts";

describe("stepFocus", () => {
  test("walks the menu in order and wraps", () => {
    expect(stepFocus([true, true, true], 0, 1)).toBe(1);
    expect(stepFocus([true, true, true], 2, 1)).toBe(0);
    expect(stepFocus([true, true, true], 0, -1)).toBe(2);
  });

  test("skips a control that is hidden, like the Resistance button during its unlock reveal", () => {
    const shown = [true, true, false, true, true];
    expect(stepFocus(shown, 0, 1)).toBe(1);
    expect(stepFocus(shown, 1, 1)).toBe(3);
    expect(stepFocus(shown, 3, -1)).toBe(1);
  });

  test("reaches the control again once it is shown", () => {
    expect(stepFocus([true, true, true, true, true], 1, 1)).toBe(2);
  });

  test("stays put when nothing else is shown", () => {
    expect(stepFocus([false, true, false], 1, 1)).toBe(1);
    expect(stepFocus([false, false], 0, 1)).toBe(0);
  });
});
