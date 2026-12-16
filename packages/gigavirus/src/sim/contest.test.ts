import { describe, expect, it } from "vite-plus/test";
import { COLONY } from "./colony.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { topSpeed } from "./player.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature } from "./types.ts";

const dt = 1 / 60;
const idle = { moveX: 0, moveY: 0, lunge: false };

function colonySim(muts: ReadonlyArray<string> = []): Sim {
  const sim = new Sim({ seed: 3, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  for (const m of muts) {
    sim.applyMutation(m);
  }
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  for (let i = 0; i < Math.ceil(TUNING.boss.warningTime / dt) + 4; i++) {
    sim.step(dt, idle);
  }
  sim.drainEvents();
  return sim;
}

function seeds(sim: Sim): Array<Creature> {
  const boss = sim.bossCreature();
  return boss ? sim.creatures.filter((c) => c.alive && c.parentId === boss.id) : [];
}

const seen: Array<SimEvent> = [];

function stepN(sim: Sim, n: number): Array<SimEvent> {
  const out: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, idle);
    out.push(...sim.drainEvents());
  }
  seen.push(...out);
  return out;
}

function nextSeed(sim: Sim): Creature | undefined {
  for (let i = 0; i < 600; i++) {
    const s = seeds(sim);
    if (s.length > 0) {
      stepN(sim, Math.ceil((COLONY.seedFlight + COLONY.seedStagger * 5) / dt));
      return seeds(sim)[0];
    }
    stepN(sim, 1);
  }
  return undefined;
}

function catchOne(sim: Sim): Array<SimEvent> {
  const s = nextSeed(sim);
  expect(s).toBeDefined();
  sim.player.x = s!.x;
  sim.player.y = s!.y;
  sim.player.vx = 0;
  sim.player.vy = 0;
  return stepN(sim, 1);
}

