import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { STAGED } from "./director.ts";
import { surgePose } from "../game/render/colonyPose.ts";
import { coverZones } from "../game/ui/coverZones.ts";
import { placeRail, railRect } from "./camera/rail.ts";
import { hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { COLONY, colonyFocus, colonyOf, colonyRailMarks } from "./colony.ts";
import type { SimEvent } from "./events.ts";
import { len, wrapAngle } from "./math.ts";
import { topSpeed } from "./player.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, ViewRect, ViewScreen } from "./types.ts";

const dt = 1 / 60;
const idle = { moveX: 0, moveY: 0, lunge: false };

function colonySim(muts: ReadonlyArray<string> = [], seed = 3): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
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
  const out: Array<Creature> = [];
  for (const c of sim.creatures) {
    if (boss && c.alive && c.parentId === boss.id && c.species.id === "nodule") {
      out.push(c);
    }
  }
  return out;
}

function alive(sim: Sim, species: string): Array<Creature> {
  const out: Array<Creature> = [];
  for (const c of sim.creatures) {
    if (c.alive && c.species.id === species) {
      out.push(c);
    }
  }
  return out;
}

function watch(sim: Sim): void {
  const p = sim.player;
  sim.setView({ x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 });
}

function watchN(sim: Sim, n: number): Array<SimEvent> {
  const out: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    watch(sim);
    out.push(...stepN(sim, 1));
  }
  return out;
}

const SMALL = {
  screen: { w: 320, h: 694, dpr: 1, safe: { top: 20, right: 0, bottom: 0, left: 0 } },
  zones: [
    { x: 77 / 320, y: 562 / 694, r: 56 / 320 },
    { x: 260 / 320, y: 634 / 694, r: 62 / 320 },
  ],
};

function smallCam(sim: Sim): () => ViewRect {
  const p = sim.player;
  let cx = Number.NaN;
  let cy = Number.NaN;
  sim.setControlZones(SMALL.zones);
  return () => {
    const m = sim.bossCreature()!;
    const short = colonyOf(sim.boss)!.viewShort();
    const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, short);
    const tx = p.x + p.vx * 0.18;
    const ty = p.y + p.vy * 0.18;
    const gx = tx + (m.x - tx) * k;
    const gy = ty + (m.y - ty) * k;
    if (Number.isNaN(cx)) {
      cx = gx;
      cy = gy;
    }
    const ease = 1 - Math.exp(-7 * dt);
    cx += (gx - cx) * ease;
    cy += (gy - cy) * ease;
    const h = (short * SMALL.screen.h) / SMALL.screen.w;
    const v = { x: cx - short / 2, y: cy - h / 2, w: short, h, screen: SMALL.screen };
    sim.setView(v);
    return v;
  };
}

function fightStarted(sim: Sim): void {
  for (let i = 0; i < 900 && alive(sim, "daughter").length === 0; i++) {
    watchN(sim, 1);
  }
}

const seen: Array<SimEvent> = [];

function inside(v: ViewRect, x: number, y: number): boolean {
  return x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h;
}

function pollenTell(e: SimEvent): boolean {
  return e.type === "colonyAttack" && e.kind === "pollen" && e.phase === "tell";
}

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

function railShots(sim: Sim, n: number): Array<Creature> {
  const col = colonyOf(sim.boss)!;
  fightStarted(sim);
  let shots: Array<Creature> = [];
  for (let i = 0; i < 1800 && shots.length < n; i++) {
    watchN(sim, 1);
    shots = alive(sim, "pollen").filter((c) => col.owns(c.id) && c.age > 0.05);
  }
  expect(shots.length).toBeGreaterThanOrEqual(n);
  for (const c of shots.slice(n)) {
    c.lifetime = 1e-6;
  }
  return shots.slice(0, n);
}

function aimShot(c: Creature, x: number, y: number, heading: number, speed: number): void {
  c.x = x;
  c.y = y;
  c.heading = heading;
  c.vx = Math.cos(heading) * speed;
  c.vy = Math.sin(heading) * speed;
  c.lifetime = 6;
}

function drawnRail(sim: Sim, v: ViewRect, screen: ViewScreen) {
  const col = colonyOf(sim.boss)!;
  const src = col.railSources({
    view: v,
    time: sim.time,
    creatureById: (id) => sim.creatureById(id),
  });
  return { src, placed: placeRail(railRect(screen), colonyRailMarks(src, v), screen.dpr) };
}

function openWater(sim: Sim, bearing?: number): number {
  const boss = sim.bossCreature()!;
  const a = bearing ?? Math.atan2(-boss.y, -boss.x);
  const gap = boss.r + sim.player.r + 300;
  sim.player.x = boss.x + Math.cos(a) * gap;
  sim.player.y = boss.y + Math.sin(a) * gap;
  sim.player.vx = 0;
  sim.player.vy = 0;
  return a;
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

function farClose(charge: boolean) {
  const sim = colonySim();
  sim.godMode = true;
  const boss = sim.bossCreature()!;
  const col = colonyOf(sim.boss)!;
  const p = sim.player;
  const swim = topSpeed(p.r, sim.stats);
  fightStarted(sim);
  boss.x = -800;
  boss.y = 0;
  boss.vx = 0;
  boss.vy = 0;
  const px = boss.x + boss.r + p.r + 1000;
  const reach = Math.min(boss.r * COLONY.surgeRange, COLONY.surgeGapCap);
  p.x = px;
  p.y = 0;
  let told = -1;
  let from: { x: number; y: number } | null = null;
  let to: { x: number; y: number } | null = null;
  let tellGap = 0;
  let minGap = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 1800 && !to; i++) {
    if (!from || !charge) {
      p.x = px;
      p.y = 0;
    }
    p.vx = from && charge ? -swim : 0;
    p.vy = 0;
    for (const e of watchN(sim, 1)) {
      if (e.type === "bossTelegraph" && e.kind === "surge" && told < 0) {
        told = sim.time;
        tellGap = len(p.x - boss.x, p.y - boss.y) - boss.r - p.r;
      }
      if (e.type === "bossSurge" && told >= 0 && !from) {
        from = { x: boss.x, y: boss.y };
      }
    }
    if (from) {
      minGap = Math.min(minGap, len(p.x - boss.x, p.y - boss.y) - boss.r - p.r);
      if (col.stateName() === "pursue" && len(boss.vx, boss.vy) <= COLONY.advanceSpeed * 1.5) {
        to = { x: boss.x, y: boss.y };
      }
    }
  }
  expect(told).toBeGreaterThan(0);
  expect(from).not.toBeNull();
  expect(to).not.toBeNull();
  expect(col.stats().closes).toBeGreaterThan(0);
  return { tellGap, drove: len(to!.x - from!.x, to!.y - from!.y), minGap, reach };
}

