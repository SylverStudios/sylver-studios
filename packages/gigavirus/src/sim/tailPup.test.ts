import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { depthLocked } from "./meta/feats.ts";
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
  sim.player.x = 0;
  sim.player.y = 0;
  return sim;
}

function stepN(sim: Sim, n: number, input: SimInput | (() => SimInput) = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, typeof input === "function" ? input() : input);
    events.push(...sim.drainEvents());
  }
  return events;
}

/** A held-still body that has been on the board a while, as a real one would. */
function held(c: Creature): Creature {
  c.stun = 999;
  c.age = 1;
  return c;
}

/** A red cell just over the edible line beside the DASH, so the Tail fork flips it. */
function flipSetup(): FlipSetup {
  const sim = quietSim(["tail", "pup"]);
  const cell = held(sim.debugSpawn("amoeba", 20, 26, 10.15));
  stepN(sim, 1);
  expect(cell.edible).toBe(false);
  return { sim, cell };
}

interface FlipSetup {
  sim: Sim;
  cell: Creature;
}

/** One deliberate DASH along +x onto small prey just ahead, then `after` for 20 steps. */
function pounce(sim: Sim, after: SimInput | (() => SimInput) = idle): Array<SimEvent> {
  const p = sim.player;
  held(sim.debugSpawn("coccus", p.x + p.r + 4, p.y, 3));
  const events = stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
  events.push(...stepN(sim, 3, { moveX: 1, moveY: 0, lunge: false }));
  return events.concat(stepN(sim, 20, after));
}

function forks(events: Array<SimEvent>): Array<Array<number>> {
  return events.flatMap((e) => (e.type === "tailFork" ? [e.targets.map((t) => t.id)] : []));
}

describe("Phage Tail", () => {
  it("forks one DASH meal into the two nearest red cells in reach, a mass share each", () => {
    const sim = quietSim(["tail"]);
    const a = held(sim.debugSpawn("amoeba", 18, 32, 14));
    const b = held(sim.debugSpawn("amoeba", 18, -36, 14));
    const c = held(sim.debugSpawn("amoeba", 18, 58, 14));
    const far = held(sim.debugSpawn("amoeba", 18 + 14 + MT.tail.reach * 10 + 40, 0, 14));
    const events = pounce(sim);
    expect(forks(events)).toEqual([[a.id, b.id]]);
    expect(a.r * a.r).toBeCloseTo(196 * (1 - MT.tail.shrink[0]), 6);
    expect(b.r * b.r).toBeCloseTo(196 * (1 - MT.tail.shrink[0]), 6);
    expect(c.r).toBe(14);
    expect(far.r).toBe(14);
  });

  it("takes more at rank 2", () => {
    const sim = quietSim(["tail", "tail"]);
    const a = held(sim.debugSpawn("amoeba", 18, 32, 14));
    pounce(sim);
    expect(a.r * a.r).toBeCloseTo(196 * (1 - MT.tail.shrink[1]), 6);
  });

  it("forks only off a DASH meal, once per DASH, and never into a hazard", () => {
    const sim = quietSim(["tail"]);
    const hazard = held(sim.debugSpawn("pollen", 18, 30, 9));
    const hazardR = hazard.r;
    held(sim.debugSpawn("coccus", 14, 0, 3));
    held(sim.debugSpawn("coccus", 26, 0, 3));
    const swim = stepN(sim, 40, { moveX: 1, moveY: 0, lunge: false });
    expect(forks(swim)).toEqual([]);
    stepN(sim, Math.ceil(TUNING.lunge.cooldown / dt));
    const p = sim.player;
    held(sim.debugSpawn("coccus", p.x + p.r + 12, p.y, 3));
    const a = held(sim.debugSpawn("amoeba", p.x + 18, p.y + 32, 14));
    expect(forks(pounce(sim))).toEqual([[a.id]]);
    expect(hazard.r).toBe(hazardR);
  });

  it("forks only into cells on screen: an off-screen nearer cell never displaces a visible one", () => {
    const sim = quietSim(["tail", "pup"]);
    sim.setPlayerRadius(53);
    sim.setTouchInput(true);
    const w = sim.cameraShort();
    const h = (w * 681) / 393;
    sim.setView({ x: -w / 2, y: -h / 2, w, h });
    const off = held(sim.debugSpawn("amoeba", w / 2 + 54.5 + 32, 0, 54.5));
    const near = held(sim.debugSpawn("amoeba", 71, -150, 54.5));
    const third = held(sim.debugSpawn("amoeba", 62, 316, 54.5));
    held(sim.debugSpawn("coccus", 62, 0, 9));
    sim.step(dt, { moveX: 1, moveY: 0, lunge: true });
    const events = sim.drainEvents();
    expect(forks(events)).toEqual([[near.id, third.id]]);
    expect(off.r).toBe(54.5);
    expect(events.some((e) => e.type === "pupClaim" && e.id === off.id)).toBe(false);
  });
});

