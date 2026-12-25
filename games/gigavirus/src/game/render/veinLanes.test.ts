import { describe, expect, it } from "vite-plus/test";
import { Rng } from "../../sim/rng.ts";
import { TUNING } from "../../sim/tuning.ts";
import type { ViewRect } from "../../sim/types.ts";
import { CURRENT, currentAt, laneRadius } from "../../sim/vein.ts";
import { pickLaneSpot, pickStreakSpot, rideLane } from "./veinLanes.ts";
import type { LaneSpot } from "./veinLanes.ts";

const R = TUNING.arenaRadius;

function viewAt(x: number, y: number): ViewRect {
  return { x: x - 192, y: y - 120, w: 384, h: 240 };
}

function laneGap(x: number, y: number, time: number): number {
  const theta = Math.atan2(y, x);
  const r = Math.hypot(x, y);
  return Math.min(...CURRENT.lanes.map((rho) => Math.abs(r - laneRadius(rho, theta, time, R))));
}

function spot(): LaneSpot {
  return { lane: -1, theta: 0, offset: 0, x: 0, y: 0 };
}

describe("current lanes", () => {
  it("gathers the visible streaks into lanes instead of scattering them across the view", () => {
    const rng = new Rng(7);
    const random = () => rng.next();
    for (const [x, y, time] of [
      [0, 600, 0],
      [-526, -62, 8.7],
      [300, 420, 21],
    ] as const) {
      const view = viewAt(x, y);
      const s = spot();
      let picked = 0;
      let inLane = 0;
      let scattered = 0;
      for (let i = 0; i < 4000; i++) {
        if (pickStreakSpot(view, time, R, random, s)) {
          picked++;
          if (laneGap(s.x, s.y, time) <= CURRENT.laneHalfWidth) {
            inLane++;
          }
        }
        const ux = view.x + random() * view.w;
        const uy = view.y + random() * view.h;
        if (laneGap(ux, uy, time) <= CURRENT.laneHalfWidth) {
          scattered++;
        }
      }
      expect(scattered / 4000).toBeLessThan(0.3);
      expect(inLane / picked).toBeGreaterThan(0.7);
    }
  });

  it("puts every lane streak inside the view and within the lane's width", () => {
    const rng = new Rng(3);
    const view = viewAt(0, 600);
    const s = spot();
    for (let i = 0; i < 500; i++) {
      expect(pickLaneSpot(view, 4, R, () => rng.next(), s)).toBe(true);
      expect(s.x).toBeGreaterThanOrEqual(view.x);
      expect(s.x).toBeLessThanOrEqual(view.x + view.w);
      expect(s.y).toBeGreaterThanOrEqual(view.y);
      expect(s.y).toBeLessThanOrEqual(view.y + view.h);
      expect(Math.abs(s.offset)).toBeLessThanOrEqual(CURRENT.laneHalfWidth);
    }
  });

  it("draws no lane where the water is still", () => {
    const rng = new Rng(5);
    const s = spot();
    for (let i = 0; i < 500; i++) {
      pickStreakSpot(viewAt(0, 0), 0, R, () => rng.next(), s);
      expect(s.lane).toBe(-1);
    }
  });

  it("keeps a riding streak on its lane, moving downstream at the current's speed", () => {
    const rng = new Rng(11);
    const s = spot();
    expect(pickLaneSpot(viewAt(0, 600), 0, R, () => rng.next(), s)).toBe(true);
    const flow = { x: 0, y: 0 };
    const dt = 1 / 60;
    let travelled = 0;
    let expected = 0;
    let time = 0;
    for (let i = 0; i < 160; i++) {
      currentAt(s.x, s.y, time, R, flow);
      const speed = Math.hypot(flow.x, flow.y);
      const x0 = s.x;
      const y0 = s.y;
      const theta0 = s.theta;
      time += dt;
      rideLane(s, speed, dt, time, R);
      expect(s.theta).toBeGreaterThan(theta0);
      travelled += Math.hypot(s.x - x0, s.y - y0);
      expected += speed * dt;
      const rho = CURRENT.lanes[s.lane] ?? 0;
      expect(Math.hypot(s.x, s.y)).toBeCloseTo(laneRadius(rho, s.theta, time, R) + s.offset, 6);
    }
    expect(travelled / expected).toBeGreaterThan(0.95);
    expect(travelled / expected).toBeLessThan(1.05);
  });
});
