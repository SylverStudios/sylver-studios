import { describe, expect, it } from "vite-plus/test";
import { COLONY, COLONY_BOSS } from "./colony.ts";
import { SYNAPSE } from "./cortex/arena.ts";
import type { SimEvent } from "./events.ts";
import { FEAST } from "./feast.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature } from "./types.ts";

const dt = 1 / 60;
const idle = { moveX: 0, moveY: 0, lunge: false };
const PHONE = { x: -525, y: -1136, w: 1050, h: 2272 };

function plainAt(r: number): number {
  return (
    TUNING.player.baseTopSpeed * Math.pow(r / TUNING.startRadius, TUNING.player.topSpeedSizeExp)
  );
}

function arena(stageId: string, seed = 5): Sim {
  const sim = new Sim({ seed, stageId, view: PHONE });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setPlayerRadius(58);
  sim.godMode = true;
  return sim;
}

function run(sim: Sim, seconds: number): Array<SimEvent> {
  const out: Array<SimEvent> = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    sim.step(dt, idle);
    out.push(...sim.drainEvents());
  }
  return out;
}

function fan(sim: Sim, species: string, n: number, d: number, r: number): Array<number> {
  const out: Array<number> = [];
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + (i / Math.max(1, n - 1)) * Math.PI;
    out.push(sim.debugSpawn(species, Math.cos(a) * d, Math.sin(a) * d, r).id);
  }
  return out;
}

function live(sim: Sim, ids: ReadonlyArray<number>): Array<Creature> {
  const out: Array<Creature> = [];
  for (const id of ids) {
    const c = sim.creatureById(id);
    if (c?.alive) {
      out.push(c);
    }
  }
  return out;
}

function optedOut(fn: () => void): void {
  COLONY_BOSS.feast = false;
  try {
    fn();
  } finally {
    COLONY_BOSS.feast = true;
  }
}

function critical(sim: Sim): void {
  sim.setPlayerRadius(sim.stage.criticalRadius + 0.5);
  run(sim, dt);
  expect(sim.phase).toBe("critical");
}

