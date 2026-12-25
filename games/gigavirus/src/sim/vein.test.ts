import { describe, expect, it } from "vite-plus/test";
import type { BossHost } from "./boss.ts";
import type { SimEvent } from "./events.ts";
import { feedPaceGain } from "./feedPace.ts";
import { MACROPHAGE, macrophageOf } from "./macrophage.ts";
import { len, TAU } from "./math.ts";
import { nextStage, syntheticCarry } from "./progression.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import { stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";
import { CURRENT, currentAt, currentProfile, laneRadius } from "./vein.ts";
import { veinRouteTaken } from "./veinExit.ts";
import { fireAntibody } from "./antibody.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function veinSim(seed = 1): Sim {
  const sim = new Sim({ seed, stageId: "vein", view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  return sim;
}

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

describe("the vein stage", () => {
  it("follows The Dish in the run order and carries the run into it", () => {
    expect(nextStage("dish")?.id).toBe("vein");
    const carry = syntheticCarry(4, "vein")!;
    const sim = new Sim({ seed: 4, stageId: "vein", carry });
    expect(sim.stage.name).toBe("The Vein");
    expect(sim.picked.length).toBe(carry.picked.length);
    expect(sim.player.r).toBe(TUNING.startRadius);
    expect(sim.creatures.some((c) => stageById("vein").ladder.includes(c.species.id))).toBe(true);
  });
});

describe("the current", () => {
  it("circulates tangentially, strongest in the band and calm at the wall and center", () => {
    const R = TUNING.arenaRadius;
    const out = { x: 0, y: 0 };
    expect(currentProfile(CURRENT.bandCenter)).toBeGreaterThan(0.95);
    expect(currentProfile(1)).toBe(0);
    expect(currentProfile(0.05)).toBeLessThan(0.1);
    currentAt(R * CURRENT.bandCenter, 0, 0, R, out);
    expect(Math.abs(out.y)).toBeGreaterThan(CURRENT.peak * 0.95);
    expect(Math.abs(out.x)).toBeLessThan(CURRENT.peak * CURRENT.meander + 1e-6);
  });

  it("carries an idle player along the vessel", () => {
    const sim = veinSim();
    const R = sim.arenaR * CURRENT.bandCenter;
    placePlayer(sim, R, 0);
    stepN(sim, 120);
    const moved = len(sim.player.x - R, sim.player.y);
    expect(moved).toBeGreaterThan(CURRENT.peak * 1.6);
    expect(len(sim.drift.x, sim.drift.y)).toBeGreaterThan(CURRENT.peak * 0.8);
  });

  it("makes riding it fast and fighting it slow, without taking control", () => {
    const R = TUNING.arenaRadius * CURRENT.bandCenter;
    const run = (dir: number): number => {
      const sim = veinSim();
      placePlayer(sim, R, 0);
      sim.godMode = true;
      stepN(sim, 90, { moveX: 0, moveY: dir, lunge: false });
      return sim.player.y;
    };
    const ride = run(1);
    const fight = run(-1);
    expect(ride).toBeGreaterThan(0);
    expect(fight).toBeLessThan(0);
    expect(ride / -fight).toBeGreaterThan(1.6);
  });

  it("carries creatures and feeds red-cell streams from upstream, off-screen", () => {
    const sim = veinSim(3);
    const R = sim.arenaR * CURRENT.bandCenter;
    placePlayer(sim, R, 0);
    sim.godMode = true;
    stepN(sim, 120);
    const cells = sim.creatures.filter((c) => c.species.id === "redcell");
    expect(cells.length).toBeGreaterThanOrEqual(4);
    const speedAt = (c: (typeof cells)[number]): number => {
      const f = sim.flowAt(c.x, c.y, { x: 0, y: 0 });
      return len(f.x, f.y);
    };
    const cell = cells.reduce((a, b) => (speedAt(b) > speedAt(a) ? b : a));
    const x0 = cell.x;
    const y0 = cell.y;
    stepN(sim, 30);
    expect(len(cell.x - x0, cell.y - y0)).toBeGreaterThan(CURRENT.peak * 0.25);
  });
});

describe("current lanes", () => {
  it("follow the current's streamlines, the middle lane on the fastest water", () => {
    const R = TUNING.arenaRadius;
    const out = { x: 0, y: 0 };
    const mean = CURRENT.lanes.map((rho) => {
      let sum = 0;
      let n = 0;
      for (const time of [0, 7.3, 31]) {
        for (let i = 0; i < 48; i++) {
          const th = (i / 48) * TAU;
          const h = 1e-4;
          const r0 = laneRadius(rho, th, time, R);
          const r1 = laneRadius(rho, th + h, time, R);
          const x0 = Math.cos(th) * r0;
          const y0 = Math.sin(th) * r0;
          const tx = Math.cos(th + h) * r1 - x0;
          const ty = Math.sin(th + h) * r1 - y0;
          currentAt(x0, y0, time, R, out);
          const sp = len(out.x, out.y);
          const cross = (tx * out.y - ty * out.x) / (len(tx, ty) * sp);
          expect(Math.abs(cross)).toBeLessThan(1e-3);
          expect(tx * out.x + ty * out.y).toBeGreaterThan(0);
          sum += sp;
          n++;
        }
      }
      return sum / n;
    });
    const [inner = 0, middle = 0, outer = 0] = mean;
    expect(middle).toBeGreaterThan(CURRENT.peak * 0.95);
    expect(middle).toBeGreaterThan(inner);
    expect(middle).toBeGreaterThan(outer);
    expect(Math.min(inner, outer)).toBeGreaterThan(CURRENT.peak * 0.5);
  });
});

function unpaced(s: Sim): number {
  return s.efficiency() / feedPaceGain(s.stage.feedPace, s.player.r);
}

describe("stage pacing", () => {
  it("scales feed growth by the stage's feed growth scale and leaves the apex fight alone", () => {
    const scale = stageById("vein").feedGrowthScale ?? 1;
    expect(scale).toBeLessThan(1);
    const dish = new Sim({ seed: 1, stageId: "dish" });
    const vein = veinSim();
    dish.setPlayerRadius(20);
    vein.setPlayerRadius(20);
    expect(unpaced(vein)).toBeCloseTo(
      (unpaced(dish) / (dish.stage.feedGrowthScale ?? 1)) * scale,
      9,
    );
    const boss = bossSim();
    expect(boss.phase).toBe("boss");
    const ref = new Sim({ seed: 1, stageId: "dish" });
    ref.setPlayerRadius(boss.player.r);
    expect(boss.efficiency()).toBeCloseTo(unpaced(ref) / (ref.stage.feedGrowthScale ?? 1), 9);
  });
});

describe("vein creatures", () => {
  it("telegraph every attack for at least 0.6 s", () => {
    expect(SPECIES.lymphocyte.params.alertTime).toBeGreaterThanOrEqual(0.6);
    expect(SPECIES.neutrophil.params.windup).toBeGreaterThanOrEqual(0.6);
    expect(SPECIES.bcell.params.windup).toBeGreaterThanOrEqual(0.6);
    expect(MACROPHAGE.lungeTelegraph).toBeGreaterThanOrEqual(0.6);
    expect(MACROPHAGE.lungeTelegraphEnraged).toBeGreaterThanOrEqual(0.6);
    expect(MACROPHAGE.burstTell).toBeGreaterThanOrEqual(0.6);
  });

  it("lymphocytes alert, hold, then chase", () => {
    const sim = veinSim();
    sim.godMode = true;
    const c = sim.debugSpawn("lymphocyte", 60, 0, sim.player.r * 1.5);
    const events = stepN(sim, Math.ceil(0.3 / dt));
    expect(events.some((e) => e.type === "alert" && e.id === c.id)).toBe(true);
    expect(c.telegraph).toBeGreaterThan(0);
    const before = len(c.x - sim.player.x, c.y - sim.player.y);
    stepN(sim, Math.ceil(0.55 / dt));
    expect(c.mode).toBe(1);
    stepN(sim, Math.ceil(0.6 / dt));
    expect(c.mode).toBe(2);
    expect(len(c.x - sim.player.x, c.y - sim.player.y)).toBeLessThan(before);
  });

  it("lymphocytes ignore a virus too small to notice", () => {
    const sim = veinSim();
    sim.godMode = true;
    const notice = SPECIES.lymphocyte.params.notice ?? 0;
    const c = sim.debugSpawn("lymphocyte", 60, 0, (sim.player.r / notice) * 1.2);
    const events = stepN(sim, 60);
    expect(events.some((e) => e.type === "alert" && e.id === c.id)).toBe(false);
    expect(c.mode).toBe(0);
  });

  it("neutrophils wind up for at least 0.6 s, then dash in a locked direction", () => {
    const sim = veinSim();
    sim.godMode = true;
    sim.setPlayerRadius(16);
    const c = sim.debugSpawn("neutrophil", 120, 0, 26);
    let t = 0;
    let windupAt = -1;
    let dashAt = -1;
    for (let i = 0; i < 240 && dashAt < 0; i++) {
      const ev = stepN(sim, 1);
      t += dt;
      if (windupAt < 0 && ev.some((e) => e.type === "enemyWindup" && e.id === c.id)) {
        windupAt = t;
      }
      if (ev.some((e) => e.type === "enemyLunge" && e.id === c.id)) {
        dashAt = t;
      }
    }
    expect(windupAt).toBeGreaterThan(0);
    expect(dashAt - windupAt).toBeGreaterThanOrEqual(0.6);
    expect(len(c.vx, c.vy)).toBeGreaterThan(300);
  });

  it("B-cells charge, then fire homing antibodies that are never edible and expire", () => {
    const sim = veinSim();
    sim.setPlayerRadius(30);
    sim.godMode = true;
    const b = sim.debugSpawn("bcell", 260, 0, 38);
    sim.setView({ x: -450, y: -300, w: 900, h: 600 });
    let fireAt = -1;
    let windAt = -1;
    for (let i = 0; i < 60 * 6 && fireAt < 0; i++) {
      const ev = stepN(sim, 1);
      if (windAt < 0 && ev.some((e) => e.type === "enemyWindup" && e.id === b.id)) {
        windAt = sim.time;
      }
      if (ev.some((e) => e.type === "antibodyFire" && e.id === b.id)) {
        fireAt = sim.time;
      }
    }
    expect(fireAt - windAt).toBeGreaterThanOrEqual(0.6);
    const abs = sim.creatures.filter((c) => c.species.id === "antibody");
    expect(abs.length).toBe(2);
    for (const a of abs) {
      expect(a.species.hazard).toBe(true);
      expect(a.edible).toBe(false);
      expect(a.r).toBeLessThan(sim.player.r);
    }
    const ids = new Set(abs.map((a) => a.id));
    const events = stepN(sim, Math.ceil((3 + 0.5) / dt));
    expect(sim.creatures.some((c) => ids.has(c.id))).toBe(false);
    expect(events.some((e) => e.type === "shrink" && e.source === "expire" && ids.has(e.id))).toBe(
      true,
    );
  });

  it("antibodies home with a limited turn rate and are spent on a hit", () => {
    const sim = veinSim();
    sim.setPlayerRadius(20);
    const a = sim.debugSpawn("antibody", -200, 0, 5);
    a.noCull = true;
    a.heading = Math.PI;
    a.timer2 = 150;
    a.turn = 1;
    a.lifetime = 3;
    stepN(sim, 6);
    expect(Math.abs(Math.cos(a.heading) + 1)).toBeLessThan(0.1);
    a.x = -200;
    a.y = 0;
    a.heading = 0.8;
    a.lifetime = 3;
    let hit = false;
    for (let i = 0; i < 60 * 3 && !hit; i++) {
      for (const c of sim.creatures) {
        c.alive = c === a;
      }
      hit = stepN(sim, 1).some((e) => e.type === "hit" && e.byId === a.id);
    }
    expect(hit).toBe(true);
    expect(a.alive).toBe(false);
  });

  it("holds lymphocytes, neutrophils and B-cells off during the opening grace", () => {
    const sim = veinSim();
    sim.graceEnabled = true;
    expect(sim.graceRadius()).toBeGreaterThan(0);
    const hunters = [
      sim.debugSpawn("lymphocyte", 60, 0, sim.player.r * 1.5),
      sim.debugSpawn("neutrophil", -120, 0, 26),
      sim.debugSpawn("bcell", 0, 160, 38),
    ];
    const ids = new Set(hunters.map((c) => c.id));
    const events = stepN(sim, 60 * 3);
    const engaged = events.filter(
      (e) =>
        e.type === "hit" ||
        ((e.type === "alert" || e.type === "enemyWindup" || e.type === "antibodyFire") &&
          ids.has(e.id)),
    );
    expect(engaged).toEqual([]);
    for (const c of hunters) {
      expect(len(c.x - sim.player.x, c.y - sim.player.y) - c.r).toBeGreaterThan(sim.player.r + 20);
    }
  });
});

function bossSim(): Sim {
  const sim = veinSim(2);
  sim.setView({ x: -1200, y: -1200, w: 2400, h: 2400 });
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  stepN(sim, 2);
  stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
  return sim;
}

function inward(sim: Sim, gap: number): void {
  const boss = sim.bossCreature()!;
  const d = len(boss.x, boss.y);
  const ux = d > 1 ? -boss.x / d : 1;
  const uy = d > 1 ? -boss.y / d : 0;
  const k = boss.r + sim.player.r + gap;
  placePlayer(sim, boss.x + ux * k, boss.y + uy * k);
}

/**
 * A touch swimmer of r 56.5 holding the mutation lets the Macrophage's lunge land, waits .40 s,
 * then swims straight away on the first impact's normal: whether she is touched again by the
 * time her invulnerability runs out.
 */
function recontact(seed: number, mutation: string): boolean {
  const sim = veinSim(seed);
  sim.setView({ x: -1200, y: -1200, w: 2400, h: 2400 });
  sim.setTouchInput(true);
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  stepN(sim, 2);
  stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
  sim.applyMutation(mutation);
  sim.setPlayerRadius(56.5);
  const boss = sim.bossCreature()!;
  expect(windUp(sim)).toBe(true);
  let away: SimInput | null = null;
  for (let i = 0; i < 60 * 4 && !away; i++) {
    for (const e of stepN(sim, 1)) {
      if (e.type === "hit" && e.byId === boss.id && !away) {
        away = { moveX: -(e.nx ?? 1), moveY: -(e.ny ?? 0), lunge: false };
      }
    }
  }
  expect(away).not.toBeNull();
  stepN(sim, Math.round(0.4 / dt));
  const p = sim.player;
  for (let i = 0; i < 60 * 4; i++) {
    const hit = stepN(sim, 1, away!).some((e) => e.type === "hit" && e.byId === boss.id);
    if (hit) {
      return true;
    }
    if (p.invuln <= 0 && p.lungeInvuln <= 0) {
      return stepN(sim, Math.round(0.3 / dt), away!).some(
        (e) => e.type === "hit" && e.byId === boss.id,
      );
    }
  }
  return false;
}

function windUp(sim: Sim): boolean {
  const boss = sim.bossCreature()!;
  inward(sim, 200);
  let windup = false;
  for (let i = 0; i < 60 * 12 && !windup; i++) {
    windup = stepN(sim, 1).some(
      (e) => e.type === "enemyWindup" && e.id === boss.id && e.kind === "lunge",
    );
    if (!windup) {
      inward(sim, 200);
    }
  }
  return windup;
}

/** Whether a swimmer heading up past a Call net still takes her point, with the net on a given curve. */
function netSwim(curve: number): number {
  const sim = new Sim({ seed: 3, stageId: "vein" });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setTouchInput(true);
  sim.setPlayerRadius(58.61);
  const p = sim.player;
  p.x = 0;
  p.y = 0;
  p.vx = 0;
  p.vy = 0;
  sim.setView({ x: -1500, y: -1500, w: 3000, h: 3000 });
  const host = sim.threatHost();
  const v = (host.baseTop ?? host.topSpeed) * MACROPHAGE.callSpeed;
  const net = fireAntibody(
    (def, x, y, r) => sim.debugSpawn(def.id, x, y, r),
    -420,
    -500,
    0,
    v,
    p.r * MACROPHAGE.callR,
    0,
    MACROPHAGE.callLife,
    SPECIES.callNet,
  );
  net.curve = curve;
  const route = {
    points: [{ x: 1, y: 0 }],
    take: p.r,
    from: 0,
    until: 0.5,
    react: 0.4,
    tail: 1.5,
    away: { x: 0, y: 1000 },
  };
  return veinRouteTaken(host, route, undefined, true);
}

function missLunge(
  sim: Sim,
  seen: Array<SimEvent> = [],
  each: (ev: Array<SimEvent>) => void = () => {},
): SimEvent | undefined {
  const boss = sim.bossCreature()!;
  if (!windUp(sim)) {
    return undefined;
  }
  for (let i = 0; i < 180; i++) {
    const d = boss.r + sim.player.r + 160;
    const sx = -Math.sin(boss.heading) * d;
    const sy = Math.cos(boss.heading) * d;
    const k = len(boss.x + sx, boss.y + sy) <= len(boss.x - sx, boss.y - sy) ? 1 : -1;
    placePlayer(sim, boss.x + sx * k, boss.y + sy * k);
    const ev = stepN(sim, 1);
    seen.push(...ev);
    each(ev);
    const over = ev.find((e) => e.type === "bossOverextend");
    if (over) {
      return over;
    }
  }
  return undefined;
}

function parts(sim: Sim): Array<Creature> {
  return sim.creatures.filter((c) => c.alive && c.species.id === "lysosome");
}

describe("macrophage", () => {
  it("keeps Titan's and Molting Shock's knockback as an escape from her repeat contact", () => {
    for (const mutation of ["molt", "titan"]) {
      const again: Array<number> = [];
      for (let seed = 1; seed <= 12; seed++) {
        if (recontact(seed, mutation)) {
          again.push(seed);
        }
      }
      expect({ mutation, again }).toEqual({ mutation, again: [] });
    }
  });

  it("arrives much larger than the swimmer, a feeding boss with no sacs out", () => {
    const sim = bossSim();
    const boss = sim.bossCreature()!;
    expect(sim.phase).toBe("boss");
    expect(boss.species.id).toBe("macrophage");
    expect(boss.r).toBe(MACROPHAGE.radius);
    expect(boss.r).toBeGreaterThan(sim.player.r * 3);
    expect(sim.boss!.feeds).toBe(true);
    expect(sim.bossParts()).toEqual({ left: 0, total: 0 });
    expect(sim.creatures.some((c) => c.species.id === "lysosome")).toBe(false);
  });

  it("a clean miss costs her nothing; the dodged shoulder breaks into two loose parts out in open water", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    const A = boss.r * boss.r;
    const P = sim.player.r * sim.player.r;
    const p = sim.player.r;
    const seen: Array<SimEvent> = [];
    const over = missLunge(sim, seen);
    expect(over?.type).toBe("bossOverextend");
    if (over?.type !== "bossOverextend") {
      return;
    }
    expect(seen.find((e) => e.type === "bossRush")).toMatchObject({ out: "whiff", bank: "full" });
    expect(mac.missAge()).toBeGreaterThanOrEqual(MACROPHAGE.splitAt);
    expect(mac.missAge()).toBeLessThan(MACROPHAGE.splitAt + dt * 1.5);
    expect(boss.r * boss.r).toBeCloseTo(A, 6);
    const set = parts(sim);
    expect(set).toHaveLength(MACROPHAGE.sacSets[0]);
    expect(over.ids).toEqual(set.map((c) => c.id));
    expect(over.proved).toBeGreaterThanOrEqual(2);
    expect(sim.bossParts()).toEqual({ left: 2, total: 2 });
    const hx = Math.cos(boss.heading);
    const hy = Math.sin(boss.heading);
    for (const c of set) {
      expect(c.edible).toBe(true);
      expect(c.parentId).toBe(boss.id);
      expect(c.r).toBeCloseTo(p * MACROPHAGE.sacRadius, 0);
      expect(len(c.x - boss.x, c.y - boss.y)).toBeGreaterThanOrEqual(
        boss.r + MACROPHAGE.trailClear * p,
      );
      expect(Math.sign(hx * (c.y - boss.y) - hy * (c.x - boss.x))).toBe(over.side);
    }
    expect(len(set[1].x - set[0].x, set[1].y - set[0].y) / p).toBeCloseTo(MACROPHAGE.trailGap, 1);
    const r1 = boss.r;
    placePlayer(sim, set[0].x, set[0].y);
    const eaten = stepN(sim, 1);
    const eat = eaten.find((e) => e.type === "eat" && e.id === set[0].id);
    expect(eat?.type === "eat" && eat.gain).toBeCloseTo(MACROPHAGE.sacGain * P, 3);
    expect(eaten.some((e) => e.type === "bossShrink")).toBe(true);
    const floor = (sim.player.r * MACROPHAGE.flipFloor) ** 2;
    expect(boss.r * boss.r).toBeCloseTo(r1 * r1 - (r1 * r1 - floor) / MACROPHAGE.actCatches, 3);
    expect(mac.sacsCaught()).toBe(1);
    expect(sim.bossParts()).toEqual({ left: 1, total: 2 });
    inward(sim, 500);
    const later = stepN(sim, Math.ceil(MACROPHAGE.overextendTime / dt) + 2);
    const back = later.find((e) => e.type === "bossRetract");
    expect(back?.type === "bossRetract" && back.ids).toEqual([set[1].id]);
    expect(parts(sim)).toHaveLength(0);
    expect(sim.bossParts()).toEqual({ left: 0, total: 0 });
  });

  it("keeps every live part R + 3.25 swimmer radii off her, and an ordinary swimmer takes both without touching her", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    const over = missLunge(sim);
    expect(over?.type).toBe("bossOverextend");
    sim.godMode = false;
    const want = parts(sim);
    expect(want).toHaveLength(2);
    const taken: Array<number> = [];
    let closest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 60 * 3 && taken.length < want.length; i++) {
      const p = sim.player;
      for (const c of parts(sim)) {
        expect(len(c.x - boss.x, c.y - boss.y)).toBeGreaterThanOrEqual(
          boss.r + MACROPHAGE.trailClear * p.r - 1e-6,
        );
      }
      const q = want.find((c) => !taken.includes(c.id));
      let input = idle;
      if (q && mac.missAge() >= MACROPHAGE.trailReact) {
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = len(dx, dy) || 1;
        input = { moveX: dx / d, moveY: dy / d, lunge: false };
      }
      for (const e of stepN(sim, 1, input)) {
        expect(e.type).not.toBe("hit");
        if (e.type === "eat" && want.some((c) => c.id === e.id)) {
          taken.push(e.id);
        }
      }
      closest = Math.min(closest, len(p.x - boss.x, p.y - boss.y) - boss.r - p.r);
    }
    expect(taken).toEqual(want.map((c) => c.id));
    expect(mac.stateName()).toBe("overextend");
    expect(closest).toBeGreaterThan(sim.player.r);
  });

  it("brakes once on a clean miss and only slows after, so her slide ends where the trail was planned", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    let rush = 0;
    const slide: Array<number> = [];
    const over = missLunge(sim, [], (ev) => {
      if (mac.stateName() === "lunge") {
        rush = len(boss.vx, boss.vy);
      } else if (rush > 0 && (slide.length > 0 || ev.some((e) => e.type === "bossRush"))) {
        slide.push(len(boss.vx, boss.vy));
      }
    });
    expect(over?.type).toBe("bossOverextend");
    expect(slide.length).toBeGreaterThan(1);
    expect(slide[0]).toBeLessThanOrEqual(rush * MACROPHAGE.overextendBrake);
    for (let i = 1; i < slide.length; i++) {
      expect(slide[i]).toBeLessThanOrEqual(slide[i - 1]);
    }
  });

  it("pays nothing for a rush that lands or glances: no parts, no shrink", () => {
    for (const god of [false, true]) {
      const sim = bossSim();
      sim.godMode = true;
      const boss = sim.bossCreature()!;
      expect(windUp(sim)).toBe(true);
      sim.godMode = god;
      const A = boss.r * boss.r;
      const seen: Array<SimEvent> = [];
      for (let i = 0; i < 150 && !seen.some((e) => e.type === "bossRush"); i++) {
        if (macrophageOf(sim.boss)!.stateName() === "lunge") {
          const k = boss.r + sim.player.r * 0.1;
          placePlayer(
            sim,
            boss.x + Math.cos(boss.heading) * k,
            boss.y + Math.sin(boss.heading) * k,
          );
        }
        seen.push(...stepN(sim, 1));
      }
      expect(seen.find((e) => e.type === "bossRush")).toMatchObject({
        out: god ? "glance" : "hit",
        bank: "",
      });
      expect(seen.some((e) => e.type === "hit")).toBe(!god);
      seen.push(...stepN(sim, 30));
      expect(seen.some((e) => e.type === "bossOverextend")).toBe(false);
      expect(parts(sim)).toHaveLength(0);
      expect(boss.r * boss.r).toBeCloseTo(A, 6);
    }
  });

  it("proves the way out again at the lock even with none of her antibodies out", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    expect(windUp(sim)).toBe(true);
    const seen: Array<SimEvent> = [];
    for (let i = 0; i < 90 && mac.stateName() === "lunge-telegraph"; i++) {
      if (mac.stateLeft() <= MACROPHAGE.lungeLock + dt * 2) {
        const k = boss.r + sim.player.r + 6;
        placePlayer(sim, boss.x + Math.cos(boss.heading) * k, boss.y + Math.sin(boss.heading) * k);
      }
      seen.push(...stepN(sim, 1));
    }
    expect(sim.creatures.some((c) => c.alive && c.species.id === "antibody")).toBe(false);
    expect(mac.vetoed).toBe(1);
    expect(seen.some((e) => e.type === "tellCancel" && e.id === boss.id)).toBe(true);
    expect(seen.some((e) => e.type === "bossSurge")).toBe(false);
  });

  it("proves a fresh reaction at every lock, with no credit for the tell already shown", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    expect(windUp(sim)).toBe(true);
    const d0 = len(sim.player.x - boss.x, sim.player.y - boss.y);
    const a0 = Math.atan2(sim.player.y - boss.y, sim.player.x - boss.x) + 0.35;
    placePlayer(sim, boss.x + Math.cos(a0) * d0, boss.y + Math.sin(a0) * d0);
    const seen: Array<SimEvent> = [];
    let placed = false;
    let held = idle;
    for (let i = 0; i < 90 && mac.stateName() === "lunge-telegraph"; i++) {
      if (!placed && mac.stateLeft() <= MACROPHAGE.lungeLock + dt * 1.5) {
        placed = true;
        const p = sim.player;
        const hx = Math.cos(boss.heading);
        const hy = Math.sin(boss.heading);
        const side = boss.r + p.r * 1.6;
        placePlayer(
          sim,
          boss.x + hx * (boss.r + 60) - hy * side,
          boss.y + hy * (boss.r + 60) + hx * side,
        );
        p.vx = hy * sim.topSpeed();
        p.vy = -hx * sim.topSpeed();
        held = { moveX: hy, moveY: -hx, lunge: false };
        p.moveX = held.moveX;
        p.moveY = held.moveY;
      }
      seen.push(...stepN(sim, 1, held));
    }
    expect(placed).toBe(true);
    expect(mac.vetoed).toBe(1);
    expect(seen).toContainEqual({ type: "tellCancel", id: boss.id, reason: "blocked" });
    expect(seen.some((e) => e.type === "attackLock" || e.type === "bossSurge")).toBe(false);
  });

  it("logs the lock of every cast that goes on to rush", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const seen: Array<SimEvent> = [];
    expect(missLunge(sim, seen)?.type).toBe("bossOverextend");
    const lock = seen.findIndex((e) => e.type === "attackLock" && e.id === boss.id);
    const surge = seen.findIndex((e) => e.type === "bossSurge" && e.id === boss.id);
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(surge).toBeGreaterThan(lock);
  });

  it("checks each part again at the split: one under a thumb never opens and the proof count is redone", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    const seen: Array<SimEvent> = [];
    let covered: { x: number; y: number } | null = null;
    const over = missLunge(sim, seen, (ev) => {
      const trail = mac.pendingTrail();
      if (!covered && trail && ev.some((e) => e.type === "bossRush")) {
        const q = trail.points[0];
        covered = { x: q.x, y: q.y };
        const v = { x: -1200, y: -1200, w: 2400, h: 2400 };
        sim.setControlZones([{ x: (q.x - v.x) / v.w, y: (q.y - v.y) / v.h, r: 0.03 }]);
      }
    });
    expect(over?.type).toBe("bossOverextend");
    if (over?.type !== "bossOverextend" || !covered) {
      return;
    }
    const at = covered as { x: number; y: number };
    const set = parts(sim);
    expect(set.length).toBe(MACROPHAGE.sacSets[0] - 1);
    expect(over.ids).toEqual(set.map((c) => c.id));
    for (const c of set) {
      expect(len(c.x - at.x, c.y - at.y)).toBeGreaterThan(sim.player.r);
    }
    expect(over.proved).toBeLessThanOrEqual(set.length);
    expect(boss.alive).toBe(true);
  });

  it("sets each part back to the clearance on the very step the swimmer grows", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    expect(missLunge(sim)?.type).toBe("bossOverextend");
    expect(parts(sim).length).toBeGreaterThan(0);
    const p = sim.player;
    const r0 = p.r;
    const meals = Array.from({ length: 6 }, () => sim.debugSpawn("redcell", p.x, p.y, r0 * 0.9));
    stepN(sim, 1);
    expect(meals.every((m) => !m.alive)).toBe(true);
    expect(p.r).toBeGreaterThan(r0 * 1.06);
    for (const c of parts(sim)) {
      expect(len(c.x - boss.x, c.y - boss.y)).toBeGreaterThanOrEqual(
        boss.r + MACROPHAGE.trailClear * p.r - 1e-6,
      );
    }
  });

  it("grows in the room food she eats only once her trail is gone, never into a live part", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    expect(missLunge(sim)?.type).toBe("bossOverextend");
    const r0 = boss.r;
    const host: BossHost = sim["bossHost"]();
    mac.feed(host, r0 * r0 * 0.2);
    for (let i = 0; i < 30; i++) {
      stepN(sim, 1);
      for (const c of parts(sim)) {
        expect(len(c.x - boss.x, c.y - boss.y)).toBeGreaterThanOrEqual(
          boss.r + MACROPHAGE.trailClear * sim.player.r - 1e-6,
        );
      }
    }
    expect(boss.r).toBeCloseTo(r0, 6);
    for (let i = 0; i < 60 * 3 && mac.stateName() === "overextend"; i++) {
      stepN(sim, 1);
    }
    const d = len(boss.x, boss.y) || 1;
    placePlayer(sim, (-boss.x / d) * (sim.arenaR * 0.8), (-boss.y / d) * (sim.arenaR * 0.8));
    stepN(sim, 2);
    expect(boss.r * boss.r).toBeCloseTo(r0 * r0 * 1.2, 0);
  });

  it("renews a set on every miss by the catches banked, 2, 2, 3 then 3, 4, and the fourteenth catch flips her", () => {
    const sim = bossSim();
    sim.godMode = true;
    const mac = macrophageOf(sim.boss)!;
    const sets: Array<number> = [];
    const caughtAt: Array<number> = [];
    for (let k = 0; k < 5; k++) {
      mac["callTimer"] = 99;
      const boss = sim.bossCreature()!;
      boss.x = 0;
      boss.y = 0;
      caughtAt.push(mac.sacsCaught());
      const over = missLunge(sim);
      expect(over?.type).toBe("bossOverextend");
      sets.push(over?.type === "bossOverextend" ? over.exposed : 0);
      for (const c of parts(sim)) {
        placePlayer(sim, c.x, c.y);
        stepN(sim, 1);
      }
      inward(sim, 500);
      stepN(sim, Math.ceil((MACROPHAGE.overextendTime + MACROPHAGE.missRecover) / dt) + 2);
    }
    expect(caughtAt).toEqual([0, 2, 4, 7, 10]);
    expect(sets).toEqual([2, 2, 3, 3, 4]);
    expect(mac.sacsCaught()).toBe(MACROPHAGE.actCatches);
    expect(sim.bossCreature()!.r).toBeLessThan(sim.player.r);
  });

  it("banks a partial catch toward the next set and enrages at the seventh catch, not before", () => {
    const sim = bossSim();
    sim.godMode = true;
    const mac = macrophageOf(sim.boss)!;
    const sets: Array<number> = [];
    const enragedAt: Array<boolean> = [];
    while (mac.sacsCaught() < MACROPHAGE.actEnrage) {
      mac["callTimer"] = 99;
      const boss = sim.bossCreature()!;
      boss.x = 0;
      boss.y = 0;
      const over = missLunge(sim);
      expect(over?.type).toBe("bossOverextend");
      sets.push(over?.type === "bossOverextend" ? over.exposed : 0);
      const [first] = parts(sim);
      placePlayer(sim, first.x, first.y);
      stepN(sim, 1);
      enragedAt.push(mac.isEnraged());
      inward(sim, 500);
      stepN(sim, Math.ceil((MACROPHAGE.overextendTime + MACROPHAGE.missRecover) / dt) + 2);
    }
    expect(sets).toEqual([2, 2, 2, 2, 3, 3, 3]);
    expect(enragedAt).toEqual([false, false, false, false, false, false, true]);
  });

  it("calls at most two nets from the wall and buds no recruits; each net is hers and curves", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const windups: Array<{ x: number; y: number }> = [];
    const fires: Array<number | undefined> = [];
    const nets = new Map<number, [number, number]>();
    for (let i = 0; i < 60 * 60; i++) {
      inward(sim, 500);
      for (const e of stepN(sim, 1)) {
        if (e.type === "enemyWindup" && e.id === boss.id && e.kind === "call") {
          windups.push({ x: e.x, y: e.y });
        }
        if (e.type === "antibodyFire" && e.kind === "call") {
          expect(e.id).toBe(boss.id);
          fires.push(e.cast);
        }
      }
      for (const c of sim.creatures) {
        expect(c.alive && c.species.id === "recruit").toBe(false);
        if (c.alive && c.species.id === "callNet") {
          expect(c.parentId).toBe(boss.id);
          expect(macrophageOf(sim.boss)!.owns(c.id)).toBe(true);
          nets.set(c.id, [nets.get(c.id)?.[0] ?? c.heading, c.heading]);
        }
      }
    }
    expect(fires.length).toBeGreaterThan(0);
    expect(fires.length).toBeLessThanOrEqual(MACROPHAGE.callCount);
    expect(nets.size).toBe(fires.length);
    for (const w of windups) {
      expect(Math.hypot(w.x, w.y)).toBeGreaterThan(sim.arenaR * 0.8);
    }
    for (const hs of nets.values()) {
      expect(Math.abs(hs[1] - hs[0])).toBeGreaterThan(0.3);
    }
  });

  it("opens no Call while no wall is on screen, and owes none for it", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    let calls = 0;
    for (let i = 0; i < 60 * 30; i++) {
      inward(sim, 500);
      sim.setView({ x: sim.player.x - 150, y: sim.player.y - 150, w: 300, h: 300 });
      for (const e of stepN(sim, 1)) {
        if (e.type === "enemyWindup" && e.id === boss.id && e.kind === "call") {
          calls++;
        }
      }
    }
    expect(calls).toBe(0);
    expect(mac["calls"]).toBe(0);
  });

  it("drops a Call whose net leaves no way out at its lock, and throws nothing", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const mac = macrophageOf(sim.boss)!;
    const proof = mac["callExit"].bind(mac);
    mac["callExit"] = (host: BossHost, call: never, wait: number, since: number) =>
      wait < MACROPHAGE.callTell ? false : proof(host, call, wait, since);
    let tells = 0;
    let blocked = 0;
    let nets = 0;
    for (let i = 0; i < 60 * 40; i++) {
      inward(sim, 500);
      for (const e of stepN(sim, 1)) {
        if (e.type === "enemyWindup" && e.id === boss.id && e.kind === "call") {
          tells++;
        }
        if (e.type === "tellCancel" && e.id === boss.id && e.reason === "blocked") {
          blocked++;
        }
        if (e.type === "antibodyFire" && e.kind === "call") {
          nets++;
        }
      }
    }
    expect(tells).toBeGreaterThan(0);
    expect(blocked).toBeGreaterThanOrEqual(tells);
    expect(nets).toBe(0);
    expect(sim.creatures.some((c) => c.alive && c.species.id === "callNet")).toBe(false);
  });

  it("projects a live Call net along its curve in every later escape check, not straight", () => {
    expect(netSwim(0)).toBe(1);
    expect(netSwim(MACROPHAGE.callTurn)).toBe(0);
  });

  it("never lunges at a swimmer who has no way out of it", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const ev: Array<SimEvent> = [];
    for (let i = 0; i < 60 * 12; i++) {
      placePlayer(sim, boss.x + boss.r + sim.player.r + 12, boss.y);
      ev.push(...stepN(sim, 1));
    }
    expect(ev.some((e) => e.type === "bossSurge")).toBe(false);
    expect(ev.some((e) => e.type === "enemyWindup" && e.id === boss.id && e.kind === "lunge")).toBe(
      false,
    );
  });

  it("flips to edible and flees once smaller, then is devoured into the Outbreak", () => {
    const sim = bossSim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    boss.r = sim.player.r * 0.9;
    const ev = stepN(sim, 2);
    expect(ev.some((e) => e.type === "bossEdible" && e.edible)).toBe(true);
    expect(sim.boss!.stateName()).toBe("flee");
    placePlayer(sim, boss.x, boss.y);
    const done = stepN(sim, 1);
    expect(done.some((e) => e.type === "bossDevour")).toBe(true);
    expect(sim.phase).toBe("outbreak");
  });
});
