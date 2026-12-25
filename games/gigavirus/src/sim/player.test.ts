import { describe, expect, it } from "vite-plus/test";
import { len } from "./math.ts";
import { slideOnDish, stepPlayerVelocity, topSpeed } from "./player.ts";
import { deriveStats } from "./stats.ts";
import { TUNING } from "./tuning.ts";

const stats = deriveStats(new Map());
const dt = 1 / 60;

function body(r = 10) {
  return { x: 0, y: 0, vx: 0, vy: 0, r };
}

function timeTo(fn: () => boolean, step: () => void, limit = 10): number {
  let t = 0;
  while (!fn() && t < limit) {
    step();
    t += dt;
  }
  return t;
}

describe("player momentum", () => {
  it("reaches top speed in about the accel time and never exceeds it", () => {
    const p = body();
    const vmax = topSpeed(p.r, stats);
    const t = timeTo(
      () => len(p.vx, p.vy) >= vmax * 0.999,
      () => stepPlayerVelocity(p, 1, 0, stats, dt, false),
    );
    expect(t).toBeGreaterThan(TUNING.player.accelTime * 0.8);
    expect(t).toBeLessThan(TUNING.player.accelTime * 1.3);
    for (let i = 0; i < 60; i++) {
      stepPlayerVelocity(p, 1, 0, stats, dt, false);
    }
    expect(len(p.vx, p.vy)).toBeLessThanOrEqual(vmax * 1.001);
  });

  it("reverses faster than it accelerates from rest", () => {
    const p = body();
    const vmax = topSpeed(p.r, stats);
    p.vx = vmax;
    const reverse = timeTo(
      () => p.vx <= 0,
      () => stepPlayerVelocity(p, -1, 0, stats, dt, false),
    );
    expect(reverse).toBeLessThan(TUNING.player.accelTime * 0.6);
  });

  it("drifts to a stop more slowly than it accelerates when released", () => {
    const p = body();
    p.vx = topSpeed(p.r, stats);
    const stop = timeTo(
      () => len(p.vx, p.vy) < 0.5,
      () => stepPlayerVelocity(p, 0, 0, stats, dt, false),
    );
    expect(stop).toBeGreaterThan(TUNING.player.accelTime * 1.5);
    expect(stop).toBeLessThan(TUNING.player.accelTime * 3);
  });

  it("scales top speed with size and flagella", () => {
    expect(topSpeed(40, stats)).toBeGreaterThan(topSpeed(10, stats));
    const fast = deriveStats(new Map([["flagella", 2]]));
    expect(topSpeed(10, fast)).toBeCloseTo(topSpeed(10, stats) * 1.12, 5);
  });

  it("slides along the dish wall instead of stopping", () => {
    const p = body(10);
    p.x = 989.5;
    p.y = 0;
    p.vx = 100;
    p.vy = 80;
    const hit = slideOnDish(p, 1000, 0, dt);
    expect(hit).toBe(false);
    p.x += p.vx * dt;
    expect(slideOnDish(p, 1000, 0, dt)).toBe(true);
    expect(len(p.x, p.y)).toBeCloseTo(990, 5);
    const radial = (p.vx * p.x + p.vy * p.y) / len(p.x, p.y);
    expect(radial).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(p.vy)).toBeGreaterThan(50);
  });
});
