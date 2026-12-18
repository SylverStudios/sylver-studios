import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { CALM } from "./behaviors.ts";
import { botInput, viewFor } from "./bot.ts";
import { STAGED } from "./director.ts";
import type { SimEvent } from "./events.ts";
import { buildModifiers } from "./meta/modifiers.ts";
import { Sim } from "./sim.ts";
import { speciesById } from "./species.ts";
import { STAGES, stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { SimInput, SpeciesDef } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const HARMLESS = new Set(["inert", "drift", "skittish", "school", "stream", "burst"]);
const RUNS = [undefined, buildModifiers({}, "classic", 5)];

function ladder(stageId: string): Array<SpeciesDef> {
  const stage = stageById(stageId);
  return stage.ladder
    .flatMap((id) => speciesById(id) ?? [])
    .filter((d) => d.id !== stage.moteSpecies);
}

function gate(id: string): number {
  return speciesById(id)?.minProgress ?? 0;
}

function residentCount(stageId: string): number {
  const list = stageById(stageId).director?.residents ?? {};
  return Object.entries(list).reduce((n, [id, k]) => n + (gate(id) > 0 ? k : 0), 0);
}

function graceOf(stageId: string): number {
  return stageById(stageId).director?.graceTime ?? TUNING.director.graceTime;
}

function residents(sim: Sim, progress: number): Set<number> {
  holdAt(sim, progress, dt);
  const ids = new Set<number>();
  for (const c of sim.creatures) {
    if (c.alive && (c.species.minProgress ?? 0) > 0) {
      ids.add(c.id);
    }
  }
  return ids;
}

function holdAt(
  sim: Sim,
  progress: number,
  seconds: number,
  blind = false,
  swim = false,
): Array<SimEvent> {
  const s = sim.stage;
  const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
  const events: Array<SimEvent> = [];
  for (let i = 0; i < Math.ceil(seconds / dt); i++) {
    sim.setPlayerRadius(r);
    sim.setView(blind ? { x: 1e5, y: 1e5, w: 10, h: 10 } : viewFor(sim));
    sim.step(dt, swim ? botInput(sim, { skill: 1 }) : idle);
    events.push(...sim.drainEvents());
  }
  return events;
}

describe("threat gating", () => {
  it("opens every stage with only harmless species and keeps hunters gated", () => {
    for (const stage of STAGES) {
      const open = ladder(stage.id).filter((d) => d.spawnWeight > 0 && (d.minProgress ?? 0) <= 0);
      expect(open.length).toBeGreaterThan(0);
      expect(open.every((d) => HARMLESS.has(d.behavior))).toBe(true);
    }
  });

  it("brings each stage's signature threats in last", () => {
    expect(Math.max(...ladder("dish").map((d) => d.minProgress ?? 0))).toBe(gate("rotifer"));
    expect(gate("lymphocyte")).toBeGreaterThan(0);
    expect(gate("neutrophil")).toBeGreaterThan(gate("lymphocyte"));
    expect(gate("bcell")).toBeGreaterThan(gate("neutrophil"));
    expect(gate("monocyte")).toBeGreaterThan(gate("bcell"));
    expect(Math.max(...ladder("vein").map((d) => d.minProgress ?? 0))).toBe(gate("monocyte"));
    expect(gate("astrocyte")).toBeGreaterThan(0);
    expect(gate("microglia")).toBeGreaterThan(gate("astrocyte"));
    expect(gate("interneuron")).toBeGreaterThan(gate("microglia"));
    expect(Math.max(...ladder("cortex").map((d) => d.minProgress ?? 0))).toBe(gate("interneuron"));
  });

  it("never spawns a species before its minimum progress, at any Resistance", () => {
    for (const mods of RUNS) {
      for (const stageId of ["dish", "vein", "cortex"]) {
        const sim = new Sim({ seed: 4, stageId, mods });
        sim.godMode = true;
        const placed = residents(sim, 0);
        expect(placed.size).toBeLessThanOrEqual(residentCount(stageId));
        let seen = 0;
        for (let k = 0; k < 6; k++) {
          holdAt(sim, 0, 5);
          for (const c of sim.creatures) {
            if (placed.has(c.id)) {
              continue;
            }
            expect(c.species.minProgress ?? 0).toBeLessThanOrEqual(sim.progress());
            seen++;
          }
        }
        expect(seen).toBeGreaterThan(0);
      }
    }
  });

  it("keeps every gated threat out of the opening grace window", () => {
    for (const stageId of ["dish", "vein", "cortex"]) {
      const sim = new Sim({ seed: 9, stageId });
      sim.godMode = true;
      const placed = residents(sim, 0.9);
      const debuts: Array<number> = [];
      for (let k = 0; k < 120; k++) {
        for (const e of holdAt(sim, 0.9, 0.5)) {
          if (e.type === "threatDebut") {
            debuts.push(sim.time);
          }
        }
        if (sim.inGraceWindow()) {
          expect(
            sim.creatures.every((c) => placed.has(c.id) || (c.species.minProgress ?? 0) <= 0),
          ).toBe(true);
        }
      }
      expect(debuts.length).toBeGreaterThan(0);
      expect(Math.min(...debuts)).toBeGreaterThanOrEqual(graceOf(stageId));
    }
  });

  it("keeps the opening grace at top Resistance, where more hunters spawn", () => {
    CALM.on = false;
    STAGED.on = false;
    onTestFinished(() => {
      CALM.on = true;
      STAGED.on = true;
    });
    for (const stageId of ["dish", "vein", "cortex"]) {
      const sim = new Sim({ seed: 6, stageId, mods: RUNS[1] });
      sim.godMode = true;
      const placed = residents(sim, 0.9);
      let gatedAfterGrace = 0;
      for (let k = 0; k < 60; k++) {
        for (const e of holdAt(sim, 0.9, 0.5)) {
          if (e.type === "threatDebut") {
            expect(sim.inGraceWindow()).toBe(false);
          }
        }
        const gated = sim.creatures.filter(
          (c) => !placed.has(c.id) && (c.species.minProgress ?? 0) > 0,
        ).length;
        if (sim.inGraceWindow()) {
          expect(gated).toBe(0);
        } else {
          gatedAfterGrace += gated;
        }
      }
      expect(gatedAfterGrace).toBeGreaterThan(0);
    }
  });

  it("brings a laddered threat in as one entrant only after the one before it has its card", () => {
    const sim = new Sim({ seed: 3, stageId: "vein" });
    sim.godMode = true;
    const p = gate("neutrophil") + 0.05;
    expect(p).toBeLessThan(gate("monocyte"));
    let named = false;
    for (let k = 0; k < 120 && !named; k++) {
      named = holdAt(sim, p, 0.5).some(
        (e) => e.type === "threatDebut" && e.species === "lymphocyte",
      );
      if (!named) {
        expect(
          sim.creatures.filter((c) => c.alive && c.species.id === "lymphocyte").length,
        ).toBeLessThanOrEqual(1);
        expect(sim.creatures.some((c) => c.alive && c.species.id === "neutrophil")).toBe(false);
      }
    }
    expect(named).toBe(true);
    holdAt(sim, p, 30);
    expect(sim.creatures.some((c) => c.species.id === "neutrophil")).toBe(true);
  });

  it("cues each threat once, the first time it enters view", () => {
    const sim = new Sim({ seed: 2, stageId: "vein" });
    sim.godMode = true;
    const gates = ladder("vein")
      .map((d) => gate(d.id))
      .filter((g) => g > 0)
      .sort((a, b) => a - b);
    const times: Array<number> = [];
    const debuts: Array<SimEvent> = [];
    for (let k = 0; k < 120; k++) {
      const at = gates[Math.min(gates.length - 1, Math.floor(k / 30))] + 0.01;
      for (const e of holdAt(sim, at, 1, false, true)) {
        if (e.type === "threatDebut") {
          debuts.push(e);
          times.push(sim.time);
        }
      }
    }
    for (let k = 1; k < times.length; k++) {
      expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(2);
    }
    const ids = debuts.map((e) => (e.type === "threatDebut" ? e.species : ""));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["lymphocyte", "neutrophil", "bcell", "monocyte"]));
    const staged = stageById("vein").debuts ?? {};
    expect(ids.every((id) => gate(id) > 0 || id in staged)).toBe(true);
    const harmless = ladder("vein").filter((d) => gate(d.id) <= 0 && !(d.id in staged));
    expect(harmless.some((d) => ids.includes(d.id))).toBe(false);
  });
});
