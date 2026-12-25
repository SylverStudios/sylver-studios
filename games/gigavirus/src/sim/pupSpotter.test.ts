import { describe, expect, it, onTestFinished } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const toward: SimInput = { moveX: 0, moveY: 1, lunge: false };

function setSpotter(on: boolean): void {
  (MT.pup as { spotter: boolean }).spotter = on;
}

interface Bite {
  sim: Sim;
  cell: Creature;
  events: Array<SimEvent>;
  mass: number;
}

/** A cell flips in sight as you outgrow it, the pup marks it, and you swim straight in and bite it. */
function bite(late: boolean): Bite {
  const sim = new Sim({ seed: 1, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.applyMutation("pup");
  sim.player.x = 0;
  sim.player.y = 0;
  const cell = sim.debugSpawn("amoeba", 0, 40, 10.5);
  cell.stun = 999;
  cell.age = 1;
  const keep = (): void => {
    for (const c of sim.creatures) {
      if (c.alive && c !== cell) {
        sim["despawn"](c);
      }
    }
  };
  keep();
  sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
  sim.drainEvents();
  sim.setPlayerRadius(11);
  const events: Array<SimEvent> = [];
  for (let i = 0; i < 120 && cell.alive; i++) {
    keep();
    sim.step(dt, toward);
    events.push(...sim.drainEvents());
    if (late && sim.mut.pupClaim === cell.id && sim.mut.pupCommit) {
      sim.mut.pupClaimAt = Math.min(sim.mut.pupClaimAt, sim.time - MT.pup.headStart - dt);
    }
  }
  expect(events.some((e) => e.type === "pupClaim" && e.id === cell.id)).toBe(true);
  expect(events.some((e) => e.type === "eat" && e.id === cell.id && !e.byClone)).toBe(true);
  return { sim, cell, events, mass: sim.player.mass };
}

function spots(b: Bite): Array<SimEvent & { type: "pupSpot" }> {
  return b.events.filter((e): e is SimEvent & { type: "pupSpot" } => e.type === "pupSpot");
}

function kinds(b: Bite): Array<string> {
  return b.events
    .map((e) => e.type)
    .filter((t) => t !== "pupSpot" && t !== "grow" && t !== "level");
}

/** Every card's proc counts, with the spotter's own two left out. */
function procs(b: Bite): string {
  const cards = structuredClone(b.sim.procs.snapshot().cards);
  if (cards.pup) {
    delete cards.pup.spots;
    delete cards.pup.spotGain;
  }
  return JSON.stringify(cards);
}

describe("Phagocyte Pup spotter", () => {
  it("is on by default and pays 15% of the meal's biomass when you bite the mark inside your head start", () => {
    expect(MT.pup.spotter).toBe(true);
    expect(MT.pup.spotterShare).toBe(0.15);
    const b = bite(false);
    const meal = b.events.find((e) => e.type === "eat" && e.id === b.cell.id);
    const [spot] = spots(b);
    expect(spots(b)).toHaveLength(1);
    expect(meal?.type === "eat" && spot ? spot.gain / meal.gain : 0).toBeCloseTo(0.15, 9);
    expect(b.sim.procs.snapshot().cards.pup?.spots).toBe(1);
    expect(b.sim.mut.pupSpringT).toBeGreaterThan(0);
  });

  it("pays nothing once your head start has run out, or with the spotter off", () => {
    expect(spots(bite(true))).toHaveLength(0);
    setSpotter(false);
    onTestFinished(() => setSpotter(true));
    expect(spots(bite(false))).toHaveLength(0);
  });

  it("is not a second meal: the same bite with it off differs only by the bonus mass", () => {
    const on = bite(false);
    setSpotter(false);
    onTestFinished(() => setSpotter(true));
    const off = bite(false);
    const [spot] = spots(on);
    expect(on.mass - off.mass).toBeCloseTo(spot?.gain ?? 0, 6);
    expect(on.sim.run.eaten).toBe(off.sim.run.eaten);
    expect(kinds(on)).toEqual(kinds(off));
    expect(procs(on)).toEqual(procs(off));
  });
});
