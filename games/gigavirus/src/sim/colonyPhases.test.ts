import { describe, expect, it } from "vite-plus/test";
import { COLONY, colonyFocus, colonyOf } from "./colony.ts";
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
function satelliteBite(biteAt: number) {
  const sim = colonySim();
  sim.godMode = true;
  fightOn(sim);
  const p = sim.player;
  const r = p.r;
  for (let i = 0; i < 60 * 20 && sats(sim).length === 0; i++) {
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
  for (let i = 0; i < 60 * 20 && sats(sim).length === 0; i++) {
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
      for (let i = 0; i < 60 * 15 || (i < 60 * 60 && sats(sim).length < cap); i++) {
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

  it("a bud hurries out from her side until a satellite has room, then crawls slower than a loose cell swims home, and roots at a clear spot", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = colonySim(seed);
      sim.godMode = true;
      fightOn(sim);
      const boss = sim.bossCreature()!;
      const r = sim.player.r;
      const first = untilBud(sim, r);
      expect(len(first.x - boss.x, first.y - boss.y)).toBeLessThan(
        boss.r + COLONY.budExit * dt + 1,
      );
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
          const room =
            COLONY.satRing * now.r + Math.max(COLONY.satChannelMin, r * COLONY.satChannel[0]);
          const open = len(last.x - boss.x, last.y - boss.y) - boss.r > room + 10;
          const top = open ? COLONY.budSpeed : COLONY.budExit;
          expect(moved).toBeLessThanOrEqual(top * dt + 1e-6);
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
    for (let i = 0; i < 60 * 20 && sats(sim).length === 0; i++) {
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
    for (let i = 0; i < 60 * 20 && sats(sim).length === 0; i++) {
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
      p.x = s.x + 2000;
      p.y = s.y;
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

  it("swarms only from phase 2: a wide front with one gap, only a little faster than the swimmer, that covers him if he keeps still and turns for home cold", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    const one = stepN(sim, 60 * 30, idle, park(sim, entry + (boss.r - entry) * 0.2));
    expect(one.some((e) => e.type === "colonyAttack" && e.kind === "swarm")).toBe(false);
    const r = entry + (boss.r - entry) * 0.45;
    const p = sim.player;
    const reach = r * TUNING.capsid.damageHitboxScale;
    const swim = () =>
      TUNING.player.baseTopSpeed * (r / TUNING.startRadius) ** TUNING.player.topSpeedSizeExp;
    const gaps: Array<number> = [];
    const fates = new Map<number, string>();
    let trail = new Set<number>();
    let live = false;
    let covered = false;
    let last: { x: number; y: number } | null = null;
    for (let i = 0; i < 60 * 90 && gaps.length < 4; i++) {
      for (const e of stepN(sim, 1, idle, park(sim, r))) {
        if (e.type === "partEnd") {
          fates.set(e.id, e.how);
        }
        if (e.type !== "colonyAttack" || e.kind !== "swarm") {
          continue;
        }
        if (e.phase === "fire") {
          live = true;
          covered = false;
          trail = new Set();
          last = null;
        } else if (e.phase === "end") {
          live = false;
          expect(covered).toBe(true);
          expect(trail.size).toBeGreaterThanOrEqual(COLONY.swarmTrail);
          expect(
            col(sim)
              .swarmFront(sim.time, boss)
              .every((c) => c.cold),
          ).toBe(true);
        }
      }
      const front = col(sim).swarmFront(sim.time, boss);
      if (!live || front.length === 0) {
        continue;
      }
      const ux = (p.x - boss.x) / len(p.x - boss.x, p.y - boss.y);
      const uy = (p.y - boss.y) / len(p.x - boss.x, p.y - boss.y);
      const lats = front.map((c) => -(c.x - p.x) * uy + (c.y - p.y) * ux).sort((a, b) => a - b);
      expect(front.every((c) => !c.cold)).toBe(true);
      covered ||= front.some((c) => len(c.x - p.x, c.y - p.y) < c.r + reach);
      if (last) {
        const along = (front[0].x - last.x) * ux + (front[0].y - last.y) * uy;
        expect(along / dt).toBeLessThan(swim() * COLONY.swarmSpeed * 1.05);
      }
      last = front[0];
      for (const c of sim.creatures) {
        if (c.alive && c.species.id === "nodule" && c.parentId === boss.id) {
          trail.add(c.id);
        }
      }
      if (front.some((c) => len(c.x - p.x, c.y - p.y) < c.r + reach) && gaps.length < 4) {
        const clear = lats
          .slice(1)
          .map((x, k) => ({ w: x - lats[k] - front[0].r * 2, at: (x + lats[k]) / 2 }));
        const wide = clear.filter((g) => g.w > reach * 2);
        expect(wide).toHaveLength(1);
        if (gaps.length > 0 && Math.abs(gaps.at(-1)! - wide[0].at) < 12) {
          continue;
        }
        gaps.push(wide[0].at);
        expect(lats.at(-1)! - lats[0]).toBeGreaterThan(col(sim).viewShort() * 0.5);
      }
    }
    expect(gaps).toHaveLength(4);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(100);
    stepN(sim, 60 * 8, idle, park(sim, r)).forEach((e) => {
      if (e.type === "partEnd") {
        fates.set(e.id, e.how);
      }
    });
    for (const id of trail) {
      expect(fates.has(id) || sim.creatureById(id)?.alive).toBe(true);
    }
  });

  it("a swimmer who steers for the Swarm's gap 0.4 s after her glow begins comes through unhurt and eats from the tail behind it", () => {
    let through = 0;
    let ate = 0;
    for (const seed of [3, 4, 5, 6]) {
      const sim = colonySim(seed);
      sim.godMode = true;
      fightOn(sim);
      const boss = sim.bossCreature()!;
      const r = sim.player.r + (boss.r - sim.player.r) * 0.45;
      const p = sim.player;
      let tell = -1;
      for (let i = 0; i < 60 * 60 && tell < 0; i++) {
        const ev = stepN(sim, 1, idle, park(sim, r));
        if (ev.some((e) => e.type === "colonyAttack" && e.kind === "swarm" && e.phase === "tell")) {
          tell = sim.time;
        }
      }
      const v = col(sim)
        .attackViews(sim.time)
        .find((a) => a.kind === "swarm")!;
      const ux = Math.cos(v.aim);
      const uy = Math.sin(v.aim);
      const off = v.gap * ((col(sim).viewShort() * COLONY.swarmWidth) / 2);
      const goal = { x: p.x - uy * off, y: p.y + ux * off };
      sim.godMode = false;
      p.invuln = 0;
      let hits = 0;
      for (let done = false, i = 0; i < 60 * 8 && !done; i++) {
        const dx = goal.x - p.x;
        const dy = goal.y - p.y;
        const l = len(dx, dy) || 1;
        const k = sim.time - tell < 0.4 ? 0 : Math.min(1, l / 60);
        for (const e of stepN(sim, 1, { moveX: (dx / l) * k, moveY: (dy / l) * k, lunge: false })) {
          hits += e.type === "hit" && e.bySpecies === "swarm" ? 1 : 0;
          ate += e.type === "eat" && e.species === "nodule" ? 1 : 0;
          done ||= e.type === "colonyAttack" && e.kind === "swarm" && e.phase === "end";
        }
      }
      expect(hits).toBe(0);
      through++;
    }
    expect(through).toBe(4);
    expect(ate).toBeGreaterThan(6);
  });

  it("threatens the swimmer at every distance and in every phase: past the Streamer's range only Swarms come", () => {
    for (const f of [0.05, 0.45, 0.8, 0.97]) {
      for (const gap of [300, 600, 900, 1200, 1800, 2400]) {
        const sim = colonySim();
        sim.godMode = true;
        fightOn(sim);
        const boss = sim.bossCreature()!;
        const p = sim.player;
        const r = p.r + (boss.r - p.r) * f;
        const kinds = new Set<string>();
        const w = Math.max(COLONY.viewFight, (2 * r) / COLONY.viewPlayer);
        for (let i = 0; i < 60 * 24; i++) {
          sim.setPlayerRadius(r);
          boss.x = -1200;
          boss.y = 0;
          p.x = Math.min(sim.arenaR - r - 2, boss.x + boss.r + r + gap);
          p.y = 0;
          p.vx = 0;
          p.vy = 0;
          sim.setView({ x: p.x - w / 2, y: p.y - w * 0.866, w, h: w * 1.733 });
          sim.step(dt, idle);
          for (const e of sim.drainEvents()) {
            if (e.type === "colonyAttack" && e.kind !== "satellite" && e.phase === "fire") {
              kinds.add(e.kind);
            }
          }
        }
        const at = `phase share ${f}, gap ${gap}`;
        expect(kinds.size, at).toBeGreaterThan(0);
        expect(kinds.has("streamer"), at).toBe(gap <= COLONY.streamerFar);
        if (gap > COLONY.streamerFar) {
          expect([...kinds], at).toEqual(["swarm"]);
        }
      }
    }
  });

  it("a Swarm sent from past the Streamer's range follows a moving swimmer out of his sight, then holds its line and gap from before he can see it", () => {
    for (const side of [-1, 1]) {
      const sim = colonySim();
      sim.godMode = true;
      fightOn(sim);
      const boss = sim.bossCreature()!;
      const p = sim.player;
      const r = p.r;
      const w = COLONY.viewFight;
      let told = false;
      let slid = 0;
      let first = Number.NaN;
      let held = Number.NaN;
      let seenFor = 0;
      let done = false;
      for (let i = 0; i < 60 * 30 && !done; i++) {
        sim.setPlayerRadius(r);
        boss.x = -1200;
        boss.y = 0;
        if (!told) {
          p.x = 1200;
          p.y = 0;
          p.vx = 0;
          p.vy = 0;
        }
        const k = colonyFocus(p.x, p.y, boss.x, boss.y, boss.r, w);
        const v = {
          x: p.x + (boss.x - p.x) * k - w / 2,
          y: p.y + (boss.y - p.y) * k - w * 0.866,
          w,
          h: w * 1.733,
        };
        sim.setView(v);
        sim.step(dt, { moveX: 0, moveY: told ? side : 0, lunge: false });
        for (const e of sim.drainEvents()) {
          if (e.type === "colonyAttack" && e.kind === "swarm") {
            told ||= e.phase === "tell";
            done ||= e.phase === "end";
          }
        }
        const front = col(sim)
          .swarmFront(sim.time, boss)
          .filter((c) => !c.cold);
        if (front.length === 0 || front[0].x < boss.x + boss.r + COLONY.swarmOpen + 10) {
          continue;
        }
        const ys = front.map((c) => c.y).sort((a, b) => a - b);
        let line = 0;
        let wide = 0;
        for (let q = 1; q < ys.length; q++) {
          if (ys[q] - ys[q - 1] > wide) {
            wide = ys[q] - ys[q - 1];
            line = (ys[q] + ys[q - 1]) / 2;
          }
        }
        if (wide < front[0].r * 3) {
          continue;
        }
        if (Number.isNaN(first)) {
          first = line;
        }
        const seen = front.some(
          (c) =>
            c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h,
        );
        if (!seen && seenFor === 0) {
          slid = line - first;
          continue;
        }
        if (seenFor === 0) {
          held = line;
        }
        seenFor++;
        expect(Math.abs(line - held)).toBeLessThan(0.5);
      }
      expect(told).toBe(true);
      expect(seenFor).toBeGreaterThan(30);
      expect(slid * side).toBeGreaterThan(150);
    }
  });

  it("a big swimmer rushing at her from far away, who steers for the gap 0.4 s after the front comes into view, is not hit", () => {
    const w = COLONY.viewFight;
    for (const r of [175, 195]) {
      for (const seed of [2, 3, 4, 5, 6, 7, 8, 9]) {
        for (const gap of [1600, 1900, 2200]) {
          const sim = colonySim(seed);
          sim.godMode = true;
          fightOn(sim);
          const boss = sim.bossCreature()!;
          const p = sim.player;
          const swim =
            TUNING.player.baseTopSpeed * (r / TUNING.startRadius) ** TUNING.player.topSpeedSizeExp;
          const ux = Math.cos(seed * 1.3);
          const uy = Math.sin(seed * 1.3);
          const room = sim.arenaR - r - 2;
          const d = boss.r + r + gap;
          const back = Math.min(1600, Math.max(0, d - room));
          const from = Math.min(d, room + back) - back;
          let told = false;
          let seenAt = -1;
          let done = false;
          let hits = 0;
          for (let i = 0; i < 60 * 30 && !done; i++) {
            if (!told) {
              sim.setPlayerRadius(r);
              boss.x = -ux * back;
              boss.y = -uy * back;
              p.x = ux * from;
              p.y = uy * from;
              p.vx = -ux * swim;
              p.vy = -uy * swim;
            }
            const k = colonyFocus(p.x, p.y, boss.x, boss.y, boss.r, w);
            const v = {
              x: p.x + (boss.x - p.x) * k - w * 0.8,
              y: p.y + (boss.y - p.y) * k - w / 2,
              w: w * 1.6,
              h: w,
            };
            sim.setView(v);
            const a = col(sim)
              .attackViews(sim.time)
              .find((o) => o.kind === "swarm");
            const inView = (x: number, y: number) =>
              x > v.x && x < v.x + v.w && y > v.y && y < v.y + v.h;
            if (
              told &&
              seenAt < 0 &&
              ((a && inView(a.x0, a.y0)) ||
                col(sim)
                  .swarmFront(sim.time, boss)
                  .some((c) => inView(c.x, c.y)))
            ) {
              seenAt = sim.time;
            }
            let input = { moveX: told ? -ux : 0, moveY: told ? -uy : 0, lunge: false };
            if (seenAt >= 0 && sim.time - seenAt >= 0.4) {
              const front = col(sim)
                .swarmFront(sim.time, boss)
                .map((c) => -c.x * uy + c.y * ux)
                .sort((x, y) => x - y);
              let goal = 0;
              let wide = 0;
              for (let q = 1; q < front.length; q++) {
                if (front[q] - front[q - 1] > wide) {
                  wide = front[q] - front[q - 1];
                  goal = (front[q] + front[q - 1]) / 2;
                }
              }
              const off = Math.max(-1, Math.min(1, (goal - (-p.x * uy + p.y * ux)) / 60));
              input = { moveX: -uy * off, moveY: ux * off, lunge: false };
            }
            sim.step(dt, input);
            for (const e of sim.drainEvents()) {
              if (e.type === "colonyAttack" && e.kind === "swarm" && e.phase === "tell" && !told) {
                told = true;
                sim.godMode = false;
                p.invuln = 0;
              }
              hits += told && e.type === "hit" && e.bySpecies === "swarm" ? 1 : 0;
              done ||= told && e.type === "colonyAttack" && e.kind === "swarm" && e.phase === "end";
            }
          }
          expect(told).toBe(true);
          expect(seenAt).toBeGreaterThan(0);
          expect(hits, `radius ${r}, seed ${seed}, gap ${gap}`).toBe(0);
        }
      }
    }
  });

  it("keeps the swimmer well inside the view however far she is", () => {
    for (let d = 0; d <= 3800; d += 100) {
      const k = colonyFocus(d, 0, 0, 0, COLONY.radius, COLONY.viewFight);
      expect(k * d).toBeLessThanOrEqual(COLONY.viewFight * 0.3 + 1e-6);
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