describe("Phagocyte Pup", () => {
  it("holds off while you steer at the claim, begun inside the head start, until you reach it", () => {
    const sim = quietSim(["tail", "pup"]);
    const p = sim.player;
    sim.setPlayerRadius(40);
    sim.setTouchInput(true);
    const w = sim.cameraShort();
    const h = (w * 681) / 393;
    const cell = held(sim.debugSpawn("amoeba", 200, 112, 40.6));
    stepN(sim, 1);
    held(sim.debugSpawn("coccus", p.x + p.r + 16, p.y, 12));
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 180 && cell.alive; i++) {
      sim.setView({ x: p.x - w / 2, y: p.y - h / 2, w, h });
      const d = Math.hypot(cell.x - p.x, cell.y - p.y);
      const aim = i >= Math.round(0.6 / dt);
      sim.step(dt, {
        moveX: aim ? (cell.x - p.x) / d : i < 4 ? 1 : 0,
        moveY: aim ? (cell.y - p.y) / d : 0,
        lunge: i === 0,
      });
      events.push(...sim.drainEvents());
    }
    expect(events.some((e) => e.type === "pupClaim" && e.id === cell.id)).toBe(true);
    expect(events.some((e) => e.type === "pupGo" || e.type === "pupEat")).toBe(false);
    const eat = events.find((e) => e.type === "eat" && e.id === cell.id);
    expect(eat?.type === "eat" && !eat.byClone).toBe(true);
  });

  it("claims a cell the Tail made edible and, when you keep away, takes it after your head start at reduced pay", () => {
    const { sim, cell } = flipSetup();
    const id = cell.id;
    const events = pounce(sim);
    const claim = events.find((e) => e.type === "pupClaim");
    expect(claim?.type === "pupClaim" && claim.id === id && claim.shrunk).toBe(true);
    expect(sim.creatureById(id)?.alive).toBe(true);
    const later = stepN(sim, Math.ceil((MT.pup.headStart + 1) / dt));
    expect(
      later.filter((e) => e.type === "pupEat").map((e) => e.type === "pupEat" && e.id),
    ).toEqual([id]);
    const eat = later.find((e) => e.type === "eat" && e.id === id);
    expect(eat?.type === "eat" && eat.byClone).toBe(true);
    expect(later.findIndex((e) => e.type === "pupEat")).toBeLessThan(later.indexOf(eat!));
  });

  it("leaves it to you when you turn back inside the head start: full pay, no pup catch", () => {
    const { sim, cell } = flipSetup();
    const id = cell.id;
    const toward = (): SimInput => {
      const c = sim.creatureById(id);
      const p = sim.player;
      return c ? { moveX: c.x - p.x, moveY: c.y - p.y, lunge: false } : idle;
    };
    const events = pounce(sim, toward).concat(stepN(sim, 60, toward));
    const eat = events.find((e) => e.type === "eat" && e.id === id);
    expect(eat?.type === "eat" && !eat.byClone).toBe(true);
    expect(events.some((e) => e.type === "pupEat")).toBe(false);
  });

  it("never claims food that was always food", () => {
    const sim = quietSim(["pup"]);
    held(sim.debugSpawn("coccus", 30, 30, 4));
    const events = stepN(sim, 120);
    expect(events.some((e) => e.type === "pupClaim" || e.type === "pupEat")).toBe(false);
  });

  it("with nothing shrunk, follows your latest outgrowth", () => {
    const sim = quietSim(["pup"]);
    const cell = held(sim.debugSpawn("amoeba", 30, 30, 10.5));
    stepN(sim, 2);
    expect(cell.edible).toBe(false);
    sim.setPlayerRadius(11);
    const events = stepN(sim, 2);
    const claim = events.find((e) => e.type === "pupClaim");
    expect(claim?.type === "pupClaim" && claim.id === cell.id && !claim.shrunk).toBe(true);
  });
});

describe("Tail and Pup in the deck", () => {
  it("are Rares that open when a save has met the Colony", () => {
    expect(mutationById("tail").rarity).toBe("rare");
    expect(mutationById("tail").maxStacks).toBe(2);
    expect(mutationById("pup").rarity).toBe("rare");
    expect(mutationById("pup").maxStacks).toBe(1);
    expect(depthLocked(3, [])).toEqual(expect.arrayContaining(["tail", "pup"]));
    expect(depthLocked(0, ["colony"])).not.toContain("tail");
    expect(depthLocked(0, ["colony"])).not.toContain("pup");
  });
});
