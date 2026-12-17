import { describe, expect, it } from "vite-plus/test";
import { CALM_PREY } from "./behaviors.ts";
import { Sim } from "./sim.ts";

const dt = 1 / 60;

/**
 * A touch swimmer on a bare Dish who steers straight at one prey, reading its position .30 s
 * late and turning her stick at 6 rad/s. Returns the seconds she took to eat it, or Infinity.
 */
function directCatch(species: "coccus" | "bacillus", seed: number, angle: number): number {
  const sim = new Sim({ seed, stageId: "dish", view: { x: -200, y: -350, w: 400, h: 700 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setTouchInput(true);
  const p = sim.player;
  const prey = sim.debugSpawn(species, Math.cos(angle) * 140, Math.sin(angle) * 140, p.r * 0.6);
  prey.age = 10;
  prey.noCull = true;
  const seen: Array<{ t: number; x: number; y: number }> = [];
  let heading = angle;
  for (let t = 0; t < 6; t += dt) {
    seen.push({ t, x: prey.x, y: prey.y });
    const late = seen.findLast((s) => s.t <= t - 0.3) ?? seen[0];
    const want = Math.atan2(late.y - p.y, late.x - p.x);
    const turn = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
    heading += Math.max(-6 * dt, Math.min(6 * dt, turn));
    sim.step(dt, { moveX: Math.cos(heading), moveY: Math.sin(heading), lunge: false });
    if (sim.drainEvents().some((e) => e.type === "eat" && e.id === prey.id)) {
      return t;
    }
  }
  return Number.POSITIVE_INFINITY;
}

describe("Calm Dish prey", () => {
  it("a late, slow-turning direct approach on touch catches every edible coccus and bacillus within 2 s", () => {
    for (const species of ["coccus", "bacillus"] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        expect(directCatch(species, seed, seed * 0.9)).toBeLessThan(2);
      }
    }
  });

  it("startles away at no more than .4 of her top speed and wanders on a slow turn, not a jitter, while edible", () => {
    const sim = new Sim({ seed: 4, stageId: "dish" });
    sim.clearCreatures();
    sim.graceEnabled = false;
    const r = sim.player.r * 0.6;
    const prey = [sim.debugSpawn("coccus", 60, 0, r), sim.debugSpawn("bacillus", -60, 0, r)];
    const top = sim.topSpeed();
    let turned = 0;
    let frames = 0;
    const last = new Map<number, number>();
    for (let t = 0; t < 8; t += dt) {
      sim.step(dt, { moveX: Math.cos(t), moveY: Math.sin(t), lunge: false });
      sim.drainEvents();
      for (const c of prey) {
        if (!c.alive) {
          continue;
        }
        expect(Math.hypot(c.vx, c.vy)).toBeLessThanOrEqual(
          Math.max(c.species.params.speed, CALM_PREY.share * top) * 1.25,
        );
        const h = Math.atan2(c.vy, c.vx);
        const was = last.get(c.id);
        if (was !== undefined && c.mode === 0 && Math.hypot(c.vx, c.vy) > 10) {
          turned += Math.abs(Math.atan2(Math.sin(h - was), Math.cos(h - was)));
          frames++;
        }
        last.set(c.id, h);
      }
    }
    expect(frames).toBeGreaterThan(300);
    expect(turned / (frames * dt)).toBeLessThan(4);
  });
});
