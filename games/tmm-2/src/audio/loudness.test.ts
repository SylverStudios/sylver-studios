import { expect, test } from "vite-plus/test";
import { loudness } from "./loudness.ts";

const RATE = 48_000;
const tone = (seconds: number, volume: number): Array<number> =>
  Array.from({ length: seconds * RATE }, (_, i) => volume * Math.sin(i * 0.05));

test("a quiet passage counts as much as a loud one, and a pause as nothing", () => {
  const line = [...tone(2, 0.1), ...tone(1, 0), ...tone(2, 0.4)];
  const heard = loudness(new Float32Array(line), RATE);
  expect(heard(1)).toBeCloseTo(1, 1);
  expect(heard(2.5)).toBe(0);
  expect(heard(4)).toBeCloseTo(1, 1);
  expect(heard(9)).toBe(0);
});

test("the hiss in a pause is not him talking", () => {
  const heard = loudness(new Float32Array([...tone(2, 0.4), ...tone(2, 0.004)]), RATE);
  expect(heard(3)).toBeLessThan(0.2);
});

test("silence is silent", () => {
  expect(loudness(new Float32Array(RATE), RATE)(0.5)).toBe(0);
});
