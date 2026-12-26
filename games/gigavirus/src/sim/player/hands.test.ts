import { describe, expect, it } from "vite-plus/test";
import { C3, C3_KITS, Colony3, colony3Config } from "../proto/colony3.ts";
import type { C3Input } from "../proto/colony3.ts";
import { reversalTime, steerHands, stepHands } from "./hands.ts";
import type { HandsBody, HandsTuning } from "./hands.ts";

function tuning(accelT: number, brakeT: number, gripT: number): HandsTuning {
  return {
    speed: C3.P,
    curve: 1,
    accelT,
    brakeT,
    gripT,
    lungeTime: C3.lungeTime,
    lungeDist: C3.lungeDist,
    recharge: C3.lungeRecharge,
    charges: 1,
  };
}

function coast(h: HandsTuning): number {
  const v = { vx: C3.P, vy: 0 };
  let x = 0;
  for (let i = 0; i < 1200; i++) {
    steerHands(v, 0, 0, h, 1 / 120);
    x += v.vx / 120;
  }
  return x;
}

function drift(h: HandsTuning): number {
  const v = { vx: C3.P, vy: 0 };
  let x = 0;
  for (let i = 0; i < 1200; i++) {
    steerHands(v, 0, C3.P, h, 1 / 120);
    x += v.vx / 120;
  }
  return x;
}

describe("hands: steering models", () => {
  it("legacy Fresh coasts ~33 px after a lift and drifts ~35 px through a 90 degree turn", () => {
    const h = tuning(0.45, 0.4, 0);
    expect(coast(h)).toBeCloseTo(33, -0.5);
    expect(drift(h)).toBeGreaterThan(30);
    expect(reversalTime(h)).toBeCloseTo(0.585, 2);
  });

  it("grip 0.20 halves the coast and the drift but keeps about half a second back to speed", () => {
    const h = tuning(0.45, 0.4, 0.2);
    expect(coast(h)).toBeCloseTo(16.5, -0.5);
    expect(drift(h)).toBeCloseTo(16.5, -0.5);
    const rev = reversalTime(h);
    expect(rev).toBeGreaterThan(0.45);
    expect(rev).toBeLessThan(0.56);
  });

  it("kit grip values are Fresh 0.20, Adapted 0.15, Evolved 0.08", () => {
    expect(C3_KITS.map((k) => k.gripT)).toEqual([0.2, 0.15, 0.08]);
    expect(colony3Config("adapted", undefined, undefined, 0, true, { grip: "kit" }).gripT).toBe(
      0.15,
    );
    expect(colony3Config("fresh", undefined, undefined, 0, true, { grip: 0.2 }).gripT).toBe(0.2);
    expect(colony3Config("fresh").gripT).toBe(0);
    expect(colony3Config("fresh", undefined, undefined, 0, true, { feed: true }).gripT).toBe(0.2);
    expect(colony3Config("evolved", undefined, undefined, 0, true, { feed: true }).gripT).toBe(
      0.08,
    );
    expect(
      colony3Config("fresh", undefined, undefined, 0, true, { feed: true, grip: 0 }).gripT,
    ).toBe(0);
  });
});

describe("hands: stepHands matches Colony3's own player step", () => {
  for (const grip of [0, 0.2] as const) {
    it(`away from the mother, grip ${grip > 0 ? grip : "off"}`, () => {
      const sim = new Colony3(
        colony3Config("fresh", undefined, undefined, 0, true, { feed: true, grip }),
        3,
      );
      const h = sim.hands();
      const p0 = sim.player;
      const twin: HandsBody = { ...p0 };
      const dt = 1 / 120;
      for (let i = 0; i < 360; i++) {
        const t = i * dt;
        const input: C3Input = {
          moveX: t < 0.8 ? -0.6 : t < 1.6 ? 1 : 0,
          moveY: t < 0.8 ? 0.3 : t < 1.6 ? 0 : 0,
          lunge: i === 150,
        };
        sim.step(dt, input);
        sim.drainEvents();
        stepHands(twin, input, h, dt, sim.t >= C3.entrance);
      }
      expect(twin.x).toBeCloseTo(p0.x, 6);
      expect(twin.y).toBeCloseTo(p0.y, 6);
      expect(twin.charges).toBe(p0.charges);
    });
  }
});
