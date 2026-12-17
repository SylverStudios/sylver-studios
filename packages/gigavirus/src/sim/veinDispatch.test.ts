import { describe, expect, it } from "vite-plus/test";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { bodyRadius, SPECIES } from "./species.ts";
import { touchesView } from "./threatGate.ts";
import type { StageThreats } from "./threatGate.ts";
import type { SimInput, ViewRect } from "./types.ts";
import { VEIN_DISPATCH } from "./veinDispatch.ts";
import type { VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;

function phone(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * 16;
  const h = (w * 681) / 393;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

/** Steers her out to a ring 450 units from the middle and around it. */
function lap(sim: Sim): SimInput {
  const p = sim.player;
  const d = len(p.x, p.y);
  if (d < 300) {
    return { moveX: 1, moveY: 0, lunge: false };
  }
  const a = Math.atan2(p.y, p.x);
  const out = (d - 450) / 450;
  return {
    moveX: -Math.sin(a) - out * Math.cos(a),
    moveY: Math.cos(a) - out * Math.sin(a),
    lunge: false,
  };
}

function isVein(t: StageThreats | null): t is VeinThreats {
  return t !== null && "dispatch" in t && "lanes" in t;
}

function threats(sim: Sim): VeinThreats {
  const t = sim.stageThreats;
  if (!isVein(t)) {
    throw new TypeError("not the Vein");
  }
  return t;
}

/** A Vein run at radius `r` (seed `seed`), its threats of `ids` already introduced and the arena cleared. */
function veinAt(r: number, ids: ReadonlyArray<string>, seed = 7): Sim {
  const sim = new Sim({ seed, stageId: "vein" });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(r);
  for (const id of ids) {
    sim.clearCreatures();
    sim.player.x = 450;
    sim.player.y = 0;
    sim.setView(phone(sim));
    const v = sim.view;
    sim.debugSpawn(id, v.x + v.w * 0.5, v.y + v.h * 0.2, r * 1.25);
    let shown = false;
    for (let i = 0; i < 8 * 60 && !shown; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      shown = sim.drainEvents().some((e) => e.type === "threatDebut" && e.species === id);
    }
  }
  sim.clearCreatures();
  sim.player.x = 450;
  sim.player.y = 0;
  sim.setView(phone(sim));
  sim.drainEvents();
  return sim;
}

interface Sent {
  quiet: number;
  ahead: number;
  hidden: boolean;
  red: boolean;
  told: boolean;
}

/** Every dispatch over `seconds` of laps: how long it had been quiet, where its hunter stood, and whether it told. */
function dispatches(sim: Sim, seconds: number): Array<Sent> {
  const d = threats(sim).dispatch;
  const sent: Array<Sent & { id: number; at: number }> = [];
  let busyAt = sim.time;
  let last = 0;
  for (let i = 0; i < seconds * 60; i++) {
    sim.setView(phone(sim));
    sim.step(dt, lap(sim));
    const events = sim.drainEvents();
    for (const e of events) {
      if (e.type === "enemyWindup") {
        const s = sent.find((x) => x.id === e.id && sim.time - x.at < VEIN_DISPATCH.giveUp + 0.5);
        if (s) {
          s.told = true;
        }
      }
    }
    if (d.hunterId !== 0 && d.hunterId !== last) {
      const c = sim.creatures.find((x) => x.id === d.hunterId)!;
      const p = sim.player;
      const sp = len(p.vx, p.vy) || 1;
      sent.push({
        id: c.id,
        at: sim.time,
        quiet: sim.time - busyAt,
        ahead: ((c.x - p.x) * p.vx + (c.y - p.y) * p.vy) / sp,
        hidden: !touchesView(sim.view, c.x, c.y, c.r),
        red: c.r >= sim.edibleRadius() * VEIN_DISPATCH.red,
        told: false,
      });
    }
    last = d.hunterId;
    const busy = sim.creatures.some(
      (c) => c.alive && (c.telegraph > 0 || (c.species.id === "antibody" && c.parentId !== 0)),
    );
    if (busy) {
      busyAt = sim.time;
    }
  }
  return sent;
}

const NATIVE_MAX = bodyRadius(SPECIES.bcell) * 1.25;

interface Kept {
  /** Frames with more oversized red B-cells than the keeper count, or one that is not a keeper. */
  over: number;
  /** Frames with a keeper oversized and red to her. */
  kept: number;
  /** Distinct keepers over the run. */
  keepers: number;
}

/** Runs `seconds` with her radius set to `radius(t)` each frame, counting oversized red B-cells against the keeper. */
function keepRun(
  sim: Sim,
  seconds: number,
  radius: (t: number) => number,
  steer: (sim: Sim, t: number) => SimInput,
): Kept {
  const d = threats(sim).dispatch;
  const keepers = new Set<number>();
  let over = 0;
  let kept = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const t = i / 60;
    sim.setPlayerRadius(radius(t));
    sim.setView(phone(sim));
    sim.step(dt, steer(sim, t));
    sim.drainEvents();
    const er = sim.edibleRadius();
    const big = sim.creatures.filter(
      (c) => c.alive && c.species.id === "bcell" && c.r > NATIVE_MAX + 1e-6 && c.r >= er,
    );
    if (big.length > VEIN_DISPATCH.keep.count || big.some((c) => !d.keeperIds.includes(c.id))) {
      over++;
    }
    if (big.length > 0) {
      kept++;
    }
    for (const id of d.keeperIds) {
      keepers.add(id);
    }
  }
  return { over, kept, keepers: keepers.size };
}

/** Her edible radius in the seed-129 arrival as it staged second and third keepers on the old dispatch. */
const seed129 = (t: number) => (t < 9.5 ? 51.9 : t < 12.9 ? 54.56 : 57.91);

const ramp = (from: number, to: number, seconds: number) => (t: number) =>
  from + (to - from) * Math.min(1, t / seconds);

/** Sends over 24 s of laps at radius `r` with an ambient attack always in play, each as seconds since dispatch's own last attack. */
function ambientSends(r: number): Array<number> {
  const sim = veinAt(r, ["bcell", "monocyte"]);
  const d = threats(sim).dispatch;
  const sends: Array<number> = [];
  let own = Number.NEGATIVE_INFINITY;
  let hunter = 0;
  for (let i = 0; i < 24 * 60; i++) {
    sim.setPlayerRadius(r);
    sim.setView(phone(sim));
    sim.step(dt, lap(sim));
    sim.drainEvents();
    d.update(sim.threatHost(), true, new Set());
    if (d.hunterId !== 0 && d.hunterId !== hunter) {
      sends.push(sim.time - own);
    }
    hunter = d.hunterId || hunter;
    const mine = new Set([...d.keeperIds, hunter]);
    if (sim.creatures.some((c) => c.alive && mine.has(c.id) && c.telegraph > 0)) {
      own = sim.time;
    }
  }
  return sends;
}

describe("Vein dispatch", () => {
  it("sends one red hunter, after two quiet seconds, from off screen to a shoulder ahead of her, and it tells", () => {
    const sent = dispatches(veinAt(20, ["neutrophil"]), 30);
    expect(sent.length).toBeGreaterThan(2);
    for (const s of sent) {
      expect(s.quiet).toBeGreaterThanOrEqual(VEIN_DISPATCH.quiet - 1e-6);
      expect(s.red).toBe(true);
      if (s.hidden) {
        expect(s.ahead).toBeGreaterThan(0);
      }
    }
    expect(sent.some((s) => s.hidden)).toBe(true);
    expect(sent.filter((s) => s.told).length / sent.length).toBeGreaterThan(0.4);
  });

  it("leaves the intro band alone", () => {
    const sim = veinAt(12, []);
    dispatches(sim, 12);
    expect(threats(sim).dispatch.metrics.sent).toBe(0);
  });

  it("keeps band 5 supplied with a red hunter", () => {
    const sent = dispatches(veinAt(52, ["bcell", "monocyte"]), 20);
    expect(sent.length).toBeGreaterThan(2);
    expect(sent.every((s) => s.red)).toBe(true);
  });
});

describe("Vein dispatch's band-5 keeper", () => {
  it("stays within its count through rapid reversals", () => {
    const sim = veinAt(52, ["bcell", "monocyte"]);
    const run = keepRun(
      sim,
      40,
      () => 52,
      (_s, t) => ({
        moveX: 0,
        moveY: Math.floor(t / 0.8) % 2 === 0 ? 1 : -1,
        lunge: false,
      }),
    );
    expect(run.over).toBe(0);
    expect(run.keepers).toBeLessThanOrEqual(VEIN_DISPATCH.keep.count);
    expect(run.kept).toBeGreaterThan(600);
  });

  it("is reused rather than replaced while she grows past it", () => {
    const sim = veinAt(48, ["bcell", "monocyte"]);
    const run = keepRun(sim, 40, ramp(48, 55.5, 36), (s) => lap(s));
    expect(run.over).toBe(0);
    expect(run.kept).toBeGreaterThan(600);
  });

  it("never lets a spill re-red an oversized body past the count", () => {
    const sim = veinAt(55.5, ["bcell", "monocyte"]);
    const run = keepRun(sim, 40, ramp(55.5, 48, 36), (s) => lap(s));
    expect(run.over).toBe(0);
    expect(run.kept).toBeGreaterThan(600);
  });

  it("holds to its count through the seed-129 growth (edible 51.9, then 54.56, then 57.91)", () => {
    const sim = veinAt(48, ["bcell", "monocyte"]);
    sim.applyMutation("receptor");
    const m = sim.edibleRadius() / sim.player.r;
    const run = keepRun(
      sim,
      20,
      (t) => seed129(t) / m,
      (s) => lap(s),
    );
    expect(run.over).toBe(0);
    expect(run.keepers).toBeLessThanOrEqual(VEIN_DISPATCH.keep.count);
    expect(run.kept).toBeGreaterThan(300);
  });

  it("leaves a keeper it cannot place untouched: its size, place and edibility", () => {
    const sim = veinAt(51.3, ["bcell", "monocyte"], 129);
    sim.applyMutation("receptor");
    const d = threats(sim).dispatch;
    for (let i = 0; i < 40 * 60 && d.keeperIds.length === 0; i++) {
      sim.setPlayerRadius(51.3);
      sim.setView(phone(sim));
      sim.step(dt, lap(sim));
      sim.drainEvents();
    }
    const k = sim.creatures.find((c) => c.id === d.keeperIds[0])!;
    expect(k).toBeDefined();
    for (const c of sim.creatures) {
      c.alive = c === k;
    }
    k.r *= 0.7;
    k.mode = 0;
    k.telegraph = 0;
    const p = sim.player;
    p.x = 870;
    p.y = 0;
    p.vx = 360;
    p.vy = 0;
    sim.setView(phone(sim));
    k.x = sim.view.x - k.r - 6.01;
    k.y = 0;
    k.vx = 0;
    k.vy = 0;
    sim.time += 10;
    const state = () => ({
      r: k.r,
      spawnR: k.spawnR,
      x: k.x,
      y: k.y,
      edible: k.edible,
      red: k.r >= sim.edibleRadius(),
      seen: touchesView(sim.view, k.x, k.y, k.r),
    });
    const before = state();
    expect(before).toMatchObject({ red: false, seen: false });
    d.update(sim.threatHost(), false, new Set());
    expect(d.hunterId).toBe(0);
    expect(state()).toEqual(before);
  });

  it("in band 5 lets only its own attacks hold the quiet, not an ambient one", () => {
    expect(ambientSends(40)).toHaveLength(0);
    const late = ambientSends(52);
    expect(late.length).toBeGreaterThan(3);
    expect(Math.min(...late)).toBeGreaterThanOrEqual(VEIN_DISPATCH.quiet - 1e-6);
  });

  it("sends a B-cell that tells as soon as its read allows, never a 0.9 s settle later", () => {
    const sim = veinAt(52, ["bcell", "monocyte"]);
    const d = threats(sim).dispatch;
    const waits: Array<number> = [];
    let hunter = 0;
    let at = 0;
    let seen = Number.NaN;
    for (let i = 0; i < 40 * 60; i++) {
      sim.setPlayerRadius(52);
      sim.setView(phone(sim));
      sim.step(dt, lap(sim));
      sim.drainEvents();
      if (d.hunterId !== 0 && d.hunterId !== hunter) {
        hunter = d.hunterId;
        at = sim.time;
        seen = Number.NaN;
      }
      const c = sim.creatures.find((x) => x.id === hunter);
      if (!c?.alive) {
        continue;
      }
      const v = sim.view;
      const full =
        c.x - c.r >= v.x && c.x + c.r <= v.x + v.w && c.y - c.r >= v.y && c.y + c.r <= v.y + v.h;
      if (full && Number.isNaN(seen)) {
        seen = sim.time;
      }
      if (c.telegraph > 0 && !Number.isNaN(seen) && sim.time - at < VEIN_DISPATCH.giveUp) {
        waits.push(sim.time - seen);
        hunter = -1;
      }
    }
    expect(waits.length).toBeGreaterThan(3);
    expect(Math.max(...waits)).toBeLessThan(0.6);
  });

  it("exit-proves its own volley at lock whenever another attack is live", () => {
    const sim = veinAt(52, ["bcell", "monocyte"]);
    const t = threats(sim);
    const d = t.dispatch;
    let stray = sim.debugSpawn("antibody", 0, -900, 8);
    let locks = 0;
    let unproven = 0;
    for (let i = 0; i < 40 * 60; i++) {
      if (!stray.alive) {
        stray = sim.debugSpawn("antibody", 0, -900, 8);
      }
      stray.lifetime = Number.POSITIVE_INFINITY;
      stray.vx = 0;
      stray.vy = 0;
      sim.setPlayerRadius(52);
      sim.setView(phone(sim));
      const before = t.metrics.lockProofs;
      sim.step(dt, lap(sim));
      for (const e of sim.drainEvents()) {
        if (e.type === "attackLock" && d.owns(e.id)) {
          locks++;
          unproven += t.metrics.lockProofs === before ? 1 : 0;
        }
      }
    }
    expect(locks).toBeGreaterThan(3);
    expect(unproven).toBe(0);
  });
});
