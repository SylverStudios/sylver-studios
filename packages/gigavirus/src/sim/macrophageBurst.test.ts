import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { MACROPHAGE, macrophageOf } from "./macrophage.ts";
import type { MacrophageBoss } from "./macrophage.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function placePlayer(sim: Sim, x: number, y: number): void {
  sim.player.x = x;
  sim.player.y = y;
  sim.player.vx = 0;
  sim.player.vy = 0;
}

function bossSim(seed = 2): Sim {
  const sim = new Sim({ seed, stageId: "vein", view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.setView({ x: -1200, y: -1200, w: 2400, h: 2400 });
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  stepN(sim, 2);
  stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
  return sim;
}

const GAP = 150;

/** Holds the swimmer GAP off her inward side, her paying attacks held back, until a Burst tells. */
function startBurst(
  sim: Sim,
): { mac: MacrophageBoss; at: number; p: { x: number; y: number } } | null {
  const boss = sim.bossCreature()!;
  const mac = macrophageOf(sim.boss)!;
  for (let i = 0; i < 60 * 12; i++) {
    mac["lungeTimer"] = 99;
    const d = len(boss.x, boss.y);
    const k = boss.r + sim.player.r + GAP;
    placePlayer(sim, boss.x - (boss.x / (d || 1)) * k, boss.y - (boss.y / (d || 1)) * k);
    const ev = stepN(sim, 1);
    if (ev.some((e) => e.type === "enemyWindup" && e.id === boss.id && e.kind === "burst")) {
      return { mac, at: sim.time, p: { x: sim.player.x, y: sim.player.y } };
    }
  }
  return null;
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

describe("macrophage burst", () => {
  it("tells for 1.25 s, fixes the pattern .60 s before release, and fires six straight droplets round one bare sector", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const start = startBurst(sim);
    expect(start).not.toBeNull();
    const { mac, at, p } = start!;
    const pose = mac.burstPose(sim)!;
    expect(pose.bearings).toHaveLength(MACROPHAGE.burstShots);
    const toP = Math.atan2(p.y - boss.y, p.x - boss.x);
    expect(Math.abs(wrap(pose.gapAt - toP))).toBeGreaterThanOrEqual(
      (MACROPHAGE.burstGap * Math.PI) / 360 - 1e-6,
    );
    expect(pose.bearings.some((a) => Math.abs(wrap(a - toP)) < 1e-6)).toBe(true);
    const times: Record<string, number> = {};
    let drops: Array<Creature> = [];
    for (let i = 0; i < 60 * 3 && drops.length === 0; i++) {
      mac["lungeTimer"] = 99;
      placePlayer(sim, p.x, p.y);
      for (const e of stepN(sim, 1)) {
        times[e.type] ??= sim.time - at;
        if (e.type === "antibodyFire") {
          expect(e).toMatchObject({ boss: true, kind: "burst", count: MACROPHAGE.burstShots });
          drops = sim.creatures.filter((c) => c.alive && c.species.id === "burstDrop");
        }
      }
    }
    expect(times.attackLock).toBeCloseTo(MACROPHAGE.burstTell - MACROPHAGE.burstLock, 1);
    expect(times.antibodyFire).toBeGreaterThanOrEqual(MACROPHAGE.burstTell - dt);
    expect(drops).toHaveLength(MACROPHAGE.burstShots);
    const bearings = drops.map((d) => Math.atan2(d.y - boss.y, d.x - boss.x)).sort((a, b) => a - b);
    const gaps = bearings.map(
      (a, i) => wrap(bearings[(i + 1) % bearings.length] - a + 2 * Math.PI) || 2 * Math.PI,
    );
    const widest = Math.max(...gaps.map((g) => (g < 0 ? g + 2 * Math.PI : g)));
    expect((widest * 180) / Math.PI).toBeCloseTo(MACROPHAGE.burstGap, 0);
    const headings = drops.map((d) => d.heading);
    for (const d of drops) {
      expect(d.parentId).toBe(boss.id);
      expect(mac.owns(d.id)).toBe(true);
    }
    stepN(sim, 30);
    drops.forEach((d, i) => {
      if (d.alive) {
        expect(d.heading).toBeCloseTo(headings[i], 9);
      }
    });
    stepN(sim, Math.ceil(MACROPHAGE.burstLife / dt));
    expect(drops.every((d) => !d.alive)).toBe(true);
  });

  it("hits a swimmer who stays on a droplet's line once, credited to the Burst's tell", () => {
    const sim = bossSim();
    sim.godMode = false;
    sim.player.capsid = 9;
    const boss = sim.bossCreature()!;
    const start = startBurst(sim);
    expect(start).not.toBeNull();
    const { mac, p } = start!;
    const hits: Array<Extract<SimEvent, { type: "hit" }>> = [];
    for (let i = 0; i < 60 * 4; i++) {
      mac["lungeTimer"] = 99;
      mac["burstTimer"] = 99;
      placePlayer(sim, p.x, p.y);
      for (const e of stepN(sim, 1)) {
        if (e.type === "hit") {
          hits.push(e);
        }
      }
    }
    expect(hits).toHaveLength(1);
    expect(hits[0].byParent).toBe(boss.id);
    expect(hits[0].attackId ?? 0).toBeLessThan(0);
  });

  it("misses a swimmer who slips into the bare sector .40 s after the lock", () => {
    const sim = bossSim();
    sim.godMode = false;
    const boss = sim.bossCreature()!;
    const start = startBurst(sim);
    expect(start).not.toBeNull();
    const { mac, at } = start!;
    const gapAt = mac.burstPose(sim)!.gapAt;
    const hits: Array<SimEvent> = [];
    for (let i = 0; i < 60 * 4; i++) {
      mac["lungeTimer"] = 99;
      mac["burstTimer"] = 99;
      let input = idle;
      if (sim.time - at >= MACROPHAGE.burstTell - MACROPHAGE.burstLock + 0.4) {
        const dx = sim.player.x - boss.x;
        const dy = sim.player.y - boss.y;
        const a = Math.atan2(dy, dx);
        const turn = wrap(gapAt - a) > 0 ? 1 : -1;
        const tx = -Math.sin(a) * turn;
        const ty = Math.cos(a) * turn;
        input = Math.abs(wrap(gapAt - a)) > 0.15 ? { moveX: tx, moveY: ty, lunge: false } : idle;
      }
      hits.push(...stepN(sim, 1, input).filter((e) => e.type === "hit"));
    }
    expect(hits).toHaveLength(0);
  });

  /** Her windups over four seconds with the swimmer held off her inward side, inside Engulf range. */
  function windups(sim: Sim, mac: MacrophageBoss): Array<string> {
    const boss = sim.bossCreature()!;
    const kinds: Array<string> = [];
    for (let i = 0; i < 60 * 4; i++) {
      mac["burstTimer"] = 99;
      const d = len(boss.x, boss.y);
      const k = boss.r + sim.player.r + 330;
      placePlayer(sim, boss.x - (boss.x / (d || 1)) * k, boss.y - (boss.y / (d || 1)) * k);
      for (const e of stepN(sim, 1)) {
        if (e.type === "enemyWindup" && e.id === boss.id) {
          kinds.push(e.kind);
        }
      }
    }
    return kinds;
  }

  it("blocks a third Engulf in a row until a Reach releases, while fewer than two Reaches have", () => {
    const sim = bossSim();
    sim.godMode = true;
    const mac = macrophageOf(sim.boss)!;
    mac["engulfs"] = MACROPHAGE.engulfRun;
    mac["runFullAt"] = sim.time;
    expect(windups(sim, mac)).not.toContain("lunge");
  });

  it("frees the picker once two Reaches have released, and after the fallback", () => {
    const sim = bossSim();
    sim.godMode = true;
    const mac = macrophageOf(sim.boss)!;
    mac["engulfs"] = MACROPHAGE.engulfRun;
    mac["runFullAt"] = sim.time;
    mac.reaches = MACROPHAGE.reachTaught;
    expect(windups(sim, mac)).toContain("lunge");
    const late = bossSim();
    late.godMode = true;
    const m2 = macrophageOf(late.boss)!;
    m2["engulfs"] = MACROPHAGE.engulfRun;
    m2["runFullAt"] = late.time - MACROPHAGE.reachOwe;
    expect(windups(late, m2)).toContain("lunge");
  });
});
