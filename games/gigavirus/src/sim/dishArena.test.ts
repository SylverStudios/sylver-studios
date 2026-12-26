import { afterEach, describe, expect, it, onTestFinished } from "vite-plus/test";
import { HUNT_CHASE, chaseTarget, rimFollowPoint } from "./behaviors.ts";
import { rimFoodSpot } from "./director.ts";
import { DISH_PRESSURE, setDishPressure } from "./dishPressure.ts";
import { feedPaceGain } from "./feedPace.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { DirectorTuning } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

const dt = 1 / 60;
const SAVED = { ...DISH_PRESSURE };

function tuningOf(stageId: string): DirectorTuning {
  return { ...TUNING.director, ...stageById(stageId)?.director };
}

function wallRun(seed: number) {
  const sim = new Sim({ seed, stageId: "dish" });
  const R = sim.arenaR;
  sim.setView({ x: -300, y: -(R + 150), w: 600, h: 400 });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(20);
  const p = sim.player;
  p.x = 0;
  p.y = -(R - p.r);
  p.vx = 300;
  p.vy = 0;
  const cr = 40;
  const hx = -60;
  const h = sim.debugSpawn("amoeba", hx, -Math.sqrt((R - cr) ** 2 - hx * hx), cr);
  h.age = 10;
  let wallTimed = false;
  let maxGap = 0;
  for (let t = 0; t < 1; t += dt) {
    h.mode = HUNT_CHASE;
    h.timer2 = 0;
    sim.step(dt, { moveX: 1, moveY: 0, lunge: false });
    sim.drainEvents();
    wallTimed ||= h.wallTimer > 0;
    maxGap = Math.max(maxGap, R - Math.hypot(h.x, h.y) - h.r);
  }
  return { wallTimed, maxGap };
}

