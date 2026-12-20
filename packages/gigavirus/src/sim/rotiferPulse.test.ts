import { describe, expect, it, vi, onTestFinished } from "vite-plus/test";
import { coverZones } from "../game/ui/coverZones.ts";
import { Director } from "./director.ts";
import { DISH_PRESSURE } from "./dishPressure.ts";
import type { ThreatHost } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { len, wrapAngle } from "./math.ts";
import {
  coneAccel,
  coneWeight,
  mouthOf,
  plainAccel,
  playerPulseCap,
  PULSE,
  PULSE_TELL,
  pulseReach,
} from "./rotiferPulse.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import { inView, underControl } from "./threatGate.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput, ViewRect, ViewZone } from "./types.ts";
import { pinUnstagedDish } from "./stagedEntrances.ts";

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

function passive() {
  const sim = quiet();
  const rot = rotifer(sim, 150, 0, Math.PI);
  const food = sim.debugSpawn("coccus", 40, 40, 8);
  food.age = 10;
  food.vx = 0;
  food.vy = 0;
  sim.step(dt, idle);
  return { player: sim.player.vx, food: food.vx, rot };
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

function pluggedTells(plug: string | undefined, touch: boolean): number {
  const sim = quiet(53);
  sim.setTouchInput(touch);
  const inhaler = sim.debugSpawn("rotifer", 200, 0, 75);
  Object.assign(inhaler, { age: 10, heading: Math.PI, vx: 0, vy: 0 });
  for (let k = 0; k < 13; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 8;
    if (Math.abs(a - Math.PI) < 0.8) {
      continue;
    }
    const wall = sim.debugSpawn("amoeba", -200 + Math.cos(a) * 260, Math.sin(a) * 260, 64);
    Object.assign(wall, { age: 10, vx: 0, vy: 0 });
  }
  if (plug) {
    const other = sim.debugSpawn(plug, -460, 0, 57);
    Object.assign(other, { age: 10, vx: 0, vy: 0 });
    expect(other.r).toBeGreaterThan(sim.edibleRadius());
  }
  return tells(play(sim, 4, 1.2, approaching(sim))).length;
}

function capEdge(r: number): number {
  return playerPulseCap(r, 40 + 1e-9, 100);
}

function heldBend(frac: number, current: boolean) {
  const sim = quiet(20);
  sim.time = 60;
  sim.setView(PORTRAIT);
  const rot = sim.debugSpawn("rotifer", 0, 0, 58);
  const off = frac * pulseReach(rot) + rot.r * PULSE.mouth;
  Object.assign(rot, { y: -off, age: 10, heading: Math.PI / 2 });
  const p = sim.player;
  Object.assign(p, { x: -700, y: 0, vx: sim.topSpeed(), vy: 0 });
  let fired = false;
  let most = 0;
  const ys: Array<number> = [];
  for (let i = 0; i < 360; i++) {
    sim.setView({ x: p.x - 240, y: p.y - 520, w: 480, h: 1040 });
    sim.step(dt, { moveX: 1, moveY: 0, lunge: false });
    if (!current) {
      Object.assign(sim.pulseFlow, { x: 0, y: 0 });
    }
    most = Math.max(most, len(sim.pulseFlow.x, sim.pulseFlow.y));
    Object.assign(rot, { x: 0, y: -off, vx: 0, vy: 0, r: 58 });
    for (const c of sim.creatures) {
      if (c !== rot) {
        c.alive = false;
      }
    }
    fired ||= sim.drainEvents().some((e) => e.type === "dishFire" && e.id === rot.id);
    ys.push(p.y);
  }
  expect(most).toBeLessThanOrEqual(PULSE.flowMax * sim.topSpeed() + 1e-9);
  return { fired, ys, r: p.r };
}

function heldDeflection(frac: number): number {
  const on = heldBend(frac, true);
  const off = heldBend(frac, false);
  expect(on.fired).toBe(true);
  return -Math.min(...on.ys.map((y, i) => y - off.ys[i])) / on.r;
}

function css(x: number, y: number, r: number): ViewZone {
  return { x: x / 390, y: y / 844, r: r / 390 };
}

interface CoverRun {
  told: number;
  hits: Array<number>;
  bitten: Array<number>;
  flowAfter: number;
  trace: Array<{ x: number; y: number; pips: number; flow: number }>;
  hitDist: number;
}

interface CoverOpts {
  at?: number;
  amoeba?: boolean;
  wipe?: boolean;
}

function coveredPull(arm: "clear" | "cover" | "recue", opts: CoverOpts = {}): CoverRun {
  const at = opts.at ?? 61;
  const quietDirector = opts.amoeba
    ? vi.spyOn(Director.prototype, "update").mockImplementation(() => {})
    : null;
  const sim = new Sim({ seed: 7, stageId: "dish" });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.time = 45;
  sim.setPlayerRadius(30);
  sim.setTouchInput(true);
  const p = sim.player;
  Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, invuln: 0 });
  const rot = sim.debugSpawn("rotifer", 0, -104, 55);
  Object.assign(rot, { age: 10, vx: 0, vy: 0, heading: Math.PI / 2 });
  const amoeba = opts.amoeba ? sim.debugSpawn("amoeba", -62, -74, 43) : null;
  if (amoeba) {
    Object.assign(amoeba, { age: 10, vx: 0, vy: 0, stun: 10 });
  }
  const view = { x: -240, y: -520, w: 480, h: (480 * 844) / 390 };
  const run: CoverRun = {
    told: -1,
    hits: [],
    bitten: [],
    flowAfter: Number.NaN,
    trace: [],
    hitDist: (p.r + (amoeba?.r ?? 0)) * TUNING.capsid.damageHitboxScale,
  };
  for (let i = 0; i < 160; i++) {
    sim.setView(view);
    const stick = arm === "cover" && i >= at ? css(271.79, 380.11, 68) : css(94, 683, 68);
    sim.setControlZones([css(317, 771, 75), stick]);
    if (arm === "recue" && i === at) {
      sim.recueThreats();
    }
    if (opts.wipe && i === at) {
      Object.assign(sim.pulseFlow, { x: 0, y: 0 });
    }
    sim.step(dt, idle);
    for (const c of sim.creatures) {
      if (c !== rot && c !== amoeba) {
        c.alive = false;
      }
    }
    for (const e of sim.drainEvents()) {
      if (e.type === "dishTell" && e.id === rot.id && run.told < 0) {
        run.told = i;
      }
      if (e.type === "hit" && e.byId === rot.id) {
        run.hits.push((i - run.told) * dt);
      }
      if (e.type === "hit" && e.byId === amoeba?.id) {
        run.bitten.push(i);
      }
    }
    const flow = len(sim.pulseFlow.x, sim.pulseFlow.y);
    run.trace.push({ x: p.x, y: p.y, pips: p.capsid, flow });
    if (i === at) {
      run.flowAfter = flow;
    }
  }
  quietDirector?.mockRestore();
  return run;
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
      Object.assign(sim.pulseFlow, { x: 0, y: 0 });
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
    const gain = len(p.vx + sim.pulseFlow.x, p.vy + sim.pulseFlow.y) / dt;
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
  it("pulls nothing outside an inhale: neither the swimmer nor food drifts toward an idle rotifer", () => {
    const now = passive();
    expect(now.player).toBe(0);
    expect(now.food).toBeLessThanOrEqual(0);
    expect(DISH_PRESSURE).not.toHaveProperty("pullPlayer");
  });

  it("lets nothing rest inside a rotifer: a smaller body in its middle slides out to its rim", () => {
    const sim = quiet();
    const rot = rotifer(sim, 150, 0, Math.PI);
    const food = sim.debugSpawn("coccus", 160, 5, 8);
    food.age = 10;
    const amoeba = sim.debugSpawn("amoeba", 140, -10, 40);
    amoeba.age = 10;
    sim.step(dt, idle);
    expect(len(food.x - rot.x, food.y - rot.y)).toBeGreaterThanOrEqual(rot.r - 1e-6);
    expect(len(amoeba.x - rot.x, amoeba.y - rot.y)).toBeGreaterThanOrEqual(rot.r - 1e-6);
  });

  it("patrols at 45 instead of 24", () => {
    expect(SPECIES.rotifer.params.speed).toBe(45);
  });

  it("caps the swimmer's pull at A x (.70 + .55u) inside the reach too, with no inner boost", () => {
    expect(capEdge(10)).toBeCloseTo(0.7 * plainAccel(10), 6);
    expect(capEdge(15)).toBeCloseTo(0.7 * plainAccel(15), 6);
    expect(capEdge(30)).toBeCloseTo(1.25 * plainAccel(30), 6);
    expect(Math.round(capEdge(10))).toBe(223);
    expect(Math.round(capEdge(30))).toBe(729);
    expect(Math.round(capEdge(55))).toBe(1018);
    expect(playerPulseCap(10, 40, 100)).toBeCloseTo(0.7 * plainAccel(10), 6);
    expect(playerPulseCap(30, 40, 100)).toBeCloseTo(1.25 * plainAccel(30), 6);
    expect(playerPulseCap(30, 0, 100)).toBeCloseTo(1.25 * plainAccel(30), 6);
    const span = PULSE.fadeTo - PULSE.fadeFrom;
    expect(playerPulseCap(30, 100 * PULSE.fadeTo, 100)).toBeCloseTo(0.15 * capEdge(30), 6);
    expect(playerPulseCap(30, 100, 100)).toBeCloseTo(0.15 * capEdge(30), 6);
    const half = 100 * (PULSE.fadeFrom + span / 2);
    expect(playerPulseCap(30, half, 100)).toBeCloseTo(0.575 * capEdge(30), 6);
    for (let r = 10; r <= 80; r += 0.5) {
      for (let d = 0; d <= 100; d += 5) {
        expect(playerPulseCap(r, d, 100)).toBeLessThanOrEqual(1.25 * plainAccel(r) + 1e-9);
      }
    }
  });

  it("draws only through a fixed +-48 degree cone that tapers at its edge and ends at 4.9 radii", () => {
    const out = { x: 0, y: 0 };
    const reach = 4.9 * 60;
    const at = (deg: number, d: number) => {
      const a = (deg * Math.PI) / 180;
      return len(coneAccel(0, 0, 0, reach, Math.cos(a) * d, Math.sin(a) * d, 100, out).x, out.y);
    };
    expect(at(0, 100)).toBeCloseTo(100, 6);
    expect(at(15, 100)).toBeCloseTo(100, 6);
    expect(at(30, 100)).toBeCloseTo(100, 6);
    expect(at(42, 100)).toBeGreaterThan(0);
    expect(at(42, 100)).toBeLessThan(at(35, 100));
    expect(at(48.5, 100)).toBe(0);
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
    const cycle = PULSE.gape + PULSE.pull + Math.max(PULSE.slack, PULSE.cool);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(cycle - dt);
    expect(at[1] - at[0]).toBeLessThan(cycle + 1);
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
    const events: Array<SimEvent & { at: number }> = [];
    let t = 4;
    for (; t < 5.2 && tells(events).length === 0; t += dt) {
      events.push(...play(sim, t, dt / 2, drive));
    }
    const at = tells(events);
    expect(at.length).toBe(1);
    expect(sim.threats!.metrics.roles.meal).toBe(1);
    const th = sim.threats!;
    for (; t < at[0] + PULSE.gape - PULSE.lock; t += dt) {
      events.push(...play(sim, t, dt / 2, drive));
      th.drive(rot, host(sim, t), dt, { ax: 0, ay: 0, cap: 0 });
    }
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

  it("holds the pulse when a second rotifer, r57 beside an r53 swimmer, closes the only swim exit", () => {
    for (const touch of [false, true]) {
      expect(pluggedTells(undefined, touch), "gap open").toBe(1);
      expect(pluggedTells("rotifer", touch), "second rotifer").toBe(0);
      expect(pluggedTells("amoeba", touch), "amoeba").toBe(0);
    }
  });

  it("bends a held-key crossing with a current that steering grip does not cancel", () => {
    const mid = heldDeflection(0.6);
    const inner = heldDeflection(0.3);
    expect(mid).toBeGreaterThanOrEqual(2.5);
    expect(inner).toBeGreaterThanOrEqual(1.9);
  });

  it("kills the current the moment the swimmer DASHes", () => {
    const sim = quiet(20);
    const rot = rotifer(sim, 150, 0, Math.PI);
    const p = sim.player;
    let at = Number.NaN;
    let flowed = 0;
    let dashed = false;
    for (let i = 0; i < 600 && !dashed; i++) {
      if (Number.isNaN(at)) {
        Object.assign(p, { x: -200, y: 0, vx: sim.topSpeed() * 0.6, vy: 0 });
      } else if (flowed === 0) {
        Object.assign(p, { x: -40, y: 0, vx: 0, vy: 0 });
      }
      flowed = Math.max(flowed, len(sim.pulseFlow.x, sim.pulseFlow.y));
      sim.setView(WIDE);
      sim.step(dt, { moveX: 0, moveY: 1, lunge: flowed > 1, aimX: 0, aimY: 1 });
      for (const c of sim.creatures) {
        if (c !== rot) {
          c.alive = false;
        }
      }
      for (const e of sim.drainEvents()) {
        if (e.type === "dishTell" && e.id === rot.id && Number.isNaN(at)) {
          at = sim.time;
        }
        if (e.type === "lunge") {
          dashed = true;
        }
      }
    }
    expect(flowed).toBeGreaterThan(1);
    expect(dashed).toBe(true);
    expect(sim.pulseFlow).toEqual({ x: 0, y: 0 });
  });

  it("draws the swimmer toward the mouth only during the pull and only inside the locked cone", () => {
    onTestFinished(pinUnstagedDish());
    const inside = pullGain(0);
    expect(inside.tell).toBe(0);
    expect(inside.pull).toBeGreaterThan(0);
    expect(inside.pull).toBeLessThanOrEqual(playerPulseCap(33) + 1e-6);
    expect(pullGain(160).pull).toBe(0);
  });
});

