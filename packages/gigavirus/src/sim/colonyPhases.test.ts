import { describe, expect, it } from "vite-plus/test";
import { COLONY, colonyOf } from "./colony.ts";
import type { ColonyBoss, ColonySatelliteView } from "./colony.ts";
import { canEscape } from "./colonyEscape.ts";
import type { EscapeDanger } from "./colonyEscape.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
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

function watch(sim: Sim): void {
  const p = sim.player;
  sim.setView({ x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 });
}

function stepN(sim: Sim, n: number, input = idle, each?: () => void): Array<SimEvent> {
  const out: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    each?.();
    watch(sim);
    sim.step(dt, input);
    out.push(...sim.drainEvents());
  }
  return out;
}

function col(sim: Sim): ColonyBoss {
  return colonyOf(sim.boss)!;
}

function fightOn(sim: Sim): void {
  for (let i = 0; i < 600 && col(sim).stateName() === "arrive"; i++) {
    stepN(sim, 1);
  }
}

function sats(sim: Sim): Array<Creature> {
  return sim.creatures.filter((c) => c.alive && c.species.id === "satellite");
}

/** Holds the swimmer at radius r, parked far from her and from every satellite. */
function park(sim: Sim, r: number): () => void {
  return () => {
    const boss = sim.bossCreature()!;
    const p = sim.player;
    sim.setPlayerRadius(r);
    const a = Math.atan2(-boss.y, -boss.x);
    p.x = boss.x + Math.cos(a) * (boss.r + r + 700);
    p.y = boss.y + Math.sin(a) * (boss.r + r + 700);
    p.vx = 0;
    p.vy = 0;
  };
}

function crawling(sim: Sim): ColonySatelliteView | undefined {
  return col(sim)
    .satelliteViews(sim.time)
    .find((s) => s.state === "crawl");
}

/** Waits, parked at radius r, until a bud leaves her. */
function untilBud(sim: Sim, r: number): ColonySatelliteView {
  for (let i = 0; i < 60 * 10 && !crawling(sim); i++) {
    stepN(sim, 1, idle, park(sim, r));
  }
  return crawling(sim)!;
}

/** A disc of radius r round the origin, live for 0.2 s from \`from\` seconds. */
function disc(r: number, from: number): EscapeDanger {
  return { from, to: from + 0.2, at: (_t, out) => out.push({ x0: 0, y0: 0, x1: 0, y1: 0, r }) };
}

/** Holds the swimmer just smaller than a satellite, beside it, through its pop; at `biteAt` steps after the swell begins he bites a cell that outgrows it. */
function satelliteBite(biteAt: number): { ev: Array<SimEvent>; hitAt: number } {
  const sim = colonySim();
  sim.godMode = true;
  fightOn(sim);
  const p = sim.player;
  const r = p.r;
  for (let i = 0; i < 60 * 10 && sats(sim).length === 0; i++) {
    stepN(sim, 1, idle, park(sim, r));
  }
  stepN(sim, 60 * 2, idle, park(sim, r));
  const s = sats(sim)[0];
  let pr = r;
  const hold = () => {
    sim.setPlayerRadius(pr);
    p.x = s.x + s.r + pr + 4;
    p.y = s.y;
    p.vx = 0;
    p.vy = 0;
  };
  let tell = false;
  for (let i = 0; i < 60 * 6 && !tell; i++) {
    tell = stepN(sim, 1, idle, hold).some(
      (e) => e.type === "colonyAttack" && e.kind === "satellite" && e.phase === "tell",
    );
  }
  expect(tell).toBe(true);
  sim.godMode = false;
  p.invuln = 0;
  p.capsid = 1;
  pr = s.r - 0.004;
  const ev: Array<SimEvent> = [];
  let hitAt = -1;
  for (let i = 1; i < 60 * 2 && p.alive; i++) {
    if (i === biteAt) {
      sim.bossHost().spawnCreature(SPECIES.nodule, p.x, p.y, 10, 0).noCull = true;
    }
    const step = stepN(sim, 1, idle, biteAt > 0 && i >= biteAt ? undefined : hold);
    p.vx = 0;
    p.vy = 0;
    ev.push(...step);
    if (hitAt < 0 && step.some((e) => e.type === "hit")) {
      hitAt = i;
    }
  }
  return { ev, hitAt };
}