describe("Dish arena, rim and feeding pace", () => {
  afterEach(() => {
    setDishPressure(SAVED);
  });

  it("make the Dish 1,900 in radius while the Vein and Cortex keep the shared radius", () => {
    expect(new Sim({ seed: 1, stageId: "dish" }).arenaR).toBe(1900);
    expect(new Sim({ seed: 1, stageId: "vein" }).arenaR).toBe(TUNING.arenaRadius);
    expect(new Sim({ seed: 1, stageId: "cortex" }).arenaR).toBe(TUNING.arenaRadius);
  });

  it("raise the Dish amoeba and rotifer caps to 6 and 4", () => {
    expect(DISH_PRESSURE.amoebaCap).toBe(6);
    expect(DISH_PRESSURE.rotiferCap).toBe(4);
  });

  it("scale Dish feed growth by size band, blending one radius each side of a handoff", () => {
    const pace = stageById("dish")?.feedPace;
    expect(feedPaceGain(pace, 12)).toBeCloseTo(0.39);
    expect(feedPaceGain(pace, 18)).toBeCloseTo(0.55);
    expect(feedPaceGain(pace, 27)).toBeCloseTo(1.07);
    expect(feedPaceGain(pace, 40)).toBeCloseTo(1.48);
    expect(feedPaceGain(pace, 52)).toBeCloseTo(0.615);
    expect(feedPaceGain(pace, 47.5)).toBeCloseTo((1.48 + 0.615) / 2);
    expect(feedPaceGain(pace, 47)).toBeCloseTo(1.48 - (1.48 - 0.615) * 0.25);
    expect(feedPaceGain(pace, 53.9)).toBeCloseTo(0.615);
    expect(feedPaceGain(pace, 54)).toBeCloseTo(0.615 * 1.6);
    expect(feedPaceGain(stageById("vein")?.feedPace, 40)).toBeCloseTo(1.9);
    expect(feedPaceGain(stageById("cortex")?.feedPace, 40)).toBeCloseTo(1.45);
  });

  it("thin new rich food toward 70% at the wall, moving the rest one swim turn inward", () => {
    const t = tuningOf("dish");
    const rng = new Rng(11);
    const R = 1300;
    const r = 10;
    const trial = (room: number) => {
      const x = R - r - room;
      const shifts: Array<number> = [];
      for (let i = 0; i < 4000; i++) {
        const s = rimFoodSpot(rng, t, R, x, 0, r);
        expect(s.y).toBe(0);
        if (s.x !== x) {
          shifts.push(x - s.x);
        }
      }
      return { moved: shifts.length / 4000, shifts };
    };
    const wall = trial(0);
    expect(wall.moved).toBeGreaterThan(0.26);
    expect(wall.moved).toBeLessThan(0.34);
    expect(Math.min(...wall.shifts)).toBeGreaterThanOrEqual(120);
    expect(Math.max(...wall.shifts)).toBeLessThanOrEqual(200);
    const half = trial(50);
    expect(half.moved).toBeGreaterThan(0.12);
    expect(half.moved).toBeLessThan(0.18);
    expect(trial(100).moved).toBe(0);
    expect(tuningOf("cortex")).toMatchObject({ rimFoodKeep: t.rimFoodKeep, rimFoodBand: 100 });
    const vein = new Rng(5);
    const before = new Rng(5).next();
    expect(rimFoodSpot(vein, tuningOf("vein"), R, R - r - 140, 0, r)).toEqual({
      x: R - r - 140,
      y: 0,
    });
    expect(vein.next()).toBe(before);
  });

  it("let a pursuing hunter slide along the wall instead of bouncing off it", () => {
    onTestFinished(pinStagedEntrances());
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const on = seeds.map(wallRun);
    const gaps = on.map((r) => r.maxGap).sort((a, b) => a - b);
    expect(on.every((r) => !r.wallTimed)).toBe(true);
    expect((gaps[3] + gaps[4]) / 2).toBeLessThan(8);
    expect(gaps[7]).toBeLessThan(20);
    setDishPressure({ wallLane: 0 });
    const bounced = seeds.reduce((n, seed) => n + (wallRun(seed).wallTimed ? 1 : 0), 0);
    expect(bounced).toBeGreaterThanOrEqual(6);
  });

  it("aim a hunter at the wall runner's line ahead, one hunter radius inside the dish", () => {
    const sim = new Sim({ seed: 3, stageId: "dish" });
    const R = sim.arenaR;
    const hunter = sim.debugSpawn("amoeba", 200, -(R - 200), 40);
    const ctx = { arenaR: R, player: { x: 0, y: -(R - 20), vx: 300, vy: -80, r: 20, alive: true } };
    const near = chaseTarget(hunter, ctx, 0.35, 80);
    const k = (R - 40) / Math.hypot(105, R - 20);
    expect(near.x).toBeCloseTo(105 * k);
    expect(near.y).toBeCloseTo(-(R - 20) * k);
    ctx.player.y = -(R - 200);
    const far = chaseTarget(hunter, ctx, 0.35, 80);
    expect(far.x).toBeCloseTo(105);
    expect(far.y).toBeCloseTo(-(R - 200) - 28);
  });

  it("draw red bodies near a wall runner toward the wall line ahead of her, and only there", () => {
    const R = 1300;
    const player = { x: 0, y: -(R - 30), vx: 300, vy: 0, r: 20, alive: true };
    const ctx = {
      arenaR: R,
      player,
      edibleR: 20,
      rimFollow: { band: 160, reach: 900, ahead: 1.2 },
    };
    const sim = new Sim({ seed: 3, stageId: "dish" });
    const red = sim.debugSpawn("paramecium", 300, -(R - 500), 30);
    const at = rimFollowPoint(red, ctx);
    const k = (R - 30) / Math.hypot(360, R - 30);
    expect(at?.x).toBeCloseTo(360 * k);
    expect(at?.y).toBeCloseTo(-(R - 30) * k);
    const prey = sim.debugSpawn("bacillus", 300, -(R - 500), 12);
    expect(rimFollowPoint(prey, ctx)).toBeUndefined();
    const far = sim.debugSpawn("paramecium", -900, 0, 30);
    expect(rimFollowPoint(far, ctx)).toBeUndefined();
    player.y = -(R - 300);
    expect(rimFollowPoint(red, ctx)).toBeUndefined();
    player.y = -(R - 30);
    expect(rimFollowPoint(red, { ...ctx, rimFollow: undefined })).toBeUndefined();
  });

  it("brings a distant larger rotifer back to the screen edge late in the feed", () => {
    const sim = new Sim({ seed: 5, stageId: "dish", view: { x: -300, y: -200, w: 600, h: 400 } });
    sim.clearCreatures();
    sim.graceEnabled = false;
    sim.godMode = true;
    sim.setPlayerRadius(50);
    expect(sim.progress()).toBeGreaterThan(0.75);
    const far = sim.debugSpawn("rotifer", 1000, 0, 60);
    let near = false;
    for (let t = 0; t < 2 && !near; t += dt) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      sim.drainEvents();
      near = sim.creatures.some(
        (c) => c.alive && c.species.id === "rotifer" && Math.hypot(c.x, c.y) < 600,
      );
    }
    expect(far.alive).toBe(false);
    expect(near).toBe(true);
  });

  it("never recycles a rotifer onto the line a dashing player is committed to", () => {
    let placements = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sim = new Sim({ seed, stageId: "dish", view: { x: -300, y: -200, w: 600, h: 400 } });
      sim.clearCreatures();
      sim.graceEnabled = false;
      sim.godMode = true;
      sim.setPlayerRadius(50);
      sim.debugSpawn("rotifer", -1000, 0, 60);
      const p = sim.player;
      for (let t = 0; t < 2; t += dt) {
        p.x = 0;
        p.y = 0;
        p.vx = 600;
        p.vy = 0;
        sim.step(dt, { moveX: 1, moveY: 0, lunge: false });
        sim.drainEvents();
        const back = sim.creatures.find((c) => c.alive && c.recycled);
        if (back) {
          placements++;
          const along = Math.min(Math.max(back.x, 0), 600 * 1.25);
          expect(Math.hypot(back.x - along, back.y)).toBeGreaterThan(back.r + 2 * p.r - 10);
          break;
        }
      }
    }
    expect(placements).toBeGreaterThan(8);
  });
});
