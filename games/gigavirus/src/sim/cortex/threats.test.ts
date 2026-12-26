import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { ArcShape } from "../arcs.ts";
import type { SimEvent } from "../events.ts";
import { Sim } from "../sim.ts";
import { TUNING } from "../tuning.ts";
import type { StageThreats } from "../threatGate.ts";
import type { Creature, SimInput, ViewRect } from "../types.ts";
import { cortexArenaOf, SYNAPSE } from "./arena.ts";
import { CORTEX_THREAT, CortexThreats, cortexThreatsOf } from "./threats.ts";
import { wardenOf } from "./warden.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const VIEW: ViewRect = { x: -300, y: -200, w: 600, h: 400 };
const AWAY: ViewRect = { x: 3000, y: 3000, w: 600, h: 400 };

const HANDLINGS = [
  { name: "accelTime 0.4", accelTime: 0.4, budget: 1.14, reversal: 0.5625 },
  { name: "accelTime 0.4/0.85", accelTime: 0.4 / 0.85, budget: 0.55 + 0.6583, reversal: 0.6583 },
];

const BODIES = [
  ["vesicle", 18],
  ["glia", 18],
  ["astrocyte", 24],
  ["microglia", 26],
  ["interneuron", 30],
  ["neuron", 60],
] as const;

function pinAccelTime(accelTime: number): void {
  const player = TUNING.player as { accelTime: number };
  const was = player.accelTime;
  player.accelTime = accelTime;
  onTestFinished(() => {
    player.accelTime = was;
  });
}

function quietCortex(seed = 3): Sim {
  const sim = new Sim({ seed, stageId: "cortex", view: VIEW });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.setPlayerRadius(14);
  sim.drainEvents();
  return sim;
}

function threats(sim: Sim): StageThreats {
  return sim.stageThreats!;
}

function pinned(sim: Sim, kind: string, r: number, x = 0.6 * (sim.player.r + r)): Creature {
  const c = sim.debugSpawn(kind, sim.player.x + x, sim.player.y, r);
  c.age = 10;
  c.stun = 999;
  c.vx = 0;
  c.vy = 0;
  if (c.species.hazard) {
    c.lifetime = 5;
  }
  return c;
}

interface Contact {
  shownAt: number;
  hitAt: number;
  held: number;
  hit: Extract<SimEvent, { type: "hit" }> | undefined;
}

function cortex(sim: Sim): CortexThreats {
  return cortexThreatsOf(sim.stageThreats)!;
}

function touch(sim: Sim, c: Creature): void {
  c.x = sim.player.x + 0.6 * (sim.player.r + c.r);
  c.y = sim.player.y;
}

function clear(sim: Sim, c: Creature): void {
  c.x = sim.player.x + 3 * (sim.player.r + c.r);
  c.y = sim.player.y;
}

interface Approach extends Contact {
  liveAt: number;
}

function approach(sim: Sim, c: Creature, view: () => ViewRect = () => VIEW, until = 3): Approach {
  let liveAt = -1;
  const base = contact(sim, c, view, until, () => {
    if (liveAt < 0 && cortex(sim).sparkArm(c, sim.time)!.live) {
      liveAt = sim.time;
      touch(sim, c);
    }
  });
  return { ...base, liveAt };
}

function contact(
  sim: Sim,
  c: Creature,
  view: () => ViewRect = () => VIEW,
  until = 3,
  after?: () => void,
): Contact {
  let shownAt = -1;
  let held = 0;
  let hit: Extract<SimEvent, { type: "hit" }> | undefined;
  for (let i = 0; i < until / dt && !hit; i++) {
    const v = view();
    sim.setView(v);
    sim.step(dt, idle);
    if (shownAt < 0 && v === VIEW) {
      shownAt = sim.time;
    }
    after?.();
    for (const e of sim.drainEvents()) {
      if (e.type === "heldBack" && e.id === c.id) {
        held++;
      } else if (e.type === "hit" && e.byId === c.id) {
        hit = e;
      }
    }
  }
  return { shownAt, hitAt: hit ? sim.time : -1, held, hit };
}