/** Puts the swimmer just smaller than a resting satellite, `gap` beyond its damage reach; with `bite` he eats a cell, met before the satellite in the same step, that outgrows it. */
function satelliteTouch(gap: number, bite: boolean, outgrownFirst = false): Array<SimEvent> {
  const sim = colonySim();
  sim.godMode = true;
  fightOn(sim);
  const p = sim.player;
  const r = p.r;
  const cell = sim.bossHost().spawnCreature(SPECIES.nodule, 0, 0, 40, 0);
  cell.noCull = true;
  const away = park(sim, r);
  const wait = () => {
    away();
    cell.x = -p.x;
    cell.y = -p.y;
    cell.vx = 0;
    cell.vy = 0;
  };
  for (let i = 0; i < 60 * 10 && sats(sim).length === 0; i++) {
    stepN(sim, 1, idle, wait);
  }
  stepN(sim, 60 * 2, idle, wait);
  const s = sats(sim)[0];
  expect(sim.creatures.indexOf(cell)).toBeLessThan(sim.creatures.indexOf(s));
  if (outgrownFirst) {
    stepN(sim, 1, idle, () => {
      wait();
      sim.setPlayerRadius(s.r + 2);
    });
    expect(
      col(sim)
        .satelliteViews(sim.time)
        .find((v) => v.id === s.id)?.state,
    ).toBe("food");
  }
  const pr = s.r - 0.05;
  sim.setPlayerRadius(pr);
  const d = (pr + s.r) * TUNING.capsid.damageHitboxScale + gap;
  p.x = s.x + d;
  p.y = s.y;
  p.vx = 0;
  p.vy = 0;
  sim.godMode = false;
  p.invuln = 0;
  p.capsid = 1;
  if (bite) {
    cell.x = p.x;
    cell.y = p.y;
  } else {
    cell.alive = false;
  }
  return stepN(sim, 2, idle, () => {
    p.vx = 0;
    p.vy = 0;
  });
}