describe("the Colony feed fight", () => {
  it("throws a renewable set of seeds clear of her body and inside the dish", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    expect(boss.species.id).toBe("colony");
    expect(boss.edible).toBe(false);
    expect(nextSeed(sim)).toBeDefined();
    const set = seeds(sim);
    expect(set).toHaveLength(COLONY.seedSets[0]);
    for (const s of set) {
      expect(s.edible).toBe(true);
      expect(len(s.x, s.y)).toBeLessThanOrEqual(sim.arenaR - s.r);
      expect(len(s.x - boss.x, s.y - boss.y)).toBeGreaterThan(boss.r + s.r);
    }
  });

  it("each catch takes 5% of her starting area and grants 2% of the entry area, scaled by biomass", () => {
    const sim = colonySim(["enzymes"]);
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    nextSeed(sim);
    const m0 = boss.r * boss.r;
    const entry = sim.player.r * sim.player.r;
    const mass = sim.player.mass;
    const frenzy = sim.player.frenzy;
    const ev = catchOne(sim);
    expect(ev.some((e) => e.type === "eat")).toBe(true);
    expect(boss.r * boss.r).toBeCloseTo(m0 * (1 - COLONY.seedLoss), 3);
    const bonus = Math.min(TUNING.frenzy.biomassCap, TUNING.frenzy.biomassPerStack * frenzy);
    expect(sim.player.mass - mass).toBeCloseTo(
      entry * COLONY.seedGain * sim.stats.biomassMult * (1 + bonus),
      3,
    );
  });

  it("no mutation shrinks, drains or latches the mother", () => {
    const sim = colonySim(["aura", "aura", "aura", "spores", "chain", "molt", "lysis", "parasite"]);
    const boss = sim.bossCreature()!;
    const r = boss.r;
    sim.shrinkCreature(boss, 0.3, "titan");
    expect(boss.r).toBe(r);
    sim.player.x = boss.x + boss.r + sim.player.r * 1.2;
    sim.player.y = boss.y;
    stepN(sim, 120);
    expect(boss.r).toBeCloseTo(r, 6);
  });

  it("splits and blooms at thirds of the size gap and flips on the catch that crosses the line", () => {
    const sim = colonySim(["receptor", "receptor", "receptor"]);
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    nextSeed(sim);
    const gap0 = boss.r - sim.player.r;
    const order: Array<string> = [];
    let catches = 0;
    while (!boss.edible && catches < 40) {
      seen.length = 0;
      catchOne(sim);
      catches++;
      for (const e of seen) {
        if (e.type === "bossSplit" || e.type === "bossBloom" || e.type === "bossEdible") {
          order.push(e.type);
          const closed = 1 - (boss.r - sim.player.r) / gap0;
          if (e.type === "bossSplit") {
            expect(closed).toBeGreaterThanOrEqual(1 / 3);
          }
          if (e.type === "bossBloom") {
            expect(closed).toBeGreaterThanOrEqual(2 / 3);
          }
        }
      }
      if (boss.r < sim.player.r) {
        expect(boss.edible).toBe(true);
      } else {
        expect(boss.edible).toBe(false);
      }
    }
    expect(order).toEqual(["bossSplit", "bossBloom", "bossEdible"]);
    expect(catches).toBeGreaterThanOrEqual(11);
    expect(catches).toBeLessThanOrEqual(16);
  });

  it("the Hunt runs straight away at 0.56x swim speed, slides on the wall and fires nothing new", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    while (!boss.edible) {
      catchOne(sim);
    }
    const p = sim.player;
    p.x = boss.x - boss.r - p.r * 3;
    p.y = boss.y;
    const ev = stepN(sim, 60);
    expect(ev.some((e) => e.type === "bossTelegraph" || e.type === "bossSurge")).toBe(false);
    expect(ev.some((e) => e.type === "bossSeeds")).toBe(false);
    const swim = topSpeed(p.r, sim.stats);
    expect(len(boss.vx, boss.vy)).toBeCloseTo(swim * COLONY.fleeSpeedFactor, 0);
    expect(boss.vx).toBeGreaterThan(0);
    boss.x = sim.arenaR - boss.r;
    boss.y = 0;
    p.x = boss.x - boss.r - p.r * 3;
    p.y = 0;
    stepN(sim, 45);
    expect(len(boss.x, boss.y)).toBeLessThanOrEqual(sim.arenaR - boss.r + 1e-6);
    expect(Math.abs(boss.vy)).toBeGreaterThan(swim * COLONY.fleeSpeedFactor * 0.8);
    p.x = boss.x;
    p.y = boss.y;
    expect(stepN(sim, 1).some((e) => e.type === "bossDevour")).toBe(true);
  });

  it("bodies still bigger than the player yield during the Hunt instead of ending the run", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    while (!boss.edible) {
      catchOne(sim);
    }
    sim.godMode = false;
    const p = sim.player;
    p.invuln = 0;
    p.x = boss.x - boss.r - p.r * 6;
    p.y = boss.y;
    const capsid = p.capsid;
    const red = sim.debugSpawn("rotifer", p.x - p.r * 1.2, p.y, p.r * 1.4);
    expect(sim.huntActive()).toBe(true);
    const ev = stepN(sim, 30);
    expect(ev.some((e) => e.type === "hit" || e.type === "death")).toBe(false);
    expect(p.capsid).toBe(capsid);
    expect(p.alive).toBe(true);
    expect(red.stun).toBeGreaterThan(0);
  });

  it("stops ordinary respawns while she is in the dish", () => {
    const sim = colonySim();
    sim.godMode = true;
    const before = sim.creatures.filter((c) => c.alive && c.species.spawnWeight > 0).length;
    for (let i = 0; i < 600; i++) {
      sim.setView({ x: sim.player.x - 150, y: sim.player.y - 100, w: 300, h: 200 });
      stepN(sim, 1);
    }
    const after = sim.creatures.filter((c) => c.alive && c.species.spawnWeight > 0).length;
    expect(after).toBeLessThanOrEqual(before);
  });
});
