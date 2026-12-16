import { describe, expect, it } from "vite-plus/test";
import { DISH_PRESSURE, setDishPressure } from "./dishPressure.ts";
import type { ThreatHost } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { len, wrapAngle } from "./math.ts";
import { coneAccel, plainAccel, playerPulseCap, PULSE, PULSE_TELL } from "./rotiferPulse.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import type { Creature, ViewRect, ViewZone } from "./types.ts";

const dt = 1 / 60;
const WIDE: ViewRect = { x: -600, y: -350, w: 1200, h: 700 };
const idle = { moveX: 0, moveY: 0, lunge: false };

function quiet(r = 33): Sim {
  const sim = new Sim({ seed: 7, stageId: "dish", view: WIDE });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setPlayerRadius(r);
  sim.setView(WIDE);
  return sim;
}

function rotifer(sim: Sim, x: number, y: number, heading: number): Creature {
  const c = sim.debugSpawn("rotifer", x, y, 60);
  c.age = 10;
  c.heading = heading;
  c.vx = 0;
  c.vy = 0;
  return c;
}

function host(sim: Sim, time: number, zones: ReadonlyArray<ViewZone> = []): ThreatHost {
  return { ...sim.threatHost(), time, view: WIDE, zones, progress: 0.6 };
}

interface Drive {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

function play(
  sim: Sim,
  from: number,
  seconds: number,
  drive: (t: number) => Drive,
  zones: ReadonlyArray<ViewZone> = [],
): Array<SimEvent & { at: number }> {
  const threats = sim.threats!;
  const p = sim.player;
  const out: Array<SimEvent & { at: number }> = [];
  for (let t = from; t < from + seconds; t += dt) {
    const d = drive(t);
    p.x = d.x;
    p.y = d.y;
    p.vx = d.vx;
    p.vy = d.vy;
    threats.update(host(sim, t, zones), dt);
    for (const e of sim.drainEvents()) {
      out.push({ ...e, at: t });
    }
  }
  return out;
}

function approaching(sim: Sim, speed = 0.6): (t: number) => Drive {
  const v = sim.topSpeed() * speed;
  return () => ({ x: -200, y: 0, vx: v, vy: 0 });
}

function tells(events: ReadonlyArray<SimEvent & { at: number }>): Array<number> {
  return events.flatMap((e) => (e.type === "dishTell" && e.kind === "inhale" ? [e.at] : []));
}

function passive(scale: number) {
  const before = DISH_PRESSURE.pullPlayer;
  setDishPressure({ pullPlayer: scale });
  try {
    const sim = quiet();
    const rot = rotifer(sim, 150, 0, Math.PI);
    rot.vortex = 1;
    const food = sim.debugSpawn("coccus", 40, 40, 8);
    food.age = 10;
    food.vx = 0;
    food.vy = 0;
    sim.step(dt, idle);
    return { player: sim.player.vx, food: food.vx };
  } finally {
    setDishPressure({ pullPlayer: before });
  }
}

function zoneAt(x: number, y: number): ViewZone {
  return { x: (x - WIDE.x) / WIDE.w, y: (y - WIDE.y) / WIDE.h, r: 30 / WIDE.w };
}

function laneTells(x: number, zones: ReadonlyArray<ViewZone>): number {
  const sim = quiet();
  rotifer(sim, x, 0, Math.PI);
  return tells(play(sim, 4, 1.2, approaching(sim), zones)).length;
}

function walledTells(walls: boolean): number {
  const sim = quiet();
  rotifer(sim, 150, 0, Math.PI);
  if (walls) {
    for (let k = 0; k < 13; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 8;
      const wall = sim.debugSpawn("amoeba", -200 + Math.cos(a) * 90, Math.sin(a) * 90, 40);
      wall.age = 10;
      wall.vx = 0;
      wall.vy = 0;
    }
  }
  return tells(play(sim, 4, 1.2, approaching(sim))).length;
}

function pullGain(shift: number) {
  const sim = quiet();
  const rot = rotifer(sim, 150, 0, Math.PI);
  const p = sim.player;
  const v = sim.topSpeed() * 0.6;
  let at = Number.NaN;
  let tell = 0;
  let pull = 0;
  while (sim.time < 12 && (Number.isNaN(at) || sim.time < at + PULSE.gape + PULSE.pull)) {
    if (Number.isNaN(at)) {
      Object.assign(p, { x: -200, y: 0, vx: v, vy: 0 });
    } else {
      const locked = sim.time >= at + PULSE.gape - PULSE.lock;
      Object.assign(p, { x: -40, y: locked ? shift : 0, vx: 0, vy: 0 });
    }
    sim.setView(WIDE);
    sim.step(dt, idle);
    for (const c of sim.creatures) {
      if (c !== rot) {
        c.alive = false;
      }
    }
    if (Number.isNaN(at)) {
      if (sim.drainEvents().some((e) => e.type === "dishTell" && e.id === rot.id)) {
        at = sim.time;
      }
      continue;
    }
    const phase = sim.threats!.tellOf(rot, sim.time)?.phase;
    const gain = len(p.vx, p.vy) / dt;
    if (phase === "tell") {
      tell = Math.max(tell, gain);
    } else if (phase === "sweep") {
      pull = Math.max(pull, gain);
    }
  }
  expect(Number.isNaN(at)).toBe(false);
  return { tell, pull };
}

describe("Rotifer pulse", () => {
  it("pulls the swimmer at 0.15x the old passive strength while food keeps streaming", () => {
    const none = passive(0);
    const old = passive(1);
    const now = passive(DISH_PRESSURE.pullPlayer);
    expect(DISH_PRESSURE.pullPlayer).toBe(0.15);
    expect(old.player - none.player).toBeGreaterThan(0);
    expect((now.player - none.player) / (old.player - none.player)).toBeCloseTo(0.15, 5);
    expect(now.food).toBeCloseTo(old.food, 9);
    expect(now.food).toBeGreaterThan(0);
  });

  it("patrols at 45 instead of 24", () => {
    expect(SPECIES.rotifer.params.speed).toBe(45);
  });

  it("caps the swimmer's pull at min(420, 0.55x plain acceleration), 0.30x at radius 15 or less", () => {
    expect(playerPulseCap(10)).toBeCloseTo(0.3 * plainAccel(10), 6);
    expect(playerPulseCap(15)).toBeCloseTo(0.3 * plainAccel(15), 6);
    expect(playerPulseCap(30)).toBeCloseTo(0.55 * plainAccel(30), 6);
    expect(playerPulseCap(56)).toBe(420);
    for (let r = 10; r <= 80; r += 0.5) {
      expect(playerPulseCap(r)).toBeLessThanOrEqual(Math.min(420, 0.55 * plainAccel(r)) + 1e-9);
    }
  });

  it("draws only through a fixed +-32 degree cone that tapers at its edge and ends at 4.9 radii", () => {
    const out = { x: 0, y: 0 };
    const reach = 4.9 * 60;
    const at = (deg: number, d: number) => {
      const a = (deg * Math.PI) / 180;
      return len(coneAccel(0, 0, 0, reach, Math.cos(a) * d, Math.sin(a) * d, 100, out).x, out.y);
    };
    expect(at(0, 100)).toBeCloseTo(100, 6);
    expect(at(15, 100)).toBeCloseTo(100, 6);
    expect(at(28, 100)).toBeGreaterThan(0);
    expect(at(28, 100)).toBeLessThan(at(20, 100));
    expect(at(32.5, 100)).toBe(0);
    expect(at(90, 100)).toBe(0);
    expect(at(0, reach + 1)).toBe(0);
    expect(at(0, reach * 0.95)).toBeLessThan(100);
    coneAccel(0, 0, 0, reach, 100, 0, 100, out);
    expect(out.x).toBeLessThan(0);
  });

  it("starts a lane pulse at an approaching swimmer with no meal and no steady travel", () => {
    const sim = quiet();
    const rot = rotifer(sim, 150, 0, Math.PI);
    const events = play(sim, 4, 1.2, approaching(sim));
    const at = tells(events);
    expect(at.length).toBe(1);
    expect(sim.threats!.metrics.roles.lane).toBe(1);
    expect(rot.telegraphKind).toBe(PULSE_TELL);
  });

  it("gapes 0.9 s, locks its aim for the last 0.4 s, pulls 0.85 s, rests 0.65 s and cools about 4 s", () => {
    const sim = quiet();
    const rot = rotifer(sim, 150, 0, Math.PI);
    const th = sim.threats!;
    const v = sim.topSpeed() * 0.6;
    const sway = (t: number): Drive => ({ x: -200, y: Math.sin(t * 9) * 60, vx: v, vy: 0 });
    const events: Array<SimEvent & { at: number }> = [];
    const aims: Array<number> = [];
    let first = Number.NaN;
    for (let t = 4; t < 16; t += dt) {
      const d = sway(t);
      Object.assign(sim.player, d);
      th.update(host(sim, t), dt);
      for (const e of sim.drainEvents()) {
        events.push({ ...e, at: t });
        if (e.type === "dishTell" && Number.isNaN(first)) {
          first = t;
        }
      }
      if (Number.isNaN(first)) {
        continue;
      }
      const u = t - first;
      const tv = th.tellOf(rot, t);
      const near = (edge: number) => Math.abs(u - edge) < dt / 2;
      const ends = [PULSE.gape, PULSE.gape + PULSE.pull, PULSE.gape + PULSE.pull + PULSE.slack];
      if (!ends.some(near)) {
        if (u < ends[0]) {
          expect(tv?.phase).toBe("tell");
        } else if (u < ends[1]) {
          expect(tv?.phase).toBe("sweep");
        } else if (u < ends[2]) {
          expect(tv?.phase).toBe("rest");
        }
      }
      if (tv && u >= PULSE.gape - PULSE.lock + dt && u < PULSE.gape + PULSE.pull) {
        aims.push(tv.aim);
      }
      th.drive(rot, host(sim, t), dt, { ax: 0, ay: 0, cap: 0 });
    }
    const at = tells(events);
    const fires = events.flatMap((e) => (e.type === "dishFire" ? [e.at] : []));
    expect(at.length).toBeGreaterThanOrEqual(2);
    expect(fires[0] - at[0]).toBeCloseTo(PULSE.gape, 1);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(
      PULSE.gape + PULSE.pull + PULSE.slack + PULSE.cool - dt,
    );
    expect(at[1] - at[0]).toBeLessThan(PULSE.gape + PULSE.pull + PULSE.slack + PULSE.cool + 1);
    expect(Math.max(...aims) - Math.min(...aims)).toBeLessThan(1e-9);
  });

  it("prefers contested prey, turns its mouth onto it and keeps the pulse when the meal disappears", () => {
    const sim = quiet();
    const meal = sim.debugSpawn("coccus", 40, -60, 12);
    meal.age = 10;
    meal.vx = 0;
    meal.vy = 0;
    const rot = rotifer(sim, 140, -170, (3 * Math.PI) / 4);
    const v = sim.topSpeed() * 0.6;
    const dir = { x: 40 + 200, y: -60 };
    const d = Math.hypot(dir.x, dir.y);
    const drive = () => ({ x: -200, y: 0, vx: (dir.x / d) * v, vy: (dir.y / d) * v });
    const events = play(sim, 4, 1.2, drive);
    const at = tells(events);
    expect(at.length).toBe(1);
    expect(sim.threats!.metrics.roles.meal).toBe(1);
    const th = sim.threats!;
    let t = at[0] + 0.3;
    meal.alive = false;
    let fired = false;
    for (; t < at[0] + PULSE.gape + 0.2; t += dt) {
      th.update(host(sim, t), dt);
      const out = { ax: 0, ay: 0, cap: 0 };
      th.drive(rot, host(sim, t), dt, out);
      fired ||= sim.drainEvents().some((e) => e.type === "dishFire" && e.id === rot.id);
    }
    expect(fired).toBe(true);
    const toMeal = Math.atan2(-60 - rot.y, 40 - rot.x);
    expect(Math.abs(wrapAngle(rot.heading - toMeal))).toBeLessThan(0.05);
  });

  it("never starts while the body is off screen or under a touch control", () => {
    expect(laneTells(150, [])).toBe(1);
    expect(laneTells(150, [zoneAt(150, 0)])).toBe(0);
    expect(laneTells(580, [])).toBe(0);
  });

  it("never stacks a second pull on the swimmer", () => {
    const sim = quiet();
    const a = rotifer(sim, 150, -80, Math.PI);
    const b = rotifer(sim, 150, 120, Math.PI);
    const th = sim.threats!;
    const v = sim.topSpeed() * 0.6;
    const windows: Array<[number, number]> = [];
    const open = new Map<number, number>();
    for (let t = 4; t < 20; t += dt) {
      sim.player.x = -200;
      sim.player.y = 20;
      sim.player.vx = v;
      sim.player.vy = 0;
      th.update(host(sim, t), dt);
      for (const e of sim.drainEvents()) {
        if (e.type === "dishFire" && e.kind === "inhale") {
          open.set(e.id, t);
        }
      }
      for (const c of [a, b]) {
        const tv = th.tellOf(c, t);
        const s = open.get(c.id);
        if (s !== undefined && tv?.phase !== "sweep") {
          windows.push([s, t]);
          open.delete(c.id);
        }
      }
    }
    expect(windows.length).toBeGreaterThanOrEqual(2);
    windows.sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < windows.length; i++) {
      expect(windows[i][0]).toBeGreaterThanOrEqual(windows[i - 1][1] - dt);
    }
  });

  it("holds the pulse when the force would leave the swimmer no exit", () => {
    expect(walledTells(false)).toBe(1);
    expect(walledTells(true)).toBe(0);
  });

  it("draws the swimmer toward the mouth only during the pull and only inside the locked cone", () => {
    const inside = pullGain(0);
    expect(inside.tell).toBe(0);
    expect(inside.pull).toBeGreaterThan(0);
    expect(inside.pull).toBeLessThanOrEqual(playerPulseCap(33) + 1e-6);
    expect(pullGain(160).pull).toBe(0);
  });
});
