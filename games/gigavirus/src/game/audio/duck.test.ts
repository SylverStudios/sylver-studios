import { describe, expect, it } from "vite-plus/test";
import { DUCK, dbGain, RewardDuck } from "./duck.ts";
import type { GainPoint } from "./duck.ts";

const STACKED = dbGain(DUCK.stackedDb);
const LONE = dbGain(Math.max(DUCK.holdDb, DUCK.stackedDb - DUCK.loneGapDb));
const HOLD = dbGain(DUCK.holdDb);
const O = DUCK.onset;
const mid = (a: number, b: number) => (a + b) / 2;

function along(points: ReadonlyArray<GainPoint>, t: number): number {
  const first = points[0];
  if (t <= first.t) {
    return first.g;
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (t <= b.t) {
      return a.g + ((b.g - a.g) * (t - a.t)) / (b.t - a.t);
    }
  }
  return points.at(-1)!.g;
}

function tell(duck: RewardDuck, now: number, length: number, depthDb?: number): number {
  return duck.warn(now + O, now + O + length, now, depthDb);
}

function stacked(now: number): RewardDuck {
  const duck = new RewardDuck();
  duck.reward(now, now + 0.1, now);
  duck.reward(now, now + 0.9, now);
  return duck;
}

describe("the reward duck under a warning", () => {
  it("keeps the brief's numbers as defaults: 14 dB stacked, 4 dB less alone, 8 dB through release", () => {
    expect(DUCK).toMatchObject({
      onset: 0.005,
      hold: 0.12,
      ease: 0.08,
      holdDb: 8,
      stackedDb: 14,
      loneGapDb: 4,
    });
    expect(-20 * Math.log10(LONE)).toBeCloseTo(10, 9);
  });

  it("ramps a lone reward down over 5 ms, landing on the warning's first sample", () => {
    const duck = new RewardDuck();
    duck.reward(9.95, 10.2, 9.95);
    tell(duck, 10, 0.65);
    expect(duck.gainAt(9.999)).toBe(1);
    expect(duck.gainAt(10)).toBe(1);
    expect(duck.gainAt(10 + O / 2)).toBeCloseTo(mid(1, LONE), 9);
    expect(duck.gainAt(10 + O)).toBeCloseTo(LONE, 9);
    expect(duck.gainAt(10.2)).toBeCloseTo(LONE, 9);
  });

  it("ducks stacked rewards deeper briefly, holds 8 dB through release + 120 ms and eases back over 80 ms", () => {
    const duck = stacked(10);
    tell(duck, 10, 0.65);
    const start = 10 + O;
    const release = start + 0.65;
    expect(duck.gainAt(start)).toBeCloseTo(STACKED, 9);
    expect(duck.gainAt(start + 0.25)).toBeCloseTo(STACKED, 9);
    expect(duck.gainAt(start + 0.29)).toBeCloseTo(mid(STACKED, HOLD), 9);
    expect(duck.gainAt(start + 0.33)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(release)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(release + 0.12)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(release + 0.16)).toBeCloseTo(mid(HOLD, 1), 9);
    expect(duck.gainAt(release + 0.2)).toBe(1);
  });

  it("eases a short warning straight back from the stacked depth", () => {
    const duck = stacked(10);
    tell(duck, 10, 0.1);
    const start = 10 + O;
    expect(duck.gainAt(start + 0.22)).toBeCloseTo(STACKED, 9);
    expect(duck.gainAt(start + 0.26)).toBeCloseTo(mid(STACKED, 1), 9);
    expect(duck.gainAt(start + 0.3)).toBe(1);
  });

  it("gives the same gains whether same-frame rewards are handled before or after the warning", () => {
    const before = stacked(10);
    tell(before, 10, 0.65);
    const after = new RewardDuck();
    tell(after, 10, 0.65);
    expect(after.reward(10, 10.1, 10)).toBe(false);
    expect(after.reward(10, 10.9, 10)).toBe(true);
    expect(after.schedule(10)).toEqual(before.schedule(10));
  });

  it("deepens a warning already sounding when rewards stack inside its brief window", () => {
    const duck = new RewardDuck();
    tell(duck, 10, 1);
    expect(duck.reward(10.1, 10.2, 10.1)).toBe(false);
    expect(duck.reward(10.12, 10.9, 10.12)).toBe(true);
    expect(duck.gainAt(10.12)).toBeCloseTo(LONE, 9);
    expect(duck.gainAt(10.12 + O / 2)).toBeCloseTo(mid(LONE, STACKED), 9);
    expect(duck.gainAt(10.12 + O)).toBeCloseTo(STACKED, 9);
    expect(duck.gainAt(10 + O + 0.25)).toBeCloseTo(STACKED, 9);
    expect(duck.gainAt(10 + O + 0.33)).toBeCloseTo(HOLD, 9);
  });

  it("keeps the hold depth when rewards stack after the brief window", () => {
    const duck = new RewardDuck();
    tell(duck, 10, 1);
    duck.reward(10.4, 10.6, 10.4);
    expect(duck.reward(10.4, 11.3, 10.4)).toBe(false);
    expect(duck.gainAt(10.5)).toBeCloseTo(HOLD, 9);
  });

  it("does not let an ending or cancelled tell release a duck another tell still owns", () => {
    const duck = new RewardDuck();
    tell(duck, 10, 0.65);
    const late = tell(duck, 10.5, 0.8);
    expect(duck.owned).toBe(2);
    const lateRelease = 10.5 + O + 0.8;
    expect(duck.gainAt(10.855)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(lateRelease + 0.12)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(lateRelease + 0.16)).toBeCloseTo(mid(HOLD, 1), 9);
    expect(duck.gainAt(lateRelease + 0.2)).toBe(1);
    duck.cancel(late, 10.6);
    expect(duck.gainAt(10.6)).toBeCloseTo(LONE, 9);
    expect(duck.gainAt(10.7)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(10.775)).toBeCloseTo(HOLD, 9);
    expect(duck.gainAt(10.855)).toBe(1);
  });

  it("releases at once on cancel, over the 80 ms ease with no 120 ms hold", () => {
    const duck = new RewardDuck();
    const id = tell(duck, 10, 0.65);
    duck.cancel(id, 10.2);
    expect(duck.gainAt(10.2)).toBeCloseTo(LONE, 9);
    expect(duck.gainAt(10.24)).toBeCloseTo(mid(LONE, 1), 9);
    expect(duck.gainAt(10.28)).toBe(1);
    const deep = stacked(20);
    const t = tell(deep, 20, 0.65);
    deep.cancel(t, 20.1);
    expect(deep.gainAt(20.1)).toBeCloseTo(STACKED, 9);
    expect(deep.gainAt(20.14)).toBeCloseTo(mid(STACKED, 1), 9);
    expect(deep.gainAt(20.18)).toBe(1);
    deep.cancel(t, 20.15);
    expect(deep.gainAt(20.18)).toBe(1);
  });

  it("drops a delayed warning cancelled before its ramp begins", () => {
    const duck = new RewardDuck();
    const id = duck.warn(10.3, 11, 10);
    expect(duck.gainAt(10.29)).toBe(1);
    expect(duck.gainAt(10.3)).toBeCloseTo(LONE, 9);
    duck.cancel(id, 10.1);
    expect(duck.owned).toBe(0);
    expect(duck.gainAt(10.5)).toBe(1);
  });

  it("uses a cue's own depth from the warning table, 4 dB less alone, and deepens it on a stack", () => {
    const duck = new RewardDuck();
    tell(duck, 10, 1.2, 22);
    expect(duck.gainAt(10 + O)).toBeCloseTo(dbGain(18), 9);
    expect(duck.reward(10.05, 10.5, 10.05)).toBe(false);
    expect(duck.reward(10.06, 10.5, 10.06)).toBe(true);
    expect(duck.gainAt(10.06 + O)).toBeCloseTo(dbGain(22), 9);
    expect(duck.gainAt(10 + O + 0.33)).toBeCloseTo(HOLD, 9);
    const shallow = new RewardDuck();
    tell(shallow, 10, 1, 9);
    expect(shallow.gainAt(10 + O)).toBeCloseTo(HOLD, 9);
  });

  it("returns to unity and forgets owners once every tell is done", () => {
    const duck = stacked(10);
    tell(duck, 10, 0.65);
    expect(duck.schedule(10.9)).toEqual([{ t: 10.9, g: 1 }]);
    expect(duck.owned).toBe(0);
  });

  it("schedules breakpoints whose straight lines reproduce the gain curve", () => {
    const duck = stacked(10);
    tell(duck, 10, 0.2);
    const b = tell(duck, 10.05, 1.05, 22);
    tell(duck, 10.31, 0.4);
    duck.cancel(b, 10.32);
    duck.reward(10.33, 10.6, 10.33);
    duck.reward(10.34, 10.6, 10.34);
    const points = duck.schedule(10.34);
    expect(points[0]?.t).toBe(10.34);
    expect(points.at(-1)?.g).toBe(1);
    for (let t = 10.34; t < 11.4; t += 0.0005) {
      expect(along(points, t), `t ${t}`).toBeCloseTo(duck.gainAt(t), 9);
    }
  });
});