function shoulderStage(slip: number) {
  const sim = colonySim([], 9);
  sim.setPlayerRadius(57.5);
  sim.godMode = true;
  const m = sim.bossCreature()!;
  const col = colonyOf(sim.boss)!;
  const p = sim.player;
  const look = smallCam(sim);
  const { w, h, safe } = SMALL.screen;
  m.x = -590;
  m.y = 0;
  m.vx = 0;
  m.vy = 0;
  const out = { told: false, drove: false, cancelled: false, low: Number.POSITIVE_INFINITY };
  let covered = false;
  for (let i = 0; i < 1200 && !out.drove && !out.cancelled; i++) {
    p.x = m.x + (out.told && slip > 0 ? slip : 1180);
    p.y = m.y;
    p.vx = 0;
    p.vy = 0;
    const v = look();
    for (const e of stepN(sim, 1)) {
      out.told ||= e.type === "bossTelegraph" && e.kind === "surge";
      out.drove ||= e.type === "bossSurge";
      out.cancelled ||= e.type === "colonyAttack" && e.kind === "surge" && e.phase === "cancel";
    }
    const s = col.surgeView(sim.time, m);
    if (s?.phase !== "tell") {
      continue;
    }
    const pose = surgePose(s, m.r)!;
    const reach = pose.offset + pose.axial * m.r;
    const k = w / v.w;
    const sx = (m.x + Math.cos(s.aim) * reach - v.x) * k;
    const sy = (m.y + Math.sin(s.aim) * reach - v.y) * k;
    out.low = Math.min(out.low, sx - safe.left, w - sx, sy - safe.top, h - sy);
    covered ||= SMALL.zones.some((z) => len(sx - z.x * w, sy - z.y * h) < z.r * w);
  }
  return { ...out, covered };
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

  it("each catch takes 3% of her starting area and grants 1.4% of the entry area, scaled by biomass", () => {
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
    expect(catches).toBeGreaterThanOrEqual(30);
    expect(catches).toBeLessThanOrEqual(37);
  });

  it("the Hunt runs straight away at 0.5x swim speed, slides on the wall and fires nothing new", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    while (!boss.edible) {
      catchOne(sim);
    }
    const p = sim.player;
    p.x = boss.x - boss.r - p.r * 3;
    p.y = boss.y;
    const before = new Set(alive(sim, "pollen").map((c) => c.id));
    const ev = stepN(sim, 60);
    expect(ev.some((e) => e.type === "bossTelegraph" || e.type === "bossSurge")).toBe(false);
    expect(ev.some((e) => e.type === "colonyAttack" && e.phase !== "cancel")).toBe(false);
    expect(alive(sim, "pollen").some((c) => !before.has(c.id))).toBe(false);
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

  it("starts her at radius 210 with two daughters riding her skin, larger than the player", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    expect(boss.r).toBeCloseTo(COLONY.radius, 6);
    fightStarted(sim);
    const kids = alive(sim, "daughter");
    expect(kids).toHaveLength(2);
    for (const d of kids) {
      expect(d.r).toBeCloseTo(entry * COLONY.daughterRatio, 6);
      expect(d.r).toBeGreaterThan(sim.player.r);
      expect(d.edible).toBe(false);
      expect(d.parentId).toBe(boss.id);
      expect(len(d.x - boss.x, d.y - boss.y)).toBeLessThan(boss.r + d.r);
    }
  });

  it("rings Pollen from her skin: 9 shots first, then 10 or 11, at 0.55x entry swim speed", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const P =
      TUNING.player.baseTopSpeed *
      Math.pow(sim.player.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    fightStarted(sim);
    const counts: Array<number> = [];
    for (let i = 0; i < 1800 && counts.length < 3; i++) {
      const before = new Set(alive(sim, "pollen").map((c) => c.id));
      const out = len(boss.x, boss.y) || 1;
      sim.player.x = boss.x - (boss.x / out) * (boss.r + 320);
      sim.player.y = boss.y - (boss.y / out) * (boss.r + 320);
      sim.player.vx = 0;
      sim.player.vy = 0;
      const ev = watchN(sim, 1);
      if (!ev.some((e) => e.type === "colonyAttack" && e.kind === "pollen" && e.phase === "fire")) {
        continue;
      }
      const fresh = alive(sim, "pollen").filter((c) => !before.has(c.id) && c.age < 0.05);
      const ring = fresh.filter((c) => len(c.x - boss.x, c.y - boss.y) < boss.r + c.r * 2);
      counts.push(ring.length);
      for (const c of ring) {
        expect(len(c.vx, c.vy)).toBeCloseTo(P * COLONY.pollenSpeed, 0);
        expect(c.r).toBeCloseTo(sim.player.r * COLONY.shotRatio, 0);
      }
    }
    expect(counts.length).toBe(3);
    expect(counts[0]).toBeLessThanOrEqual(COLONY.pollenFirstShots);
    expect(counts[0]).toBeGreaterThanOrEqual(COLONY.pollenFirstShots - 1);
    for (const n of counts.slice(1)) {
      expect(n).toBeGreaterThanOrEqual(COLONY.pollenShots[0] - 1);
      expect(n).toBeLessThanOrEqual(COLONY.pollenShots[1]);
    }
  });

  it("carries Pollen to the dish wall on a straight line and bursts it there", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightStarted(sim);
    let shot: Creature | undefined;
    for (let i = 0; i < 1800 && !shot; i++) {
      watchN(sim, 1);
      shot = alive(sim, "pollen").find((c) => c.age < 0.02);
    }
    expect(shot).toBeDefined();
    const s = shot!;
    const speed = len(s.vx, s.vy);
    const a = Math.atan2(s.vy, s.vx);
    const lim = sim.arenaR - s.r;
    const b = s.x * Math.cos(a) + s.y * Math.sin(a);
    const reach = -b + Math.sqrt(b * b - (s.x * s.x + s.y * s.y - lim * lim));
    expect(s.lifetime).toBeCloseTo(reach / speed + COLONY.pollenWallPad, 1);
    let burst = false;
    let last = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
    for (let i = 0; i < 60 * 14 && s.alive; i++) {
      const ev = watchN(sim, 1);
      burst ||= ev.some((e) => e.type === "shrink" && e.id === s.id && e.source === "expire");
      if (s.alive) {
        last = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
        expect(Math.abs(wrapAngle(Math.atan2(s.vy, s.vx) - a))).toBeLessThan(1e-6);
        expect(len(s.x, s.y)).toBeLessThanOrEqual(lim + 0.5);
      }
    }
    expect(s.alive).toBe(false);
    expect(burst).toBe(true);
    expect(len(last.x, last.y)).toBeGreaterThan(lim - speed * dt * 2 - 2);
    expect(len(last.vx, last.vy)).toBeCloseTo(speed, 0);
  });

  it("sends a far swimmer a visibly separate second wave into his own sector only", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    fightStarted(sim);
    const col = colonyOf(sim.boss)!;
    const pitch = COLONY.pollenPitch * p.r;
    const P =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    const fire = (d: number, frames: number): Array<{ t: number; angles: Array<number> }> => {
      const waves: Array<{ t: number; angles: Array<number> }> = [];
      for (let i = 0; i < frames; i++) {
        boss.x = -d / 2;
        boss.y = 0;
        boss.vx = 0;
        boss.vy = 0;
        p.x = boss.x + d;
        p.y = 0;
        p.vx = 0;
        p.vy = 0;
        sim.setView({ x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 });
        const before = new Set(alive(sim, "pollen").map((c) => c.id));
        const ev = stepN(sim, 1);
        if (
          ev.some((e) => e.type === "colonyAttack" && e.kind === "pollen" && e.phase === "fire")
        ) {
          const angles: Array<number> = [];
          for (const c of alive(sim, "pollen")) {
            const a = Math.atan2(c.vy, c.vx);
            if (
              !before.has(c.id) &&
              len(c.x - boss.x, c.y - boss.y) < boss.r + c.r * 2 &&
              Math.abs(wrapAngle(a - Math.atan2(c.y - boss.y, c.x - boss.x))) < 0.05 &&
              Math.abs(len(c.vx, c.vy) - P * COLONY.pollenSpeed) < 2
            ) {
              angles.push(a);
            }
          }
          waves.push({ t: sim.time, angles });
        }
      }
      return waves;
    };
    const echoes0 = col.stats().echoes;
    fire(boss.r + p.r + 300, 600);
    expect(col.stats().echoes).toBe(echoes0);
    const d = 1150;
    const waves = fire(d, 900);
    expect(col.stats().echoes).toBeGreaterThan(echoes0);
    const half = (COLONY.pollenSector * p.r) / 2 / d + 1e-6;
    let pairs = 0;
    for (let i = 1; i < waves.length; i++) {
      const ring = waves[i - 1].angles;
      const echo = waves[i].angles;
      const gap = waves[i].t - waves[i - 1].t;
      if (echo.length === 0 || ring.length < COLONY.pollenFirstShots - 1 || gap > 1.5) {
        continue;
      }
      pairs++;
      expect(echo.length).toBeLessThan(ring.length);
      expect(gap).toBeGreaterThanOrEqual(COLONY.pollenEcho[0] - dt);
      expect(gap).toBeLessThanOrEqual(COLONY.pollenEcho[1] + dt);
      for (const a of echo) {
        expect(Math.abs(wrapAngle(a))).toBeLessThanOrEqual(half);
        const near = [...ring, ...echo]
          .filter((b) => b !== a)
          .reduce((m, b) => Math.min(m, Math.abs(wrapAngle(a - b))), Math.PI);
        expect(2 * d * Math.sin(near / 2)).toBeGreaterThan(pitch * 0.75);
        expect(2 * d * Math.sin(near / 2)).toBeLessThan(pitch * 1.6);
      }
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it("launches distant Pollen with her port off screen, and no such shot hurts before its own read", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    fightStarted(sim);
    const d = 1100;
    let shot: Creature | undefined;
    let tells = 0;
    for (let i = 0; i < 1200 && !shot; i++) {
      boss.x = -d / 2;
      boss.y = 0;
      p.x = boss.x + d;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
      sim.setView({ x: p.x - 300, y: p.y - 300, w: 600, h: 600 });
      const before = new Set(alive(sim, "pollen").map((c) => c.id));
      tells += stepN(sim, 1).filter(pollenTell).length;
      shot = alive(sim, "pollen").find((c) => !before.has(c.id));
    }
    expect(tells).toBeGreaterThan(0);
    expect(shot).toBeDefined();
    sim.godMode = false;
    p.invuln = 0;
    const capsid = p.capsid;
    const held: Array<SimEvent> = [];
    for (let i = 0; i < 30; i++) {
      sim.setView({ x: shot!.x - 300, y: shot!.y - 300, w: 600, h: 600 });
      p.x = shot!.x;
      p.y = shot!.y;
      p.vx = 0;
      p.vy = 0;
      held.push(...stepN(sim, 1));
    }
    expect(held.some((e) => e.type === "heldBack" && e.id === shot!.id)).toBe(true);
    expect(held.some((e) => e.type === "hit")).toBe(false);
    expect(p.capsid).toBe(capsid);
    let hit = false;
    for (let i = 0; i < 120 && !hit && shot!.alive; i++) {
      sim.setView({ x: shot!.x - 300, y: shot!.y - 300, w: 600, h: 600 });
      p.x = shot!.x;
      p.y = shot!.y;
      hit = stepN(sim, 1).some((e) => e.type === "hit");
    }
    expect(hit).toBe(true);
  });

  it("marks an off-screen shot bound for the swimmer at its own entry point, crediting only a clear mark", () => {
    const sim = colonySim();
    sim.godMode = true;
    const p = sim.player;
    fightStarted(sim);
    const col = colonyOf(sim.boss)!;
    let shot: Creature | undefined;
    for (let i = 0; i < 1800 && !shot; i++) {
      watchN(sim, 1);
      shot = alive(sim, "pollen").find((c) => c.age > 0.05 && c.lifetime > 3);
    }
    expect(shot).toBeDefined();
    const s = shot!;
    const ux = s.vx / len(s.vx, s.vy);
    const uy = s.vy / len(s.vx, s.vy);
    const ahead = len(s.vx, s.vy) * 2.2;
    const place = (zones: ReadonlyArray<{ x: number; y: number; r: number }>): ViewRect => {
      p.x = s.x + ux * ahead;
      p.y = s.y + uy * ahead;
      p.vx = 0;
      p.vy = 0;
      const v = { x: p.x - 300, y: p.y - 300, w: 600, h: 600 };
      sim.setView(v);
      sim.setControlZones(zones);
      return v;
    };
    sim.recueThreats();
    place([]);
    stepN(sim, 1);
    let v = place([]);
    stepN(sim, 1);
    const mark = col
      .railSources({ view: v, time: sim.time, creatureById: (id) => sim.creatureById(id) })
      .find((m) => m.id === s.id);
    expect(mark).toBeDefined();
    expect(mark!.kind).toBe("volley");
    const m = s.r * COLONY.viewInset;
    const onEdge =
      Math.min(
        Math.abs(mark!.x - (v.x + m)),
        Math.abs(mark!.x - (v.x + v.w - m)),
        Math.abs(mark!.y - (v.y + m)),
        Math.abs(mark!.y - (v.y + v.h - m)),
      ) < 1;
    expect(onEdge).toBe(true);
    expect(Math.abs((mark!.x - s.x) * uy - (mark!.y - s.y) * ux)).toBeLessThan(1);
    expect(mark!.eta).toBeCloseTo(len(mark!.x - s.x, mark!.y - s.y) / len(s.vx, s.vy), 2);
    const zx = (mark!.x - v.x) / v.w;
    const zy = (mark!.y - v.y) / v.h;
    sim.recueThreats();
    for (let i = 0; i < 80 && s.alive; i++) {
      v = place([{ x: zx, y: zy, r: 40 / v.w }]);
      stepN(sim, 1);
    }
    sim.setControlZones([]);
    sim.godMode = false;
    p.invuln = 0;
    sim.setPlayerRadius(8);
    p.x = s.x;
    p.y = s.y;
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "heldBack" && e.id === s.id)).toBe(true);
    expect(ev.some((e) => e.type === "hit")).toBe(false);
  });

  it("credits a rail mark only when the rail draws it alone: SLOP-19's pair that placeRail merges is held back", () => {
    const screen: ViewScreen = {
      w: 320,
      h: 694,
      dpr: 1,
      safe: { top: 0, right: 0, bottom: 0, left: 0 },
    };
    const W = 720;
    const H = (W * screen.h) / screen.w;
    const run = (spread: number) => {
      const sim = colonySim();
      sim.godMode = true;
      const boss = sim.bossCreature()!;
      const p = sim.player;
      const pair = railShots(sim, 2);
      boss.x = 450;
      boss.y = 900;
      boss.vx = 0;
      boss.vy = 0;
      p.x = 250;
      p.y = -800;
      p.vx = 0;
      p.vy = 0;
      const plain =
        TUNING.player.baseTopSpeed *
        Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
      pair.forEach((c, k) =>
        aimShot(c, p.x - 720, p.y + (k === 0 ? spread : -spread), 0, COLONY.pollenSpeed * plain),
      );
      sim.recueThreats();
      sim.godMode = false;
      p.invuln = 0;
      let merged = 0;
      let gap = 0;
      const ev: Array<SimEvent> = [];
      for (let i = 0; i < 160; i++) {
        const v = { x: p.x - W / 2, y: p.y - H / 2, w: W, h: H, screen };
        sim.setView(v);
        sim.step(dt, i < 60 ? idle : { moveX: -1, moveY: 0, lunge: false });
        ev.push(...sim.drainEvents());
        const { src, placed } = drawnRail(sim, v, screen);
        if (i === 0) {
          expect(src.length).toBe(2);
          gap = Math.abs(src[0].y - src[1].y) * (screen.h / H);
        }
        if (placed.some((q) => q.keys.length === 2)) {
          merged++;
        }
      }
      return { ev, gap, merged, ids: pair.map((c) => c.id) };
    };
    const pair = run(27.1125);
    expect(pair.gap).toBeGreaterThan(24);
    expect(pair.merged).toBeGreaterThanOrEqual(80);
    expect(pair.ev.some((e) => e.type === "heldBack" && pair.ids.includes(e.id))).toBe(true);
    expect(pair.ev.some((e) => e.type === "hit")).toBe(false);
    const apart = run(40);
    expect(apart.merged).toBe(0);
    expect(apart.ev.some((e) => e.type === "hit")).toBe(true);
  });

  it("credits a rail mark only where it is drawn: a mark the safe inset moves under a thumb is held back", () => {
    const screen: ViewScreen = {
      w: 694,
      h: 320,
      dpr: 1,
      safe: { top: 0, right: 47, bottom: 21, left: 47 },
    };
    const H = 720;
    const W = (H * screen.w) / screen.h;
    const z = screen.h / H;
    const thumb = { x: 182, y: 292, r: 18 };
    const run = (covered: boolean) => {
      const sim = colonySim();
      sim.godMode = true;
      const boss = sim.bossCreature()!;
      const p = sim.player;
      const [shot] = railShots(sim, 1);
      boss.x = -400;
      boss.y = 900;
      boss.vx = 0;
      boss.vy = 0;
      p.x = 300;
      p.y = -400;
      p.vx = 0;
      p.vy = 0;
      const plain =
        TUNING.player.baseTopSpeed *
        Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
      const speed = COLONY.pollenSpeed * plain;
      aimShot(shot, p.x, p.y + (screen.h - 250) / z + 1.6 * speed, -Math.PI / 2, speed);
      const v = { x: p.x - 150 / z, y: p.y - 250 / z, w: W, h: H, screen };
      const zones = covered
        ? [{ x: thumb.x / screen.w, y: thumb.y / screen.h, r: thumb.r / screen.w }]
        : [];
      sim.recueThreats();
      sim.godMode = false;
      p.invuln = 0;
      const ev: Array<SimEvent> = [];
      let raw: { x: number; y: number } | null = null;
      let drawn: { x: number; y: number } | null = null;
      for (let i = 0; i < 200; i++) {
        sim.setView(v);
        sim.setControlZones(zones);
        sim.step(dt, idle);
        ev.push(...sim.drainEvents());
        const { src, placed } = drawnRail(sim, v, screen);
        const m = src.find((q) => q.id === shot.id);
        if (m && !raw) {
          raw = { x: (m.x - v.x) * z, y: (m.y - v.y) * z };
          drawn = placed.find((q) => q.keys.includes(shot.id)) ?? null;
        }
      }
      return { ev, raw: raw!, drawn: drawn!, id: shot.id };
    };
    const held = run(true);
    expect(len(held.raw.x - thumb.x, held.raw.y - thumb.y)).toBeGreaterThan(thumb.r * 2);
    expect(Math.abs(held.raw.x - thumb.x)).toBeGreaterThan(thumb.r);
    expect(len(held.drawn.x - thumb.x, held.drawn.y - thumb.y)).toBeLessThan(thumb.r / 2);
    expect(held.ev.some((e) => e.type === "heldBack" && e.id === held.id)).toBe(true);
    expect(held.ev.some((e) => e.type === "hit")).toBe(false);
    expect(run(false).ev.some((e) => e.type === "hit")).toBe(true);
  });

  it("gives the mother herself no rail credit: the rail never draws her, so an off-screen touch is held back", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightStarted(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const a = Math.atan2(-boss.y, -boss.x);
    let v: ViewRect = { x: 0, y: 0, w: 600, h: 600 };
    sim.recueThreats();
    for (let i = 0; i < 120; i++) {
      p.x = boss.x + Math.cos(a) * (boss.r + 700);
      p.y = boss.y + Math.sin(a) * (boss.r + 700);
      p.vx = 0;
      p.vy = 0;
      v = { x: p.x - 300, y: p.y - 300, w: 600, h: 600 };
      sim.setView(v);
      stepN(sim, 1);
    }
    expect(
      boss.x + boss.r < v.x ||
        boss.x - boss.r > v.x + v.w ||
        boss.y + boss.r < v.y ||
        boss.y - boss.r > v.y + v.h,
    ).toBe(true);
    expect(boss.vx * (v.x + v.w / 2 - boss.x) + boss.vy * (v.y + v.h / 2 - boss.y)).toBeGreaterThan(
      0,
    );
    expect(
      colonyOf(sim.boss)!
        .railSources({ view: v, time: sim.time, creatureById: (id) => sim.creatureById(id) })
        .some((m) => m.id === boss.id),
    ).toBe(false);
    sim.godMode = false;
    p.invuln = 0;
    p.x = boss.x + Math.cos(a) * boss.r;
    p.y = boss.y + Math.sin(a) * boss.r;
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "heldBack" && e.id === boss.id)).toBe(true);
    expect(ev.some((e) => e.type === "hit")).toBe(false);
  });

  it("holds her touch until her own skin has been read: SLOP-19's unseen approach on seed 3 with two Flagella", () => {
    const sim = new Sim({ seed: 3, view: { x: 617.5, y: -611, w: 565, h: 1222 } });
    sim.clearCreatures();
    sim.graceEnabled = false;
    sim.setPlayerRadius(56.5);
    sim.applyMutation("flagella");
    sim.applyMutation("flagella");
    const p = sim.player;
    p.x = 900;
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.invuln = 0;
    sim.spawnBoss();
    const col = colonyOf(sim.boss)!;
    const budget = Math.max(COLONY.visibleBudget, reactionBudget(sim.threatHost().reversal));
    let cx = p.x;
    let cy = p.y;
    let short = 565;
    let seenAt = -1;
    let held = -1;
    let hit = -1;
    let readAt = -1;
    for (let i = 0; i < 240 && hit < 0; i++) {
      const m = sim.bossCreature()!;
      const fixed = col.viewShort();
      const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, fixed);
      const tx = p.x + p.vx * 0.18;
      const ty = p.y + p.vy * 0.18;
      const ease = 1 - Math.exp(-7 * dt);
      cx += (tx + (m.x - tx) * k - cx) * ease;
      cy += (ty + (m.y - ty) * k - cy) * ease;
      short = Math.exp(Math.log(short) + Math.log(fixed / short) * (1 - Math.exp(-2.4 * dt)));
      const v = {
        x: cx - short / 2,
        y: cy - (short * 844) / 780,
        w: short,
        h: (short * 844) / 390,
      };
      sim.setView(v);
      const [sx, sy, sr] = i <= 26 ? [50, 422, 68] : [94, 683, 68];
      const z = { x: sx / 390, y: sy / 844, r: sr / 390 };
      sim.setControlZones([z]);
      const a = Math.atan2(p.y - m.y, p.x - m.x);
      const rx = m.x + Math.cos(a) * m.r;
      const ry = m.y + Math.sin(a) * m.r;
      const read =
        inside(v, rx, ry) && len(rx - v.x - z.x * v.w, ry - v.y - z.y * v.h) >= z.r * v.w;
      seenAt = read ? (seenAt < 0 ? i : seenAt) : -1;
      sim.step(dt, { moveX: -1, moveY: 0, lunge: false });
      for (const e of sim.drainEvents()) {
        if (e.type === "heldBack" && e.id === m.id && held < 0) {
          held = i;
        }
        if (e.type === "hit" && e.byId === m.id) {
          hit = i;
          readAt = seenAt;
        }
      }
    }
    expect(held).toBeGreaterThan(0);
    expect(hit).toBeGreaterThan(held);
    expect(readAt).toBeGreaterThan(20);
    expect((hit - readAt + 1) * dt).toBeGreaterThanOrEqual(budget);
  });

  it("throws the next set a short beat after the last seed clears, never while one is alive and never on a fixed rhythm", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightStarted(sim);
    const bearing = openWater(sim);
    const p = sim.player;
    const landed: Array<number> = [];
    const sets: Array<number> = [];
    let left = 0;
    let clearedAt = -1;
    const waits: Array<number> = [];
    const apart: Array<number> = [];
    for (let i = 0; i < 60 * 60 && sets.length < 5; i++) {
      openWater(sim, bearing);
      const n = landed.map((id) => sim.creatureById(id)).find((c) => c && c.alive);
      if (n) {
        p.x = n.x;
        p.y = n.y;
      }
      watch(sim);
      for (const e of stepN(sim, 1)) {
        if (e.type === "partSet") {
          const t = sim.time;
          if (sets.length > 0) {
            expect(clearedAt).toBeGreaterThan(0);
            expect(t - clearedAt).toBeGreaterThanOrEqual(COLONY.setPause - dt);
            waits.push(t - clearedAt);
            apart.push(t - sets.at(-1)!);
          }
          sets.push(t);
          left = e.size;
          clearedAt = -1;
        }
        if (e.type === "partLand") {
          landed.push(e.id);
        }
        if (e.type === "partEnd" && --left === 0) {
          clearedAt = sim.time;
        }
      }
    }
    expect(sets.length).toBe(5);
    expect(Math.min(...apart)).toBeLessThan(5);
    expect([...waits].sort((a, b) => a - b)[Math.floor(waits.length / 2)]).toBeLessThan(1.5);
  });

  it("leads each set with one pattern, never the same lead a fourth time running, keeps the Lash lesson and Bloom's weave clear, and .90 s from a throw to any new Pollen fire", () => {
    for (const seed of [3, 5, 9]) {
      const sim = colonySim([], seed);
      sim.godMode = true;
      const col = colonyOf(sim.boss)!;
      const boss = sim.bossCreature()!;
      fightStarted(sim);
      const p = sim.player;
      const rest = new Map<number, number>();
      const sets: Array<number> = [];
      const fires: Array<number> = [];
      const volleys: Array<{ tell: number; fire: number }> = [];
      const leads: Array<{ lead: string | null; phase: number }> = [];
      let lessonFrom = -1;
      let lessonOver = false;
      const lessonOthers: Array<string> = [];
      const overlap: Array<string> = [];
      for (let i = 0; i < 60 * 300 && !boss.edible; i++) {
        const ready = [...rest].find(([id, at]) => {
          const n = sim.creatureById(id);
          return n && n.alive && sim.time - at >= 0.6;
        });
        if (ready && i % 40 === 0) {
          const n = sim.creatureById(ready[0])!;
          p.x = n.x;
          p.y = n.y;
        }
        const out = col.lashView(sim.time) !== null;
        for (const e of stepN(sim, 1)) {
          if (e.type === "partSet") {
            sets.push(sim.time);
          }
          if (e.type === "partLand") {
            rest.set(e.id, sim.time);
          }
          if (e.type === "colonyAttack" && e.kind === "pollen" && e.phase === "fire") {
            fires.push(sim.time);
          }
          if (
            e.type === "colonyAttack" &&
            e.kind === "pollen" &&
            e.phase === "tell" &&
            fires.at(-1) !== sim.time
          ) {
            volleys.push({ tell: sim.time, fire: sim.time + e.lead });
          }
          if (e.type === "colonyAttack" && e.phase === "tell") {
            if (e.kind === "lash" && col.phase() === 1 && lessonFrom < 0) {
              lessonFrom = sim.time;
            } else if (lessonFrom >= 0 && !lessonOver) {
              lessonOthers.push(e.kind);
            }
            if (out && col.phase() === 2 && e.kind !== "lash") {
              overlap.push(e.kind);
            }
          }
        }
        if (lessonFrom >= 0 && !lessonOver && col.lashView(sim.time) === null) {
          lessonOver = true;
        }
        const seen = col.leadsSeen();
        if (seen.length > leads.length) {
          leads.push({ lead: seen.at(-1)!, phase: col.phase() });
        }
      }
      expect(boss.edible).toBe(true);
      for (const t of sets) {
        for (const v of volleys) {
          if (v.tell > t) {
            expect(v.fire - t).toBeGreaterThanOrEqual(COLONY.pollenAfterSet - dt / 2);
          }
        }
      }
      for (let k = 3; k < leads.length; k++) {
        const run = leads.slice(k - 3, k + 1).map((l) => l.lead);
        expect(run[0] !== null && run.every((l) => l === run[0])).toBe(false);
      }
      expect(leads.some((l) => l.phase === 0 && l.lead === "pollen")).toBe(true);
      expect(lessonOthers).toEqual([]);
      expect(overlap.filter((k) => k !== "pollen")).toEqual([]);
    }
  });

  it("replays SLOP-19's e42fb30 timing run at 20 and 60 Hz: never tosses on a Pollen release tick and starts nothing in the .95 s after a set clears", () => {
    const quiet = COLONY.setPause + COLONY.tossHold;
    for (const hz of [20, 60]) {
      for (let seed = 1; seed <= 8; seed++) {
        const sim = new Sim({ seed, view: { x: -320, y: -640, w: 640, h: 1280 } });
        const p = sim.player;
        sim.clearCreatures();
        sim.graceEnabled = false;
        sim.setPlayerRadius(57.5);
        sim.spawnBoss();
        sim.drainEvents();
        const m = sim.bossCreature()!;
        const col = colonyOf(sim.boss)!;
        sim.setControlZones([
          { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
          { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
        ]);
        sim.setTouchInput(true);
        let clear = -100;
        let remaining = 0;
        let dir = 0;
        const sets: Array<number> = [];
        const fires: Array<number> = [];
        const early: Array<string> = [];
        for (let i = 0; i < hz * 175 && !m.edible && p.alive; i++) {
          p.capsid = 3;
          const w = col.viewShort();
          const h = (w * 844) / 390;
          const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, w);
          sim.setView({ x: p.x + (m.x - p.x) * k - w / 2, y: p.y + (m.y - p.y) * k - h / 2, w, h });
          if (i % Math.round(0.1 * hz) === 0) {
            const near = seeds(sim).sort(
              (a, z) => len(a.x - p.x, a.y - p.y) - len(z.x - p.x, z.y - p.y),
            )[0];
            const gap = len(p.x - m.x, p.y - m.y) - m.r - p.r;
            dir = near
              ? Math.atan2(near.y - p.y, near.x - p.x)
              : Math.atan2(m.y - p.y, m.x - p.x) + (gap > 300 ? 0 : gap < 150 ? 1.9 : 1.48);
          }
          sim.step(1 / hz, { moveX: Math.cos(dir), moveY: Math.sin(dir), lunge: false });
          const ev = sim.drainEvents();
          const t = sim.time;
          const fired = ev.some(
            (e) => e.type === "colonyAttack" && e.kind === "pollen" && e.phase === "fire",
          );
          for (const e of ev) {
            if (e.type === "partSet") {
              sets.push(t);
              remaining = e.size;
            }
            if (e.type === "partEnd" && --remaining === 0) {
              clear = t;
            }
            const start =
              (e.type === "colonyAttack" &&
                e.phase === "tell" &&
                !(e.kind === "pollen" && fired)) ||
              (e.type === "bossTelegraph" && e.kind === "surge");
            if (start && t - clear < quiet - 1e-6) {
              early.push(`${hz} Hz seed ${seed} t ${t.toFixed(2)} ${e.type}`);
            }
          }
          if (fired) {
            fires.push(t);
          }
        }
        expect(m.edible).toBe(true);
        expect(fires.filter((f) => sets.some((t) => Math.abs(t - f) < 1e-9))).toEqual([]);
        expect(early).toEqual([]);
      }
    }
  });

  it("teaches the Lash alone as Split's first lead and lays each set under her held-stick catch proof, on SLOP-19's replay pilot", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    let proven = 0;
    let placed = 0;
    let blind = 0;
    for (let seed = 1; seed <= 8; seed++) {
      let placedHere = 0;
      const sim = new Sim({ seed, view: { x: -320, y: -640, w: 640, h: 1280 } });
      const p = sim.player;
      sim.clearCreatures();
      sim.graceEnabled = false;
      sim.setPlayerRadius(57.5);
      sim.spawnBoss();
      sim.drainEvents();
      const m = sim.bossCreature()!;
      const col = colonyOf(sim.boss)!;
      sim.setControlZones([
        { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
        { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
      ]);
      sim.setTouchInput(true);
      let dir = 0;
      let lesson = 0;
      const during: Array<string> = [];
      const leads: Array<{ lead: string | null; phase: number }> = [];
      for (let i = 0; i < 60 * 175 && !m.edible && p.alive; i++) {
        p.capsid = 3;
        const w = col.viewShort();
        const h = (w * 844) / 390;
        const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, w);
        sim.setView({ x: p.x + (m.x - p.x) * k - w / 2, y: p.y + (m.y - p.y) * k - h / 2, w, h });
        if (i % 6 === 0) {
          const near = seeds(sim).sort(
            (a, z) => len(a.x - p.x, a.y - p.y) - len(z.x - p.x, z.y - p.y),
          )[0];
          const gap = len(p.x - m.x, p.y - m.y) - m.r - p.r;
          dir = near
            ? Math.atan2(near.y - p.y, near.x - p.x)
            : Math.atan2(m.y - p.y, m.x - p.x) + (gap > 300 ? 0 : gap < 150 ? 1.9 : 1.48);
        }
        const before = col.lashView(sim.time);
        sim.step(dt, { moveX: Math.cos(dir), moveY: Math.sin(dir), lunge: false });
        const after = col.lashView(sim.time);
        const out =
          before !== null &&
          after !== null &&
          after.id === lesson &&
          !after.cancelled &&
          after.phase !== "reel";
        for (const e of sim.drainEvents()) {
          if (e.type === "partSet") {
            for (const q of e.parts) {
              placed++;
              placedHere++;
              proven += col.catchProof(sim.bossHost(), q.id) ? 1 : 0;
            }
          }
          if (e.type === "colonyAttack" && e.phase === "tell") {
            if (e.kind === "lash" && col.phase() === 1 && lesson === 0) {
              lesson = after?.id ?? 1;
            } else if (out) {
              during.push(e.kind);
            }
          }
        }
        const seen = col.leadsSeen();
        if (seen.length > leads.length) {
          leads.push({ lead: seen.at(-1)!, phase: col.phase() });
        }
      }
      expect(m.edible).toBe(true);
      expect(col.stats().proven + col.stats().blind).toBe(placedHere);
      blind += col.stats().blind;
      expect(leads.find((l) => l.phase === 1 && l.lead !== null)?.lead).toBe("lash");
      expect(during).toEqual([]);
    }
    expect(proven / placed).toBeGreaterThan(0.7);
    expect(blind / placed).toBeLessThan(0.2);
  });

  it("keeps the next catch provable before the seed expires when she starts an attack, on SLOP-19's window replay (seed 8, fixed stick, 20 Hz)", () => {
    const sim = new Sim({ seed: 8, view: { x: -320, y: -640, w: 640, h: 1280 } });
    const p = sim.player;
    sim.clearCreatures();
    sim.graceEnabled = false;
    sim.setPlayerRadius(57.5);
    sim.spawnBoss();
    sim.drainEvents();
    const m = sim.bossCreature()!;
    const col = colonyOf(sim.boss)!;
    sim.setControlZones([
      { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
      { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
    ]);
    sim.setTouchInput(true);
    let dir = 0;
    let starts = 0;
    const landed = new Map<number, { x: number; y: number }>();
    const broke: Array<string> = [];
    for (let i = 0; i < 20 * 53; i++) {
      p.capsid = 3;
      const w = col.viewShort();
      const h = (w * 844) / 390;
      const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, w);
      sim.setView({ x: p.x + (m.x - p.x) * k - w / 2, y: p.y + (m.y - p.y) * k - h / 2, w, h });
      if (i % 8 === 0) {
        const near = seeds(sim)
          .flatMap((q) => landed.get(q.id) ?? [])
          .sort((a, z) => len(a.x - p.x, a.y - p.y) - len(z.x - p.x, z.y - p.y))[0];
        const gap = len(p.x - m.x, p.y - m.y) - m.r - p.r;
        dir = near
          ? Math.atan2(near.y - p.y, near.x - p.x)
          : Math.atan2(m.y - p.y, m.x - p.x) + (gap > 300 ? 0 : gap < 150 ? 1.9 : 1.48);
      }
      const before = col.catchProof(sim.bossHost());
      sim.step(0.05, { moveX: 0.6 * Math.cos(dir), moveY: 0.6 * Math.sin(dir), lunge: false });
      for (const e of sim.drainEvents()) {
        if (e.type === "partLand") {
          landed.set(e.id, { x: e.x, y: e.y });
        }
        if (e.type === "colonyAttack" && e.phase === "tell" && before === true) {
          starts++;
          if (col.catchProof(sim.bossHost()) === false) {
            broke.push(`${sim.time.toFixed(2)} ${e.kind}`);
          }
        }
      }
    }
    expect(starts).toBeGreaterThan(20);
    expect(broke).toEqual([]);
  });

  it("cannot be stalled by full-speed rim laps from her spawn: she commits, attacks and throws at both radii", () => {
    const dish = stageById("dish") as { arenaRadius: number };
    const was = dish.arenaRadius;
    onTestFinished(() => {
      dish.arenaRadius = was;
    });
    for (const R of [was, 1300]) {
      dish.arenaRadius = R;
      const sim = new Sim({ seed: 5, view: { x: -360, y: -780, w: 720, h: 1558 } });
      sim.clearCreatures();
      sim.graceEnabled = false;
      sim.setPlayerRadius(57.5);
      sim.godMode = true;
      const p = sim.player;
      const lap = sim.arenaR - p.r - 30;
      p.x = lap;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
      sim.spawnBoss();
      const col = colonyOf(sim.boss)!;
      const t0 = sim.time;
      let cx = p.x;
      let cy = p.y;
      let short = 720;
      let sets = 0;
      let fires = 0;
      let firstSet = -1;
      let near = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 60 * 30; i++) {
        const m = sim.bossCreature()!;
        const fixed = col.viewShort();
        const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, fixed);
        const ease = 1 - Math.exp(-7 * dt);
        cx += (p.x + p.vx * 0.18 + (m.x - p.x) * k - cx) * ease;
        cy += (p.y + p.vy * 0.18 + (m.y - p.y) * k - cy) * ease;
        short = Math.exp(Math.log(short) + Math.log(fixed / short) * (1 - Math.exp(-2.4 * dt)));
        sim.setView({
          x: cx - short / 2,
          y: cy - (short * 844) / 780,
          w: short,
          h: (short * 844) / 390,
        });
        const r = len(p.x, p.y) || 1;
        const ux = p.x / r;
        const uy = p.y / r;
        const mx = -uy + (ux * (lap - r)) / 60;
        const my = ux + (uy * (lap - r)) / 60;
        const ml = len(mx, my);
        sim.step(dt, { moveX: mx / ml, moveY: my / ml, lunge: false });
        near = Math.min(near, len(p.x - m.x, p.y - m.y) - m.r - p.r);
        for (const e of sim.drainEvents()) {
          if (e.type === "partSet") {
            sets++;
            if (firstSet < 0) {
              firstSet = sim.time - t0;
            }
          }
          if (e.type === "colonyAttack" && e.phase === "fire") {
            fires++;
          }
        }
      }
      expect(len(p.vx, p.vy)).toBeGreaterThan(0.9 * topSpeed(p.r, sim.stats));
      expect(near).toBeGreaterThan(220);
      expect(firstSet).toBeGreaterThan(0);
      expect(firstSet).toBeLessThanOrEqual(COLONY.arriveMax + COLONY.firstSet + 1);
      expect(sets).toBeGreaterThanOrEqual(2);
      expect(fires).toBeGreaterThan(0);
    }
  });

  it("holds back a hit from a shot that was never cued and lands one that was", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightStarted(sim);
    let shot: Creature | undefined;
    for (let i = 0; i < 1200 && !shot; i++) {
      watchN(sim, 1);
      shot = alive(sim, "pollen").find((c) => c.age > 0.2 && c.lifetime > 1.2);
    }
    expect(shot).toBeDefined();
    sim.godMode = false;
    const p = sim.player;
    p.invuln = 0;
    sim.recueThreats();
    const capsid = p.capsid;
    const held: Array<SimEvent> = [];
    for (let i = 0; i < 5; i++) {
      sim.setView({ x: shot!.x + 3000, y: shot!.y + 3000, w: 300, h: 300 });
      p.x = shot!.x;
      p.y = shot!.y;
      p.vx = 0;
      p.vy = 0;
      held.push(...stepN(sim, 1));
    }
    expect(held.some((e) => e.type === "heldBack" && e.id === shot!.id)).toBe(true);
    expect(held.some((e) => e.type === "hit")).toBe(false);
    expect(p.capsid).toBe(capsid);
    let hit = false;
    for (let i = 0; i < 120 && !hit && shot!.alive; i++) {
      sim.setView({ x: shot!.x - 400, y: shot!.y - 400, w: 800, h: 800 });
      p.x = shot!.x;
      p.y = shot!.y;
      hit = stepN(sim, 1).some((e) => e.type === "hit");
    }
    expect(hit).toBe(true);
  });

  it("the flip cancels her unfired attacks and fades shots in flight unless fading is switched off", () => {
    expect(new Sim({ seed: 1 }).fadeShots).toBe(true);
    for (const fade of [false, true]) {
      const sim = colonySim();
      sim.godMode = true;
      sim.fadeShots = fade;
      const boss = sim.bossCreature()!;
      fightStarted(sim);
      let guard = 0;
      while (!boss.edible && guard++ < 60) {
        watchN(sim, 30);
        const s = seeds(sim)[0];
        if (s) {
          sim.player.x = s.x;
          sim.player.y = s.y;
          watchN(sim, 1);
        }
        if (alive(sim, "pollen").length > 0 && seeds(sim).length > 0 && !boss.edible) {
          const r = boss.r * boss.r;
          if (r < sim.player.r * sim.player.r * 1.08) {
            break;
          }
        }
      }
      while (!boss.edible) {
        const s = seeds(sim)[0];
        if (!s) {
          watchN(sim, 1);
          continue;
        }
        const inFlight = alive(sim, "pollen").length;
        sim.player.x = s.x;
        sim.player.y = s.y;
        const ev = watchN(sim, 1);
        if (boss.edible) {
          const after = alive(sim, "pollen").length;
          if (fade) {
            expect(after).toBe(0);
          } else if (inFlight > 0) {
            expect(after).toBeGreaterThan(0);
          }
          expect(alive(sim, "daughter").every((d) => !d.alive || d.telegraph === 0)).toBe(true);
          expect(ev.some((e) => e.type === "bossEdible" && e.edible)).toBe(true);
        }
      }
      const later = watchN(sim, 90);
      expect(later.some((e) => e.type === "colonyAttack" && e.phase !== "cancel")).toBe(false);
      expect(colonyOf(sim.boss)?.volleyView(sim.time)).toBeNull();
      expect(colonyOf(sim.boss)?.lashView(sim.time)).toBeNull();
    }
  });

  it("disarms her shots on the step she turns edible, before the flip settles", () => {
    const sim = colonySim();
    sim.godMode = true;
    sim.fadeShots = false;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const p = sim.player;
    let pair: Array<Creature> = [];
    for (let i = 0; i < 1800 && pair.length < 2; i++) {
      watchN(sim, 1);
      pair = alive(sim, "pollen")
        .filter((c) => c.lifetime > 2.3)
        .slice(0, 2);
    }
    expect(pair).toHaveLength(2);
    const [a, b] = pair;
    const look = (): void => {
      sim.setView({ x: boss.x - 1400, y: boss.y - 1400, w: 2800, h: 2800 });
    };
    for (let i = 0; i < 80 || (i < 140 && len(b.x - boss.x, b.y - boss.y) < boss.r * 2 + 20); i++) {
      look();
      stepN(sim, 1);
    }
    expect(len(b.x - boss.x, b.y - boss.y)).toBeGreaterThan(boss.r * 2 + 20);
    const touch = (c: Creature): Array<SimEvent> => {
      look();
      p.x = c.x;
      p.y = c.y;
      p.vx = 0;
      p.vy = 0;
      return stepN(sim, 1);
    };
    sim.godMode = false;
    p.invuln = 0;
    expect(touch(a).some((e) => e.type === "hit")).toBe(true);
    p.invuln = 0;
    p.lungeInvuln = 0;
    sim.setPlayerRadius(boss.r + 1);
    expect(b.alive).toBe(true);
    const ev = touch(b);
    expect(ev.some((e) => e.type === "bossEdible" && e.edible)).toBe(true);
    expect(ev.some((e) => e.type === "hit")).toBe(false);
  });

  it("sizes her nurse pods once from the player at Split, red at launch and never chasing growth", () => {
    const sim = colonySim();
    sim.godMode = true;
    let rSplit = 0;
    for (let i = 0; i < 40 && rSplit === 0; i++) {
      if (catchOne(sim).some((e) => e.type === "bossSplit")) {
        rSplit = sim.player.r;
      }
    }
    expect(rSplit).toBeGreaterThan(0);
    const bearing = openWater(sim);
    const sizes: Array<number> = [];
    let grown = false;
    for (let i = 0; i < 1800 && sizes.length < 2; i++) {
      openWater(sim, bearing);
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "pod" && e.phase === "fire") {
          const pod = sim.creatureById(e.id)!;
          expect(pod.r).toBeGreaterThan(sim.edibleRadius());
          sizes.push(pod.r);
          if (!grown) {
            grown = true;
            sim.setPlayerRadius(sim.player.r + 3);
          }
        }
      }
    }
    expect(sizes).toHaveLength(2);
    for (const r of sizes) {
      expect(r).toBeCloseTo(rSplit * COLONY.nurseRatio, 6);
    }
  });

  it("an attached nurse is a pose, not a collider, and a green nurse never fires", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const col = colonyOf(sim.boss)!;
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const bearing = openWater(sim);
    let pod: Creature | undefined;
    for (let i = 0; i < 1800 && !pod; i++) {
      openWater(sim, bearing);
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "pod" && e.phase === "tell") {
          pod = sim.creatureById(e.id);
        }
      }
    }
    expect(pod).toBeDefined();
    expect(col.intangible(pod!)).toBe(true);
    sim.setPlayerRadius(Math.min(pod!.r * 1.3, boss.r - 4));
    sim.player.x = pod!.x;
    sim.player.y = pod!.y;
    const touch = stepN(sim, 1);
    expect(touch.some((e) => e.type === "eat" && e.id === pod!.id)).toBe(false);
    expect(pod!.alive).toBe(true);
    const fans: Array<SimEvent> = [];
    let launched = false;
    for (let i = 0; i < 600 && pod!.alive; i++) {
      const away = Math.atan2(boss.y - pod!.y, boss.x - pod!.x);
      sim.player.x = boss.x + Math.cos(away) * (boss.r + 600);
      sim.player.y = boss.y + Math.sin(away) * (boss.r + 600);
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.id === pod!.id && e.kind === "fan") {
          fans.push(e);
        }
        if (e.type === "colonyAttack" && e.id === pod!.id && e.phase === "fire") {
          launched = true;
          expect(col.intangible(pod!)).toBe(false);
        }
      }
    }
    expect(launched).toBe(true);
    expect(fans).toHaveLength(0);
  });

  it("a fan primes for its own wind-up and its shots borrow only that priming", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightStarted(sim);
    const p = sim.player;
    const bearing = openWater(sim);
    const wide = (): void => {
      sim.setView({ x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 });
    };
    let tellAt = -1;
    let parent = 0;
    let firedAt = -1;
    for (let i = 0; i < 2400 && firedAt < 0; i++) {
      openWater(sim, bearing);
      wide();
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "fan" && e.phase === "tell") {
          tellAt = sim.time;
          parent = e.id;
          expect(e.lead).toBeCloseTo(COLONY.fanWind, 1);
        }
        if (
          e.type === "colonyAttack" &&
          e.kind === "fan" &&
          e.phase === "fire" &&
          e.id === parent
        ) {
          firedAt = sim.time;
        }
      }
    }
    expect(firedAt).toBeGreaterThan(0);
    expect(firedAt - tellAt).toBeGreaterThanOrEqual(COLONY.fanWind - dt);
    const shot = alive(sim, "pollen").find((c) => c.age <= 2 * dt);
    expect(shot).toBeDefined();
    sim.godMode = false;
    p.invuln = 0;
    sim.setPlayerRadius(8);
    p.x = shot!.x;
    p.y = shot!.y;
    p.vx = 0;
    p.vy = 0;
    wide();
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "heldBack" && e.id === shot!.id)).toBe(true);
    expect(ev.some((e) => e.type === "hit")).toBe(false);
  });

  it("a shot that stays under a control zone earns no warning credit", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightStarted(sim);
    const p = sim.player;
    let shot: Creature | undefined;
    for (let i = 0; i < 1800 && !shot; i++) {
      watchN(sim, 1);
      shot = alive(sim, "pollen").find((c) => c.age > 0.05 && c.lifetime > 2.2);
    }
    expect(shot).toBeDefined();
    const v = { x: shot!.x - 1400, y: shot!.y - 1400, w: 2800, h: 2800 };
    const cx = shot!.x + Math.cos(shot!.heading) * 140;
    const cy = shot!.y + Math.sin(shot!.heading) * 140;
    sim.setView(v);
    sim.setControlZones([{ x: (cx - v.x) / v.w, y: (cy - v.y) / v.h, r: 420 / v.w }]);
    sim.recueThreats();
    for (let i = 0; i < 90; i++) {
      p.x = shot!.x + 600;
      p.y = shot!.y + 600;
      stepN(sim, 1);
    }
    expect(len(shot!.x - cx, shot!.y - cy)).toBeLessThan(420);
    sim.godMode = false;
    p.invuln = 0;
    sim.setPlayerRadius(8);
    p.x = shot!.x;
    p.y = shot!.y;
    p.vx = 0;
    p.vy = 0;
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "heldBack" && e.id === shot!.id)).toBe(true);
    expect(ev.some((e) => e.type === "hit")).toBe(false);
  });

  it("starts no tell whose origin is only a sliver at the side of the screen", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const pollenTells = (inset: number, frames: number): number => {
      let n = 0;
      for (let i = 0; i < frames; i++) {
        const p = sim.player;
        const d = len(boss.x, boss.y) || 1;
        const ux = -boss.x / d;
        const uy = -boss.y / d;
        p.x = boss.x + ux * (boss.r + 320);
        p.y = boss.y + uy * (boss.r + 320);
        p.vx = 0;
        p.vy = 0;
        const sx = boss.x + ux * boss.r;
        const sy = boss.y + uy * boss.r;
        const w = 1400;
        const h = 1400;
        const right = Math.abs(ux) >= Math.abs(uy);
        const vx = right ? (ux > 0 ? sx - inset : sx + inset - w) : p.x - w / 2;
        const vy = right ? p.y - h / 2 : uy > 0 ? sy - inset : sy + inset - h;
        sim.setView({ x: vx, y: vy, w, h });
        n += stepN(sim, 1).filter(pollenTell).length;
      }
      return n;
    };
    expect(pollenTells(-6, 600)).toBe(0);
    expect(pollenTells(60, 300)).toBeGreaterThan(0);
  });

  it("a Surge waits for a readable shoulder and hits only on its own fresh clock", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const p = sim.player;
    const surges = (covered: boolean, frames: number): number => {
      let n = 0;
      for (let i = 0; i < frames; i++) {
        const d = len(p.x - boss.x, p.y - boss.y) || 1;
        const ux = (p.x - boss.x) / d;
        const uy = (p.y - boss.y) / d;
        p.x = boss.x + ux * (boss.r + 200);
        p.y = boss.y + uy * (boss.r + 200);
        p.vx = 0;
        p.vy = 0;
        const v = { x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 };
        sim.setView(v);
        const sx = boss.x + ux * boss.r;
        const sy = boss.y + uy * boss.r;
        sim.setControlZones(
          covered ? [{ x: (sx - v.x) / v.w, y: (sy - v.y) / v.h, r: 160 / v.w }] : [],
        );
        for (const e of stepN(sim, 1)) {
          if (e.type === "bossTelegraph" && e.kind === "surge") {
            n++;
          }
        }
        if (!covered && n > 0) {
          return n;
        }
      }
      return n;
    };
    expect(surges(true, 900)).toBe(0);
    expect(surges(false, 900)).toBeGreaterThan(0);
    stepN(sim, 12);
    sim.godMode = false;
    p.invuln = 0;
    p.x = boss.x;
    p.y = boss.y;
    p.vx = 0;
    p.vy = 0;
    const ev = stepN(sim, 1);
    expect(ev.some((e) => e.type === "heldBack" && e.id < 0)).toBe(true);
    expect(ev.some((e) => e.type === "hit")).toBe(false);
  });

  it("keeps the Lash for Split and Bloom and warns for its full charge before it sweeps", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const charges: Array<{ t: number; lead: number; phase: number }> = [];
    const fires: Array<number> = [];
    let guard = 0;
    while (!boss.edible && guard++ < 4000) {
      const s = seeds(sim)[0];
      if (s && guard % 40 === 0) {
        sim.player.x = s.x;
        sim.player.y = s.y;
      }
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "charge") {
          charges.push({ t: sim.time, lead: e.lead, phase: col.phase() });
        }
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "fire") {
          fires.push(sim.time);
        }
      }
    }
    expect(charges.length).toBeGreaterThan(0);
    for (const c of charges) {
      expect(c.phase).toBeGreaterThanOrEqual(1);
      expect(c.lead).toBeGreaterThanOrEqual(COLONY.lashLive - COLONY.lashPayout - 1e-6);
    }
    for (const f of fires) {
      const c = charges.filter((x) => x.t <= f).pop()!;
      expect(f - c.t).toBeGreaterThanOrEqual(c.lead - 1e-6);
    }
  });

  it("throws from her near side: 0.40-1.55 plain off her skin, first near the swimmer's way in, then 0.45-0.65 swims apart", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    const swim = topSpeed(p.r, sim.stats);
    fightStarted(sim);
    const bearing = openWater(sim);
    const lo = Math.max(COLONY.landGap[0] * plain, p.r * 1.5 + 40);
    const hi = COLONY.landGap[1] * plain;
    let sets = 0;
    let first: {
      x: number;
      y: number;
      face: number;
      ri: number;
      bx: number;
      by: number;
    } | null = null;
    const ends: Array<{ x: number; y: number; a: number; dir: number }> = [];
    const chord = (q: { x: number; y: number }, n: Creature): boolean => {
      const d = len(n.x - q.x, n.y - q.y);
      return d >= COLONY.seedChord[0] * swim - 3 && d <= COLONY.seedChord[1] * swim + 3;
    };
    for (let i = 0; i < 3600 && sets < 6; i++) {
      openWater(sim, bearing);
      for (const e of watchN(sim, 1)) {
        if (e.type === "partSet") {
          const ri = boss.r + Math.min(hi, Math.max(lo, len(p.x - boss.x, p.y - boss.y) - boss.r));
          const face = Math.atan2(p.y - boss.y, p.x - boss.x);
          first = { x: p.x, y: p.y, face, ri, bx: boss.x, by: boss.y };
          ends.length = 0;
          sets++;
        }
        if (e.type === "partLand" && first) {
          expect(e.skinGap).toBeGreaterThanOrEqual(lo - 30);
          expect(e.skinGap).toBeLessThanOrEqual(hi + 30);
          const n = sim.creatureById(e.id)!;
          const a = Math.atan2(n.y - boss.y, n.x - boss.x);
          expect(Math.abs(wrapAngle(a - first.face))).toBeLessThanOrEqual(COLONY.seedArc + 0.15);
          expect(len(n.x - first.x, n.y - first.y)).toBeGreaterThan(p.r + n.r);
          const at = Math.atan2(n.y - first.by, n.x - first.bx);
          if (n.slot === 0) {
            const ix = first.bx + Math.cos(first.face) * first.ri;
            const iy = first.by + Math.sin(first.face) * first.ri;
            expect(len(n.x - ix, n.y - iy)).toBeLessThanOrEqual(COLONY.firstReach[1] * swim + 30);
            ends.push({ x: n.x, y: n.y, a: at, dir: 0 });
          } else if (n.slot === 1) {
            expect(ends.length).toBe(1);
            expect(chord(ends[0], n)).toBe(true);
            const dir = Math.sign(wrapAngle(at - ends[0].a));
            ends.push({ ...ends[0], dir: -dir });
            ends[0] = { x: n.x, y: n.y, a: at, dir };
          } else {
            const end = ends.findIndex(
              (q) => chord(q, n) && Math.sign(wrapAngle(at - q.a)) === q.dir,
            );
            expect(end).toBeGreaterThanOrEqual(0);
            ends[end] = { x: n.x, y: n.y, a: at, dir: ends[end].dir };
          }
        }
      }
    }
    expect(sets).toBe(6);
  });

  it("never brings a seed to rest under a thumb: SLOP-19's side-stick path, replayed on seeds 12, 19, 63, 35, 1, 14, 37 and 13", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const steer =
      "UVVWWWWWWVVVWWXXACCBWWEFFFFFFFGGHHHHHMNNNNNNNNNNOTUUUUUVVWWWUNNMLLLLMWWWWWWWWWAGKFDDDPPPPOOOJNNNMLFFGGGABUUUUUTWVWWWWVVSPPOOJJJKOOJIIIWVVVVVVWWWWVOOOOONNNL";
    const dish = stageById("dish") as { arenaRadius: number };
    const was = dish.arenaRadius;
    dish.arenaRadius = 1300;
    onTestFinished(() => {
      dish.arenaRadius = was;
    });
    const zones = [
      { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
      { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
    ];
    let handled = 0;
    for (const seed of [12, 19, 63, 35, 1, 14, 37, 13]) {
      const sim = new Sim({
        seed,
        view: { x: -320, y: -640, w: 640, h: 1280 },
      });
      sim.clearCreatures();
      sim.setPlayerRadius(57.5);
      sim.spawnBoss();
      sim.setControlZones(zones);
      sim.godMode = true;
      const p = sim.player;
      let cx = p.x;
      let cy = p.y;
      let short = 575;
      const seedR = p.r * COLONY.seedRatio * 1.08;
      let lands = 0;
      for (let i = 0; i < steer.length * 18 && p.alive; i++) {
        const m = sim.bossCreature()!;
        const fixed = colonyOf(sim.boss)!.viewShort();
        const k = colonyFocus(p.x, p.y, m.x, m.y, m.r, fixed);
        const tx = p.x + p.vx * 0.18;
        const ty = p.y + p.vy * 0.18;
        const ease = 1 - Math.exp(-7 * dt);
        cx += (tx + (m.x - tx) * k - cx) * ease;
        cy += (ty + (m.y - ty) * k - cy) * ease;
        short = Math.exp(Math.log(short) + Math.log(fixed / short) * (1 - Math.exp(-2.4 * dt)));
        const v = {
          x: cx - short / 2,
          y: cy - (short * 844) / 780,
          w: short,
          h: (short * 844) / 390,
        };
        sim.setView(v);
        const a = ((steer.charCodeAt(Math.floor(i / 9) % steer.length) - 65) * 15 * Math.PI) / 180;
        sim.step(dt, { moveX: Math.cos(a), moveY: Math.sin(a), lunge: false });
        for (const e of sim.drainEvents()) {
          if (e.type === "partLand") {
            lands++;
            for (const z of zones) {
              const gap = len(e.x - v.x - z.x * v.w, e.y - v.y - z.y * v.h) - z.r * v.w - seedR;
              expect(gap).toBeGreaterThan(0);
            }
          }
        }
      }
      const stats = colonyOf(sim.boss)!.stats();
      expect(lands).toBeGreaterThanOrEqual(12);
      handled += stats.hops + stats.withdrawn;
    }
    expect(handled).toBeGreaterThan(0);
  });

  it("re-aims a seed under the phone's own thumbs at the live arena radius, replayed on seeds 3 and 1", () => {
    let hops = 0;
    for (const seed of [3, 1]) {
      const sim = colonySim([], seed);
      expect(sim.arenaR).toBe((stageById("dish") as { arenaRadius: number }).arenaRadius);
      expect(sim.arenaR).toBeGreaterThan(1300);
      sim.godMode = true;
      const colony = colonyOf(sim.boss)!;
      const boss = sim.bossCreature()!;
      fightStarted(sim);
      const bearing = openWater(sim);
      const W = 1050;
      const H = (W * 844) / 390;
      const zones = [
        { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
        { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
      ];
      let aim: { x: number; y: number } | null = null;
      let until = 0;
      let sets = 0;
      let lands = 0;
      for (let i = 0; i < 3600 && sets < 6; i++) {
        openWater(sim, bearing);
        const p = sim.player;
        if (aim && sim.time > until) {
          aim = null;
        }
        const v = aim
          ? { x: aim.x - zones[0].x * W, y: aim.y - zones[0].y * H, w: W, h: H }
          : { x: p.x - W / 2, y: p.y - H / 2, w: W, h: H };
        sim.setView(v);
        sim.setControlZones(zones);
        for (const e of stepN(sim, 1)) {
          if (e.type === "partSet") {
            sets++;
            const a = Math.atan2(p.y - boss.y, p.x - boss.x);
            aim = {
              x: boss.x + Math.cos(a) * (boss.r + 260),
              y: boss.y + Math.sin(a) * (boss.r + 260),
            };
            until = sim.time + 1.5;
          }
          if (e.type === "partLand") {
            lands++;
            for (const z of zones) {
              const gap = len(e.x - v.x - z.x * W, e.y - v.y - z.y * H) - z.r * W;
              expect(gap).toBeGreaterThan(p.r * COLONY.seedRatio);
            }
          }
        }
      }
      expect(sets).toBe(6);
      expect(lands).toBeGreaterThanOrEqual(12);
      hops += colony.stats().hops;
    }
    expect(hops).toBeGreaterThan(0);
  });

  it("re-aims a seed whose landing a thumb covers mid-flight, or withdraws it and owes it to the next set, replayed on seeds 3 and 1", () => {
    let hops = 0;
    let withdrawn = 0;
    const later: Array<number> = [];
    for (const seed of [3, 1]) {
      const sim = colonySim([], seed);
      sim.godMode = true;
      const colony = colonyOf(sim.boss)!;
      const boss = sim.bossCreature()!;
      fightStarted(sim);
      const bearing = openWater(sim);
      let zone: { x: number; y: number; r: number } | null = null;
      let until = 0;
      let sets = 0;
      let rested = 0;
      const sizes: Array<number> = [];
      for (let i = 0; i < 3600 && sets < 6; i++) {
        openWater(sim, bearing);
        const p = sim.player;
        const v = { x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 };
        sim.setView(v);
        if (zone && sim.time > until) {
          zone = null;
        }
        const z = zone;
        sim.setControlZones(
          z ? [{ x: (z.x - v.x) / v.w, y: (z.y - v.y) / v.h, r: z.r / v.w }] : [],
        );
        for (const e of stepN(sim, 1)) {
          if (e.type === "partSet") {
            sets++;
            sizes.push(e.size);
            const a = Math.atan2(p.y - boss.y, p.x - boss.x);
            zone =
              sets <= 3
                ? {
                    x: boss.x + Math.cos(a) * (boss.r + 260),
                    y: boss.y + Math.sin(a) * (boss.r + 260),
                    r: 230,
                  }
                : { x: boss.x, y: boss.y, r: boss.r + 520 };
            until = sim.time + 1.5;
          }
          if (e.type === "partLand" && z) {
            expect(len(e.x - z.x, e.y - z.y)).toBeGreaterThan(z.r + p.r * COLONY.seedRatio);
            rested++;
          }
        }
      }
      expect(sets).toBe(6);
      expect(rested).toBeGreaterThan(0);
      hops += colony.stats().hops;
      withdrawn += colony.stats().withdrawn;
      later.push(...sizes.slice(4));
    }
    expect(hops).toBeGreaterThan(0);
    expect(withdrawn).toBeGreaterThan(0);
    expect(Math.max(...later)).toBeGreaterThan(COLONY.seedSets[0]);
  });

  it("advances on a swimmer orbiting far off and throws no farther than her outer catch-up", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    fightStarted(sim);
    let fastest = 0;
    const gaps: Array<number> = [];
    for (let i = 0; i < 1200; i++) {
      const a = Math.atan2(-boss.y, -boss.x) + i * 0.002;
      const out = boss.r + p.r + 1000;
      p.x = boss.x + Math.cos(a) * out;
      p.y = boss.y + Math.sin(a) * out;
      p.vx = 0;
      p.vy = 0;
      for (const e of watchN(sim, 1)) {
        if (e.type === "partLand") {
          gaps.push(e.skinGap);
        }
      }
      fastest = Math.max(fastest, len(boss.vx, boss.vy));
    }
    expect(fastest).toBeGreaterThan(COLONY.pursueSpeed * 1.5);
    expect(gaps.length).toBeGreaterThan(0);
    for (const g of gaps) {
      expect(g).toBeLessThanOrEqual(COLONY.landOuter * plain + 30);
    }
  });

  it("backs off and comes again when a held thumb keeps her contact covered, never hitting through it", () => {
    const sim = colonySim();
    sim.godMode = true;
    const colony = colonyOf(sim.boss)!;
    for (let i = 0; i < 40 && colony.phase() < 1; i++) {
      catchOne(sim);
    }
    expect(colony.phase()).toBe(1);
    sim.godMode = false;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    sim.setControlZones([
      { x: 0.5, y: 0.5, r: 68 / 390 },
      { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
    ]);
    const backs = colony.stats().repositions;
    let run = 0;
    let longest = 0;
    let fires = 0;
    for (let i = 0; i < 40 / dt; i++) {
      sim.setView({ x: p.x - 525, y: p.y - 1136, w: 1050, h: 2272 });
      for (const e of stepN(sim, 1)) {
        expect(e.type === "hit" && e.byId === boss.id).toBe(false);
        if (e.type === "colonyAttack" && e.phase === "fire") {
          fires++;
        }
      }
      run = len(boss.x - p.x, boss.y - p.y) < boss.r + p.r ? run + dt : 0;
      longest = Math.max(longest, run);
    }
    expect(colony.stats().repositions - backs).toBeGreaterThanOrEqual(3);
    expect(longest).toBeLessThan(COLONY.stallAfter + 2.5);
    expect(fires).toBeGreaterThan(0);
  });

  it("withholds her tells while their origin sits under a thumb zone", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const tells: Array<SimEvent> = [];
    for (let i = 0; i < 600; i++) {
      const p = sim.player;
      const out = len(boss.x, boss.y) || 1;
      p.x = boss.x - (boss.x / out) * (boss.r + 320);
      p.y = boss.y - (boss.y / out) * (boss.r + 320);
      p.vx = 0;
      p.vy = 0;
      const v = { x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 };
      sim.setView(v);
      sim.setControlZones([
        { x: (boss.x - v.x) / v.w, y: (boss.y - v.y) / v.h, r: (boss.r + 260) / v.w },
      ]);
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.phase === "tell") {
          tells.push(e);
        }
      }
    }
    expect(tells).toHaveLength(0);
    sim.setControlZones([]);
    const later = watchN(sim, 240);
    expect(later.some((e) => e.type === "colonyAttack" && e.phase === "tell")).toBe(true);
  });

  it("treats the onboarding prompt plate as covered screen for her Pollen tell", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const W = 780;
    const H = 1688;
    const plate = { x: 210, y: 1155, w: 360, h: 48 };
    const zones = coverZones(plate, W, H);
    const fx = (plate.x + plate.w / 2) / W;
    const fy = (plate.y + plate.h / 2) / H;
    const hold = (covered: boolean, frames: number): Array<SimEvent> => {
      const out: Array<SimEvent> = [];
      for (let i = 0; i < frames; i++) {
        const p = sim.player;
        const d = len(boss.x, boss.y) || 1;
        const ux = -boss.x / d;
        const uy = -boss.y / d;
        p.x = boss.x + ux * (boss.r + 320);
        p.y = boss.y + uy * (boss.r + 320);
        p.vx = 0;
        p.vy = 0;
        const w = 1050;
        const h = (w * H) / W;
        const sx = boss.x + ux * boss.r;
        const sy = boss.y + uy * boss.r;
        sim.setView({ x: sx - fx * w, y: sy - fy * h, w, h });
        sim.setControlZones(covered ? zones : []);
        out.push(...stepN(sim, 1));
      }
      return out;
    };
    expect(hold(true, 600).some(pollenTell)).toBe(false);
    expect(hold(false, 300).some(pollenTell)).toBe(true);
  });

  it("widens the fight camera from 720 to 1,250, returns to 875 for the Hunt and sizes the meter to her entry ratio", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    stepN(sim, 1);
    expect(col.viewShort()).toBeLessThan(760);
    fightStarted(sim);
    watchN(sim, 300);
    expect(col.viewShort()).toBeGreaterThan(1200);
    expect(col.meterSpan()).toBeCloseTo(Math.max(2.2, (1.08 * boss.r) / entry), 6);
    expect(col.meterSpan()).toBeGreaterThan(2.2);
    const late = colonySim();
    late.godMode = true;
    const lateCol = colonyOf(late.boss)!;
    const lateBoss = late.bossCreature()!;
    fightStarted(late);
    for (let i = 0; i < 80 && lateCol.phase() < 2; i++) {
      catchOne(late);
    }
    const bearing = openWater(late);
    for (let i = 0; i < 300; i++) {
      openWater(late, bearing);
      watchN(late, 1);
    }
    expect(lateCol.phase()).toBe(2);
    expect(lateCol.viewShort()).toBeGreaterThan(1200);
    while (!lateBoss.edible) {
      catchOne(late);
    }
    watchN(late, 300);
    expect(lateCol.stateName()).toBe("flee");
    expect(lateCol.viewShort()).toBeLessThan(900);
  });

  it("closes fast from two entry swims off, decoupled from her seed band, and heads for the swimmer's route", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    fightStarted(sim);
    expect(COLONY.chaseGap * plain).toBeLessThan(
      COLONY.landGap[1] * plain + topSpeed(p.r, sim.stats),
    );
    const swim = topSpeed(p.r, sim.stats);
    let fast = 0;
    let lead = 0;
    let frames = 0;
    for (let i = 0; i < 240; i++) {
      boss.x = 0;
      boss.y = 0;
      const out = boss.r + (COLONY.chaseGap + 0.15) * plain;
      p.x = out;
      p.y = 0;
      p.vx = 0;
      p.vy = swim;
      watchN(sim, 1);
      if (i >= 120 && colonyOf(sim.boss)!.stateName() === "pursue") {
        frames++;
        fast += len(boss.vx, boss.vy) > COLONY.pursueSpeed * 1.5 ? 1 : 0;
        lead += boss.vy > 0 && boss.vy / Math.max(1e-6, boss.vx) > 0.2 ? 1 : 0;
      }
    }
    expect(frames).toBeGreaterThan(60);
    expect(fast / frames).toBeGreaterThan(0.9);
    expect(lead / frames).toBeGreaterThan(0.9);
  });

  it("closes on a far swimmer in one 400-600 beat behind her own shoulder tell and breaks off short of one who swims at her", () => {
    const still = farClose(false);
    expect(still.tellGap).toBeGreaterThanOrEqual(
      still.reach * COLONY.closeStand + COLONY.closeReach[0],
    );
    expect(still.drove).toBeGreaterThan(COLONY.closeReach[0] - 60);
    expect(still.drove).toBeLessThan(COLONY.closeReach[1] + 20);
    expect(still.minGap).toBeGreaterThan(still.reach * COLONY.closeStand - 60);
    const rush = farClose(true);
    expect(rush.drove).toBeLessThan(still.drove);
    expect(rush.minGap).toBeGreaterThan(0);
  });

  it("glides a daughter out of reach to the far swimmer's flank, harmless until it swells there in view, then slings at him from close in", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const col = colonyOf(sim.boss)!;
    const p = sim.player;
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    fightStarted(sim);
    const pin = () => {
      boss.x = -900;
      boss.y = 0;
      boss.vx = 0;
      boss.vy = 0;
      p.x = boss.x + boss.r + p.r + 2.2 * plain;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
    };
    const tells: Array<{ id: number; x: number; y: number }> = [];
    const aims: Array<number> = [];
    const fired: Array<number> = [];
    let travel = 0;
    let glided = 0;
    let ghost: Creature | undefined;
    for (let i = 0; i < 1800 && aims.length < 2; i++) {
      pin();
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "sling" && e.phase === "tell") {
          tells.push({ id: e.id, x: e.x, y: e.y });
        }
        if (e.type === "colonyAttack" && e.kind === "sling" && e.phase === "fire") {
          fired.push(e.id);
        }
      }
      for (const id of fired.splice(0)) {
        const n = sim.creatureById(id);
        const t = tells.find((q) => q.id === id);
        if (n && t && len(n.x - t.x, n.y - t.y) > 20) {
          aims.push(
            Math.abs(
              wrapAngle(Math.atan2(n.y - t.y, n.x - t.x) - Math.atan2(p.y - t.y, p.x - t.x)),
            ),
          );
        } else if (n && t) {
          fired.push(id);
        }
      }
      for (const n of alive(sim, "daughter")) {
        if (col.intangible(n)) {
          const out = len(n.x - boss.x, n.y - boss.y) - boss.r;
          travel = Math.max(travel, out);
          if (out > n.r * 2) {
            glided++;
            ghost ??= n;
          }
        }
      }
    }
    expect(glided).toBeGreaterThan(0);
    expect(travel).toBeLessThanOrEqual(COLONY.flankDaughter + 1);
    expect(tells.length).toBeGreaterThanOrEqual(2);
    const lane = len(p.x - boss.x, p.y - boss.y);
    for (const t of tells) {
      expect(len(t.x - p.x, t.y - p.y)).toBeLessThanOrEqual(
        (COLONY.flankGap + COLONY.flankSlack) * plain + 1,
      );
      expect(Math.abs(len(t.x - boss.x, t.y - boss.y) - lane)).toBeLessThanOrEqual(
        COLONY.flankSlack * plain + 1,
      );
    }
    for (const a of aims) {
      expect(a).toBeLessThanOrEqual(20 * (Math.PI / 180) + 1e-6);
    }
    expect(ghost).toBeDefined();
    let gliding: Creature | undefined;
    for (let i = 0; i < 1800 && !gliding; i++) {
      pin();
      watchN(sim, 1);
      gliding = alive(sim, "daughter").find(
        (n) => col.intangible(n) && len(n.x - boss.x, n.y - boss.y) - boss.r > n.r * 2,
      );
    }
    expect(gliding).toBeDefined();
    sim.godMode = false;
    p.invuln = 0;
    p.x = gliding!.x;
    p.y = gliding!.y;
    const touch = stepN(sim, 1);
    expect(touch.some((e) => e.type === "hit" && e.byId === gliding!.id)).toBe(false);
    expect(touch.some((e) => e.type === "heldBack" && e.id === gliding!.id)).toBe(false);
  });

  it("buds a nurse pod for a far swimmer that glides to his flank, swells there and drifts at him, threatening only from there", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const col = colonyOf(sim.boss)!;
    const p = sim.player;
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    expect(col.phase()).toBe(1);
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    const pin = () => {
      boss.x = -900;
      boss.y = 0;
      boss.vx = 0;
      boss.vy = 0;
      p.x = boss.x + boss.r + p.r + (COLONY.podReach + 0.6) * plain;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
    };
    const tells: Array<{ id: number; x: number; y: number }> = [];
    const aims: Array<number> = [];
    const fired: Array<number> = [];
    let travel = 0;
    let solid = 0;
    for (let i = 0; i < 2400 && aims.length < 2; i++) {
      pin();
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "pod" && e.phase === "tell") {
          tells.push({ id: e.id, x: e.x, y: e.y });
        }
        if (e.type === "colonyAttack" && e.kind === "pod" && e.phase === "fire") {
          fired.push(e.id);
        }
      }
      for (const id of fired.splice(0)) {
        const n = sim.creatureById(id);
        const t = tells.find((q) => q.id === id);
        if (n && t && len(n.x - t.x, n.y - t.y) > 20) {
          aims.push(
            Math.abs(
              wrapAngle(Math.atan2(n.y - t.y, n.x - t.x) - Math.atan2(p.y - t.y, p.x - t.x)),
            ),
          );
        } else if (n && t) {
          fired.push(id);
        }
      }
      for (const n of alive(sim, "pod")) {
        const out = len(n.x - boss.x, n.y - boss.y) - boss.r;
        travel = Math.max(travel, out);
        if (!col.intangible(n) && !tells.some((q) => q.id === n.id)) {
          solid++;
        }
      }
    }
    expect(tells.length).toBeGreaterThanOrEqual(2);
    expect(solid).toBe(0);
    expect(travel).toBeLessThanOrEqual(COLONY.flankPod + COLONY.podReach * plain + 1);
    const lane = len(p.x - boss.x, p.y - boss.y);
    for (const t of tells) {
      expect(len(t.x - p.x, t.y - p.y)).toBeLessThanOrEqual(
        (COLONY.flankGap + COLONY.flankSlack) * plain + 1,
      );
      expect(Math.abs(len(t.x - boss.x, t.y - boss.y) - lane)).toBeLessThanOrEqual(
        COLONY.flankSlack * plain + 1,
      );
    }
    for (const a of aims) {
      expect(a).toBeLessThanOrEqual(20 * (Math.PI / 180) + 1e-6);
    }
  });

  it("credits none of a daughter's glide out or far trip home, starting her read fresh at the swell and back at rest (SLOP-19's 320 lap, seed 1)", () => {
    for (const small of [true, false]) {
      const sim = colonySim([], 1);
      sim.godMode = true;
      const boss = sim.bossCreature()!;
      const col = colonyOf(sim.boss)!;
      const p = sim.player;
      const plain =
        TUNING.player.baseTopSpeed *
        Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
      const wide = (): ViewRect => {
        const v = { x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 };
        sim.setView(v);
        return v;
      };
      const look = small ? smallCam(sim) : wide;
      const budget = Math.max(COLONY.visibleBudget, reactionBudget(sim.threatHost().reversal));
      const track = new Map<
        number,
        {
          moving: boolean;
          shown: number;
          from: number;
          banked: number;
          rest: boolean;
          yes: boolean;
        }
      >();
      const fresh = { swell: 0, rest: 0 };
      for (let i = 0; i < 1800; i++) {
        boss.x = -900;
        boss.y = 0;
        boss.vx = 0;
        boss.vy = 0;
        p.x = boss.x + boss.r + p.r + 2.2 * plain;
        p.y = 0;
        p.vx = 0;
        p.vy = 0;
        const v = look();
        stepN(sim, 1);
        for (const n of alive(sim, "daughter")) {
          const s = track.get(n.id) ?? {
            moving: false,
            shown: 0,
            from: -1,
            banked: 0,
            rest: false,
            yes: false,
          };
          track.set(n.id, s);
          const moving = col.travelling(n);
          if (moving) {
            s.shown = s.moving && inside(v, n.x, n.y) ? s.shown + dt : 0;
          } else if (s.moving) {
            s.from = sim.time;
            s.banked = s.shown;
            s.rest = len(n.x - boss.x, n.y - boss.y) - boss.r < 300;
            s.yes = false;
          }
          s.moving = moving;
          if (moving || s.from < 0) {
            continue;
          }
          const el = sim.time - s.from;
          const ok = col.allowHit(n, sim.bossHost());
          if (el < budget - dt / 2) {
            expect(ok).toBe(false);
          } else if (el <= budget + 3 * dt) {
            s.yes ||= ok;
          } else {
            if (s.yes && s.banked >= budget / 2) {
              fresh[s.rest ? "rest" : "swell"]++;
            }
            s.from = -1;
          }
        }
      }
      expect(fresh.swell).toBeGreaterThan(0);
      if (!small) {
        expect(fresh.rest).toBeGreaterThan(0);
      }
    }
  });

  it("keeps a patch of her posed shoulder on a 320 px screen through the surge pull, or cancels the drive (SLOP-19 staged: seed 9, r57.5, 1,180 apart)", () => {
    const hold = shoulderStage(0);
    expect(hold.told).toBe(true);
    expect(hold.drove).toBe(true);
    expect(hold.low).toBeGreaterThanOrEqual(4);
    expect(hold.covered).toBe(false);
    const slip = shoulderStage(1300);
    expect(slip.told).toBe(true);
    expect(slip.cancelled).toBe(true);
    expect(slip.drove).toBe(false);
  });

  it("lands the first pickup within .9 swims of a swimmer inside her reach and keeps outer catch-up for one already out there, never past him from where she plans", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(p.r / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    const swim = topSpeed(p.r, sim.stats);
    fightStarted(sim);
    const runs: Array<{
      gap: number;
      first: number;
      far: number;
      past: number;
      sets: number;
    }> = [];
    const closing = COLONY.advanceSpeed * sim.mods.creatureSpeedMult;
    for (const [want, vx] of [
      [0.8, 0],
      [1.3, 0],
      [2.2, 0],
      [2.2, closing],
    ]) {
      const hx = vx * COLONY.seedLead;
      let first = 0;
      let far = 0;
      let past = -Infinity;
      let sets = 0;
      let at: { x: number; y: number } | null = null;
      let set = -1;
      for (let i = 0; i < 3600 && sets < 4; i++) {
        boss.x = 0;
        boss.y = 0;
        boss.vx = vx;
        boss.vy = 0;
        p.x = boss.r + p.r + want * plain;
        p.y = 0;
        p.vx = 0;
        p.vy = 0;
        for (const e of watchN(sim, 1)) {
          if (e.type === "partSet") {
            set = e.set;
            at = { x: p.x, y: p.y };
            sets++;
          }
          if (e.type === "partLand" && e.set === set && at) {
            const n = sim.creatureById(e.id);
            if (n && n.slot === 0) {
              first = Math.max(first, len(e.x - at.x, e.y - at.y) / swim);
            }
            far = Math.max(far, e.skinGap / plain);
            if (e.skinGap > COLONY.landGap[1] * plain + 1) {
              past = Math.max(past, len(e.x - hx, e.y) - len(p.x - hx, p.y));
            }
          }
        }
      }
      runs.push({ gap: want, first, far, past, sets });
    }
    for (const r of runs) {
      expect(r.sets).toBe(4);
      expect(r.first).toBeLessThanOrEqual(COLONY.firstMax + 0.05);
    }
    expect(runs[0].far).toBeLessThanOrEqual(COLONY.landGap[1] + 0.05);
    expect(runs[1].far).toBeLessThanOrEqual(COLONY.landGap[1] + 0.05);
    expect(runs[2].far).toBeGreaterThan(COLONY.landGap[1]);
    expect(runs[2].far).toBeLessThanOrEqual(COLONY.landOuter + 0.05);
    for (const r of runs.slice(2)) {
      expect(r.past).toBeGreaterThan(-Infinity);
      expect(r.past).toBeLessThanOrEqual(1e-6);
    }
  });

  it("clocks a leftover Dish hazard through her fight and leaves her own attacks to her", () => {
    const sim = colonySim();
    fightStarted(sim);
    const p = sim.player;
    p.invuln = 0;
    const n = sim.debugSpawn("needle", p.x + p.r * 0.5, p.y, 4);
    n.age = 10;
    n.lifetime = 3;
    n.vx = -120;
    n.vy = 0;
    const events = watchN(sim, 1);
    expect(sim.phase).toBe("boss");
    expect(colonyOf(sim.boss)!.owns(n.id)).toBe(false);
    expect(events.some((e) => e.type === "heldBack" && e.id === n.id)).toBe(true);
    expect(events.some((e) => e.type === "hit" && e.byId === n.id)).toBe(false);
    const shot = alive(sim, "pollen")[0] ?? alive(sim, "daughter")[0];
    expect(colonyOf(sim.boss)!.owns(shot.id)).toBe(true);
    expect(sim.stageThreats!.gate.age(shot.id, sim.time)).toBe(0);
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
  it("poses her body for each attack on its committed bearing", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const p = sim.player;
    let aim = Number.NaN;
    const seenPose = { drive: false, after: false, lean: false, recoil: false, fan: false };
    const done = (): boolean => Object.values(seenPose).every(Boolean);
    for (let i = 0; i < 3600 && !done(); i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      p.x = boss.x + ((p.x - boss.x) / d) * (boss.r + 200);
      p.y = boss.y + ((p.y - boss.y) / d) * (boss.r + 200);
      p.vx = 0;
      p.vy = 0;
      for (const e of watchN(sim, 1)) {
        if (e.type === "bossTelegraph" && e.kind === "surge") {
          const s = col.surgeView(sim.time, boss)!;
          expect(s.phase).toBe("tell");
          expect(s.el).toBeLessThan(2 * dt);
          expect(Math.abs(wrapAngle(s.aim - Math.atan2(e.ty - e.y, e.tx - e.x)))).toBeLessThan(
            0.05,
          );
          aim = s.aim;
        }
        if (e.type === "bossSurge" && !Number.isNaN(aim)) {
          const s = col.surgeView(sim.time, boss)!;
          expect(s.phase).toBe("drive");
          expect(Math.abs(wrapAngle(s.aim - aim))).toBeLessThan(0.2);
          seenPose.drive = true;
        }
        if (e.type === "colonyAttack" && e.kind === "sling" && e.phase === "tell") {
          const l = col.leanOf(e.id, sim.time)!;
          expect(l.after).toBe(-1);
          expect(l.u).toBeLessThan(0.05);
          seenPose.lean = true;
        }
        if (e.type === "colonyAttack" && e.kind === "sling" && e.phase === "fire") {
          const l = col.leanOf(e.id, sim.time)!;
          expect(l.after).toBeGreaterThanOrEqual(0);
          expect(l.after).toBeLessThan(2 * dt);
          seenPose.recoil = true;
        }
        if (e.type === "colonyAttack" && e.kind === "fan" && e.phase === "tell") {
          const f = col.fanViews(sim, sim.time).find((x) => x.id === e.id)!;
          expect(f.el).toBeLessThan(2 * dt);
          expect(f.angles.length).toBeGreaterThanOrEqual(2);
          seenPose.fan = true;
        }
      }
      const s = col.surgeView(sim.time, boss);
      if (seenPose.drive && !seenPose.after && s?.phase === "after") {
        expect(s.el).toBeLessThan(2 * dt);
        seenPose.after = true;
      }
    }
    expect(seenPose).toEqual({ drive: true, after: true, lean: true, recoil: true, fan: true });
  });

  it("starts the Lash's warning clock once its curl reads, with the visible budget still to run", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const bearing = openWater(sim);
    let charged = -1;
    let read = false;
    let fired = -1;
    for (let i = 0; i < 2400 && fired < 0; i++) {
      openWater(sim, bearing);
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "tell") {
          charged = sim.time;
        }
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "fire" && charged >= 0) {
          fired = sim.time;
        }
      }
      const b = col.lashView(sim.time);
      if (b && b.phase !== "live") {
        expect(b.el).toBeGreaterThanOrEqual(0);
        read ||= b.el >= COLONY.lashRead;
      }
    }
    expect(read).toBe(true);
    expect(fired).toBeGreaterThan(0);
    expect(fired - (charged + COLONY.lashRead)).toBeGreaterThanOrEqual(COLONY.visibleBudget);
  });
  it("primes a fan only with its cheek and every tip readable, and cancels one covered at release", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const p = sim.player;
    const modes = ["hidden", "covered", "open"] as const;
    const tells = [0, 0, 0];
    const ends = { cancel: 0, fire: 0 };
    let mode = 0;
    let id = -1;
    let at = -1;
    let primed = false;
    for (let i = 0; i < 12_000 && mode < modes.length; i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      p.x = boss.x + ((p.x - boss.x) / d) * (boss.r + 200);
      p.y = boss.y + ((p.y - boss.y) / d) * (boss.r + 200);
      p.vx = 0;
      p.vy = 0;
      const hide = id >= 0 && modes[mode] === "hidden";
      const v = hide
        ? { x: p.x + 20_000, y: p.y + 20_000, w: 2800, h: 2800 }
        : { x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 };
      sim.setView(v);
      const n = id >= 0 ? sim.creatureById(id) : undefined;
      const cover = n && (modes[mode] === "covered" || primed);
      sim.setControlZones(
        cover ? [{ x: (n.x - v.x) / v.w, y: (n.y - v.y) / v.h, r: (n.r * 3) / v.w }] : [],
      );
      for (const e of stepN(sim, 1)) {
        if (e.type !== "colonyAttack") {
          continue;
        }
        if (e.kind === "sling" && e.phase === "fire" && id < 0) {
          id = e.id;
          at = sim.time;
        } else if (e.kind === "fan" && e.id === id && e.phase === "tell") {
          tells[mode]++;
          primed = true;
          const f = col.fanViews(sim, sim.time).find((x) => x.id === e.id)!;
          const cheek = f.r * COLONY.fanCheekAt;
          expect(inside(v, f.x + Math.cos(f.aim) * cheek, f.y + Math.sin(f.aim) * cheek)).toBe(
            true,
          );
          for (const a of f.angles) {
            const tip = f.r * COLONY.fanTipAt;
            expect(inside(v, f.x + Math.cos(a) * tip, f.y + Math.sin(a) * tip)).toBe(true);
          }
        } else if (e.kind === "fan" && e.id === id && primed && e.phase !== "charge") {
          ends[e.phase === "fire" ? "fire" : "cancel"]++;
          primed = false;
          id = -1;
          mode++;
        }
      }
      if (id >= 0 && !primed && sim.time - at > 1.6) {
        id = -1;
        mode += modes[mode] === "open" ? 0 : 1;
      }
    }
    expect(mode).toBe(modes.length);
    expect(tells).toEqual([0, 0, 1]);
    expect(ends).toEqual({ cancel: 1, fire: 0 });
  });

  it("cancels a Lash that lost its direction read and fires one read without a break", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const p = sim.player;
    const R = sim.threatHost().reversal;
    const live = Math.max(
      COLONY.lashLive,
      COLONY.lashRead + Math.max(COLONY.edgeBudget, hiddenBudget(R)) + COLONY.lashPad,
    );
    const budget = Math.max(COLONY.visibleBudget, reactionBudget(R));
    const outcomes: Array<string> = [];
    let t0 = -1;
    const boss = sim.bossCreature()!;
    for (let i = 0; i < 9000 && outcomes.length < 2; i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      const keep = boss.r + p.r + 420;
      p.x = boss.x + ((p.x - boss.x) / d) * keep;
      p.y = boss.y + ((p.y - boss.y) / d) * keep;
      p.vx = 0;
      p.vy = 0;
      const since = sim.time - t0;
      const hide =
        t0 >= 0 &&
        outcomes.length === 0 &&
        since > COLONY.lashRead + 0.05 &&
        since < live - budget + 0.05;
      if (hide) {
        sim.setView({ x: p.x + 20_000, y: p.y + 20_000, w: 2800, h: 2800 });
      } else {
        watch(sim);
      }
      for (const e of stepN(sim, 1)) {
        if (e.type !== "colonyAttack" || e.kind !== "lash") {
          continue;
        }
        if (e.phase === "tell") {
          t0 = sim.time;
        } else if (t0 >= 0 && (e.phase === "fire" || e.phase === "cancel")) {
          outcomes.push(e.phase);
          t0 = -1;
        }
      }
    }
    expect(outcomes).toEqual(["cancel", "fire"]);
  });

  it("draws, vetoes and hits one tapered Lash: 36/24/12 at r58, the .60 arc cap, a .40A tip lag, a held pivot and no tissue past the wall", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    const entry = sim.player.r;
    const plain =
      TUNING.player.baseTopSpeed *
      Math.pow(entry / TUNING.startRadius, TUNING.player.topSpeedSizeExp);
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const bearing = openWater(sim);
    let id = 0;
    let pivot = { x: 0, y: 0 };
    let lock: { x: Array<number>; y: Array<number> } | null = null;
    let prev: { x: Array<number>; y: Array<number>; n: number } | null = null;
    let fastest = 0;
    let halfway = false;
    let done = false;
    for (let i = 0; i < 6000 && !done; i++) {
      openWater(sim, bearing);
      watchN(sim, 1);
      const l = col.lashView(sim.time);
      if (!l || l.cancelled) {
        id = 0;
        lock = null;
        prev = null;
        continue;
      }
      if (id !== l.id) {
        id = l.id;
        pivot = { x: boss.x, y: boss.y };
        const e = l.z.length - 1;
        expect((2 * l.hw[0]) / entry).toBeCloseTo(COLONY.lashRoot, 9);
        expect((2 * l.hw[e]) / entry).toBeCloseTo(COLONY.lashRoot - COLONY.lashTaper, 9);
        for (let k = 0; k <= e; k++) {
          const s = l.z[k] / l.len;
          expect((2 * l.hw[k]) / entry).toBeCloseTo(COLONY.lashRoot - COLONY.lashTaper * s, 9);
        }
      }
      expect(len(boss.x - pivot.x, boss.y - pivot.y)).toBeLessThan(1e-6);
      for (let k = 0; k < l.n; k++) {
        expect(len(l.px[k], l.py[k])).toBeLessThanOrEqual(sim.arenaR + 1e-6);
      }
      if (l.phase === "lock") {
        lock = { x: Array.from(l.px.subarray(0, l.n)), y: Array.from(l.py.subarray(0, l.n)) };
      }
      if (l.phase !== "live" || !lock) {
        continue;
      }
      const A = Math.min(
        COLONY.lashSweep,
        (COLONY.lashArc * COLONY.lashSpeedCap * plain * COLONY.lashDur) / (l.r + l.len),
      );
      const turn = (k: number): number =>
        l.sign *
        wrapAngle(
          Math.atan2(l.py[k] - l.y, l.px[k] - l.x) - Math.atan2(lock!.y[k] - l.y, lock!.x[k] - l.x),
        );
      const bow = COLONY.lashBow * Math.sin(Math.PI * l.u);
      const tip = l.n - 1;
      const s = l.z[tip] / l.len;
      expect(turn(0)).toBeCloseTo(A * (l.u + bow), 6);
      expect(turn(tip)).toBeCloseTo(A * (l.u + bow * (1 - 2 * s * s)), 6);
      expect(turn(0) - turn(tip)).toBeLessThanOrEqual(0.4 * A + 1e-9);
      halfway ||= Math.abs(l.u - 0.5) < 0.01;
      if (prev) {
        for (let k = 0; k < Math.min(l.n, prev.n); k++) {
          fastest = Math.max(fastest, len(l.px[k] - prev.x[k], l.py[k] - prev.y[k]) / dt);
        }
      }
      prev = { x: Array.from(l.px.subarray(0, l.n)), y: Array.from(l.py.subarray(0, l.n)), n: l.n };
      done = l.u >= 1 - 1e-9;
    }
    expect(done).toBe(true);
    expect(halfway).toBe(true);
    expect(fastest).toBeGreaterThan(0);
    expect(fastest).toBeLessThan(COLONY.lashSpeedCap * plain);
  });

  it("never hurts with the slack: the swimmer can sit on the cord until it goes live, then the moving limb hits", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const bearing = openWater(sim);
    const p = sim.player;
    let tells = 0;
    let early = 0;
    let live = 0;
    let id = 0;
    for (let i = 0; i < 6000 && live === 0; i++) {
      const l = col.lashView(sim.time);
      if (l && !l.cancelled && l.phase !== "reel" && l.n > 2 && (id === 0 || id === l.id)) {
        id = l.id;
        sim.godMode = false;
        p.invuln = 0;
        p.capsid = 3;
        let k = 0;
        while (k < l.n - 1 && l.z[k] < 260) {
          k++;
        }
        p.x = l.px[k];
        p.y = l.py[k];
        p.vx = 0;
        p.vy = 0;
      } else {
        sim.godMode = true;
        openWater(sim, bearing);
        id = l && l.id === id ? id : 0;
      }
      for (const e of watchN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "tell") {
          tells++;
        }
        if (e.type === "hit" && e.bySpecies === "lash") {
          const after = col.lashView(sim.time);
          if (after && (after.phase === "live" || after.phase === "reel")) {
            live++;
          } else {
            early++;
          }
        }
      }
    }
    expect(tells).toBeGreaterThan(0);
    expect(early).toBe(0);
    expect(live).toBe(1);
  });

  it("cancels a Lash whose cord beside the swimmer sits under a thumb, though her root stays in view", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const p = sim.player;
    const R = sim.threatHost().reversal;
    const live = Math.max(
      COLONY.lashLive,
      COLONY.lashRead + Math.max(COLONY.edgeBudget, hiddenBudget(R)) + COLONY.lashPad,
    );
    const budget = Math.max(COLONY.visibleBudget, reactionBudget(R));
    const outcomes: Array<string> = [];
    let t0 = -1;
    const boss = sim.bossCreature()!;
    for (let i = 0; i < 9000 && outcomes.length < 2; i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      const keep = boss.r + p.r + 420;
      p.x = boss.x + ((p.x - boss.x) / d) * keep;
      p.y = boss.y + ((p.y - boss.y) / d) * keep;
      p.vx = 0;
      p.vy = 0;
      watch(sim);
      const since = sim.time - t0;
      const l = col.lashView(sim.time);
      const cover =
        l &&
        t0 >= 0 &&
        outcomes.length === 0 &&
        since > COLONY.lashRead + 0.05 &&
        since < live - budget + 0.05;
      if (l && cover) {
        const v = sim.view;
        let k = 0;
        while (k < l.n - 1 && l.z[k] < keep - boss.r) {
          k++;
        }
        expect(len(l.px[k] - l.px[0], l.py[k] - l.py[0])).toBeGreaterThan(300);
        sim.setControlZones([{ x: (l.px[k] - v.x) / v.w, y: (l.py[k] - v.y) / v.h, r: 160 / v.w }]);
      } else {
        sim.setControlZones([]);
      }
      for (const e of stepN(sim, 1)) {
        if (e.type !== "colonyAttack" || e.kind !== "lash") {
          continue;
        }
        if (e.phase === "tell") {
          t0 = sim.time;
        } else if (t0 >= 0 && (e.phase === "fire" || e.phase === "cancel")) {
          outcomes.push(e.phase);
          t0 = -1;
        }
      }
    }
    expect(outcomes).toEqual(["cancel", "fire"]);
  });

  it("credits the Lash's drawn bend, not its locked axis: a thumb over the fold alone cancels the sweep", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const p = sim.player;
    const boss = sim.bossCreature()!;
    const screen = { w: 320, h: 693, dpr: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
    const css = 1050 / 320;
    const rz = 56 * css;
    const keep = boss.r + p.r + 420;
    const outcomes: Array<string> = [];
    let t0 = -1;
    let zone: { x: number; y: number; k: number } | null = null;
    let covered = 0;
    let inside = 0;
    let axisClear = false;
    for (let i = 0; i < 9000 && outcomes.length < 2; i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      p.x = boss.x + ((p.x - boss.x) / d) * keep;
      p.y = boss.y + ((p.y - boss.y) / d) * keep;
      p.vx = 0;
      p.vy = 0;
      const v = { x: p.x - 525, y: p.y - 1137, w: 1050, h: 2274, screen };
      sim.setView(v);
      const l = col.lashView(sim.time);
      const since = sim.time - t0;
      let cover = false;
      if (l && t0 >= 0 && outcomes.length === 0) {
        const lock = l.lead - COLONY.lashLock;
        if (l.phase === "curl" && since > COLONY.lashRead + 0.05 && since < lock - 0.05) {
          let k = 0;
          while (k < l.n - 1 && l.z[k] < keep - boss.r) {
            k++;
          }
          if (!zone) {
            const a = Math.max(0, k - 1);
            const b = Math.min(l.n - 1, k + 1);
            const tx = l.px[b] - l.px[a];
            const ty = l.py[b] - l.py[a];
            const tl = len(tx, ty) || 1;
            const out = -l.sign * (rz - 2 * css);
            zone = { x: l.px[k] + (-ty / tl) * out, y: l.py[k] + (tx / tl) * out, k };
          }
          for (let j = 0; j < l.n; j++) {
            if (Math.abs(l.z[j] - l.z[zone.k]) <= 20 * css) {
              covered++;
              inside += len(l.px[j] - zone.x, l.py[j] - zone.y) < rz ? 1 : 0;
            }
          }
          expect(len(l.px[zone.k] - zone.x, l.py[zone.k] - zone.y)).toBeLessThan(rz);
          cover = true;
        }
        if (zone && l.phase === "lock" && since >= lock + COLONY.lashSettle && !axisClear) {
          for (let j = 0; j < l.n; j++) {
            if (Math.abs(l.z[j] - l.z[zone.k]) <= 20 * css) {
              expect(len(l.px[j] - zone.x, l.py[j] - zone.y)).toBeGreaterThan(rz + 2 * css);
            }
          }
          axisClear = true;
        }
      }
      sim.setControlZones(
        cover && zone ? [{ x: (zone.x - v.x) / v.w, y: (zone.y - v.y) / v.h, r: rz / v.w }] : [],
      );
      for (const e of stepN(sim, 1)) {
        if (e.type !== "colonyAttack" || e.kind !== "lash") {
          continue;
        }
        if (e.phase === "tell") {
          t0 = sim.time;
        } else if (t0 >= 0 && (e.phase === "fire" || e.phase === "cancel")) {
          outcomes.push(e.phase);
          t0 = -1;
        }
      }
    }
    expect(covered).toBeGreaterThan(0);
    expect(inside / covered).toBeGreaterThanOrEqual(0.75);
    expect(axisClear).toBe(true);
    expect(outcomes).toEqual(["cancel", "fire"]);
  });

  it("cools a live sweep whose read breaks: it stops hurting, reels dim, leaves the rail and never rearms", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const p = sim.player;
    const boss = sim.bossCreature()!;
    const screen = { w: 320, h: 693, dpr: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
    const css = 1050 / 320;
    const keep = boss.r + p.r + 420;
    const seen: Array<string> = [];
    let id = 0;
    let firedAt = -1;
    let cooled = 0;
    for (let i = 0; i < 12_000 && !seen.includes("cancel"); i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      p.x = boss.x + ((p.x - boss.x) / d) * keep;
      p.y = boss.y + ((p.y - boss.y) / d) * keep;
      p.vx = 0;
      p.vy = 0;
      const v = { x: p.x - 525, y: p.y - 1137, w: 1050, h: 2274, screen };
      sim.setView(v);
      const l = col.lashView(sim.time);
      const cover = l !== null && l.id === id && firedAt >= 0 && sim.time - firedAt > 0.05;
      if (cover) {
        sim.godMode = false;
        p.invuln = 0;
        p.capsid = 3;
      }
      sim.setControlZones(
        cover ? [{ x: (p.x - v.x) / v.w, y: (p.y - v.y) / v.h, r: (90 * css) / v.w }] : [],
      );
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "lash") {
          if (e.phase === "fire") {
            id = col.lashView(sim.time)?.id ?? 0;
            firedAt = sim.time;
          }
          if (firedAt >= 0) {
            seen.push(e.phase);
          }
        }
        if (e.type === "hit" && e.bySpecies === "lash") {
          seen.push("hit");
        }
      }
    }
    expect(seen).toEqual(["fire", "cancel"]);
    sim.setControlZones([]);
    for (let i = 0; i < 60; i++) {
      const v = { x: p.x - 525, y: p.y - 1137, w: 1050, h: 2274, screen };
      sim.setView(v);
      const l = col.lashView(sim.time);
      if (l && l.id === id) {
        expect(l.phase).toBe("reel");
        expect(l.cancelled).toBe(true);
        expect(col.lashEdge(v, sim.time)).toBeNull();
        cooled++;
      }
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "fire") {
          expect(col.lashView(sim.time)?.id).not.toBe(id);
        }
        expect(e.type === "hit" && e.bySpecies === "lash").toBe(false);
      }
    }
    expect(cooled).toBeGreaterThan(0);
  });

  it("fires with her and the root off screen when the cord beside the swimmer reads, and marks the cord's crossing on the rail, not her pore", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    const p = sim.player;
    const bearing = Math.atan2(-boss.y, -boss.x);
    let fired = 0;
    let marks = 0;
    for (let i = 0; i < 9000 && fired === 0; i++) {
      const keep = boss.r + p.r + 700;
      p.x = boss.x + Math.cos(bearing) * keep;
      p.y = boss.y + Math.sin(bearing) * keep;
      p.vx = 0;
      p.vy = 0;
      const v = { x: p.x - 300, y: p.y - 300, w: 600, h: 600 };
      sim.setView(v);
      const l = col.lashView(sim.time);
      if (l && (l.phase === "curl" || l.phase === "lock" || l.phase === "live")) {
        expect(inside(v, l.px[0], l.py[0])).toBe(false);
        expect(inside(v, boss.x, boss.y)).toBe(false);
        const src = col.railSources({
          view: v,
          time: sim.time,
          creatureById: (id) => sim.creatureById(id),
        });
        for (const q of src) {
          if (q.kind !== "sweep") {
            continue;
          }
          marks++;
          const edge = Math.min(
            Math.abs(q.x - v.x),
            Math.abs(q.x - v.x - v.w),
            Math.abs(q.y - v.y),
            Math.abs(q.y - v.y - v.h),
          );
          expect(edge).toBeLessThan(1e-6);
          expect(len(q.x - l.px[0], q.y - l.py[0])).toBeGreaterThan(200);
        }
      }
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "lash" && e.phase === "fire") {
          fired++;
        }
      }
    }
    expect(fired).toBe(1);
    expect(marks).toBeGreaterThan(0);
  });

  it("cancels a Surge whose shoulder read broke during its tell", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    fightStarted(sim);
    const p = sim.player;
    let cover: { x: number; y: number } | null = null;
    let coverFor = 0;
    const seenEv: Array<string> = [];
    for (let i = 0; i < 3600 && !seenEv.includes("cancel"); i++) {
      const d = len(p.x - boss.x, p.y - boss.y) || 1;
      p.x = boss.x + ((p.x - boss.x) / d) * (boss.r + 200);
      p.y = boss.y + ((p.y - boss.y) / d) * (boss.r + 200);
      p.vx = 0;
      p.vy = 0;
      const v = { x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 };
      sim.setView(v);
      sim.setControlZones(
        cover && coverFor > 0
          ? [{ x: (cover.x - v.x) / v.w, y: (cover.y - v.y) / v.h, r: 160 / v.w }]
          : [],
      );
      coverFor--;
      for (const e of stepN(sim, 1)) {
        if (e.type === "bossTelegraph" && e.kind === "surge") {
          seenEv.push("tell");
          const a = Math.atan2(e.ty - e.y, e.tx - e.x);
          cover = { x: boss.x + Math.cos(a) * boss.r, y: boss.y + Math.sin(a) * boss.r };
          coverFor = 8;
        }
        if (e.type === "bossSurge" && seenEv.length > 0) {
          seenEv.push("surge");
        }
        if (e.type === "colonyAttack" && e.kind === "surge" && e.phase === "cancel") {
          seenEv.push("cancel");
        }
      }
    }
    expect(seenEv.slice(0, 2)).toEqual(["tell", "cancel"]);
  });

  it("cancels a sling or nurse pod whose lean was lost during its swell", () => {
    const sim = colonySim();
    sim.godMode = true;
    const col = colonyOf(sim.boss)!;
    fightStarted(sim);
    const p = sim.player;
    const lost = (kind: "sling" | "pod"): Array<string> => {
      const out: Array<string> = [];
      let id = -1;
      let at = -1;
      for (let i = 0; i < 3600 && out.length < 2; i++) {
        if (id >= 0 && sim.time - at > 0.1 && sim.time - at < 0.2) {
          sim.setView({ x: p.x + 20_000, y: p.y + 20_000, w: 2800, h: 2800 });
        } else {
          watch(sim);
        }
        for (const e of stepN(sim, 1)) {
          if (e.type !== "colonyAttack" || e.kind !== kind) {
            continue;
          }
          if (e.phase === "tell" && id < 0) {
            id = e.id;
            at = sim.time;
            out.push("tell");
          } else if (e.id === id && (e.phase === "fire" || e.phase === "cancel")) {
            out.push(e.phase);
          }
        }
      }
      return out;
    };
    expect(lost("sling")).toEqual(["tell", "cancel"]);
    for (let i = 0; i < 40 && col.phase() < 1; i++) {
      catchOne(sim);
    }
    expect(lost("pod")).toEqual(["tell", "cancel"]);
  });
});