describe("Cortex ordinary contact", () => {
  it("gives the Cortex its own stage gate on the shared numbers", () => {
    const sim = new Sim({ seed: 1, stageId: "cortex" });
    expect(sim.threats).toBeNull();
    expect(sim.stageThreats).toBeInstanceOf(CortexThreats);
    expect(threats(sim).gate.numbers).toEqual({
      visible: CORTEX_THREAT.visibleBudget,
      edge: CORTEX_THREAT.edgeBudget,
      bornAge: -1,
      heldGap: CORTEX_THREAT.heldGap,
    });
  });

  for (const { name, accelTime, budget, reversal } of HANDLINGS) {
    for (const [kind, r] of BODIES) {
      it(`holds a ${kind} touching an idle player until its full clock, then hurts, with ${name}`, () => {
        pinAccelTime(accelTime);
        const sim = quietCortex();
        const c = pinned(sim, kind, r);
        const { shownAt, hitAt, held, hit } = contact(sim, c);
        expect(threats(sim).gate.budget).toBeCloseTo(budget, 3);
        expect(held).toBeGreaterThan(0);
        expect(hitAt - shownAt).toBeGreaterThanOrEqual(budget - 1e-9);
        expect(hitAt - shownAt).toBeLessThan(budget + dt + 1e-9);
        expect(hit).toMatchObject({
          attackId: 0,
          cue: "visible",
          needMs: Math.round(budget * 1000),
        });
        expect(hit!.creditMs).toBeGreaterThanOrEqual(hit!.needMs!);
        expect(hit!.reversalS).toBeCloseTo(reversal, 3);
      });
    }

    it(`counts no time off screen, under a thumb, or before a re-cue, with ${name}`, () => {
      pinAccelTime(accelTime);
      for (const [kind, r] of [
        ["glia", 18],
        ["neuron", 60],
      ] as const) {
        const off = quietCortex();
        const a = pinned(off, kind, r);
        let frames = 0;
        const hidden = contact(off, a, () => (frames++ < 60 ? AWAY : VIEW));
        expect(hidden.shownAt).toBeGreaterThan(0.9);
        expect(hidden.hitAt - hidden.shownAt).toBeGreaterThanOrEqual(budget - 1e-9);

        const thumb = quietCortex();
        const b = pinned(thumb, kind, r);
        const nx = b.x - b.r - VIEW.x;
        for (let i = 0; i < 60; i++) {
          thumb.setControlZones([{ x: nx / VIEW.w, y: (b.y - VIEW.y) / VIEW.h, r: 6 / VIEW.w }]);
          thumb.step(dt, idle);
        }
        expect(thumb.drainEvents().some((e) => e.type === "hit")).toBe(false);
        thumb.setControlZones([]);
        const freed = thumb.time;
        const covered = contact(thumb, b);
        expect(covered.hitAt - freed).toBeGreaterThanOrEqual(budget - 1e-9);

        const recue = quietCortex();
        const c = pinned(recue, kind, r);
        for (let i = 0; i < 60; i++) {
          recue.step(dt, idle);
        }
        expect(recue.drainEvents().some((e) => e.type === "hit")).toBe(false);
        recue.recueThreats();
        const resumed = recue.time;
        const after = contact(recue, c);
        expect(after.hitAt - resumed).toBeGreaterThanOrEqual(budget - 1e-9);
      }
    });

    it(`keeps residue sparks born on top of her off her until their own clock, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = quietCortex();
      const arena = cortexArenaOf(sim.twist)!;
      const p = sim.player;
      arena.arcs.add({
        shape: ArcShape.Line,
        ax: p.x - p.r * 0.6,
        ay: p.y - 4,
        bx: p.x + p.r * 0.6,
        by: p.y + 4,
        charge: 0.3,
        fire: SYNAPSE.fire,
        fade: SYNAPSE.fade,
        width: SYNAPSE.width,
        residue: 3,
      });
      const born = new Map<number, number>();
      const hits: Array<number> = [];
      for (let i = 0; i < 4 / dt; i++) {
        sim.setView(VIEW);
        sim.step(dt, idle);
        for (const c of sim.creatures) {
          if (c.alive && c.species.id === "spark" && !born.has(c.id)) {
            born.set(c.id, sim.time);
          }
        }
        for (const e of sim.drainEvents()) {
          if (e.type === "hit") {
            hits.push(e.byId);
            expect(born.has(e.byId)).toBe(true);
            expect(sim.time - born.get(e.byId)!).toBeGreaterThanOrEqual(budget + dt - 1e-9);
          }
        }
      }
      expect(born.size).toBe(3);
      expect(hits.every((id) => id !== 0)).toBe(true);
    });

    it(`gives each spark its own seen clock and a life of that budget plus .6 to 1.2 s, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = quietCortex();
      const arena = cortexArenaOf(sim.twist)!;
      const p = sim.player;
      arena.arcs.add({
        shape: ArcShape.Line,
        ax: p.x + 60,
        ay: p.y - 120,
        bx: p.x + 220,
        by: p.y + 120,
        charge: 0.3,
        fire: SYNAPSE.fire,
        fade: SYNAPSE.fade,
        width: SYNAPSE.width,
        residue: 20,
      });
      const t = cortex(sim);
      const lives: Array<number> = [];
      const seen = new Set<number>();
      for (let i = 0; i < 1.5 / dt; i++) {
        sim.setView(VIEW);
        sim.step(dt, idle);
        for (const c of sim.creatures) {
          if (c.alive && c.species.id === "spark" && !seen.has(c.id)) {
            seen.add(c.id);
            lives.push(c.lifetime);
            expect(t.sparkArm(c, sim.time)).toEqual({ build: 0, live: false });
          }
        }
      }
      expect(t.gate.budget).toBeCloseTo(budget, 3);
      expect(lives.length).toBeGreaterThanOrEqual(10);
      for (const life of lives) {
        expect(life).toBeGreaterThanOrEqual(budget + CORTEX_THREAT.sparkLive[0] - 1e-9);
        expect(life).toBeLessThanOrEqual(budget + CORTEX_THREAT.sparkLive[1] + 1e-9);
      }
    });

    it(`lights a spark only after a full budget in sight and hurts on the next touch, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = quietCortex();
      const s = pinned(sim, "spark", 8, 3 * (sim.player.r + 8));
      const t = cortex(sim);
      const builds: Array<number> = [];
      const got = approach(sim, s, () => VIEW, 3);
      expect(got.liveAt - got.shownAt).toBeGreaterThanOrEqual(budget - 1e-9);
      expect(got.liveAt - got.shownAt).toBeLessThan(budget + dt + 1e-9);
      expect(got.hitAt - got.liveAt).toBeLessThanOrEqual(dt + 1e-9);
      expect(got.hit).toMatchObject({
        attackId: 0,
        cue: "visible",
        needMs: Math.round(budget * 1000),
      });
      expect(got.hit!.creditMs).toBeGreaterThanOrEqual(got.hit!.needMs!);
      expect(s.alive).toBe(false);

      const b = quietCortex();
      const c = pinned(b, "spark", 8, 3 * (b.player.r + 8));
      for (let i = 0; i < Math.ceil(budget / dt) + 2; i++) {
        b.setView(VIEW);
        b.step(dt, idle);
        builds.push(cortex(b).sparkArm(c, b.time)!.build);
      }
      for (let i = 1; i < builds.length; i++) {
        expect(builds[i]).toBeGreaterThanOrEqual(builds[i - 1]);
      }
      expect(builds.at(-1)).toBe(1);
      expect(cortex(b).sparkArm(c, b.time)!.live).toBe(true);
      expect(t.sparkArm(pinned(sim, "glia", 18, 200), sim.time)).toBeUndefined();
    });

    it(`counts no spark time off screen, under a thumb, or before a re-cue, and restarts when lost, with ${name}`, () => {
      pinAccelTime(accelTime);
      const off = quietCortex();
      const a = pinned(off, "spark", 8, 3 * (off.player.r + 8));
      let frames = 0;
      const hidden = approach(off, a, () => (frames++ < 60 ? AWAY : VIEW));
      expect(hidden.shownAt).toBeGreaterThan(0.9);
      expect(hidden.liveAt - hidden.shownAt).toBeGreaterThanOrEqual(budget - 1e-9);
      expect(hidden.hitAt - hidden.shownAt).toBeGreaterThanOrEqual(budget - 1e-9);

      const thumb = quietCortex();
      const b = pinned(thumb, "spark", 8, 3 * (thumb.player.r + 8));
      const nx = b.x - b.r - VIEW.x;
      for (let i = 0; i < 90; i++) {
        thumb.setControlZones([{ x: nx / VIEW.w, y: (b.y - VIEW.y) / VIEW.h, r: 6 / VIEW.w }]);
        thumb.step(dt, idle);
        expect(cortex(thumb).sparkArm(b, thumb.time)).toEqual({ build: 0, live: false });
      }
      thumb.setControlZones([]);
      const freed = thumb.time;
      const covered = approach(thumb, b);
      expect(covered.liveAt - freed).toBeGreaterThanOrEqual(budget - 1e-9);
      expect(covered.hitAt - freed).toBeGreaterThanOrEqual(budget - 1e-9);

      const recue = quietCortex();
      const c = pinned(recue, "spark", 8, 3 * (recue.player.r + 8));
      for (let i = 0; i < 60; i++) {
        recue.step(dt, idle);
      }
      recue.recueThreats();
      expect(cortex(recue).sparkArm(c, recue.time)).toEqual({ build: 0, live: false });
      const resumed = recue.time;
      const after = approach(recue, c);
      expect(after.liveAt - resumed).toBeGreaterThanOrEqual(budget - 1e-9);

      const lost = quietCortex();
      const d = pinned(lost, "spark", 8, 3 * (lost.player.r + 8));
      for (let i = 0; i < Math.ceil(budget / dt) + 2; i++) {
        lost.setView(VIEW);
        lost.step(dt, idle);
      }
      expect(cortex(lost).sparkArm(d, lost.time)!.live).toBe(true);
      lost.setView(AWAY);
      lost.step(dt, idle);
      expect(cortex(lost).sparkArm(d, lost.time)).toEqual({ build: 0, live: false });
      const back = approach(lost, d);
      expect(back.liveAt - back.shownAt).toBeGreaterThanOrEqual(budget - 1e-9);
      expect(back.hitAt - back.shownAt).toBeGreaterThanOrEqual(budget - 1e-9);
    });

    it(`keeps a spark that would light on top of her dark until they part, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = quietCortex();
      const s = pinned(sim, "spark", 8);
      const t = cortex(sim);
      const shown = sim.time;
      let held = 0;
      for (let i = 0; i < (budget + 0.5) / dt; i++) {
        sim.setView(VIEW);
        sim.step(dt, idle);
        for (const e of sim.drainEvents()) {
          expect(e.type === "hit" && e.byId === s.id).toBe(false);
          if (e.type === "heldBack" && e.id === s.id) {
            held++;
          }
        }
      }
      expect(sim.time - shown).toBeGreaterThan(budget + 0.4);
      expect(held).toBeGreaterThan(0);
      expect(t.sparkArm(s, sim.time)).toEqual({ build: 1, live: false });
      clear(sim, s);
      sim.step(dt, idle);
      expect(t.sparkArm(s, sim.time)!.live).toBe(true);
      expect(sim.drainEvents().some((e) => e.type === "hit")).toBe(false);
      touch(sim, s);
      sim.step(dt, idle);
      const hit = sim.drainEvents().find((e) => e.type === "hit");
      expect(hit).toMatchObject({ byId: s.id, cue: "visible", needMs: Math.round(budget * 1000) });
    });

    it(`lets an unlit spark expire on its own life, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = quietCortex();
      const s = pinned(sim, "spark", 8, 3 * (sim.player.r + 8));
      s.lifetime = budget + 0.6;
      let expired = -1;
      for (let i = 0; i < 3 / dt && expired < 0; i++) {
        sim.setView(AWAY);
        sim.step(dt, idle);
        expect(cortex(sim).sparkArm(s, sim.time)?.live ?? false).toBe(false);
        for (const e of sim.drainEvents()) {
          if (e.type === "shrink" && e.id === s.id && e.source === "expire") {
            expired = sim.time;
          }
        }
      }
      expect(expired).toBeGreaterThan(budget + 0.6 - dt);
      expect(s.alive).toBe(false);
    });
  }

  it("draws an edge mark for a body closing from off screen and none for one that is not", () => {
    const sim = quietCortex();
    sim["seenThreats"].add("glia");
    const view: ViewRect = { x: -100, y: -100, w: 200, h: 200 };
    sim.setView(view);
    const glia = sim.debugSpawn("glia", 200, 0, 18);
    glia.vx = -200;
    const spark = sim.debugSpawn("spark", 0, 180, 8);
    spark.vy = -120;
    const neuron = sim.debugSpawn("neuron", -260, 0, 60);
    const host = sim.threatHost();
    const t = new CortexThreats();
    expect(t.sight(glia, host)).toBe("hidden");
    expect(t.railed(glia, host)).toBe(true);
    expect(t.sight(spark, host)).toBe("hidden");
    expect(t.railed(spark, host)).toBe(false);
    expect(t.railed(neuron, host)).toBe(false);
    const kinds = new Map(t.railSources(host).map((s) => [s.id, s.kind]));
    expect(kinds.get(glia.id)).toBe("mother");
    expect(kinds.has(spark.id)).toBe(false);
    expect(kinds.has(neuron.id)).toBe(false);
    sim.player.vx = -sim.topSpeed();
    expect(t.railed(neuron, sim.threatHost())).toBe(true);
  });

  it("keeps ambient bodies on the stage clock through critical and the Warden fight", () => {
    const sim = new Sim({ seed: 3, stageId: "cortex", view: VIEW });
    sim.clearCreatures();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    sim.step(dt, idle);
    sim.step(dt, idle);
    expect(sim.phase).toBe("critical");
    const t = threats(sim);
    const n = pinned(sim, "neuron", 80);
    sim.step(dt, idle);
    expect(t.allowHit(n, sim.threatHost())).toBe(false);
    for (let i = 0; i < Math.ceil(TUNING.boss.warningTime / dt) + 2; i++) {
      sim.player.invuln = 1;
      sim.step(dt, idle);
    }
    expect(sim.phase).toBe("boss");
    const boss = sim.bossCreature()!;
    expect(wardenOf(sim.boss)).not.toBeNull();
    const g = pinned(sim, "wardenGlia", 70, -(sim.player.r + 70) * 0.6);
    const s = pinned(sim, "spark", 12, sim.player.r + 40);
    sim.player.invuln = 1;
    sim.step(dt, idle);
    sim.step(dt, idle);
    expect(t.gate.age(g.id, sim.time)).toBeGreaterThan(0);
    expect(t.allowHit(g, sim.threatHost())).toBe(false);
    expect(t.allowHit(s, sim.threatHost())).toBe(false);
    for (let i = 0; i < Math.ceil(t.gate.budget / dt) + 1; i++) {
      sim.player.invuln = 1;
      sim.step(dt, idle);
    }
    expect(t.allowHit(g, sim.threatHost())).toBe(true);
    expect(t.allowHit(s, sim.threatHost())).toBe(true);
    expect(t.gate.age(boss.id, sim.time)).toBe(0);
  });
});
