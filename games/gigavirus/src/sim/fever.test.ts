import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { mutationById } from "./mutations.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function quietSim(cards: Array<string>, seed = 1): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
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

function held(c: Creature): Creature {
  c.stun = 999;
  return c;
}

/** Back to the middle, cooled down, with `ahead` small prey lined up on +x for one DASH. */
function ready(sim: Sim, ahead = 1): Array<Creature> {
  stepN(sim, Math.ceil((TUNING.lunge.cooldown + 0.2) / dt));
  const p = sim.player;
  p.x = 0;
  p.y = 0;
  p.vx = 0;
  p.vy = 0;
  sim.drainEvents();
  return Array.from({ length: ahead }, (_, i) =>
    held(sim.debugSpawn("coccus", p.r + 4 + i * 9, 0, 3)),
  );
}

/** One deliberate DASH along +x. */
function dash(sim: Sim): Array<SimEvent> {
  const events = stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
  return events.concat(stepN(sim, 30, { moveX: 1, moveY: 0, lunge: false }));
}

function heat(events: Array<SimEvent>): Array<number> {
  return events.flatMap((e) => (e.type === "feverHeat" ? [e.heat] : []));
}

describe("Fever", () => {
  it("lights one pore per DASH that eats, and vents on the next one after five", () => {
    const sim = quietSim(["fever"]);
    const lit: Array<number> = [];
    for (let i = 0; i < MT.fever.heat; i++) {
      ready(sim);
      lit.push(...heat(dash(sim)));
    }
    expect(lit).toEqual([1, 2, 3, 4, 5]);
    expect(sim.mut.feverHeat).toBe(MT.fever.heat);
    const [prey] = ready(sim);
    const p = sim.player;
    const near = held(sim.debugSpawn("amoeba", 0, p.r + 40, 16));
    const far = held(sim.debugSpawn("amoeba", 0, -(p.r + MT.fever.ventRadius * p.r + 30), 16));
    const hazard = held(sim.debugSpawn("pollen", -40, -40, 9));
    const hazardR = hazard.r;
    const events = dash(sim);
    expect(prey.alive).toBe(false);
    expect(events.filter((e) => e.type === "feverVent")).toHaveLength(1);
    expect(heat(events)).toEqual([]);
    expect(near.r).toBeCloseTo(16 * (1 - MT.fever.ventShrink), 3);
    expect(far.r).toBe(16);
    expect(hazard.r).toBe(hazardR);
    expect(sim.mut.feverHeat).toBe(0);
  });

  it("counts one meal per DASH: a second meal on the same DASH, a swim-in meal, or waiting adds nothing", () => {
    const sim = quietSim(["fever"]);
    ready(sim, 3);
    expect(heat(dash(sim))).toEqual([1]);
    stepN(sim, 30);
    const p = sim.player;
    held(sim.debugSpawn("coccus", p.x + p.r + 3, p.y, 3));
    expect(heat(stepN(sim, 40, { moveX: 1, moveY: 0, lunge: false }))).toEqual([]);
    sim.mut.feverHeat = MT.fever.heat;
    const waited = stepN(sim, Math.ceil(40 / dt));
    expect(waited.some((e) => e.type === "feverVent" || e.type === "feverHeat")).toBe(false);
    expect(sim.mut.feverHeat).toBe(MT.fever.heat);
  });

  it("spares edible prey and whatever is edible at the vent", () => {
    const sim = quietSim(["fever"]);
    sim.mut.feverHeat = MT.fever.heat;
    ready(sim);
    const p = sim.player;
    const small = held(sim.debugSpawn("bacillus", 0, p.r + 30, 5));
    dash(sim);
    expect(small.r).toBe(5);
  });

  it("does nothing without the card", () => {
    const sim = quietSim([]);
    ready(sim);
    const events = dash(sim);
    expect(events.some((e) => e.type === "feverHeat" || e.type === "feverVent")).toBe(false);
  });

  it("replaces Cytokine Storm in the Evolution deck and names its units", () => {
    expect(() => mutationById("storm")).toThrow();
    const fever = mutationById("fever");
    expect(fever.rarity).toBe("evolution");
    expect(fever.short).toContain("radius");
    expect(fever.short).toContain("5");
    expect(fever.short).toContain("nearby ordinary threats");
  });

  it("clears a hunt's tell, mark and cue when its vent flips the hunter edible, at 20 and 60 Hz", () => {
    for (const hz of [20, 60]) {
      const sim = new Sim({
        seed: 2014,
        stageId: "cortex",
        view: { x: -320, y: -640, w: 640, h: 1280 },
      });
      sim.graceEnabled = false;
      sim.clearCreatures();
      sim.applyMutation("fever");
      sim.setPlayerRadius(32);
      sim.mut.feverHeat = MT.fever.heat;
      const p = sim.player;
      const c = sim.debugSpawn("microglia", p.x, p.y + 140, 38);
      Object.assign(c, {
        mode: 1,
        timer: 0.4,
        alert: 0.4,
        telegraphKind: 1,
        telegraph: 0.4,
        age: 8,
      });
      sim.debugSpawn("coccus", p.x + 40, p.y, 6).stun = 999;
      sim.drainEvents();
      const events: Array<SimEvent> = [];
      for (let i = 0; i < hz; i++) {
        sim.step(1 / hz, { moveX: 1, moveY: 0, lunge: i === 0 });
        events.push(...sim.drainEvents());
      }
      expect(
        events.some((e) => e.type === "feverVent"),
        `${hz} Hz`,
      ).toBe(true);
      expect(c.edible, `${hz} Hz`).toBe(true);
      expect(
        events.filter((e) => e.type === "tellCancel" && e.id === c.id),
        `${hz} Hz`,
      ).toHaveLength(1);
      expect([c.telegraph, c.telegraphKind, c.alert], `${hz} Hz`).toEqual([0, 0, 0]);
    }
  });

  it("reaches only near your edge: the vent radius scales with you", () => {
    const sim = quietSim(["fever"]);
    sim.setPlayerRadius(20);
    sim.mut.feverHeat = MT.fever.heat;
    ready(sim);
    const p = sim.player;
    const reach = MT.fever.ventRadius * p.r;
    const edge = held(sim.debugSpawn("amoeba", 0, -(reach + 30 - 2), 32));
    dash(sim);
    expect(edge.r).toBeLessThan(32);
  });
});
