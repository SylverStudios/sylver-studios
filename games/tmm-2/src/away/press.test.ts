import { expect, it } from "vite-plus/test";
import { PLAYED } from "./balance.ts";
import { THINGS } from "./facts.ts";
import { FLASHES, flashAfter, flashRate, PLACES, turnout } from "./press.ts";
import held from "./press.json";

it("brings more of the press by the end of every era than there was at its start", () => {
  let fame = 0;
  for (const { id } of PLAYED) {
    const before = turnout(fame);
    fame += THINGS.filter(({ era }) => era === id).reduce((sum, thing) => sum + thing.fame, 0);
    expect(turnout(fame), id).toBeGreaterThan(before);
  }
  expect(turnout(0)).toBe(0);
  expect(turnout(fame)).toBe(PLACES.length);
});

it("flashes only once there is a camera, and never more than twice in a second", () => {
  const first = PLACES.find(({ kind }) => kind === "camera")!.from;
  expect(flashRate(first - 1)).toBe(0);
  expect(flashRate(first)).toBeGreaterThan(0);
  expect(flashAfter(flashRate(1e6), 0)).toBeGreaterThanOrEqual(0.5);
  expect(FLASHES.ms / 1000).toBeLessThan(FLASHES.apart);
});

it("holds up nobody's name without saying where they covered him", () => {
  for (const { outlet, did, source } of Object.values(held.mics).flat()) {
    expect(did, outlet).toBeTruthy();
    expect(source, outlet).toMatch(/^https:\/\/(?!.*wikipedia)/);
  }
});
