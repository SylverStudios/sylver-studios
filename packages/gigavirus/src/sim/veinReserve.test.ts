import { describe, expect, it } from "vite-plus/test";
import { ANTIBODY } from "./antibody.ts";
import { Director } from "./director.ts";
import type { DirectorHost } from "./director.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import { bodyRadius, SPECIES } from "./species.ts";
import { stageById, viewSpan } from "./stages.ts";
import type { Creature, SimInput, ViewRect } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const VEIN = stageById("vein");
const RESERVE = VEIN.director!.lateReserve!;

function phoneView(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * viewSpan(sim.progress(), VEIN.lateView);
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

describe("Vein late B-cell reserve", () => {
  it("keeps the B-cell's full warning and volley: only its range, rest and shots' persistence change", () => {
    const base = SPECIES.bcell.params;
    const late = SPECIES.bcell.late!;
    expect(RESERVE.species).toBe("bcell");
    expect(late.windup).toBe(base.windup);
    expect(late.shots).toBe(base.shots);
    expect(late.spread).toBe(base.spread);
    expect(late.notice).toBe(base.notice);
  });

  it("stocks larger B-cells only from its progress on, red to her, up to its cap", () => {
    const sim = veinAt(VEIN.startRadius + (RESERVE.from - 0.05) * (VEIN.criticalRadius - VEIN.startRadius));
    const seen = new Set<number>();
    let most = 0;
    const watch = (): void => {
      let n = 0;
      for (const c of sim.creatures) {
        if (!c.alive || !c.late) {
          continue;
        }
        n++;
        if (!seen.has(c.id)) {
          seen.add(c.id);
          expect(sim.progress()).toBeGreaterThanOrEqual(RESERVE.from);
          expect(c.species.id).toBe("bcell");
          expect(c.r).toBeCloseTo(bodyRadius(SPECIES.bcell) * RESERVE.size, 9);
          expect(c.r).toBeGreaterThan(sim.edibleRadius());
        }
      }
      most = Math.max(most, n);
    };
    for (let i = 0; i < 600; i++) {
      sim.setView(phoneView(sim));
      sim.step(dt, idle);
      watch();
    }
    const early = seen.size;
    sim.clearCreatures();
    sim.setPlayerRadius(50);
    for (let i = 0; i < 1500; i++) {
      sim.setView(phoneView(sim));
      sim.step(dt, idle);
      watch();
    }
    expect(early).toBe(0);
    expect(seen.size).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(RESERVE.cap);
  });

  it("takes no room from the population or the screen's fill", () => {
    const sim = veinAt(50);
    for (let i = 0; i < 300; i++) {
      sim.setView(phoneView(sim));
      sim.step(dt, idle);
    }
    const host = {
      stage: VEIN,
      creatures: sim.creatures,
      view: phoneView(sim),
      playerR: sim.player.r,
    } as unknown as DirectorHost;
    const director = new Director(new Rng(1));
    const b = sim.debugSpawn("bcell", sim.player.x + 200, sim.player.y, 56);
    const population = director.countPopulation(host);
    const inView = director.countInView(host);
    b.late = true;
    expect(director.countPopulation(host)).toBe(population - 1);
    expect(director.countInView(host)).toBe(inView - 1);
  });

  it("fires antibodies that live and home by the reserve's numbers, and a native B-cell's by the antibody's", () => {
    const shotsOf = (late: boolean): Creature[] => {
      const sim = new Sim({ seed: 5, stageId: "vein", view: { x: -700, y: -500, w: 1400, h: 1000 } });
      sim.graceEnabled = false;
      sim.clearCreatures();
      sim.godMode = true;
      sim.setPlayerRadius(48);
      const b = sim.debugSpawn("bcell", 420, -60, 58);
      b.age = 10;
      b.late = late;
      sim.drainEvents();
      for (let i = 0; i < 600; i++) {
        sim.step(dt, idle);
        if (sim.drainEvents().some((e) => e.type === "antibodyFire" && e.id === b.id)) {
          return sim.creatures.filter((c) => c.alive && c.parentId === b.id);
        }
      }
      return [];
    };
    const late = SPECIES.bcell.late!;
    const reserve = shotsOf(true);
    const native = shotsOf(false);
    expect(reserve).toHaveLength(late.shots ?? 1);
    expect(native).toHaveLength(SPECIES.bcell.params.shots ?? 1);
    for (const s of reserve) {
      expect(s.lifetime).toBeCloseTo(late.shotLife ?? ANTIBODY.life, 1);
      expect(s.turn).toBe(late.homing ?? 1);
    }
    for (const s of native) {
      expect(s.lifetime).toBeCloseTo(ANTIBODY.life, 1);
      expect(s.turn).toBe(1);
    }
  });

  it("widens only the Vein's band-5 camera", () => {
    const from = VEIN.lateView!.from;
    expect(VEIN.startRadius + from * (VEIN.criticalRadius - VEIN.startRadius)).toBeCloseTo(47.5, 9);
    expect(viewSpan(from - 1e-6, VEIN.lateView)).toBeCloseTo(viewSpan(from - 1e-6), 9);
    expect(viewSpan(from, VEIN.lateView)).toBe(VEIN.lateView!.span);
    expect(viewSpan(1, VEIN.lateView)).toBe(VEIN.lateView!.span);
    expect(viewSpan(0)).toBe(24);
    expect(viewSpan(1)).toBe(10);
    expect(stageById("dish").lateView).toBeUndefined();
    expect(stageById("cortex").lateView).toBeUndefined();
  });
});
