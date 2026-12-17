import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { armAt, armGap, MACROPHAGE, macrophageOf } from "./macrophage.ts";
import type { Arm, ArmPose, MacrophageBoss } from "./macrophage.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { SimInput } from "./types.ts";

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

/** Holds the swimmer three radii off her inward side until she starts a Reach, which she tries first here. */
function startReach(sim: Sim): { mac: MacrophageBoss; at: number } | null {
  const boss = sim.bossCreature()!;
  const mac = macrophageOf(sim.boss)!;
  for (let i = 0; i < 60 * 12; i++) {
    (mac as unknown as { turns: number }).turns = 1;
    const d = len(boss.x, boss.y);
    const k = boss.r + sim.player.r * 4;
    placePlayer(sim, boss.x - (boss.x / (d || 1)) * k, boss.y - (boss.y / (d || 1)) * k);
    const ev = stepN(sim, 1);
    if (ev.some((e) => e.type === "enemyWindup" && e.id === boss.id && e.kind === "reach")) {
      return { mac, at: sim.time };
    }
  }
  return null;
}

describe("macrophage reach", () => {
  it("straightens to its full length in .32 s, then scoops 45 degrees about its planted root", () => {
    const arm: Arm = {
      side: 1,
      root: 0,
      aim: 0.3,
      len: 300,
      half: 26,
      tip: 35,
      face: 0,
      mirror: false,
    };
    const q: ArmPose = {
      ax: 0,
      ay: 0,
      bx: 0,
      by: 0,
      half: 0,
      tip: 0,
      side: 0,
      k: 0,
      phase: "reach",
    };
    armAt(arm, 0, 0, 200, 0, q);
    expect(len(q.bx - q.ax, q.by - q.ay)).toBeCloseTo(0, 6);
    expect(q.ax).toBeCloseTo(200 * MACROPHAGE.reachRoot, 6);
    armAt(arm, 0, 0, 200, MACROPHAGE.reachExtend, q);
    expect(len(q.bx - q.ax, q.by - q.ay)).toBeCloseTo(300, 6);
    expect(Math.atan2(q.by - q.ay, q.bx - q.ax)).toBeCloseTo(0.3, 6);
    armAt(arm, 0, 0, 200, MACROPHAGE.reachExtend + MACROPHAGE.reachScoop, q);
    expect(q.ax).toBeCloseTo(200 * MACROPHAGE.reachRoot, 6);
    expect(Math.atan2(q.by - q.ay, q.bx - q.ax)).toBeCloseTo(0.3 + (45 * Math.PI) / 180, 6);
    expect(armGap(q, q.bx, q.by, 10)).toBeLessThan(0);
  });

  it("tells for 1.30 s, locks .55 s before release, and strikes a swimmer who stays put once, credited to its tell", () => {
    const sim = bossSim();
    const boss = sim.bossCreature()!;
    const start = startReach(sim);
    expect(start).not.toBeNull();
    const { mac, at } = start!;
    const p = { x: sim.player.x, y: sim.player.y };
    const seen: Array<SimEvent> = [];
    const times: Record<string, number> = {};
    for (let i = 0; i < 60 * 3; i++) {
      placePlayer(sim, p.x, p.y);
      const ev = stepN(sim, 1);
      for (const e of ev) {
        times[e.type] ??= sim.time - at;
      }
      seen.push(...ev);
      if (seen.some((e) => e.type === "bossRush")) {
        break;
      }
    }
    expect(times.attackLock).toBeCloseTo(MACROPHAGE.reachTell - MACROPHAGE.reachLock, 1);
    expect(times.bossSurge).toBeGreaterThanOrEqual(MACROPHAGE.reachTell - dt);
    const hits = seen.filter((e) => e.type === "hit");
    expect(hits).toHaveLength(1);
    const hit = hits[0];
    expect(hit.type === "hit" && hit.byId).toBe(boss.id);
    expect(hit.type === "hit" && (hit.attackId ?? 0) < 0).toBe(true);
    expect(seen.find((e) => e.type === "bossRush")).toMatchObject({ kind: "reach", out: "hit" });
    expect(mac.reaches).toBe(1);
  });

  it("misses a swimmer who swims out past the tip after a fresh .40 s, and sheds a trail clear of her from the distal fold", () => {
    const sim = bossSim();
    sim.godMode = false;
    const boss = sim.bossCreature()!;
    const start = startReach(sim);
    expect(start).not.toBeNull();
    const { mac, at } = start!;
    const seen: Array<SimEvent> = [];
    let dir: [number, number] | null = null;
    for (let i = 0; i < 60 * 4; i++) {
      let input = idle;
      if (sim.time - at >= MACROPHAGE.reachTell - MACROPHAGE.reachLock + 0.4) {
        const q = mac.armPose(sim);
        if (q && !dir) {
          const ox = sim.player.x - q.ax;
          const oy = sim.player.y - q.ay;
          const o = len(ox, oy);
          dir = [ox / o - (oy / o) * q.side * 0.6, oy / o + (ox / o) * q.side * 0.6];
        }
        if (dir) {
          input = { moveX: dir[0], moveY: dir[1], lunge: false };
        }
      }
      const ev = stepN(sim, 1, input);
      seen.push(...ev);
      if (ev.some((e) => e.type === "bossOverextend")) {
        break;
      }
    }
    expect(seen.filter((e) => e.type === "hit")).toHaveLength(0);
    expect(seen.find((e) => e.type === "bossRush")).toMatchObject({ kind: "reach", out: "whiff" });
    const parts = sim.creatures.filter((c) => c.alive && c.species.id === "lysosome");
    expect(parts.length).toBeGreaterThanOrEqual(1);
    for (const c of parts) {
      expect(len(c.x - boss.x, c.y - boss.y)).toBeGreaterThanOrEqual(
        boss.r + MACROPHAGE.trailClear * sim.player.r,
      );
    }
  });
});
