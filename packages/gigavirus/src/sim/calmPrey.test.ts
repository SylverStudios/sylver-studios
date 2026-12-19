import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { CALM_PREY } from "./behaviors.ts";
import { botInput, viewFor } from "./bot.ts";
import { HELD_STICK } from "./dishThreats.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { pinUnstagedDish } from "./stagedEntrances.ts";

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

  it("turns a live edible rod's displayed facing at most 5 rad/s toward its travel, through its startles (seed 4, rod 118)", () => {
    const unstage = pinUnstagedDish();
    const pace = stageById("dish").feedPace!;
    const gains = pace.gains;
    const scale = stageById("dish").feedGrowthScale;
    pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
    stageById("dish").feedGrowthScale = 1.28;
    onTestFinished(() => {
      unstage();
      pace.gains = gains;
      stageById("dish").feedGrowthScale = scale;
    });
    HELD_STICK.on = false;
    onTestFinished(() => {
      HELD_STICK.on = true;
    });
    const sim = new Sim({ seed: 4, stageId: "dish" });
    sim.setTouchInput(true);
    sim.setControlZones([
      { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
      { x: 97 / 390, y: 730 / 844, r: 68 / 390 },
    ]);
    const last = new Map<number, number>();
    let rodSteps = 0;
    let rodStartles = 0;
    let rodMode = 0;
    let worst = 0;
    while (sim.time < 28.5 && sim.player.alive) {
      while (sim.pendingLevels > 0) {
        sim.applyMutation(sim.rollDraft()[0].id);
        sim.consumeLevel();
      }
      sim.setView(viewFor(sim, 393 / 681));
      sim.step(dt, botInput(sim, { skill: 1 }));
      sim.drainEvents();
      for (const c of sim.creatures) {
        if (!c.alive || c.species.id !== "bacillus" || c.r >= sim.edibleRadius() || c.stun > 0) {
          last.delete(c.id);
          continue;
        }
        const was = last.get(c.id);
        if (was !== undefined) {
          const step = Math.abs(Math.atan2(Math.sin(c.heading - was), Math.cos(c.heading - was)));
          worst = Math.max(worst, step);
          if (c.id === 118) {
            rodSteps++;
          }
        }
        if (c.id === 118) {
          rodStartles += c.mode === 1 && rodMode !== 1 ? 1 : 0;
          rodMode = c.mode;
        }
        last.set(c.id, c.heading);
      }
    }
    expect(rodSteps).toBeGreaterThan(300);
    expect(rodStartles).toBeGreaterThanOrEqual(1);
    expect(worst).toBeLessThanOrEqual(5 * dt + 1e-9);
  });
});
