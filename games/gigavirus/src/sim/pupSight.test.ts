import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { BoardPilot } from "./boardPilot.ts";
import { viewFor } from "./bot.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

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

function setSpotter(on: boolean): void {
  (MT.pup as { spotter: boolean }).spotter = on;
}

function setTrial(on: boolean): void {
  (MT.pup as { sightTrial: boolean }).sightTrial = on;
}

describe("Phagocyte Pup first-sight trial", () => {
  it("is on by default, and turned off, a flip the pup never saw is never marked later", () => {
    expect(MT.pup.sightTrial).toBe(true);
    setTrial(false);
    onTestFinished(() => setTrial(true));
    const { sim, cell } = unseenFlip();
    intoSight(cell);
    const events = stepN(sim, 120);
    expect(events.some((e) => e.type.startsWith("pup"))).toBe(false);
    expect(cell.alive).toBe(true);
  });

  describe("on", () => {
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

/** SLOP-19's #206 safety replays (handoffs/SLOP-19/pup-safety.mjs). */
describe("first sight is safe: SLOP-19's #206 cases", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("never marks a body mid-attack, even one that is edible: a released Neutrophil lunge", async () => {
    const { veinAttack } = await import("./veinBehaviors.ts");
    setSpotter(false);
    onTestFinished(() => setSpotter(true));
    const sim = new Sim({ seed: 7, stageId: "vein" });
    const pilot = new BoardPilot(false);
    sim.applyMutation("pup");
    const step = (input?: SimInput): Array<SimEvent> => {
      sim.setView(viewFor(sim, 0.5));
      sim.step(dt, input ?? pilot.input(sim));
      return sim.drainEvents();
    };
    let ev: Array<SimEvent> = [];
    for (let f = 1; f <= 1800; f++) {
      ev = step();
    }
    const lunge = ev.find((e) => e.type === "enemyLunge");
    expect(lunge).toBeDefined();
    const c = sim.creatureById(lunge!.type === "enemyLunge" ? lunge!.id : 0)!;
    sim.setPlayerRadius(c.r * 1.01);
    let attacking = 0;
    for (let n = 0; n < 24; n++) {
      const after = step(idle);
      if (veinAttack(c) !== undefined) {
        attacking++;
        expect(after.some((e) => e.type === "pupClaim" && e.id === c.id)).toBe(false);
        expect(sim.mut.pupClaim).not.toBe(c.id);
      }
    }
    expect(attacking).toBeGreaterThan(10);
  });

  it("never marks a body mid-attack with the spotter on: the same run's first released Neutrophil lunge", async () => {
    const { veinAttack } = await import("./veinBehaviors.ts");
    expect(MT.pup.spotter).toBe(true);
    const sim = new Sim({ seed: 7, stageId: "vein" });
    const pilot = new BoardPilot(false);
    sim.applyMutation("pup");
    const step = (input?: SimInput): Array<SimEvent> => {
      sim.setView(viewFor(sim, 0.5));
      sim.step(dt, input ?? pilot.input(sim));
      return sim.drainEvents();
    };
    let lunge: SimEvent | undefined;
    for (let f = 1; f <= 2400 && !lunge; f++) {
      const ev = step();
      lunge = f >= 1200 ? ev.find((e) => e.type === "enemyLunge") : undefined;
    }
    expect(lunge).toBeDefined();
    const c = sim.creatureById(lunge!.type === "enemyLunge" ? lunge.id : 0)!;
    sim.setPlayerRadius(c.r * 1.01);
    let attacking = 0;
    for (let n = 0; n < 24; n++) {
      const after = step(idle);
      if (veinAttack(c) !== undefined) {
        attacking++;
        expect(after.some((e) => e.type === "pupClaim" && e.id === c.id)).toBe(false);
        expect(sim.mut.pupClaim).not.toBe(c.id);
      }
    }
    expect(attacking).toBeGreaterThan(10);
  });

  for (const when of ["mark", "catch"] as const) {
    it(`drops the mark when a same-tick hit makes the cell too big, at the ${when}`, () => {
      const sim = quietSim();
      const p = sim.player;
      const c = held(sim.debugSpawn("amoeba", 0, 118, 10.8));
      const bad = held(sim.debugSpawn("rotifer", -85, 0, 15));
      stepN(sim, 100);
      sim.setPlayerRadius(11);
      stepN(sim, 2);
      c.y = 45;
      const m = sim.mut;
      let hit: Array<SimEvent> | undefined;
      for (let k = 0; k < 90 && !hit; k++) {
        const ready =
          when === "mark"
            ? k === 0
            : m.pupGoing &&
              Math.hypot(m.pupX - c.x, m.pupY - c.y) <=
                p.r * 0.35 + c.r + (sim.topSpeed() * 1.25) / 60;
        if (ready) {
          p.invuln = 0;
          bad.x = p.x - 10;
          bad.y = p.y;
        }
        const events = stepN(sim, 1);
        if (ready) {
          hit = events;
        }
      }
      expect(hit?.some((e) => e.type === "hit")).toBe(true);
      expect(sim.edibleRadius()).toBeLessThan(10.8);
      expect(
        hit?.some((e) => (e.type === "pupClaim" || e.type === "pupEat") && e.id === c.id),
      ).toBe(false);
      expect(c.alive).toBe(true);
      expect(m.pupClaim).toBe(0);
    });
  }

  it("forgets a remembered flip when it turns red again, even while busy, and a Bud's return alone never re-arms it", () => {
    const sim = quietSim();
    const p = sim.player;
    sim.applyMutation("budding");
    sim.applyMutation("rush");
    const a = held(sim.debugSpawn("amoeba", -50, 0, 10.1));
    const b = held(sim.debugSpawn("amoeba", 0, 118, 10.6));
    stepN(sim, 1);
    sim.setPlayerRadius(11);
    stepN(sim, 1);
    expect(sim.mut.pupClaim).toBe(a.id);
    expect(sim["pupSight"].has(b.id)).toBe(true);
    p.invuln = 0;
    sim.hurtPlayer(-30, 0);
    stepN(sim, 1);
    expect(b.edible).toBe(false);
    expect(sim["pupSight"].has(b.id)).toBe(false);
    sim["budCatch"](held(sim.debugSpawn("amoeba", 45, 20, 9)));
    sim["budReturn"]();
    stepN(sim, 1);
    expect(b.edible).toBe(true);
    expect(sim["pupSight"].has(b.id)).toBe(false);
    a.x = -350;
    b.y = 45;
    const entered = stepN(sim, 30);
    expect(entered.some((e) => e.type === "pupClaim" && e.id === b.id)).toBe(false);
  });
});

describe("no Pup claim path marks, holds, pays a bonus on or eats a body mid-attack: SLOP-19's #221 cases", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  const cases = [
    { seed: 8, spotter: false, release: 2226, bite: 2242 },
    { seed: 8, spotter: true, release: 2226, bite: 2242 },
    { seed: 9, spotter: false, release: 1713, bite: 1732 },
    { seed: 9, spotter: true, release: 1496, bite: 1516 },
  ];
  for (const k of cases) {
    it(`Vein seed ${k.seed}, spotter ${k.spotter ? "on" : "off"}: the Neutrophil released on frame ${k.release} is bitten on ${k.bite} with no mark and no bonus`, () => {
      setSpotter(k.spotter);
      onTestFinished(() => setSpotter(true));
      const sim = new Sim({ seed: k.seed, stageId: "vein" });
      const pilot = new BoardPilot(false);
      sim.applyMutation("pup");
      let f = 0;
      const step = (input?: SimInput): Array<SimEvent> => {
        f++;
        sim.setView(viewFor(sim, 0.5));
        sim.step(dt, input ?? pilot.input(sim));
        return sim.drainEvents();
      };
      let lunge: SimEvent | undefined;
      while (f < 4000 && !lunge) {
        const ev = step();
        lunge = f > 1200 ? ev.find((e) => e.type === "enemyLunge") : undefined;
      }
      expect(f).toBe(k.release);
      const c = sim.creatureById(lunge?.type === "enemyLunge" ? lunge.id : 0);
      expect(c?.species.id).toBe("neutrophil");
      if (!c) {
        return;
      }
      sim.setPlayerRadius(c.r * 1.01);
      const touched: Array<string> = [];
      let bitten = 0;
      for (let n = 0; n < 90 && c.alive; n++) {
        const p = sim.player;
        const d = Math.hypot(c.x - p.x, c.y - p.y) || 1;
        for (const e of step({ moveX: (c.x - p.x) / d, moveY: (c.y - p.y) / d, lunge: false })) {
          if ((e.type === "pupClaim" || e.type === "pupEat") && e.id === c.id) {
            touched.push(`${e.type}@${f}`);
          }
          if (e.type === "pupSpot") {
            touched.push(`pupSpot@${f}`);
          }
          if (e.type === "eat" && e.id === c.id && !e.byClone) {
            bitten = f;
          }
        }
        if (sim.mut.pupClaim === c.id) {
          touched.push(`held@${f}`);
        }
      }
      expect(touched).toEqual([]);
      expect(bitten).toBe(k.bite);
    });
  }
});

/** A Neutrophil your growth flips in sight, marked by the pup. */
function heldNeutrophil() {
  const sim = quietSim();
  const cell = held(sim.debugSpawn("neutrophil", 0, 45, 10.5));
  stepN(sim, 2);
  sim.setPlayerRadius(11);
  const events = stepN(sim, 2);
  expect(events.some((e) => e.type === "pupClaim" && e.id === cell.id)).toBe(true);
  return { sim, cell };
}

describe("a held mark that enters an attack", () => {
  it("is dropped on the next step and never eaten", () => {
    const { sim, cell } = heldNeutrophil();
    cell.mode = 2;
    expect(stepN(sim, 1).some((e) => e.type === "pupEat")).toBe(false);
    expect(sim.mut.pupClaim).toBe(0);
    expect(pupProcs(sim)["lost:unsafe"]).toBe(1);
    expect(stepN(sim, 180).some((e) => e.type === "pupEat" || e.type === "pupClaim")).toBe(false);
    expect(cell.alive).toBe(true);
  });

  for (const attacking of [false, true]) {
    it(
      `pays the spotter bonus on a bite in the same step only when it is ${attacking ? "not " : ""}calm`.replace(
        "not calm",
        "calm, never mid-lunge",
      ),
      () => {
        const { sim, cell } = heldNeutrophil();
        if (attacking) {
          cell.mode = 2;
        }
        sim.player.x = cell.x;
        sim.player.y = cell.y - 1;
        const events = stepN(sim, 1);
        expect(events.some((e) => e.type === "eat" && e.id === cell.id && !e.byClone)).toBe(true);
        expect(events.some((e) => e.type === "pupSpot")).toBe(!attacking);
      },
    );
  }
});

/**
 * An Amoeba just too big to eat, in `mode`: your bite on a coccus beside you grows you past it inside the step, after
 * the Amoeba's own behaviour ran (SLOP-19's typical seed 2000 Dish case, Amoeba 229 at 70.067 s, unstunned) or while
 * it is stunned (typical seed 10001, Amoeba 157 at 90.683 s).
 */
function growPast(mode: number, stunned: boolean) {
  const sim = quietSim();
  const cell = held(sim.debugSpawn("amoeba", 0, 45, 10.5));
  stepN(sim, 1);
  let r = 11;
  sim.setPlayerRadius(r);
  while (sim.edibleRadius() > 10.5) {
    r -= 0.01;
    sim.setPlayerRadius(r);
  }
  stepN(sim, 1);
  expect(cell.edible).toBe(false);
  cell.mode = mode;
  cell.stun = stunned ? 999 : 0;
  held(sim.debugSpawn("coccus", sim.player.x + 1, sim.player.y, 3));
  const events = stepN(sim, 1);
  expect(events.some((e) => e.type === "flip" && e.id === cell.id)).toBe(true);
  expect(cell.mode).toBe(mode);
  return { sim, cell, events };
}

describe("a Dish hunter turned food while it still chases", () => {
  for (const mode of [2, 3]) {
    const chasing = mode === 2;
    for (const stunned of chasing ? [false, true] : [true]) {
      it(`is ${chasing ? "never" : "still"} marked when your growth flips it in mode ${mode} (${chasing ? "chase" : "flee"}), ${stunned ? "stunned" : "unstunned"}`, () => {
        const { cell, events } = growPast(mode, stunned);
        expect(events.some((e) => e.type === "pupClaim" && e.id === cell.id)).toBe(!chasing);
      });
    }

    it(`pays ${chasing ? "no" : "the"} spotter bonus on a bite in the same step it turns to mode ${mode}`, () => {
      const { sim, cell } = growPast(3, true);
      expect(sim.mut.pupClaim).toBe(cell.id);
      cell.mode = mode;
      sim.player.x = cell.x;
      sim.player.y = cell.y - 1;
      const events = stepN(sim, 1);
      expect(events.some((e) => e.type === "eat" && e.id === cell.id && !e.byClone)).toBe(true);
      expect(events.some((e) => e.type === "pupSpot")).toBe(!chasing);
    });
  }
});
