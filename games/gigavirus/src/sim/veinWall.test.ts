import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vite-plus/test";
import { DEBUT, rimFoodSpot } from "./director.ts";
import { len } from "./math.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { DirectorTuning, SimInput, ViewRect } from "./types.ts";
import { VEIN_LANES } from "./veinLanes.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function tuning(): DirectorTuning {
  return { ...TUNING.director, ...stageById("vein").director };
}

function radiusAt(progress: number): number {
  return TUNING.startRadius + progress * (TUNING.criticalRadius - TUNING.startRadius);
}

function veinAt(progress: number, view: ViewRect): Sim {
  const sim = new Sim({ seed: 4, stageId: "vein", view });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.clearCreatures();
  sim.setPlayerRadius(radiusAt(progress));
  sim.drainEvents();
  return sim;
}

function around(sim: Sim): ViewRect {
  return { x: sim.player.x - 200, y: sim.player.y - 300, w: 400, h: 600 };
}

function step(sim: Sim, n: number, input: SimInput = idle): void {
  for (let i = 0; i < n; i++) {
    sim.setView(around(sim));
    sim.step(dt, input);
    sim.drainEvents();
  }
}

function rimRun(rim: boolean) {
  const sim = veinAt(0.3, { x: -200, y: -300, w: 400, h: 600 });
  const R = sim.arenaR;
  const p = sim.player;
  p.x = rim ? R - p.r - 40 : 0;
  p.y = 0;
  const n = sim.debugSpawn("neutrophil", p.x - 500, -400, 30);
  n.age = 10;
  n.noCull = true;
  const before = len(n.x, n.y);
  step(sim, 360, { moveX: 0, moveY: 1, lunge: false });
  return { gap: R - len(n.x, n.y) - n.r, moved: len(n.x, n.y) - before };
}

