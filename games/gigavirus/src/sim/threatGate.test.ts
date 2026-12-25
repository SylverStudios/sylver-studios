import { describe, expect, it } from "vite-plus/test";
import { DISH_PRESSURE } from "./dishPressure.ts";
import { DishThreats, THREAT } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { CommitSlots, clearOfControls, ThreatGate } from "./threatGate.ts";
import type { Sight, ThreatHost, ThreatReader } from "./threatGate.ts";
import type { Creature, ViewRect } from "./types.ts";
import { VeinThreats } from "./veinThreats.ts";
import { CortexThreats } from "./cortex/threats.ts";

const dt = 1 / 60;
const VIEW: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
const NUMBERS = { visible: 1.14, edge: 1.25, bornAge: 0.1, heldGap: 0.5 };

class Board implements ThreatReader {
  sights = new Map<number, Sight>();
  rails = new Set<number>();
  still = new Set<number>();

  tracked(): boolean {
    return true;
  }

  sight(c: Creature): Sight {
    return this.sights.get(c.id) ?? "hidden";
  }

  railed(c: Creature): boolean {
    return this.rails.has(c.id);
  }

  incoming(c: Creature): boolean {
    return !this.still.has(c.id);
  }
}

interface Rig {
  sim: Sim;
  gate: ThreatGate;
  board: Board;
  counts: { heldBack: number };
}

function setup(): Rig {
  const sim = new Sim({ seed: 3, stageId: "vein", view: VIEW });
  sim.clearCreatures();
  const counts = { heldBack: 0 };
  return { sim, gate: new ThreatGate(NUMBERS, counts), board: new Board(), counts };
}

function body(sim: Sim, age = 10): Creature {
  const c = sim.debugSpawn("monocyte", 60, 0, 40);
  c.age = age;
  return c;
}

function hostAt(sim: Sim, time: number, events: Array<SimEvent> = []): ThreatHost {
  return { ...sim.threatHost(), time, view: VIEW, active: true, emit: (e) => events.push(e) };
}

describe("stage threat hosts", () => {
  it("give the Dish its planner as the stage host, and the Vein and the Cortex their own hosts", () => {
    expect(stageById("dish").threats).toBe("dish");
    const dish = new Sim({ seed: 1, stageId: "dish" });
    expect(dish.threats).toBeInstanceOf(DishThreats);
    expect(dish.stageThreats).toBe(dish.threats);
    expect(dish.threats?.gate).toBeInstanceOf(ThreatGate);
    expect(stageById("vein").threats).toBe("vein");
    const vein = new Sim({ seed: 1, stageId: "vein" });
    expect(vein.stageThreats).toBeInstanceOf(VeinThreats);
    expect(vein.threats).toBeNull();
    expect(stageById("cortex").threats).toBe("cortex");
    const cortex = new Sim({ seed: 1, stageId: "cortex" });
    expect(cortex.stageThreats).toBeInstanceOf(CortexThreats);
    expect(cortex.threats).toBeNull();
  });

  it("build the Dish gate from the Dish numbers", () => {
    const gate = new Sim({ seed: 1, stageId: "dish" }).threats!.gate;
    expect(gate.numbers).toEqual({
      visible: THREAT.visibleBudget,
      edge: THREAT.edgeBudget,
      bornAge: THREAT.bornAge,
      heldGap: THREAT.heldGap,
    });
  });
});