describe("the boss feast", () => {
  for (const [stageId, food] of [
    ["vein", "lymphocyte"],
    ["cortex", "glia"],
    ["dish", "coccus"],
  ] as const) {
    it(`${stageId}: spares the room from the cull at critical and lets nothing replace it`, () => {
      const sim = arena(stageId);
      sim.setView({ x: -200, y: -200, w: 400, h: 400 });
      const prey = fan(sim, food, 6, 1500, 12);
      critical(sim);
      expect(sim.feastLeft()).toBe(6);
      const ev = run(sim, TUNING.boss.warningTime + 6);
      expect(sim.phase).toBe("boss");
      const eaten = ev.filter(
        (e) =>
          (e.type === "eat" && prey.includes(e.id)) ||
          (e.type === "bossEat" && prey.includes(e.preyId)),
      ).length;
      expect(live(sim, prey)).toHaveLength(6 - eaten);
      const born = sim.creatures.filter(
        (c) => c.alive && c.species.spawnWeight > 0 && !prey.includes(c.id),
      );
      expect(born).toEqual([]);
    });
  }

  it("without a feast the same small leftovers are culled out of view", () => {
    optedOut(() => {
      const sim = arena("dish");
      sim.setView({ x: -200, y: -200, w: 400, h: 400 });
      const prey = fan(sim, "coccus", 6, 1500, 12);
      critical(sim);
      expect(sim.feastLeft()).toBe(0);
      run(sim, 1);
      expect(live(sim, prey)).toHaveLength(0);
    });
  });

  it("turns leftover food toward the Macrophage, then draws it in from 0.30 to 0.55 plain entry swim", () => {
    const sim = arena("vein");
    const prey = fan(sim, "lymphocyte", 8, 1400, 16);
    sim.spawnBoss();
    const t0 = sim.time;
    const boss = sim.bossCreature()!;
    const bx = boss.x;
    const by = boss.y;
    const pinned = (seconds: number): Array<SimEvent> => {
      const out: Array<SimEvent> = [];
      for (let i = 0; i < Math.round(seconds / dt); i++) {
        boss.x = bx;
        boss.y = by;
        boss.vx = 0;
        boss.vy = 0;
        out.push(...run(sim, dt));
      }
      return out;
    };
    const plain = plainAt(sim.player.r);
    expect(sim.feastLeft()).toBe(8);
    const early = pinned(FEAST.headStart - 0.1);
    expect(early.some((e) => e.type === "bossEat")).toBe(false);
    for (const c of live(sim, prey)) {
      expect(len(c.vx, c.vy)).toBeLessThanOrEqual(FEAST.drift * plain * 1.02);
    }
    for (const at of [2, FEAST.ramp]) {
      pinned(t0 + FEAST.headStart + at - sim.time);
      const t = sim.time;
      const k = Math.min(1, (t - t0 - FEAST.headStart) / FEAST.ramp);
      const speed = plain * (FEAST.flow[0] + (FEAST.flow[1] - FEAST.flow[0]) * k);
      const flowing = live(sim, prey).filter((q) => len(q.x - boss.x, q.y - boss.y) > boss.r + 200);
      expect(flowing.length).toBeGreaterThan(0);
      for (const c of flowing) {
        const d = len(boss.x - c.x, boss.y - c.y);
        const toward = ((boss.x - c.x) * c.vx + (boss.y - c.y) * c.vy) / d;
        expect(toward / speed).toBeGreaterThan(0.85);
        expect(len(c.vx, c.vy)).toBeLessThanOrEqual(speed * 1.02);
      }
    }
  });

  for (const stageId of ["vein", "cortex"]) {
    it(`${stageId}: she eats leftovers that touch her and grows by 1.5x the plain entry conversion`, () => {
      const sim = arena(stageId);
      sim.applyMutation("enzymes");
      fan(sim, stageId === "vein" ? "lymphocyte" : "glia", 10, 700, 14);
      sim.spawnBoss();
      const boss = sim.bossCreature()!;
      const conv = sim.efficiency();
      expect(conv).toBeCloseTo(
        TUNING.growth.efficiency *
          Math.pow(TUNING.startRadius / 58, TUNING.growth.efficiencySizeExp),
        9,
      );
      const ev: Array<SimEvent> = [];
      for (let i = 0; i < 25 / dt; i++) {
        const d = len(boss.x, boss.y) || 1;
        sim.player.x = boss.x - (boss.x / d) * 900;
        sim.player.y = boss.y - (boss.y / d) * 900;
        sim.step(dt, idle);
        ev.push(...sim.drainEvents());
      }
      const eats = ev.filter((e) => e.type === "bossEat");
      expect(eats.length).toBeGreaterThan(0);
      for (const e of eats) {
        if (e.type !== "bossEat") {
          continue;
        }
        expect(e.eater).toBe("boss");
        expect(e.eaterGain).toBeCloseTo(FEAST.credit * conv * e.preyMass, 6);
        expect(e.bossMassAfter - e.bossMassBefore).toBeCloseTo(e.eaterGain, 6);
      }
      const player = ev.filter((e) => e.type === "eat").length;
      expect(sim.feastLeft() + eats.length + player).toBe(10);
    });
  }

  it("the player wins a bite on the step both touch the same prey", () => {
    for (const player of [true, false]) {
      const sim = arena("vein");
      const id = sim.debugSpawn("lymphocyte", -1300, 0, 14).id;
      sim.spawnBoss();
      run(sim, 2);
      const boss = sim.bossCreature()!;
      const p = sim.player;
      const c = sim.creatureById(id)!;
      c.x = boss.x + boss.r + c.r * 0.3;
      c.y = boss.y;
      c.vx = 0;
      c.vy = 0;
      p.x = player ? boss.x + boss.r + p.r + 2 : boss.x - 800;
      p.y = boss.y;
      p.vx = 0;
      p.vy = 0;
      const ev = run(sim, dt);
      expect(ev.some((e) => e.type === "eat" && e.id === id)).toBe(player);
      expect(ev.some((e) => e.type === "bossEat" && e.preyId === id)).toBe(!player);
    }
  });

  it("leaves hazards, spill and neurons out, keeps red leftovers on their own course and eats nothing once she is edible", () => {
    const sim = arena("cortex");
    sim.debugSpawn("spark", -600, 0);
    sim.debugSpawn("spill", -600, 300, 8);
    const neuron = sim.debugSpawn("neuron", 600, 600, 40);
    const red = sim.debugSpawn("interneuron", -300, 900, 80);
    const foodId = sim.debugSpawn("glia", -300, -900, 14).id;
    sim.spawnBoss();
    expect(sim.feastLeft()).toBe(2);
    run(sim, FEAST.headStart + 2);
    const boss = sim.bossCreature()!;
    expect(len(neuron.vx, neuron.vy)).toBe(0);
    const toward =
      ((boss.x - red.x) * red.vx + (boss.y - red.y) * red.vy) / len(boss.x - red.x, boss.y - red.y);
    expect(toward).toBeLessThan(FEAST.flow[0] * plainAt(58) * 0.85);
    sim.setPlayerRadius(boss.r + 20);
    run(sim, 0.5);
    const c = sim.creatureById(foodId)!;
    c.x = boss.x + boss.r;
    c.y = boss.y;
    sim.player.x = boss.x - 1000;
    sim.player.y = boss.y;
    expect(run(sim, 0.5).some((e) => e.type === "bossEat")).toBe(false);
  });

  it("holds her growth while the swimmer is at her skin and grows once it backs off", () => {
    const sim = arena("vein");
    const id = sim.debugSpawn("lymphocyte", -1300, 0, 20).id;
    sim.spawnBoss();
    run(sim, 2);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const hold = (): void => {
      p.x = boss.x - boss.r - p.r - 5;
      p.y = boss.y;
      p.vx = 0;
      p.vy = 0;
    };
    hold();
    const before = boss.r;
    const c = sim.creatureById(id)!;
    c.x = boss.x + boss.r;
    c.y = boss.y;
    const ev = run(sim, dt);
    const eat = ev.find((e) => e.type === "bossEat");
    expect(eat?.type === "bossEat" && eat.bossMassAfter === eat.bossMassBefore).toBe(true);
    for (let i = 0; i < 20; i++) {
      hold();
      run(sim, dt);
    }
    expect(boss.r).toBe(before);
    p.x = boss.x - boss.r - p.r - 400;
    run(sim, dt);
    expect(boss.r).toBeGreaterThan(before);
  });

  it("the Macrophage's rush leaves feast prey to the feast, so each meal is paid once", () => {
    const sim = arena("vein");
    const id = sim.debugSpawn("lymphocyte", -1300, 0, 12).id;
    sim.spawnBoss();
    run(sim, FEAST.headStart + 0.5);
    const boss = sim.bossCreature()!;
    const c = sim.creatureById(id)!;
    c.x = boss.x + boss.r * 0.5;
    c.y = boss.y;
    sim.player.x = boss.x + 900;
    const ev = run(sim, dt);
    expect(ev.some((e) => e.type === "bossEngulf")).toBe(false);
    expect(ev.filter((e) => e.type === "bossEat" && e.preyId === id)).toHaveLength(1);
  });

  it("regrows Cortex neurons in the Warden fight as arc nodes too big to eat, even after she grows", () => {
    const sim = new Sim({ seed: 9, stageId: "cortex", view: { x: -200, y: -200, w: 400, h: 400 } });
    sim.clearCreatures();
    sim.graceEnabled = false;
    sim.godMode = true;
    sim.setPlayerRadius(70);
    sim.spawnBoss();
    run(sim, 10);
    const neurons = () => sim.creatures.filter((c) => c.alive && c.species.id === "neuron");
    expect(neurons().length).toBeGreaterThan(2);
    for (const c of neurons()) {
      expect(c.r).toBeGreaterThanOrEqual(sim.edibleRadius() * SYNAPSE.bossRegrowOver - 1e-9);
      expect(c.edible).toBe(false);
    }
    sim.setPlayerRadius(90);
    run(sim, 3);
    expect(neurons().length).toBeGreaterThan(2);
    for (const c of neurons()) {
      expect(c.r).toBeGreaterThanOrEqual(sim.edibleRadius() * SYNAPSE.bossRegrowOver - 1e-9);
      expect(c.edible).toBe(false);
    }
  });

  it("only bosses that opt in hold a feast", () => {
    optedOut(() => {
      const sim = arena("dish");
      fan(sim, "coccus", 6, 700, 12);
      sim.spawnBoss();
      expect(sim.feastLeft()).toBe(0);
    });
  });

  it("the Colony keeps what she won at the feast through every later catch", () => {
    const sim = arena("dish");
    fan(sim, "coccus", 10, 700, 14);
    sim.spawnBoss();
    const boss = sim.bossCreature()!;
    const mass0 = boss.r * boss.r;
    let fed = 0;
    for (let i = 0; i < 25 / dt && fed === 0; i++) {
      const d = len(boss.x, boss.y) || 1;
      sim.player.x = boss.x - (boss.x / d) * 900;
      sim.player.y = boss.y - (boss.y / d) * 900;
      sim.step(dt, idle);
      for (const e of sim.drainEvents()) {
        if (e.type === "bossEat") {
          expect(e.bossMassAfter - e.bossMassBefore).toBeCloseTo(e.eaterGain, 6);
          fed += e.eaterGain;
        }
      }
    }
    expect(fed).toBeGreaterThan(0);
    expect(boss.r * boss.r).toBeCloseTo(mass0 + fed, 6);
    const stand = sim.debugSpawn("coccus", -1500, 0, 6);
    sim.boss!.onPartEaten(sim.bossHost(), stand);
    expect(boss.r * boss.r).toBeCloseTo(mass0 * (1 - COLONY.seedLoss) + fed, 6);
  });
});
