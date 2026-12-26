import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import type { StageThreats } from "./threatGate.ts";
import type { Creature, SimInput, ViewRect } from "./types.ts";
import { VEIN_DAM } from "./veinBehaviors.ts";
import type { VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;
const AHEAD: SimInput = { moveX: 1, moveY: 0, lunge: false };
const STILL: SimInput = { moveX: 0, moveY: 0, lunge: false };

interface Scene {
  sim: Sim;
  mono: Creature;
  input: SimInput;
}

function veinSim(): Sim {
  const sim = new Sim({ seed: 5, stageId: "vein", view: { x: -450, y: -300, w: 900, h: 600 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.godMode = true;
  return sim;
}

function wide(sim: Sim): ViewRect {
  const p = sim.player;
  return { x: p.x - 900, y: p.y - 600, w: 1800, h: 1200 };
}

function isVein(t: StageThreats | null): t is VeinThreats {
  return t !== null && "lockTell" in t && "metrics" in t;
}

function metrics(sim: Sim): VeinThreats["metrics"] {
  const t = sim.stageThreats;
  if (!isVein(t)) {
    throw new Error("not the Vein");
  }
  return t.metrics;
}

/**
 * A band-5 swimmer crossing the middle of the vessel along a red-cell lane, a monocyte
 * on its far shoulder 1.6 s of her travel ahead, and a meal on her other shoulder.
 */
function damScene(o: { r?: number; train?: boolean; meal?: boolean } = {}): Scene {
  const sim = veinSim();
  sim.setPlayerRadius(o.r ?? 50);
  const p = sim.player;
  p.x = -350;
  p.y = 0;
  p.vx = sim.topSpeed();
  p.vy = 0;
  const ahead = sim.topSpeed() * 1.6;
  const mono = sim.debugSpawn("monocyte", p.x + ahead, 95, 70);
  mono.age = 10;
  if (o.train ?? true) {
    for (const k of [0.3, 0.6]) {
      sim.debugSpawn("redcell", p.x + ahead * k, 0, 8).age = 10;
    }
  }
  if (o.meal ?? true) {
    sim.debugSpawn("redcell", p.x + 120, -160, 8).age = 10;
  }
  return { sim, mono, input: AHEAD };
}

function run(
  scene: Scene,
  steps: number,
  before?: (step: number) => void,
): Array<[number, SimEvent]> {
  const { sim } = scene;
  const out: Array<[number, SimEvent]> = [];
  for (let i = 0; i < steps; i++) {
    before?.(i);
    sim.setView(wide(sim));
    sim.step(dt, scene.input);
    for (const e of sim.drainEvents()) {
      out.push([i, e]);
    }
  }
  return out;
}

function stepOf(events: Array<[number, SimEvent]>, type: SimEvent["type"], id: number): number {
  return events.find(([, e]) => e.type === type && "id" in e && e.id === id)?.[0] ?? -1;
}

/** Bodies she cannot eat, edge to edge around her, that will never dam. */
function ring(sim: Sim, r: number): void {
  const p = sim.player;
  const d = p.r + r + 2;
  for (let k = 0; k < 10; k++) {
    const t = (k / 10) * Math.PI * 2;
    const x = p.x + Math.cos(t) * d;
    const y = p.y + Math.sin(t) * d;
    if (Math.hypot(x, y) > sim.arenaR - r) {
      continue;
    }
    const w = sim.debugSpawn("monocyte", x, y, r);
    w.age = 10;
    w.timer2 = 99;
  }
}

/** The same lane, with the vessel's stationed outer-shoulder sentry moved in to dam it. */
function sentryScene(): Scene {
  const scene = damScene({ train: false });
  const { sim } = scene;
  scene.mono.alive = false;
  const sentry = sim.debugSpawn("monocyte", 0, -780, 60);
  sim.setView(wide(sim));
  sim.step(dt, STILL);
  sim.drainEvents();
  const t = sim.stageThreats;
  if (!isVein(t) || t.lanes.sentryId !== sentry.id) {
    throw new Error("no sentry stationed");
  }
  const p = sim.player;
  p.x = -350;
  p.y = 0;
  p.vx = sim.topSpeed();
  p.vy = 0;
  const ahead = sim.topSpeed() * 1.6;
  sentry.x = p.x + ahead;
  sentry.y = 95;
  sentry.vx = 0;
  sentry.vy = 0;
  sentry.age = 10;
  for (const k of [0.3, 0.6]) {
    sim.debugSpawn("redcell", p.x + ahead * k, 0, 8).age = 10;
  }
  return { sim, mono: sentry, input: AHEAD };
}

describe("monocyte dam", () => {
  it("braces, leads her, freezes its aim for the last .45 s, then reaches .8 of its radius across her lane", () => {
    const scene = damScene();
    const { sim, mono } = scene;
    let lockHeading = Number.NaN;
    let reachAt = Number.NaN;
    let from = { x: 0, y: 0 };
    const events: Array<SimEvent> = [];
    const leads: Array<number> = [];
    for (let i = 0; i < 150; i++) {
      sim.setView(wide(sim));
      sim.step(dt, scene.input);
      for (const e of sim.drainEvents()) {
        events.push(e);
        if (e.type === "attackLock" && e.id === mono.id) {
          lockHeading = mono.heading;
        }
        if (e.type === "damReach" && e.id === mono.id) {
          reachAt = sim.time;
          from = { x: mono.x, y: mono.y };
          expect(mono.heading).toBeCloseTo(lockHeading, 9);
        }
      }
      if (mono.telegraph > VEIN_DAM.lock) {
        leads.push(mono.heading);
      } else if (!Number.isNaN(lockHeading) && Number.isNaN(reachAt)) {
        expect(mono.heading).toBeCloseTo(lockHeading, 9);
      }
      if (sim.time - reachAt >= VEIN_DAM.reach - 1e-9) {
        break;
      }
    }
    const windup = events.find((e) => e.type === "enemyWindup" && e.id === mono.id);
    expect(windup).toMatchObject({ kind: "dam" });
    expect(events.filter((e) => e.type === "tellCancel")).toEqual([]);
    expect(Math.abs((leads.at(-1) ?? 0) - leads[0])).toBeGreaterThan(0.3);
    const moved = Math.hypot(mono.x - from.x, mono.y - from.y);
    expect(moved).toBeGreaterThan(VEIN_DAM.frac * mono.r * 0.8);
    expect(moved).toBeLessThan(VEIN_DAM.frac * mono.r * 1.2);
    const along =
      (mono.x - from.x) * Math.cos(lockHeading) + (mono.y - from.y) * Math.sin(lockHeading);
    expect(along / moved).toBeGreaterThan(0.95);
    expect(metrics(sim).solo).toBe(1);
    expect(metrics(sim).lockProofs).toBe(1);
  });

  it("keeps the stationed sentry's reach along its lock: the lane guide stands aside while it dams", () => {
    const scene = sentryScene();
    const { sim, mono } = scene;
    let heading = Number.NaN;
    let from = { x: 0, y: 0 };
    let reachAt = Number.NaN;
    for (let i = 0; i < 150; i++) {
      sim.setView(wide(sim));
      sim.step(dt, scene.input);
      for (const e of sim.drainEvents()) {
        if (e.type === "damReach" && e.id === mono.id) {
          reachAt = sim.time;
          heading = mono.heading;
          from = { x: mono.x, y: mono.y };
        }
      }
      if (sim.time - reachAt >= VEIN_DAM.reach - 1e-9) {
        break;
      }
    }
    expect(Number.isNaN(reachAt)).toBe(false);
    const along = (mono.x - from.x) * Math.cos(heading) + (mono.y - from.y) * Math.sin(heading);
    expect(along).toBeGreaterThan(VEIN_DAM.frac * mono.r * 0.8);
  });

  it("locks .45 s before its reach, and reaches .95 s after its tell", () => {
    const scene = damScene();
    const events = run(scene, 150);
    const id = scene.mono.id;
    const tell = stepOf(events, "enemyWindup", id);
    const lock = stepOf(events, "attackLock", id);
    const reach = stepOf(events, "damReach", id);
    expect(tell).toBeGreaterThanOrEqual(0);
    expect(Math.abs((reach - tell) * dt - 0.95)).toBeLessThanOrEqual(dt + 1e-9);
    expect(Math.abs((reach - lock) * dt - VEIN_DAM.lock)).toBeLessThanOrEqual(dt + 1e-9);
  });

  it.each([
    ["below band 4", { r: 31 }],
    ["with no red cell between her and it", { train: false }],
    ["with no meal on her other shoulder", { meal: false }],
  ] as const)("starts no dam %s", (_label, o) => {
    const events = run(damScene(o), 150);
    expect(events.some(([, e]) => e.type === "enemyWindup")).toBe(false);
  });

  it("starts no dam on a swimmer holding still", () => {
    const scene = damScene();
    scene.sim.player.vx = 0;
    scene.input = STILL;
    const events = run(scene, 150);
    expect(events.some(([, e]) => e.type === "enemyWindup")).toBe(false);
  });

  it("refuses a dam the exit test cannot clear at its tell", () => {
    const first = damScene();
    const tell = stepOf(run(first, 150), "enemyWindup", first.mono.id);
    expect(tell).toBeGreaterThan(0);
    const scene = damScene();
    const events = run(scene, 150, (i) => {
      if (i === tell) {
        ring(scene.sim, 70);
      }
    });
    expect(stepOf(events, "enemyWindup", scene.mono.id)).toBe(-1);
    expect(metrics(scene.sim).soloRefused).toBeGreaterThan(0);
    expect(metrics(scene.sim).solo).toBe(0);
  });

  it("retimes a dam the exit test cannot clear at its lock, with no reach", () => {
    const first = damScene();
    const lock = stepOf(run(first, 150), "attackLock", first.mono.id);
    expect(lock).toBeGreaterThan(0);
    const scene = damScene();
    const events = run(scene, 150, (i) => {
      if (i === lock) {
        ring(scene.sim, 70);
      }
    });
    const id = scene.mono.id;
    expect(stepOf(events, "enemyWindup", id)).toBeGreaterThanOrEqual(0);
    expect(events.filter(([, e]) => e.type === "tellCancel").map(([, e]) => e)).toEqual([
      { type: "tellCancel", id, reason: "blocked" },
    ]);
    expect(stepOf(events, "damReach", id)).toBe(-1);
    expect(stepOf(events, "attackLock", id)).toBe(-1);
  });
});

/** A small swimmer and one neutrophil 90 units inward of her, at the rim or in open water. */
function lungeScene(rim: boolean): Scene {
  const sim = veinSim();
  sim.setPlayerRadius(16);
  const p = sim.player;
  p.x = rim ? sim.arenaR - p.r - 30 : -200;
  p.y = 0;
  const n = sim.debugSpawn("neutrophil", p.x - 90, 0, 26);
  n.age = 10;
  return { sim, mono: n, input: STILL };
}

describe("a lone lunge at point-blank range against the rim", () => {
  it("is proven in the exit test at its tell and its lock", () => {
    const scene = lungeScene(true);
    const events = run(scene, 120);
    expect(stepOf(events, "enemyWindup", scene.mono.id)).toBeGreaterThanOrEqual(0);
    expect(metrics(scene.sim).solo).toBe(1);
    expect(metrics(scene.sim).lockProofs).toBeGreaterThanOrEqual(1);
  });

  it("is refused when no swim from the rim gets clear", () => {
    const first = lungeScene(true);
    const tell = stepOf(run(first, 120), "enemyWindup", first.mono.id);
    expect(tell).toBeGreaterThan(0);
    const scene = lungeScene(true);
    const events = run(scene, 120, (i) => {
      if (i === tell) {
        ring(scene.sim, 30);
      }
    });
    expect(stepOf(events, "enemyWindup", scene.mono.id)).toBe(-1);
    expect(metrics(scene.sim).soloRefused).toBeGreaterThan(0);
  });

  it("needs no proof of its own in open water", () => {
    const scene = lungeScene(false);
    const events = run(scene, 120);
    expect(stepOf(events, "enemyWindup", scene.mono.id)).toBeGreaterThanOrEqual(0);
    expect(metrics(scene.sim).solo).toBe(0);
    expect(metrics(scene.sim).soloRefused).toBe(0);
  });
});
