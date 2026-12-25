import { describe, expect, it } from "vite-plus/test";
import { entryPoint, FollowCamera, knotAt } from "./followCamera.ts";
import type { CameraTuning } from "./followCamera.ts";
import { hiddenBudget, reactionBudget } from "./reaction.ts";

const TUNE: CameraTuning = {
  follow: true,
  viewW: 358,
  viewH: 508,
  knots: [
    { body: 26, zoom: 1.16, past: 24 },
    { body: 32, zoom: 1.01, past: 0 },
  ],
  zoomEase: 0.25,
  lag: 0.09,
  lead: 0.14,
  leadMax: 26,
  leadDecay: 0.18,
  velTau: 0.1,
  dashLag: 0.2,
  bias: 0.1,
  biasEase: 0.3,
};

const still = (x: number, y: number, body = 26) => ({ x, y, vx: 0, vy: 0, body, dash: false });

describe("follow camera", () => {
  it("interpolates zoom and wall allowance by body size", () => {
    expect(knotAt(TUNE.knots, 20).zoom).toBeCloseTo(1.16);
    expect(knotAt(TUNE.knots, 29).zoom).toBeCloseTo(1.085);
    expect(knotAt(TUNE.knots, 29).past).toBeCloseTo(12);
    expect(knotAt(TUNE.knots, 40).zoom).toBeCloseTo(1.01);
  });

  it("centres an axis shorter than the view and clamps the other to the wall allowance", () => {
    const cam = new FollowCamera(TUNE);
    const bounds = { hw: 179, hh: 199 };
    cam.reset(still(170, 180), bounds);
    expect(cam.y).toBe(0);
    expect(cam.x).toBeCloseTo(179 + 24 - 358 / 1.16 / 2, 5);
    for (let i = 0; i < 240; i++) {
      cam.step(1 / 120, still(-170, 0), bounds);
    }
    expect(cam.x).toBeCloseTo(-(179 + 24 - 358 / 1.16 / 2), 3);
    expect(cam.inside(-170, 0)).toBe(true);
    expect(cam.inside(170, 0)).toBe(false);
  });

  it("never snaps when the arena starts to fit: the wall allowance fades out", () => {
    const tune: CameraTuning = {
      ...TUNE,
      knots: [
        { body: 26, zoom: 1.36, past: 24 },
        { body: 28.3, zoom: 1.22, past: 12 },
        { body: 30.3, zoom: 1.1, past: 0 },
        { body: 32, zoom: 1.02, past: 0 },
      ],
    };
    for (const hh of [199, 227, 254]) {
      for (const [ax, ay] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ]) {
        const bounds = { hw: 179, hh };
        const cam = new FollowCamera(tune);
        let body = 26;
        let u = 0;
        const at = () => ({
          x: ax * (bounds.hw - 16) + ay * 40 * Math.sin(u),
          y: ay * (hh - 16) + ax * 40 * Math.sin(u),
          vx: ay * 40 * Math.cos(u),
          vy: ax * 40 * Math.cos(u),
          body,
          dash: false,
        });
        cam.reset(at(), bounds);
        let worst = 0;
        for (let i = 0; i < 120 * 10; i++) {
          if (i % 30 === 0) {
            body = Math.min(32, body + 0.25);
          }
          u += 1 / 120;
          const px = cam.x;
          const py = cam.y;
          cam.step(1 / 120, at(), bounds);
          worst = Math.max(worst, Math.hypot(cam.x - px, cam.y - py));
        }
        expect(worst).toBeLessThan(1);
      }
    }
  });

  it("eases toward a focus point by at most the bias share of the view width", () => {
    const cam = new FollowCamera({ ...TUNE, knots: [{ body: 26, zoom: 2, past: 500 }] });
    const bounds = { hw: 500, hh: 500 };
    cam.reset(still(0, 0), bounds);
    for (let i = 0; i < 600; i++) {
      cam.step(1 / 120, still(0, 0), bounds, { focus: [{ x: 400, y: 0, margin: 0 }] });
    }
    expect(cam.x).toBeCloseTo(0.1 * 179, 1);
  });

  it("keeps a dashing player inside the dash-lag cap", () => {
    const cam = new FollowCamera({ ...TUNE, lag: 2, knots: [{ body: 26, zoom: 2, past: 500 }] });
    const bounds = { hw: 500, hh: 500 };
    cam.reset(still(0, 0), bounds);
    cam.step(1 / 120, { x: 200, y: 0, vx: 0, vy: 0, body: 26, dash: true }, bounds);
    expect(200 - cam.x).toBeCloseTo(0.2 * 179, 3);
  });

  it("is fixed and whole-arena when follow is off", () => {
    const cam = new FollowCamera({ ...TUNE, follow: false });
    cam.reset(still(150, 200), { hw: 179, hh: 254 });
    expect([cam.x, cam.y, cam.zoom]).toEqual([0, 0, 1]);
    expect(cam.inside(179, 254)).toBe(true);
  });

  it("finds where a straight path enters the view", () => {
    const hit = entryPoint({ x0: -10, y0: -10, x1: 10, y1: 10 }, -30, 0, 1, 0);
    expect(hit).toEqual({ x: -10, y: 0, u: 20 });
    expect(entryPoint({ x0: -10, y0: -10, x1: 10, y1: 10 }, -30, 20, 1, 0)).toBeNull();
  });

  it("budgets max(1.0 s, 0.55 s + reversal), and 1.25 s for hidden aimed attacks", () => {
    expect(reactionBudget(0.585)).toBeCloseTo(1.135);
    expect(reactionBudget(0.39)).toBe(1);
    expect(hiddenBudget(0.39)).toBe(1.25);
  });
});
