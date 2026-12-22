import { describe, expect, it } from "vite-plus/test";
import { COLONY, colonyOf } from "./colony.ts";
import type { ColonyBoss } from "./colony.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { topSpeed } from "./player.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature } from "./types.ts";

const dt = 1 / 60;
const idle = { moveX: 0, moveY: 0, lunge: false };

function colonySim(seed = 3): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  for (let i = 0; i < Math.ceil(TUNING.boss.warningTime / dt) + 4; i++) {
    sim.step(dt, idle);
  }
  sim.drainEvents();
  return sim;
}

function stepN(sim: Sim, n: number, input = idle): Array<SimEvent> {
  const out: Array<SimEvent> = [];
  const p = sim.player;
  for (let i = 0; i < n; i++) {
    sim.setView({ x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 });
    sim.step(dt, input);
    out.push(...sim.drainEvents());
  }
  return out;
}

function col(sim: Sim): ColonyBoss {
  return colonyOf(sim.boss)!;
}

function chunks(sim: Sim): Array<Creature> {
  return col(sim)
    .chunkIds()
    .map((id) => sim.creatureById(id))
    .filter((c): c is Creature => c !== undefined && c.alive);
}

/** Fights until she is in phase 2 or later with a satellite standing, then outgrows her in one step. */
function breakHer(sim: Sim): Array<SimEvent> {
  sim.godMode = true;
  for (let i = 0; i < 600 && col(sim).stateName() === "arrive"; i++) {
    stepN(sim, 1);
  }
  const boss = sim.bossCreature()!;
  const p = sim.player;
  const r = p.r + (boss.r - p.r) * 0.4;
  for (
    let i = 0;
    i < 60 * 20 &&
    !sim.creatures.some((c) => c.alive && c.species.id === "satellite" && !col(sim).intangible(c));
    i++
  ) {
    sim.setPlayerRadius(r);
    const a = Math.atan2(-boss.y, -boss.x);
    p.x = boss.x + Math.cos(a) * (boss.r + r + 700);
    p.y = boss.y + Math.sin(a) * (boss.r + r + 700);
    stepN(sim, 1);
  }
  sim.godMode = false;
  sim.setPlayerRadius(boss.r + 2);
  col(sim).playerGrew(sim.bossHost());
  return stepN(sim, 1);
}

function chase(sim: Sim, seconds: number): { done: boolean; at: number; events: Array<SimEvent> } {
  const p = sim.player;
  const start = sim.time;
  const events: Array<SimEvent> = [];
  for (let i = 0; i < seconds * 60; i++) {
    let best: Creature | undefined;
    for (const c of chunks(sim)) {
      if (!best || len(c.x - p.x, c.y - p.y) < len(best.x - p.x, best.y - p.y)) {
        best = c;
      }
    }
    const dx = best ? best.x - p.x : 0;
    const dy = best ? best.y - p.y : 0;
    const l = len(dx, dy) || 1;
    const ev = stepN(sim, 1, { moveX: dx / l, moveY: dy / l, lunge: false });
    events.push(...ev);
    if (ev.some((e) => e.type === "bossDevour")) {
      return { done: true, at: sim.time - start, events };
    }
  }
  return { done: false, at: sim.time - start, events };
}

describe("the Colony: the ending in chunks (SYL-82)", () => {
  it("breaks into seven chunks the moment the swimmer outgrows her; her attacks stop and her satellites are food", () => {
    const sim = colonySim();
    const ev = breakHer(sim);
    const br = ev.find((e) => e.type === "colonyBreak");
    expect(br?.type === "colonyBreak" && br.count).toBe(COLONY.chunks);
    expect(chunks(sim)).toHaveLength(COLONY.chunks);
    expect(col(sim).partsLeft()).toBe(COLONY.chunks);
    expect(col(sim).attackViews(sim.time)).toHaveLength(0);
    const later = stepN(sim, 60 * 5);
    expect(later.some((e) => e.type === "hit")).toBe(false);
    expect(later.some((e) => e.type === "colonyAttack" && e.phase === "tell")).toBe(false);
    expect(later.some((e) => e.type === "colonyPlant")).toBe(false);
    const p = sim.player;
    for (const c of sim.creatures) {
      if (c.alive && c.species.id === "satellite") {
        expect(c.r).toBeLessThan(p.r);
        expect(
          col(sim)
            .satelliteViews(sim.time)
            .find((s) => s.id === c.id)?.state,
        ).toBe("food");
      }
    }
  });

  it("chunks flee slower than the swimmer swims and stay where the swimmer's mouth can reach, never at the wall", () => {
    const sim = colonySim();
    breakHer(sim);
    const p = sim.player;
    for (let i = 0; i < 60 * 8; i++) {
      stepN(sim, 1, idle);
      for (const c of chunks(sim)) {
        expect(len(c.x, c.y)).toBeLessThanOrEqual(sim.arenaR - Math.max(c.r, p.r) + 0.5);
        if (sim.time > 1) {
          expect(len(c.vx, c.vy)).toBeLessThan(topSpeed(p.r, sim.stats));
        }
      }
    }
  });

  it("a loose cell going home rejoins whichever chunk it reaches, not only the one nearest the swimmer", () => {
    const sim = colonySim(5);
    breakHer(sim);
    const p = sim.player;
    const boss = sim.bossCreature()!;
    stepN(sim, Math.ceil(COLONY.chunkScatter * 60) + 1);
    const far = chunks(sim).reduce((a, b) =>
      len(b.x - p.x, b.y - p.y) > len(a.x - p.x, a.y - p.y) ? b : a,
    );
    const near = chunks(sim).reduce((a, b) =>
      len(b.x - p.x, b.y - p.y) < len(a.x - p.x, a.y - p.y) ? b : a,
    );
    expect(far.id).not.toBe(near.id);
    const cell = sim.creatures.find(
      (c) => c.alive && c.parentId === boss.id && c.species.id === "nodule",
    );
    expect(cell).toBeDefined();
    const id = cell!.id;
    const a = Math.atan2(p.y - far.y, p.x - far.x) + Math.PI;
    cell!.x = far.x + Math.cos(a) * far.r * 0.9;
    cell!.y = far.y + Math.sin(a) * far.r * 0.9;
    cell!.vx = 0;
    cell!.vy = 0;
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "bossReabsorb" && e.id === id)).toBe(true);
  });

  it("only eating the last chunk ends the fight", () => {
    const sim = colonySim();
    breakHer(sim);
    const p = sim.player;
    for (let k = 0; k < 60 * 10 && col(sim).partsLeft() > 1; k++) {
      const c = chunks(sim).find((o) => o.id !== col(sim).body)!;
      p.x = c.x;
      p.y = c.y;
      const ev = stepN(sim, 1);
      expect(ev.some((e) => e.type === "bossDevour")).toBe(false);
      expect(sim.phase).toBe("boss");
    }
    expect(col(sim).partsLeft()).toBe(1);
    const last = chunks(sim)[0];
    expect(last.id).toBe(col(sim).body);
    p.x = last.x;
    p.y = last.y;
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "bossDevour")).toBe(true);
    expect(sim.phase).toBe("outbreak");
  });

  it("a swimmer who simply chases the nearest chunk always eats them all, from the middle or the rim", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const start of ["here", "rim"] as const) {
        const sim = colonySim(seed);
        breakHer(sim);
        if (start === "rim") {
          const p = sim.player;
          p.x = sim.arenaR - p.r;
          p.y = 0;
        }
        const run = chase(sim, 60);
        expect(run.done).toBe(true);
        expect(run.at).toBeLessThan(30);
      }
    }
  });
});
