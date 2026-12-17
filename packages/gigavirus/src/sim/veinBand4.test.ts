import { VEIN_BRACKET } from "./veinBracket.ts";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { ANTIBODY } from "./antibody.ts";
import { DEBUT, Director } from "./director.ts";
import type { DirectorHost } from "./director.ts";
import { len } from "./math.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import { bodyRadius, paramsOf, SPECIES } from "./species.ts";
import { stageById, viewSpan } from "./stages.ts";
import type { Creature, EdgeAim, SimInput, ViewRect } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const VEIN = stageById("vein");

function progressAt(r: number): number {
  return (r - VEIN.startRadius) / (VEIN.criticalRadius - VEIN.startRadius);
}

function phoneView(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * viewSpan(sim.progress(), VEIN.viewFloor);
  const h = (w * 844) / 390;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

function veinAt(r: number, seed = 3): Sim {
  const sim = new Sim({ seed, stageId: "vein" });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(r);
  sim.setView(phoneView(sim));
  return sim;
}

/** Steers her out to a ring 450 units from the middle and around it, so bodies fall off her screen behind her. */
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

/** The species recycled over `frames`, checking every B-cell stays native-sized while she is below band 5. */
function recycledSpecies(sim: Sim, frames: number): Set<string> {
  const seen = new Set<string>();
  const nativeMax = bodyRadius(SPECIES.bcell) * 1.25;
  for (let i = 0; i < frames; i++) {
    sim.setView(phoneView(sim));
    sim.step(dt, lap(sim));
    for (const c of sim.creatures) {
      if (!c.alive) {
        continue;
      }
      if (c.recycled) {
        seen.add(c.species.id);
      }
      if (c.species.id === "bcell" && sim.player.r < 47.5) {
        expect(c.r).toBeLessThanOrEqual(nativeMax + 1e-9);
      }
    }
  }
  return seen;
}

/** The antibodies of the first volley a B-cell fires at her, sized `r` as its tell starts and `after` once it has. */
function volley(r: number, after = r): Array<Creature> {
  const sim = new Sim({ seed: 5, stageId: "vein", view: { x: -700, y: -500, w: 1400, h: 1000 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.godMode = true;
  sim.setPlayerRadius(r);
  const b = sim.debugSpawn("bcell", 300, -60, 46);
  b.age = 10;
  sim.drainEvents();
  for (let i = 0; i < 900; i++) {
    sim.step(dt, idle);
    for (const e of sim.drainEvents()) {
      if (e.type === "enemyWindup" && e.id === b.id) {
        sim.setPlayerRadius(after);
      }
      if (e.type === "antibodyFire" && e.id === b.id) {
        return sim.creatures.filter((c) => c.alive && c.parentId === b.id);
      }
    }
  }
  return [];
}

/**
 * A late B-cell's mean bearing off her outward normal (radians) and mean distance from her,
 * over seconds 2 to 8 with her held `gap` off the wall, with its rim station rule on or off.
 */
function rimHold(rule: boolean, r = 40, gap = 30) {
  const sim = new Sim({ seed: 5, stageId: "vein", view: { x: -700, y: -500, w: 1400, h: 1000 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.godMode = true;
  sim.setPlayerRadius(r);
  const p = sim.player;
  const R = sim.arenaR - r - gap;
  p.x = R;
  p.y = 0;
  const hold = (): void => {
    const d = len(p.x, p.y) || 1;
    const ox = p.x / d;
    const oy = p.y / d;
    const vr = p.vx * ox + p.vy * oy;
    p.x = ox * R;
    p.y = oy * R;
    p.vx -= vr * ox;
    p.vy -= vr * oy;
  };
  const b = sim.debugSpawn("bcell", R - 200, 40, 46);
  const late = SPECIES.bcell.late!;
  if (!rule) {
    b.species = {
      ...SPECIES.bcell,
      late: { ...late, params: { ...late.params, rimBand: undefined } },
    };
  }
  b.age = 10;
  let bearing = 0;
  let distance = 0;
  let n = 0;
  for (let i = 0; i < 8 * 60; i++) {
    sim.setView({ x: p.x - 450, y: p.y - 700, w: 900, h: 1400 });
    sim.step(dt, idle);
    hold();
    if (i >= 120) {
      const bx = b.x - p.x;
      const by = b.y - p.y;
      const bl = len(bx, by);
      bearing += Math.acos((bx * p.x + by * p.y) / (bl * len(p.x, p.y)));
      distance += bl;
      n++;
    }
  }
  return { bearing: bearing / n, distance: distance / n };
}

/** Where 200 native B-cell recycles enter while she swims down the screen 400 units inboard of the wall to her right. */
function recycleEntries(aim?: EdgeAim): Array<{ x: number; y: number }> {
  const director = new Director(new Rng(11));
  const sim = new Sim({ seed: 11, stageId: "vein" });
  const at: Array<{ x: number; y: number }> = [];
  const host: DirectorHost = {
    stage: VEIN,
    arenaR: 1986,
    creatures: [],
    playerX: 1500,
    playerY: 0,
    playerR: 40,
    playerVX: 0,
    playerVY: 300,
    edibleR: 30,
    progress: progressAt(40),
    view: { x: 1180, y: -690, w: 640, h: 1380 },
    bossActive: false,
    graceR: 0,
    graceHold: false,
    seenThreats: new Set(),
    spawnCreature: (species, x, y, r) => {
      at.push({ x, y });
      return sim.debugSpawn(species.id, x, y, r);
    },
    despawn: () => undefined,
    newGroupId: () => 0,
  };
  for (let i = 0; i < 200; i++) {
    director.spawnAtEdge(host, { def: SPECIES.bcell, r: 46, aim });
  }
  return at;
}

describe("Vein band 4: B-cell pressure", () => {
  it("keeps a B-cell's tell and volley from r32.5, and changes only its range, rest and shot life", () => {
    const base = SPECIES.bcell.params;
    const late = SPECIES.bcell.late!;
    expect(late.fromR).toBe(32.5);
    for (const k of ["windup", "shots", "spread", "notice"] as const) {
      expect(late.params[k]).toBe(base[k]);
    }
    expect(late.params).toMatchObject({
      sense: 560,
      keepDistance: 260,
      cooldown: 0.85,
      shotLife: 1.55,
      rimBand: 450,
      rimAngle: 0.6,
    });
    expect(base.shotLife).toBeUndefined();
    const sim = veinAt(30);
    const b = sim.debugSpawn("bcell", 400, 0, 40);
    expect(paramsOf(b, 32.4)).toBe(base);
    expect(paramsOf(b, 32.5)).toBe(late.params);
    expect(paramsOf(sim.debugSpawn("neutrophil", -400, 0), 40)).toBe(SPECIES.neutrophil.params);
  });

  it("fires 1.55 s antibodies in band 4 and 2.6 s ones before it, fixed as the tell starts", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    const band4 = volley(36);
    const band3 = volley(30);
    const shrunk = volley(36, 30);
    const grew = volley(30, 36);
    for (const shots of [band4, band3, shrunk, grew]) {
      expect(shots).toHaveLength(2);
    }
    for (const l of [...band4, ...shrunk].map((s) => s.lifetime)) {
      expect(l).toBeCloseTo(1.55, 1);
    }
    for (const l of [...band3, ...grew].map((s) => s.lifetime)) {
      expect(l).toBeCloseTo(ANTIBODY.life, 1);
    }
  });

  it("recycles B-cells ahead of her travel on its wall side, not behind her", () => {
    const aimed = recycleEntries(VEIN.director?.nativeRecycle?.place);
    const ahead = aimed.filter((e) => e.y > 690);
    expect(aimed.length).toBeGreaterThan(150);
    expect(ahead.length / aimed.length).toBeGreaterThan(0.5);
    expect(ahead.reduce((sum, e) => sum + e.x, 0) / ahead.length).toBeGreaterThan(1600);
    const unaimed = recycleEntries();
    expect(unaimed.filter((e) => e.y > 0).length / unaimed.length).toBeLessThan(0.25);
  });

  it("holds a late B-cell beside her on the rim side while she is near the wall, instead of circling inboard", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    const on = rimHold(true);
    const off = rimHold(false);
    expect(on.bearing).toBeLessThan(2);
    expect(on.bearing).toBeLessThan(off.bearing - 0.15);
    expect(on.distance).toBeLessThan(450);
    expect(off.distance).toBeGreaterThan(550);
  });

  it("recycles native-size B-cells, not monocytes, through band 4", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    const seen = recycledSpecies(veinAt(40), 1800);
    expect(seen.has("bcell")).toBe(true);
    expect(seen.has("monocyte")).toBe(false);
  });

  it("hands the recycle back to the monocytes at band 5", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    const seen = recycledSpecies(veinAt(50), 1800);
    expect(seen.has("bcell")).toBe(false);
    expect(seen.has("monocyte")).toBe(true);
    expect(VEIN.director?.recycleFrom).toBeCloseTo(progressAt(47.5), 9);
    expect(VEIN.director?.nativeRecycle).toMatchObject({
      species: "bcell",
      every: 0.4,
      redInView: 3,
      place: { lean: 2, spread: 0.3, inboard: -0.35 },
    });
    expect(VEIN.director?.nativeRecycle?.from).toBeCloseTo(progressAt(32.5), 9);
    expect(VEIN.director?.nativeRecycle?.until).toBeCloseTo(progressAt(47.5), 9);
  });

  it("floors the Vein camera at 16 radii from r32.5 and leaves the other stages' camera alone", () => {
    const floor = VEIN.viewFloor!;
    expect(floor.from).toBeCloseTo(progressAt(32.5), 9);
    expect(viewSpan(floor.from - 1e-6, floor)).toBe(viewSpan(floor.from - 1e-6));
    for (const r of [32.5, 36, 42, 47.5, 52, 56]) {
      const span = viewSpan(progressAt(r), floor);
      expect(span).toBe(Math.max(16, viewSpan(progressAt(r))));
    }
    expect(viewSpan(1, floor)).toBe(16);
    expect(viewSpan(0)).toBe(24);
    expect(viewSpan(1)).toBe(10);
    expect(stageById("dish").viewFloor).toBeUndefined();
    expect(stageById("cortex").viewFloor).toBeUndefined();
  });
});