const PORTRAIT: ViewRect = { x: -240, y: -520, w: 480, h: 1040 };
const PROMPT = coverZones({ x: 142, y: 258, w: 106, h: 74 }, 390, 844);

interface Frame {
  step: number;
  phase: string | undefined;
  locked: boolean;
  force: boolean;
  lip: boolean;
  heading: number;
  aim: number | undefined;
  pvx: number;
  pvy: number;
  px: number;
  py: number;
}

interface Replay {
  frames: Array<Frame>;
  told: number;
  fired: boolean;
  cancels: Array<string>;
  locks: number;
  swallowed: Array<number>;
}

interface Scene {
  sim: Sim;
  rot: Creature;
  keep: Set<Creature>;
}

function scene(r = 30, rotR = 55, y = -195): Scene {
  const sim = new Sim({ seed: 7, stageId: "dish", view: PORTRAIT });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.time = 45;
  sim.setPlayerRadius(r);
  sim.setView(PORTRAIT);
  Object.assign(sim.player, { x: 0, y: 0, vx: 0, vy: 0 });
  const rot = rotifer(sim, 0, y, Math.PI / 2);
  rot.r = rotR;
  return { sim, rot, keep: new Set([rot]) };
}

function lipShown(rot: Creature, view: ViewRect, zones: ReadonlyArray<ViewZone>): boolean {
  const m = mouthOf(rot, rot.heading, { x: 0, y: 0 });
  return inView(view, m.x, m.y, 0) && !underControl(view, zones, m.x, m.y);
}