describe("Vein wall and late supply", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("thin new rich food toward 50% over the last 140 units, in the feed only", () => {
    const t = tuning();
    expect(t.rimFoodBand).toBe(140);
    expect(t.rimFoodKeep).toBe(0.5);
    expect(t.rimFoodInBoss).toBe(false);
    expect(TUNING.director.rimFoodInBoss).toBe(true);
    const rng = new Rng(7);
    const R = 1000;
    const r = 12;
    const moved = (room: number) => {
      const x = R - r - room;
      let n = 0;
      for (let i = 0; i < 4000; i++) {
        const s = rimFoodSpot(rng, t, R, x, 0, r);
        if (s.x !== x) {
          n++;
          expect(x - s.x).toBeGreaterThanOrEqual(120);
          expect(x - s.x).toBeLessThanOrEqual(200);
        }
      }
      return n / 4000;
    };
    expect(moved(0)).toBeGreaterThan(0.46);
    expect(moved(0)).toBeLessThan(0.54);
    expect(moved(70)).toBeGreaterThan(0.21);
    expect(moved(70)).toBeLessThan(0.29);
    expect(moved(140)).toBe(0);
  });

  it("recycle a distant red monocyte every 1.5 s from band 5 when fewer than three larger bodies show", () => {
    const t = tuning();
    expect([t.recycleSpecies, t.recycleEvery, t.recycleRedInView]).toEqual(["monocyte", 1.5, 3]);
    expect(radiusAt(t.recycleFrom)).toBeCloseTo(47.5, 9);
  });

  it("count a stationed monocyte in view toward the three-body guard", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    for (const stationed of [true, false]) {
      const sim = veinAt(0.85, { x: -200, y: -300, w: 400, h: 600 });
      const spots = stationed
        ? [
            [0, 220],
            [-120, -200],
            [120, -200],
          ]
        : [
            [-120, -200],
            [120, -200],
          ];
      const shown = spots.map(([x, y], i) => {
        const c = sim.debugSpawn("monocyte", x, y, 60);
        c.noCull = stationed && i === 0;
        return c;
      });
      const donor = sim.debugSpawn("monocyte", 650, 0, 60);
      for (const c of [...shown, donor]) {
        c.age = 10;
      }
      step(sim, 2);
      const before = shown.filter((c) => c.alive && c.r >= sim.edibleRadius()).length;
      step(sim, Math.ceil(tuning().recycleEvery / dt) + 2);
      const recycled = sim.creatures.some((c) => c.alive && c.recycled);
      expect(before, stationed ? "stationed" : "plain").toBe(spots.length);
      expect(recycled, stationed ? "stationed" : "plain").toBe(!stationed);
      if (stationed) {
        expect(donor.alive).toBe(true);
      }
    }
  });

  it("station one newborn red monocyte on the outer shoulder, out of view, drifting against the stream", () => {
    const sim = veinAt(0.4, { x: -200, y: -300, w: 400, h: 600 });
    const R = sim.arenaR;
    const a = sim.debugSpawn("monocyte", -700, 100, 55);
    const b = sim.debugSpawn("monocyte", 0, -700, 55);
    step(sim, 1);
    const gap = R - len(a.x, a.y) - a.r;
    expect(gap).toBeCloseTo(VEIN_LANES.sentryInset, 0);
    expect(a.noCull).toBe(true);
    expect(len(b.x, b.y)).toBeLessThan(R - b.r - 100);
    expect(b.noCull).toBe(false);
    const start = Math.atan2(a.y, a.x);
    step(sim, 120);
    const later = Math.atan2(a.y, a.x);
    expect(R - len(a.x, a.y) - a.r).toBeLessThan(VEIN_LANES.sentryInset + 10);
    const turn = Math.atan2(Math.sin(later - start), Math.cos(later - start));
    expect(turn).toBeLessThan(0);
    expect(Math.abs(turn) * R).toBeGreaterThan(VEIN_LANES.sentryDrift * 1.2);
  });

  it("let the shoulder go when the sentry turns edible, and station nothing in grace or before 27%", () => {
    const sim = veinAt(0.4, { x: -200, y: -300, w: 400, h: 600 });
    const a = sim.debugSpawn("monocyte", -700, 100, 55);
    step(sim, 1);
    expect(a.noCull).toBe(true);
    sim.setPlayerRadius(a.r / 0.8);
    step(sim, 1);
    expect(a.noCull).toBe(false);
    const early = veinAt(0.2, { x: -200, y: -300, w: 400, h: 600 });
    const c = early.debugSpawn("monocyte", -700, 100, 55);
    step(early, 1);
    expect(c.noCull).toBe(false);
    expect(len(c.x, c.y)).toBeLessThan(early.arenaR - c.r - 100);
  });

  it("send one red neutrophil along the rim ahead of a lapping player, and none in open water", () => {
    const rim = rimRun(true);
    expect(rim.gap).toBeLessThan(VEIN_LANES.rollInset + 30);
    expect(rim.moved).toBeGreaterThan(200);
    const open = rimRun(false);
    expect(open.gap).toBeGreaterThan(200);
  });

  it("leave the rim neutrophil its full recovery after a lunge", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    const sim = veinAt(0.3, { x: -200, y: -300, w: 400, h: 600 });
    const p = sim.player;
    p.x = sim.arenaR - p.r - 40;
    p.y = 0;
    const n = sim.debugSpawn("neutrophil", p.x - 500, -400, 30);
    n.age = 10;
    const rest = n.species.params.restTime ?? 0;
    const dash = n.species.params.dashTime ?? 0;
    let lunged = -1;
    let fastest = 0;
    for (let i = 0; i < 1800; i++) {
      sim.setView(around(sim));
      sim.step(dt, { moveX: 0, moveY: 1, lunge: false });
      for (const e of sim.drainEvents()) {
        if (e.type === "enemyLunge" && e.id === n.id && lunged < 0) {
          lunged = sim.time;
        }
      }
      if (lunged >= 0) {
        const t = sim.time - lunged;
        if (t > dash + rest - 0.3 && t < dash + rest - 0.05) {
          fastest = Math.max(fastest, len(n.vx, n.vy));
        }
        if (t > dash + rest) {
          break;
        }
      }
    }
    expect(lunged).toBeGreaterThan(0);
    expect(fastest).toBeLessThan(n.species.params.speed * 0.4 + 1);
  });
});