describe("the Colony: Swarm, satellites and three phases (SYL-81)", () => {
  it("moves to Swarm and Disperse at one and two thirds of the way from entry size to hers, never back", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    const at = (f: number) => entry + (boss.r - entry) * f;
    const phases: Array<{ phase: number; name: string }> = [];
    const watchPhase = (ev: Array<SimEvent>) => {
      for (const e of ev) {
        if (e.type === "colonyPhase") {
          phases.push({ phase: e.phase, name: e.name });
        }
      }
    };
    watchPhase(stepN(sim, 30, idle, park(sim, at(0.32))));
    expect(col(sim).phaseNow()).toBe(1);
    watchPhase(stepN(sim, 30, idle, park(sim, at(0.34))));
    expect(col(sim).phaseNow()).toBe(2);
    watchPhase(stepN(sim, 30, idle, park(sim, at(0.2))));
    expect(col(sim).phaseNow()).toBe(2);
    watchPhase(stepN(sim, 30, idle, park(sim, at(0.67))));
    expect(col(sim).phaseNow()).toBe(3);
    expect(phases).toEqual([
      { phase: 2, name: "Swarm" },
      { phase: 3, name: "Disperse" },
    ]);
  });

  it("keeps one, two, then three satellites, each planted bigger than the swimmer and smaller than her, clear of him", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    const p = sim.player;
    for (const [f, cap] of [
      [0.1, 1],
      [0.4, 2],
      [0.7, 3],
    ] as const) {
      const r = entry + (boss.r - entry) * f;
      const plants: Array<Extract<SimEvent, { type: "colonyPlant" }>> = [];
      for (let i = 0; i < 60 * 15; i++) {
        for (const e of stepN(sim, 1, idle, park(sim, r))) {
          if (e.type === "colonyPlant") {
            plants.push(e);
            expect(e.r).toBeGreaterThan(p.r);
            expect(e.r).toBeLessThan(boss.r);
            expect(len(e.x - p.x, e.y - p.y)).toBeGreaterThan(e.r * COLONY.satRing + p.r);
            expect(len(e.x, e.y) + e.r * COLONY.satRing).toBeLessThan(sim.arenaR - p.r);
          }
        }
        expect(sats(sim).length).toBeLessThanOrEqual(cap);
      }
      expect(sats(sim).length).toBe(cap);
    }
  });

  it("a bud crawls out from her side, slower than a loose cell swims home, and roots at a clear spot", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = colonySim(seed);
      sim.godMode = true;
      fightOn(sim);
      const boss = sim.bossCreature()!;
      const r = sim.player.r;
      const first = untilBud(sim, r);
      expect(len(first.x - boss.x, first.y - boss.y)).toBeLessThan(boss.r + 10);
      expect(first.bud).toBeGreaterThan(r * COLONY.cellRatio * 1.5);
      expect(COLONY.budSpeed).toBeLessThan(sim.topSpeed() * COLONY.cellHome);
      let last = first;
      let rooted: Extract<SimEvent, { type: "colonyRoot" }> | undefined;
      for (let i = 0; i < 60 * 30 && !rooted; i++) {
        rooted = stepN(sim, 1, idle, park(sim, r)).find((e) => e.type === "colonyRoot");
        const now = crawling(sim);
        if (now) {
          expect(sats(sim)).toHaveLength(0);
          expect(col(sim).satelliteViews(sim.time)).toHaveLength(1);
          const moved = len(now.x - last.x, now.y - last.y);
          expect(moved).toBeLessThanOrEqual(COLONY.budSpeed * dt + 1e-6);
          last = now;
        }
      }
      expect(rooted).toBeDefined();
      const p = sim.player;
      const far = len(rooted!.x - p.x, rooted!.y - p.y);
      expect(far).toBeGreaterThan(rooted!.r * COLONY.satRing + p.r);
      expect(sim.creatures.some((c) => c.alive && c.species.id === "satbud")).toBe(false);
    }
  });

  it("a crawling bud never hurts and can be eaten at any size: a small meal, and she replaces it after the usual delay", () => {
    for (const shrink of [1, 0.5]) {
      const sim = colonySim();
      sim.godMode = true;
      fightOn(sim);
      const p = sim.player;
      const r = p.r;
      const bud = untilBud(sim, r);
      stepN(sim, 30, idle, park(sim, r));
      const small = r * shrink;
      stepN(sim, 1, idle, park(sim, small));
      const at = crawling(sim)!;
      expect(at.bud).toBeLessThan(small);
      sim.godMode = false;
      p.invuln = 0;
      p.x = at.x;
      p.y = at.y;
      const before = p.r * p.r;
      const ev = stepN(sim, 1);
      expect(ev.some((e) => e.type === "hit")).toBe(false);
      const eat = ev.find((e) => e.type === "eat" && e.species === "satbud");
      expect(eat).toBeDefined();
      const cell = col(sim).partGain();
      expect(p.r * p.r - before).toBeGreaterThanOrEqual(cell * COLONY.budCells * 0.99);
      expect(p.r * p.r - before).toBeLessThan(bud.r * bud.r * COLONY.satGain * 0.5);
      expect(col(sim).satelliteViews(sim.time)).toHaveLength(0);
      sim.godMode = true;
      const start = sim.time;
      let again = -1;
      for (let i = 0; i < 60 * 12 && again < 0; i++) {
        if (stepN(sim, 1, idle, park(sim, r)).some((e) => e.type === "colonyPlant")) {
          again = sim.time - start;
        }
      }
      expect(again).toBeGreaterThanOrEqual(COLONY.satReplant - dt * 2);
    }
  });

  it("a swimmer waiting on the spot is gone round: the bud turns to another clear spot and never roots on him", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const sim = colonySim(seed);
      sim.godMode = true;
      fightOn(sim);
      const p = sim.player;
      const r = p.r;
      let spot: { x: number; y: number } | undefined;
      let rooted: Extract<SimEvent, { type: "colonyRoot" }> | undefined;
      for (let i = 0; i < 60 * 40 && !rooted; i++) {
        const ev = stepN(sim, 1, idle, () => {
          park(sim, r)();
          if (spot) {
            p.x = spot.x;
            p.y = spot.y;
          }
        });
        spot ??= ev.find((e) => e.type === "colonyPlant");
        rooted = ev.find((e) => e.type === "colonyRoot");
      }
      expect(rooted).toBeDefined();
      const gap = len(rooted!.x - p.x, rooted!.y - p.y) - rooted!.r * COLONY.satRing - p.r;
      expect(gap).toBeGreaterThanOrEqual(COLONY.satChannelMin);
    }
  });

  it("a bud still crawling when she breaks stops where it is and stays food", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const p = sim.player;
    const boss = sim.bossCreature()!;
    const at = untilBud(sim, p.r);
    sim.setPlayerRadius(boss.r + 2);
    col(sim).playerGrew(sim.bossHost());
    expect(col(sim).broken()).toBe(true);
    p.x = -boss.x;
    p.y = -boss.y;
    const ev = stepN(sim, 60);
    const bud = sim.creatures.find((c) => c.alive && c.species.id === "satbud")!;
    expect(len(bud.x - at.x, bud.y - at.y)).toBeLessThan(1);
    p.x = bud.x;
    p.y = bud.y;
    ev.push(...stepN(sim, 1));
    expect(ev.some((e) => e.type === "eat" && e.species === "satbud")).toBe(true);
    expect(ev.some((e) => e.type === "hit" || e.type === "colonyRoot")).toBe(false);
  });

  it("sends each bud to a spot fully in the swimmer's view, on his side of her and beside the line between them, never on it", () => {
    for (const [w, h] of [
      [1625, 2816],
      [2600, 1625],
    ]) {
      for (const [f, seed] of [
        [0.02, 3],
        [0.02, 4],
        [0.02, 5],
        [0.4, 6],
        [0.4, 7],
        [0.4, 8],
      ] as const) {
        const sim = colonySim(seed);
        sim.godMode = true;
        fightOn(sim);
        const boss = sim.bossCreature()!;
        const p = sim.player;
        const r = p.r + (boss.r - p.r) * f;
        let plants = 0;
        for (let i = 0; i < 60 * 10 && plants < 1; i++) {
          sim.setPlayerRadius(r);
          const a = Math.atan2(-boss.y, -boss.x) + 0.6;
          const d = boss.r + r + 480;
          p.x = boss.x + Math.cos(a) * d;
          p.y = boss.y + Math.sin(a) * d;
          p.vx = 0;
          p.vy = 0;
          const v = { x: p.x - w / 2, y: p.y - h / 2, w, h };
          sim.setView(v);
          sim.step(dt, idle);
          for (const e of sim.drainEvents()) {
            if (e.type !== "colonyPlant") {
              continue;
            }
            plants++;
            const ring = e.r * COLONY.satRing;
            expect(e.x - ring).toBeGreaterThanOrEqual(v.x);
            expect(e.x + ring).toBeLessThanOrEqual(v.x + w);
            expect(e.y - ring).toBeGreaterThanOrEqual(v.y);
            expect(e.y + ring).toBeLessThanOrEqual(v.y + h);
            const ux = Math.cos(a);
            const uy = Math.sin(a);
            expect((e.x - boss.x) * ux + (e.y - boss.y) * uy).toBeGreaterThan(0);
            const along = Math.max(0, Math.min(d, (e.x - boss.x) * ux + (e.y - boss.y) * uy));
            const off = len(e.x - boss.x - ux * along, e.y - boss.y - uy * along);
            expect(off - ring).toBeGreaterThanOrEqual(COLONY.satChannelMin - 1);
            expect(len(e.x - p.x, e.y - p.y) - e.r - r).toBeGreaterThan(e.r * COLONY.satTrigger);
          }
        }
        expect(plants).toBe(1);
      }
    }
  });

  it("plants nothing while there is no size left between the swimmer and her", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const ev = stepN(sim, 60 * 10, idle, park(sim, boss.r * 0.97));
    expect(ev.some((e) => e.type === "colonyPlant")).toBe(false);
    expect(sats(sim)).toHaveLength(0);
  });

  it("a satellite swells for about a second when the swimmer comes close, pops just wider than itself for one pip, then settles", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const p = sim.player;
    const r = p.r;
    for (let i = 0; i < 60 * 10 && sats(sim).length === 0; i++) {
      stepN(sim, 1, idle, park(sim, r));
    }
    stepN(sim, 60 * 2, idle, park(sim, r));
    const s = sats(sim)[0];
    expect(s).toBeDefined();
    const hold = () => {
      sim.setPlayerRadius(r);
      p.x = s.x + s.r + p.r + 4;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
    };
    let tellAt = -1;
    let fireAt = -1;
    const hits: Array<Extract<SimEvent, { type: "hit" }>> = [];
    for (let i = 0; i < 60 * 6 && fireAt < 0; i++) {
      for (const e of stepN(sim, 1, idle, hold)) {
        if (
          e.type === "colonyAttack" &&
          e.kind === "satellite" &&
          e.phase === "tell" &&
          e.id === s.id
        ) {
          tellAt = sim.time;
          sim.godMode = false;
          p.invuln = 0;
        }
        if (e.type === "colonyAttack" && e.kind === "satellite" && e.phase === "fire") {
          fireAt = sim.time;
          const v = col(sim)
            .attackViews(sim.time)
            .find((a) => a.kind === "satellite")!;
          expect(v.pop).toBeCloseTo(s.r * COLONY.satRing, 6);
        }
      }
    }
    expect(tellAt).toBeGreaterThan(0);
    expect(fireAt - tellAt).toBeCloseTo(COLONY.satWarn, 1);
    const pips = p.capsid;
    for (const e of stepN(sim, 30, idle, hold)) {
      if (e.type === "hit") {
        hits.push(e);
      }
    }
    expect(hits).toHaveLength(1);
    expect(p.capsid).toBe(pips - 1);
    sim.godMode = true;
    let again = -1;
    for (let i = 0; i < 60 * 6 && again < 0; i++) {
      for (const e of stepN(sim, 1, idle, hold)) {
        if (e.type === "colonyAttack" && e.kind === "satellite" && e.phase === "tell") {
          again = sim.time;
        }
      }
    }
    expect(again - fireAt).toBeGreaterThanOrEqual(COLONY.satSettle);
  });

  it("outgrowing a swelling satellite stops it at once; eaten whole it pays a big jump and she plants a replacement later", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const p = sim.player;
    const r = p.r;
    for (let i = 0; i < 60 * 10 && sats(sim).length === 0; i++) {
      stepN(sim, 1, idle, park(sim, r));
    }
    stepN(sim, 60 * 2, idle, park(sim, r));
    const s = sats(sim)[0];
    const near = (pr: number) => () => {
      sim.setPlayerRadius(pr);
      p.x = s.x + s.r + pr + 4;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
    };
    let swelling = false;
    for (let i = 0; i < 60 * 6 && !swelling; i++) {
      swelling = stepN(sim, 1, idle, near(r)).some(
        (e) => e.type === "colonyAttack" && e.kind === "satellite" && e.phase === "tell",
      );
    }
    expect(swelling).toBe(true);
    sim.godMode = false;
    p.invuln = 0;
    const big = s.r + 1;
    const ev = stepN(sim, 1, idle, near(big));
    expect(
      ev.some((e) => e.type === "colonyAttack" && e.kind === "satellite" && e.phase === "cancel"),
    ).toBe(true);
    const after = stepN(sim, 60 * 2, idle, () => {
      sim.setPlayerRadius(big);
      const m = sim.bossCreature()!;
      const far = (sim.arenaR - big - 10) / len(m.x, m.y);
      p.x = -m.x * far;
      p.y = -m.y * far;
      p.vx = 0;
      p.vy = 0;
    });
    expect(
      after.some((e) => e.type === "hit" || (e.type === "colonyAttack" && e.kind === "satellite")),
    ).toBe(false);
    const before = p.r * p.r;
    const gain = col(sim).partGain(s) * sim.stats.biomassMult;
    sim.setPlayerRadius(big);
    p.x = s.x;
    p.y = s.y;
    const eat = stepN(sim, 1);
    expect(eat.some((e) => e.type === "eat" && e.species === "satellite")).toBe(true);
    expect(p.r * p.r - before).toBeGreaterThanOrEqual(gain * 0.99);
    expect(gain).toBeCloseTo(s.r * s.r * COLONY.satGain * sim.stats.biomassMult, 6);
    const eatenAt = sim.time;
    sim.godMode = true;
    const grown = p.r;
    const cap = COLONY.satCap[col(sim).phaseNow() - 1];
    let full = -1;
    for (let i = 0; i < 60 * 12 && full < 0; i++) {
      stepN(sim, 1, idle, park(sim, grown));
      const n = col(sim).satelliteViews(sim.time).length;
      if (sim.time - eatenAt < COLONY.satReplant - dt) {
        expect(n).toBeLessThan(cap);
      } else if (n === cap) {
        full = sim.time;
      }
    }
    expect(full - eatenAt).toBeGreaterThanOrEqual(COLONY.satReplant - dt);
  });

  it("swarms only from phase 2: one loop round the dish and back, big cells in front, small edible cells behind that rejoin her", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    const one = stepN(sim, 60 * 30, idle, park(sim, entry + (boss.r - entry) * 0.2));
    expect(one.some((e) => e.type === "colonyAttack" && e.kind === "swarm")).toBe(false);
    const r = entry + (boss.r - entry) * 0.45;
    let fire = -1;
    for (let i = 0; i < 60 * 40 && fire < 0; i++) {
      for (const e of stepN(sim, 1, idle, park(sim, r))) {
        if (e.type === "colonyAttack" && e.kind === "swarm" && e.phase === "fire") {
          fire = sim.time;
        }
      }
    }
    expect(fire).toBeGreaterThan(0);
    const trail = new Map<number, Creature>();
    const fates: Map<number, string> = new Map();
    const note = (ev: Array<SimEvent>) => {
      for (const e of ev) {
        if (e.type === "partEnd") {
          fates.set(e.id, e.how);
        }
      }
      return ev;
    };
    let maxAngle = 0;
    let lastA = Number.NaN;
    let ended = -1;
    for (let i = 0; i < 60 * 12 && ended < 0; i++) {
      for (const e of note(stepN(sim, 1, idle, park(sim, r)))) {
        if (e.type === "colonyAttack" && e.kind === "swarm" && e.phase === "end") {
          ended = sim.time;
        }
      }
      const front = col(sim).swarmFront(sim.time);
      if (front.length > 0) {
        const a = Math.atan2(front[0].y, front[0].x);
        if (!Number.isNaN(lastA)) {
          maxAngle += Math.abs(Math.atan2(Math.sin(a - lastA), Math.cos(a - lastA)));
        }
        lastA = a;
        expect(front[0].r).toBeGreaterThan(sim.player.r * 0.3);
      }
      for (const c of sim.creatures) {
        if (c.alive && c.species.id === "nodule" && c.parentId === boss.id) {
          trail.set(c.id, c);
          expect(c.r).toBeLessThan(sim.player.r);
        }
      }
    }
    expect(ended).toBeGreaterThan(fire);
    expect(maxAngle).toBeGreaterThan(Math.PI * 1.9);
    expect(trail.size).toBeGreaterThanOrEqual(COLONY.swarmTrail);
    const rejoined: Array<number> = [];
    for (let i = 0; i < 60 * 4; i++) {
      for (const e of note(stepN(sim, 1, idle, park(sim, r)))) {
        if (e.type === "bossReabsorb") {
          rejoined.push(e.id);
          const c = trail.get(e.id);
          if (c) {
            expect(len(c.x - boss.x, c.y - boss.y)).toBeLessThan(boss.r + 40);
          }
        }
      }
    }
    for (const c of trail.values()) {
      expect(c.alive || fates.has(c.id)).toBe(true);
    }
  });

  it("a bite that outgrows a popping satellite in the step its strike is found, or just before, never hurts; without the bite it does", () => {
    const control = satelliteBite(-1);
    expect(control.hitAt).toBeGreaterThan(Math.round(COLONY.satWarn * 60) - 1);
    for (const at of [control.hitAt - 3, control.hitAt - 2, control.hitAt - 1]) {
      const run = satelliteBite(at);
      expect(run.ev.some((e) => e.type === "eat" && e.species === "nodule")).toBe(true);
      expect(run.ev.filter((e) => e.type === "hit")).toEqual([]);
    }
  });

  it("a bite that outgrows a resting satellite as the swimmer reaches its body never hurts; without the bite, touching it does, even one he outgrew before and shrank back under", () => {
    const bitten = satelliteTouch(0.03, true);
    expect(bitten.some((e) => e.type === "eat" && e.species === "nodule")).toBe(true);
    expect(bitten.filter((e) => e.type === "hit")).toEqual([]);
    expect(satelliteTouch(0.03, false).some((e) => e.type === "hit")).toBe(false);
    expect(satelliteTouch(-1, false).some((e) => e.type === "hit")).toBe(true);
    expect(satelliteTouch(-1, false, true).some((e) => e.type === "hit")).toBe(true);
  });

  it("in phase 3 runs at most two attacks at once, never two of one kind, a swelling satellite counting as one", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const entry = p.r;
    const r = entry + (boss.r - entry) * 0.7;
    const open = new Map<string, string>();
    let both = 0;
    let wp = { x: 0, y: 0 };
    for (let i = 0; i < 60 * 90; i++) {
      if (i % 120 === 0) {
        const a = sim.rng.next() * Math.PI * 2;
        const d = Math.sqrt(sim.rng.next()) * (sim.arenaR - r - 10);
        wp = { x: Math.cos(a) * d, y: Math.sin(a) * d };
      }
      const dx = wp.x - p.x;
      const dy = wp.y - p.y;
      const l = len(dx, dy) || 1;
      for (const e of stepN(sim, 1, { moveX: dx / l, moveY: dy / l, lunge: false }, () =>
        sim.setPlayerRadius(r),
      )) {
        if (e.type !== "colonyAttack") {
          continue;
        }
        const key = `${e.kind}${e.id}`;
        if (e.phase === "tell") {
          expect([...open.values()]).not.toContain(e.kind);
          open.set(key, e.kind);
          expect(open.size).toBeLessThanOrEqual(2);
          if (open.size === 2) {
            both++;
          }
        } else if (e.phase === "end" || e.phase === "cancel") {
          open.delete(key);
        }
      }
    }
    expect(both).toBeGreaterThan(3);
  });

  it("only lets an attack start when a swimmer who reacts 0.4 s late can still steer clear of everything", () => {
    const sw = { x: 0, y: 0, vx: 0, vy: 0, hit: 40, r: 50, top: 400, arenaR: 1900 };
    const rules = {
      react: 0.4,
      spinUp: 0.23,
      turn: 0.7,
      margin: 8,
      step: 0.05,
      coast: 0.46,
      coastT: 0.9,
    };
    expect(canEscape(sw, [disc(150, 1.2)], [], rules)).toBe(true);
    expect(canEscape(sw, [disc(150, 0.5)], [], rules)).toBe(false);
    const nearWall = { ...sw, x: 1840 };
    const ring = {
      from: 1.5,
      to: 1.7,
      at: (_t: number, out: Array<{ x0: number; y0: number; x1: number; y1: number; r: number }>) =>
        out.push({ x0: 1840, y0: 0, x1: 1840, y1: 0, r: 260 }),
    };
    expect(canEscape(nearWall, [ring], [], rules)).toBe(true);
    const pen = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.cos(a) * 220;
      const y = Math.sin(a) * 220;
      return { x0: x, y0: y, x1: x, y1: y, r: 120 };
    });
    expect(canEscape(sw, [disc(150, 1.2)], pen, rules)).toBe(false);
  });
});