function replay(
  s: Scene,
  steps: number,
  after: (step: number, told: number) => Partial<SimInput> | void,
  speed = 0.4,
): Replay {
  const { sim, rot } = s;
  const th = sim.threats!;
  const p = sim.player;
  const frames: Array<Frame> = [];
  let told = -1;
  let fired = false;
  const cancels: Array<string> = [];
  let locks = 0;
  const swallowed: Array<number> = [];
  for (let i = 0; i < steps; i++) {
    let input: SimInput = { moveX: 0, moveY: 0, lunge: false };
    if (told < 0) {
      Object.assign(p, { x: 0, y: 0, vx: 0, vy: -speed * sim.topSpeed() });
      input = { moveX: 0, moveY: -speed, lunge: false };
    } else {
      input = { ...input, ...after(i - told, told) };
    }
    sim.step(dt, input);
    for (const c of sim.creatures) {
      if (!s.keep.has(c)) {
        c.alive = false;
      }
    }
    for (const e of sim.drainEvents()) {
      if (e.type === "dishTell" && e.id === rot.id && told < 0) {
        told = i;
      }
      if (e.type === "dishFire" && e.id === rot.id) {
        fired = true;
      }
      if (e.type === "tellCancel" && e.id === rot.id) {
        cancels.push(e.reason ?? "");
      }
      if (e.type === "attackLock" && e.id === rot.id) {
        locks++;
      }
      if (e.type === "swallow" && e.by === rot.id) {
        swallowed.push(e.id);
      }
    }
    const tv = th.tellOf(rot, sim.time);
    const pull = th.pull(rot, sim.time);
    frames.push({
      step: i,
      phase: tv?.phase,
      locked: tv?.locked ?? false,
      force: (pull?.live ?? false) && (pull?.player ?? 0) > 0,
      lip: lipShown(rot, sim.view, sim.threatHost().zones),
      heading: rot.heading,
      aim: tv?.aim,
      pvx: p.vx,
      pvy: p.vy,
      px: p.x,
      py: p.y,
    });
  }
  return { frames, told, fired, cancels, locks, swallowed };
}

