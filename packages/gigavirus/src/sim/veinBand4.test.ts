import { describe, expect, it } from "vite-plus/test";
import { ANTIBODY } from "./antibody.ts";
import { Sim } from "./sim.ts";
import { bodyRadius, paramsOf, SPECIES } from "./species.ts";
import { stageById, viewSpan } from "./stages.ts";
import type { Creature, SimInput, ViewRect } from "./types.ts";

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

function recycledSpecies(sim: Sim, frames: number): Set<string> {
  const seen = new Set<string>();
  const nativeMax = bodyRadius(SPECIES.bcell) * 1.25;
  for (let i = 0; i < frames; i++) {
    sim.setView(phoneView(sim));
    sim.step(dt, idle);
    for (const c of sim.creatures) {
      if (!c.alive) {
        continue;
      }
      if (c.recycled) {
        seen.add(c.species.id);
      }
      if (c.species.id === "bcell") {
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
      keepDistance: 135,
      cooldown: 0.85,
      shotLife: 1.55,
    });
    expect(base.shotLife).toBeUndefined();
    const sim = veinAt(30);
    const b = sim.debugSpawn("bcell", 400, 0, 40);
    expect(paramsOf(b, 32.4)).toBe(base);
    expect(paramsOf(b, 32.5)).toBe(late.params);
    expect(paramsOf(sim.debugSpawn("neutrophil", -400, 0), 40)).toBe(SPECIES.neutrophil.params);
  });

  it("fires 1.55 s antibodies in band 4 and 2.6 s ones before it, fixed as the tell starts", () => {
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

  it("recycles native-size B-cells, not monocytes, through band 4", () => {
    const seen = recycledSpecies(veinAt(40), 1800);
    expect(seen.has("bcell")).toBe(true);
    expect(seen.has("monocyte")).toBe(false);
  });

  it("hands the recycle back to the monocytes at band 5", () => {
    const seen = recycledSpecies(veinAt(50), 1800);
    expect(seen.has("bcell")).toBe(false);
    expect(VEIN.director?.recycleFrom).toBeCloseTo(progressAt(47.5), 9);
    expect(VEIN.director?.nativeRecycle).toMatchObject({
      species: "bcell",
      every: 0.4,
      redInView: 3,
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
