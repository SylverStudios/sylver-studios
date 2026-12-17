import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { FEAST, Feast } from "./feast.ts";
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

function arena(seed = 5): Sim {
  const sim = new Sim({ seed, view: PHONE });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setPlayerRadius(57.5);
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

function live(sim: Sim, ids: ReadonlyArray<number>, species = "coccus"): Array<Creature> {
  const out: Array<Creature> = [];
  for (const id of ids) {
    const c = sim.creatureById(id);
    if (c?.alive && c.species.id === species) {
      out.push(c);
    }
  }
  return out;
}

describe("the boss feast", () => {
  it("turns leftover food toward the Colony, then draws it in from 0.15 to 0.40 plain entry swim", () => {
    const sim = arena();
    const prey = fan(sim, "coccus", 8, 1150, 12);
    sim.spawnBoss();
    const t0 = sim.time;
    const boss = sim.bossCreature()!;
    const plain = plainAt(sim.player.r);
    expect(sim.feastLeft()).toBe(8);
    expect(live(sim, prey).every((c) => c.noCull)).toBe(true);
    const early = run(sim, FEAST.headStart - 0.1);
    expect(early.some((e) => e.type === "bossEat")).toBe(false);
    for (const c of live(sim, prey)) {
      expect(len(c.vx, c.vy)).toBeLessThanOrEqual(FEAST.drift * plain * 1.02);
    }
    for (const at of [3, FEAST.ramp]) {
      run(sim, t0 + FEAST.headStart + at - sim.time);
      const t = sim.time;
      const speed =
        plain *
        (FEAST.flow[0] +
          (FEAST.flow[1] - FEAST.flow[0]) * Math.min(1, (t - t0 - FEAST.headStart) / FEAST.ramp));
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

  it("she eats leftovers that touch her and grows by 1.5x the entry conversion of their area", () => {
    const sim = arena();
    fan(sim, "coccus", 10, 700, 14);
    sim.spawnBoss();
    const boss = sim.bossCreature()!;
    const conv = sim.efficiency() * sim.stats.biomassMult;
    const mass0 = boss.r * boss.r;
    const ev = run(sim, 25);
    const eats = ev.filter((e) => e.type === "bossEat");
    const lost = ev.filter((e) => e.type === "mealLost");
    expect(eats.length).toBeGreaterThan(0);
    expect(lost).toHaveLength(eats.length);
    let gained = 0;
    for (const e of eats) {
      if (e.type !== "bossEat") {
        continue;
      }
      expect(e.eater).toBe("boss");
      expect(e.eaterGain).toBeCloseTo(FEAST.credit * conv * e.preyMass, 6);
      gained += e.eaterGain;
    }
    expect(boss.r * boss.r).toBeCloseTo(mass0 + gained, 3);
    const player = ev.filter((e) => e.type === "eat").length;
    expect(sim.feastLeft() + eats.length + player).toBe(10);
  });

  it("the player wins a bite on the step both touch the same prey", () => {
    for (const player of [true, false]) {
      const sim = arena();
      const id = sim.debugSpawn("coccus", -1200, 0, 14).id;
      sim.spawnBoss();
      run(sim, 3);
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

  it("leaves hazards and spill out, keeps red leftovers off the flow and eats nothing once she is edible", () => {
    const sim = arena();
    sim.debugSpawn("needle", -600, 0);
    sim.debugSpawn("spill", -600, 300, 8);
    const red = sim.debugSpawn("amoeba", -300, 900, 80);
    const food = sim.debugSpawn("coccus", -300, -900, 14);
    const foodId = food.id;
    sim.spawnBoss();
    expect(sim.feastLeft()).toBe(2);
    const boss = sim.bossCreature()!;
    const f = new Feast([red, food], 0, 300, 0.05);
    const out = { ax: 0, ay: 0, cap: 0 };
    expect(f.steer(red, boss, 5, sim.currentEdibleRadius(), out)).toBe(false);
    expect(f.steer(food, boss, 5, sim.currentEdibleRadius(), out)).toBe(true);
    run(sim, 3);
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
    const sim = arena();
    const id = sim.debugSpawn("coccus", -1200, 0, 20).id;
    sim.spawnBoss();
    run(sim, 3);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const before = boss.r;
    const hold = (): void => {
      p.x = boss.x - boss.r - p.r + 5;
      p.y = boss.y;
      p.vx = 0;
      p.vy = 0;
    };
    hold();
    const c = sim.creatureById(id)!;
    c.x = boss.x + boss.r;
    c.y = boss.y;
    const ev = run(sim, dt);
    const eat = ev.find((e) => e.type === "bossEat");
    expect(eat?.type === "bossEat" && eat.bossMassAfter === eat.bossMassBefore).toBe(true);
    for (let i = 0; i < 30; i++) {
      hold();
      run(sim, dt);
    }
    expect(boss.r).toBe(before);
    p.x = boss.x - boss.r - p.r - 300;
    run(sim, dt);
    expect(boss.r).toBeGreaterThan(before);
  });

  it("an outsized build meets a larger mother, sized at spawn so the flip still takes eight catches", () => {
    const sim = arena();
    fan(sim, "coccus", 60, 1500, 150);
    sim.spawnBoss();
    const conv = sim.efficiency() * sim.stats.biomassMult;
    const boss = sim.bossCreature()!;
    const most = conv * (1 + TUNING.frenzy.biomassCap) * (1 + TUNING.lunge.pounceBonus);
    const reach = sim.player.r ** 2 + 60 * 150 * 150 * most;
    expect(reach / (1 - 8 * 0.03)).toBeGreaterThan(210 * 210);
    expect(boss.r * boss.r).toBeCloseTo(reach / (1 - 8 * 0.03), 3);
    const small = arena();
    fan(small, "coccus", 10, 1500, 14);
    small.spawnBoss();
    expect(small.bossCreature()!.r).toBe(210);
  });

  it("only bosses that opt in hold a feast", () => {
    const sim = new Sim({ seed: 5, stageId: "vein", view: PHONE });
    sim.clearCreatures();
    sim.setPlayerRadius(57.5);
    fan(sim, "redcell", 6, 700, 12);
    sim.spawnBoss();
    expect(sim.feastLeft()).toBe(0);
  });
});