describe("Rotifer pulse read and force", () => {
  it("stops the current and keeps the forced-bite guard when the lip is covered mid-pull", () => {
    const clock = 0.55 + new Sim({ seed: 7, stageId: "dish" }).threatHost().reversal;
    const clear = coveredPull("clear");
    expect(clear.told).toBe(19);
    expect(clear.hits.length).toBeGreaterThan(0);
    expect(clear.hits[0]).toBeGreaterThanOrEqual(Math.max(1.14, clock) - 1e-9);
    const covered = coveredPull("cover");
    expect(covered.flowAfter).toBe(0);
    for (const h of covered.hits) {
      expect(h).toBeGreaterThanOrEqual(Math.max(1.14, clock) - 1e-9);
    }
    expect(covered.trace[60].flow).toBeGreaterThan(0);
    expect(covered.trace.slice(61)).toEqual(coveredPull("cover", { wipe: true }).trace.slice(61));
  });

  it("applies no current on the frame the lip is covered: SLOP-19's seed-7 amoeba repro", () => {
    const covered = coveredPull("cover", { at: 73, amoeba: true });
    const wiped = coveredPull("cover", { at: 73, amoeba: true, wipe: true });
    const before = covered.trace[72];
    expect(before.flow * dt).toBeGreaterThan(3);
    expect(len(before.x - -62, before.y - -74) - covered.hitDist).toBeLessThan(before.flow * dt);
    expect(covered.trace[73].y).toBe(before.y);
    expect(covered.trace[73].x).toBe(before.x);
    expect(covered.flowAfter).toBe(0);
    expect(covered.trace.slice(73, 140)).toEqual(wiped.trace.slice(73, 140));
    expect(covered.bitten.filter((i) => i < 140)).toEqual([]);
    expect(covered.trace[139].pips).toBe(before.pips);
  });

  it("stops the current and keeps the forced-bite guard on a re-cue mid-pull", () => {
    const recued = coveredPull("recue");
    expect(recued.flowAfter).toBe(0);
    expect(recued.trace[60].flow).toBeGreaterThan(0);
    expect(recued.trace[61].x).toBe(recued.trace[60].x);
    expect(recued.trace[61].y).toBe(recued.trace[60].y);
    for (const h of recued.hits) {
      expect(h - (61 - recued.told) * dt).toBeGreaterThanOrEqual(1.14 - 1e-9);
    }
  });

  it("pulls the swimmer in the isolated repro when nothing hides the mouth", () => {
    const run = replay(scene(), 160, () => {});
    expect(run.told).toBeGreaterThanOrEqual(0);
    expect(run.fired).toBe(true);
    expect(run.locks).toBe(1);
    expect(run.frames.filter((f) => f.force).length).toBeGreaterThan(30);
  });

  it("cancels the gape when a prompt box covers the mouth 20 steps after the tell", () => {
    const s = scene();
    const run = replay(s, 160, (k) => {
      if (k === 20) {
        s.sim.setControlZones(PROMPT);
      }
    });
    expect(run.told).toBeGreaterThanOrEqual(0);
    expect(run.fired).toBe(false);
    expect(run.frames.filter((f) => f.force).length).toBe(0);
    expect(s.sim.threats!.metrics.cancelled).toBe(1);
    expect(run.cancels).toEqual(["interrupted"]);
  });

  it("cancels the gape when the view loses the mouth 20 steps after the tell", () => {
    const s = scene();
    const run = replay(s, 160, (k) => {
      if (k === 20) {
        s.sim.setView({ ...PORTRAIT, y: -100 });
      }
    });
    expect(run.told).toBeGreaterThanOrEqual(0);
    expect(run.fired).toBe(false);
    expect(run.frames.filter((f) => f.force).length).toBe(0);
  });

  it("stops the pull on the frame the mouth is covered or the view re-cues", () => {
    for (const how of ["cover", "recue"] as const) {
      const s = scene();
      let at = -1;
      const run = replay(s, 160, (k) => {
        const fire = Math.round((PULSE.gape + 0.2) / dt);
        if (k === fire) {
          at = k;
          if (how === "cover") {
            s.sim.setControlZones(PROMPT);
          } else {
            s.sim.recueThreats();
          }
        }
      });
      expect(run.fired).toBe(true);
      const force = run.frames.filter((f) => f.force).map((f) => f.step - run.told);
      expect(force.length).toBeGreaterThan(0);
      expect(Math.max(...force)).toBeLessThan(at);
      expect(s.sim.threats!.metrics.cut).toBe(1);
    }
  });

  it("re-cue during the gape cancels it before any force", () => {
    const s = scene();
    const run = replay(s, 160, (k) => {
      if (k === 20) {
        s.sim.recueThreats();
      }
    });
    expect(run.cancels[0]).toBe("interrupted");
    const quiet = Math.round((PULSE.cool + PULSE.gape) / dt) + 20;
    expect(run.frames.filter((f) => f.force && f.step - run.told < quiet).length).toBe(0);
  });

  it("never pulls with the mouth hidden or covered", () => {
    for (const k of [5, 20, 35, 49, 60, 75, 90]) {
      for (const how of ["cover", "view"] as const) {
        const s = scene();
        const run = replay(s, 170, (step) => {
          if (step === k) {
            if (how === "cover") {
              s.sim.setControlZones(PROMPT);
            } else {
              s.sim.setView({ ...PORTRAIT, y: -100 });
            }
          }
        });
        expect(run.frames.filter((f) => f.force && !f.lip).length).toBe(0);
      }
    }
  });

  it("swallows food that reaches its mouth during the inhale: gone, worth nothing, and the rotifer does not grow", () => {
    const s = scene();
    const food = s.sim.debugSpawn("coccus", 8, -110, 6);
    food.age = 10;
    s.keep.add(food);
    const rotR = s.rot.r;
    const mass = s.sim.player.mass;
    const score = s.sim.score;
    const id = food.id;
    const run = replay(s, 200, () => ({ moveX: 0, moveY: 1 }));
    expect(run.fired).toBe(true);
    expect(s.sim.creatureById(id)).toBeUndefined();
    expect(s.rot.r).toBe(rotR);
    expect(s.sim.player.mass).toBeLessThanOrEqual(mass);
    expect(s.sim.score).toBe(score);
    expect(run.swallowed).toEqual([id]);
  });

  it("holds a swimmer who swims straight away from inside the strong zone roughly in place; a sidestep leaves the cone", () => {
    const away = scene(30, 55, -130);
    const top = away.sim.topSpeed();
    const held = replay(away, 200, () => ({ moveX: 0, moveY: 1 }));
    const sweep = held.frames.filter((f) => f.phase === "sweep");
    expect(held.fired).toBe(true);
    expect(sweep.length).toBeGreaterThan(80);
    const m = mouthOf(away.rot, sweep[0].aim!, { x: 0, y: 0 });
    expect(len(sweep[0].px - m.x, sweep[0].py - m.y)).toBeLessThan(
      pulseReach(away.rot) * PULSE.fadeFrom,
    );
    const gained = sweep.at(-1)!.py - sweep[0].py;
    expect(gained).toBeLessThan(top * PULSE.pull * 0.25);
    const side = scene(30, 55, -130);
    const out = replay(side, 200, () => ({ moveX: 1, moveY: 0 }));
    const last = out.frames.filter((f) => f.phase === "sweep").at(-1)!;
    const sm = mouthOf(side.rot, last.aim!, { x: 0, y: 0 });
    expect(out.fired).toBe(true);
    expect(coneWeight(sm.x, sm.y, last.aim!, pulseReach(side.rot), last.px, last.py)).toBe(0);
    for (const f of out.frames) {
      expect(len(f.px - side.rot.x, f.py - side.rot.y)).toBeGreaterThan(
        side.rot.r + side.sim.player.r,
      );
    }
  });

  it("swallows nothing through the back of its body: food behind it stays and slides out to the rim", () => {
    const s = scene();
    const food = s.sim.debugSpawn("coccus", 200, -400, 6);
    food.age = 10;
    s.keep.add(food);
    const id = food.id;
    const run = replay(s, 200, (k) => {
      if (k === 40) {
        Object.assign(food, { x: 6, y: -240, vx: 0, vy: 0 });
      }
      return { moveX: 0, moveY: 1 };
    });
    expect(run.fired).toBe(true);
    expect(run.swallowed).toEqual([]);
    expect(s.sim.creatureById(id)).toBe(food);
    expect(len(food.x - s.rot.x, food.y - s.rot.y)).toBeGreaterThanOrEqual(s.rot.r - 1e-6);
  });

  it("adds no ambient pull from another rotifer before, during or after the inhale", () => {
    const s = scene();
    const side = rotifer(s.sim, 200, 0, Math.PI);
    side.r = 55;
    side.stun = 1e6;
    s.keep.add(side);
    const run = replay(s, 260, () => {});
    expect(run.fired).toBe(true);
    const first = (PULSE.gape + PULSE.pull) / dt;
    const contact = run.frames.findIndex(
      (f) => len(f.px - s.rot.x, f.py - s.rot.y) < s.rot.r + s.sim.player.r + 2,
    );
    const sweep = run.frames.filter(
      (f) => f.force && f.step - run.told <= first && (contact < 0 || f.step < contact),
    );
    const tell = run.frames.filter((f) => f.phase === "tell");
    expect(sweep.length).toBeGreaterThan(30);
    expect(tell.length).toBeGreaterThan(10);
    for (const f of tell) {
      expect(f.pvx).toBeLessThanOrEqual(1e-9);
    }
    for (const f of sweep) {
      expect(f.pvx).toBeLessThanOrEqual(1e-9);
    }
  });

  it("holds one bearing for mouth, cone and force from lock through the pull", () => {
    const s = scene();
    s.rot.vx = 45;
    s.rot.heading = Math.PI / 2 + 0.9;
    const run = replay(s, 170, (k) => ({ moveX: k < 30 ? 0.9 : -0.9 }));
    expect(run.fired).toBe(true);
    const held = run.frames.filter((f) => f.locked && (f.phase === "tell" || f.phase === "sweep"));
    expect(held.length).toBeGreaterThanOrEqual(Math.floor((PULSE.lock + PULSE.pull) / dt) - 2);
    const h0 = held[0].heading;
    for (const f of [...run.frames.filter((g) => g.phase === "tell"), ...held]) {
      expect(Math.abs(wrapAngle(f.heading - (f.aim ?? Number.NaN)))).toBeLessThan(1e-9);
    }
    for (const f of held) {
      expect(f.heading).toBe(h0);
    }
    const m = mouthOf(s.rot, h0, { x: 0, y: 0 });
    const drawn = run.frames.filter(
      (g) => g.force && coneWeight(m.x, m.y, h0, pulseReach(s.rot), g.px, g.py) > 0,
    );
    expect(drawn.length).toBeGreaterThan(0);
    for (const f of drawn) {
      const off = wrapAngle(Math.atan2(f.py - m.y, f.px - m.x) - f.heading);
      expect(Math.abs(off)).toBeLessThan(PULSE.cone);
    }
  });

  it("vetoes the lock when an active lunge carries a heavy small swimmer into the mouth", () => {
    const player = TUNING.player as { accelTime: number };
    const before = player.accelTime;
    player.accelTime = 0.4 / 0.85;
    try {
      const outcome = (dash: boolean) => {
        const run = replay(
          scene(15, 55, -195),
          150,
          (k) => {
            const at = Math.round((PULSE.gape - PULSE.lock) / dt) - 2;
            if (k < at) {
              return { moveY: -0.35 };
            }
            return dash && k === at ? { lunge: true, aimX: 0, aimY: -1 } : {};
          },
          0.35,
        );
        return { told: run.told, fired: run.fired, cancels: run.cancels };
      };
      const calm = outcome(false);
      const lunged = outcome(true);
      expect(calm.told).toBeGreaterThanOrEqual(0);
      expect(calm.fired).toBe(true);
      expect(lunged.told).toBe(calm.told);
      expect(lunged.fired).toBe(false);
      expect(lunged.cancels).toEqual(["blocked"]);
    } finally {
      player.accelTime = before;
    }
  });
});