describe("threat gate", () => {
  it("hold an incoming body until it has been seen for the visible budget", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    board.sights.set(c.id, "seen");
    for (let t = 0; t < 2; t += dt) {
      gate.update(hostAt(sim, t), board);
      expect(gate.allowHit(c, hostAt(sim, t), board)).toBe(t >= NUMBERS.visible);
    }
  });

  it("give no credit under a control and restart the clock when uncovered", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    board.sights.set(c.id, "seen");
    board.rails.add(c.id);
    gate.update(hostAt(sim, 0), board);
    board.sights.set(c.id, "covered");
    gate.update(hostAt(sim, 1), board);
    expect(gate.age(c.id, 1)).toBe(0);
    board.sights.set(c.id, "seen");
    gate.update(hostAt(sim, 1.5), board);
    expect(gate.allowHit(c, hostAt(sim, 2.5), board)).toBe(false);
    expect(gate.allowHit(c, hostAt(sim, 2.7), board)).toBe(true);
  });

  it("credit a hidden body only while the stage rails it, against the edge budget", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    gate.update(hostAt(sim, 0), board);
    expect(gate.age(c.id, 1)).toBe(0);
    board.rails.add(c.id);
    gate.update(hostAt(sim, 1), board);
    expect(gate.allowHit(c, hostAt(sim, 1 + NUMBERS.visible), board)).toBe(false);
    expect(gate.allowHit(c, hostAt(sim, 1 + NUMBERS.edge), board)).toBe(true);
  });

  it("let a body born in view or one the player drives into hit at once", () => {
    const { sim, gate, board } = setup();
    const young = body(sim, 0.05);
    const old = body(sim);
    const still = body(sim);
    for (const c of [young, old, still]) {
      board.sights.set(c.id, "seen");
    }
    board.still.add(still.id);
    gate.update(hostAt(sim, 0), board);
    expect(gate.allowHit(young, hostAt(sim, 0), board)).toBe(true);
    expect(gate.allowHit(old, hostAt(sim, 0), board)).toBe(false);
    expect(gate.allowHit(still, hostAt(sim, 0), board)).toBe(true);
    still.recycled = true;
    expect(gate.allowHit(still, hostAt(sim, 0), board)).toBe(false);
  });

  it("give no newborn exemption when the stage's born age is negative", () => {
    const { sim, board } = setup();
    const gate = new ThreatGate({ ...NUMBERS, bornAge: -1 }, { heldBack: 0 });
    const young = body(sim, 0);
    board.sights.set(young.id, "seen");
    gate.update(hostAt(sim, 0), board);
    expect(gate.allowHit(young, hostAt(sim, 0), board)).toBe(false);
  });

  it("re-cue after a pause or draft: credit and newborn passes are cleared", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    const young = body(sim, 0.05);
    board.sights.set(c.id, "seen");
    board.sights.set(young.id, "seen");
    gate.update(hostAt(sim, 0), board);
    expect(gate.allowHit(c, hostAt(sim, 2), board)).toBe(true);
    gate.recue(2);
    young.age = 10;
    gate.update(hostAt(sim, 2), board);
    expect(gate.allowHit(c, hostAt(sim, 2.5), board)).toBe(false);
    expect(gate.allowHit(young, hostAt(sim, 2.5), board)).toBe(false);
  });

  it("let a child inherit its parent's cue start, never from before the last re-cue", () => {
    const { sim, gate, board } = setup();
    const child = body(sim, 0);
    gate.recue(1);
    gate.adopt(child.id, 99, 0.2);
    expect(gate.ownerOf(child.id)).toBe(99);
    expect(gate.seen.has(child.id)).toBe(true);
    expect(gate.age(child.id, 1.5)).toBeCloseTo(0.5);
    board.sights.set(child.id, "seen");
    gate.update(hostAt(sim, 1.5), board);
    expect(gate.born.has(child.id)).toBe(false);
    expect(gate.credit(child, hostAt(sim, 1.5))).toMatchObject({
      attackId: 99,
      creditMs: 500,
      visibleMs: 0,
      railMs: 0,
      inheritMs: 500,
    });
    gate.update(hostAt(sim, 1.6), board);
    expect(gate.credit(child, hostAt(sim, 1.6))).toMatchObject({
      creditMs: 600,
      visibleMs: 100,
      railMs: 0,
      inheritMs: 500,
    });
    const blind = body(sim, 0);
    gate.adopt(blind.id, 99);
    expect(gate.seen.has(blind.id)).toBe(false);
    expect(gate.age(blind.id, 3)).toBe(0);
    expect(gate.credit(blind, hostAt(sim, 3))).toMatchObject({ attackId: 99, inheritMs: 0 });
  });

  it("report a held body once per held gap", () => {
    const { sim, gate, board, counts } = setup();
    const c = body(sim);
    const events: Array<SimEvent> = [];
    for (const t of [0, 0.2, 0.4, 1]) {
      expect(gate.allowHit(c, hostAt(sim, t, events), board)).toBe(false);
    }
    expect(counts.heldBack).toBe(2);
    expect(events.filter((e) => e.type === "heldBack")).toHaveLength(2);
  });

  it("keep holding through critical and the boss, and never once the fight is over", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    expect(gate.allowHit(c, { ...hostAt(sim, 0), active: false, armed: true }, board)).toBe(false);
    expect(gate.allowHit(c, { ...hostAt(sim, 0), active: false, armed: false }, board)).toBe(true);
  });

  it("leave a body the boss owns to the boss", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    board.sights.set(c.id, "seen");
    const owned = { ...hostAt(sim, 0), bossOwns: (id: number) => id === c.id };
    gate.update(owned, board);
    gate.update({ ...owned, time: 5 }, board);
    expect(gate.age(c.id, 5)).toBe(0);
    gate.update({ ...hostAt(sim, 6) }, board);
    gate.update({ ...hostAt(sim, 8) }, board);
    expect(gate.age(c.id, 8)).toBe(2);
  });

  it("raise both budgets with the player's reversal time but never below the stage floors", () => {
    const { gate } = setup();
    gate.updateBudgets(0.1);
    expect(gate.budget).toBe(NUMBERS.visible);
    expect(gate.hidden).toBe(NUMBERS.edge);
    gate.updateBudgets(1);
    expect(gate.budget).toBeCloseTo(1.55);
    expect(gate.hidden).toBeCloseTo(1.55);
  });

  it("split a hit's credit into on-screen streak and edge-rail time without changing the clock", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    board.rails.add(c.id);
    let t = 0;
    for (; t < 0.6; t += dt) {
      gate.update(hostAt(sim, t), board);
    }
    const seenAt = t;
    board.sights.set(c.id, "seen");
    for (; t < 1.4; t += dt) {
      gate.update(hostAt(sim, t), board);
    }
    const last = t - dt;
    const credit = gate.credit(c, hostAt(sim, last));
    expect(credit).toMatchObject({ attackId: 0, cue: "visible", needMs: 1140, inheritMs: 0 });
    expect(credit.creditMs).toBe(Math.round(gate.age(c.id, last) * 1000));
    expect(credit.railMs).toBe(Math.round(seenAt * 1000));
    expect(credit.visibleMs).toBe(Math.round((last - seenAt) * 1000));
    expect(Math.abs(credit.railMs + credit.visibleMs - credit.creditMs)).toBeLessThanOrEqual(1);
    expect(gate.allowHit(c, hostAt(sim, last), board)).toBe(true);
    board.sights.set(c.id, "covered");
    gate.update(hostAt(sim, t), board);
    expect(gate.credit(c, hostAt(sim, t))).toMatchObject({ creditMs: 0, visibleMs: 0, railMs: 0 });

    const edge = body(sim);
    board.rails.add(edge.id);
    let u = 2;
    for (; u < 3.3; u += dt) {
      gate.update(hostAt(sim, u), board);
    }
    const e = gate.credit(edge, hostAt(sim, u - dt));
    expect(e).toMatchObject({ cue: "edge", visibleMs: 0, needMs: 1250 });
    expect(e.railMs).toBe(e.creditMs);
  });

  it("publish rail sources only for hidden, railed bodies", () => {
    const { sim, gate, board } = setup();
    const seen = body(sim);
    const railed = body(sim);
    const quiet = body(sim);
    board.sights.set(seen.id, "seen");
    board.rails.add(seen.id);
    board.rails.add(railed.id);
    const out = gate.railSources(hostAt(sim, 0), board, () => "mother");
    expect(out.map((s) => s.id)).toEqual([railed.id]);
    expect(quiet.alive).toBe(true);
  });

  it("refuse a wind-up whose body or shown reach would pass under a control", () => {
    const { sim } = setup();
    const c = body(sim);
    const host = {
      ...hostAt(sim, 0),
      zones: [{ x: 0.7, y: 0.5, r: 0.15 }],
      topSpeed: 100,
      player: { x: 0, y: 0, vx: 0, vy: 0, r: 10, alive: true },
    };
    const cover = { reach: 2, slack: 0.5, step: 0.05 };
    expect(clearOfControls(c, 0.7, host, cover)).toBe(false);
    c.x = -140;
    expect(clearOfControls(c, 0.7, host, cover)).toBe(true);
    expect(clearOfControls(c, 0.7, { ...host, zones: [] }, cover)).toBe(true);
  });
});

describe("commitment slots", () => {
  it("space starts by the gap and allow more live commitments late", () => {
    const slots = new CommitSlots({
      huntersEarly: 1,
      huntersLate: 2,
      huntersLateAt: 0.45,
      alertGap: 1.4,
    });
    expect(slots.ready(0)).toBe(true);
    slots.take(0);
    expect(slots.ready(1.3)).toBe(false);
    expect(slots.ready(1.4)).toBe(true);
    expect(slots.room(0, 0.2)).toBe(true);
    expect(slots.room(1, 0.2)).toBe(false);
    expect(slots.room(1, 0.45)).toBe(true);
    expect(slots.room(2, 0.9)).toBe(false);
  });

  it("read the Dish's slot numbers live from its pressure table", () => {
    const slots = new CommitSlots(DISH_PRESSURE);
    const gap = DISH_PRESSURE.alertGap;
    slots.take(0);
    expect(slots.ready(gap - 0.01)).toBe(false);
    expect(slots.ready(gap)).toBe(true);
  });
});
