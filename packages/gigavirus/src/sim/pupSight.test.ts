import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function quietSim(): Sim {
  const sim = new Sim({ seed: 1, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.applyMutation("pup");
  sim.player.x = 0;
  sim.player.y = 0;
  return sim;
}

/** Steps with only the cells this test placed on the board: the stage's own spawns are taken off first. */
function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    for (const c of sim.creatures) {
      if (c.alive && !placed.has(c)) {
        sim["despawn"](c);
      }
    }
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

const placed = new Set<Creature>();

function held(c: Creature): Creature {
  placed.add(c);
  c.stun = 999;
  c.age = 1;
  return c;
}

function pupProcs(sim: Sim): Record<string, number> {
  return sim.procs.snapshot().cards.pup ?? {};
}

/** A cell just over the edible line off screen; your growth flips it where the pup cannot see it. */
interface UnseenFlip {
  sim: Sim;
  cell: Creature;
}

function unseenFlip(): UnseenFlip {
  const sim = quietSim();
  const cell = held(sim.debugSpawn("amoeba", 0, 118, 10.5));
  stepN(sim, 2);
  expect(cell.edible).toBe(false);
  sim.setPlayerRadius(11);
  const events = stepN(sim, 2);
  expect(cell.edible).toBe(true);
  expect(events.some((e) => e.type === "pupClaim")).toBe(false);
  return { sim, cell };
}

/** The flipped cell drifts on screen and into reach. */
function intoSight(cell: Creature): void {
  cell.x = 0;
  cell.y = 45;
}

function setTrial(on: boolean): void {
  (MT.pup as { sightTrial: boolean }).sightTrial = on;
}

describe("Phagocyte Pup first-sight trial", () => {
  it("is off by default: a flip the pup never saw is never marked later", () => {
    expect(MT.pup.sightTrial).toBe(false);
    const { sim, cell } = unseenFlip();
    intoSight(cell);
    const events = stepN(sim, 120);
    expect(events.some((e) => e.type.startsWith("pup"))).toBe(false);
    expect(cell.alive).toBe(true);
  });

  describe("on", () => {
    beforeEach(() => setTrial(true));
    afterEach(() => setTrial(false));

    it("marks a remembered flip once, on first sight in reach, and takes it after your head start", () => {
      const { sim, cell } = unseenFlip();
      const id = cell.id;
      stepN(sim, 30);
      intoSight(cell);
      const events = stepN(sim, 240);
      const claims = events.filter((e) => e.type === "pupClaim");
      expect(claims).toHaveLength(1);
      expect(claims[0]?.type === "pupClaim" && claims[0].id).toBe(id);
      const claimAt = events.indexOf(claims[0]);
      const go = events.findIndex((e) => e.type === "pupGo");
      expect(go).toBeGreaterThan(claimAt);
      expect(events.some((e) => e.type === "pupEat" && e.id === id)).toBe(true);
      expect(pupProcs(sim)).toMatchObject({ sight: 1, sightEats: 1, claims: 1, eats: 1 });
    });

    it("never marks the cell you are steering at", () => {
      const { sim, cell } = unseenFlip();
      intoSight(cell);
      const events = stepN(sim, 6, { moveX: 0, moveY: 1, lunge: false });
      expect(events.some((e) => e.type === "pupClaim")).toBe(false);
    });

    it("forgets a flip it has not seen within its memory", () => {
      const { sim, cell } = unseenFlip();
      stepN(sim, Math.ceil((MT.pup.sightMemory + 0.2) / dt));
      intoSight(cell);
      const events = stepN(sim, 60);
      expect(events.some((e) => e.type === "pupClaim")).toBe(false);
    });

    it("a mark you eat yourself is an assist: your meal, no pup catch, no second meal", () => {
      const { sim, cell } = unseenFlip();
      const id = cell.id;
      intoSight(cell);
      const marked = stepN(sim, 2);
      expect(marked.some((e) => e.type === "pupClaim" && e.id === id)).toBe(true);
      cell.x = sim.player.x;
      cell.y = sim.player.y;
      const events = stepN(sim, 120);
      expect(events.filter((e) => e.type === "eat" && e.id === id)).toHaveLength(1);
      expect(events.some((e) => e.type === "pupEat")).toBe(false);
      expect(pupProcs(sim)).toMatchObject({ sight: 1, sightAssists: 1, "lost:player": 1 });
      expect(pupProcs(sim).sightEats).toBeUndefined();
    });
  });
});
