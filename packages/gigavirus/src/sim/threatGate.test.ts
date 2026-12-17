import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { DISH_PRESSURE } from "./dishPressure.ts";
import { DishThreats, THREAT } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { CommitSlots, clearOfControls, RAIL_CREDIT, ThreatGate } from "./threatGate.ts";
import type { Sight, ThreatHost, ThreatReader } from "./threatGate.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, ViewRect, ViewZone } from "./types.ts";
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

const HANDLINGS = [
  { name: "accelTime 0.4", accelTime: 0.4, budget: 1.14 },
  { name: "accelTime 0.4/0.85", accelTime: 0.4 / 0.85, budget: 0.55 + 0.6583 },
];

function pinAccelTime(accelTime: number): void {
  const player = TUNING.player as { accelTime: number };
  const was = player.accelTime;
  player.accelTime = accelTime;
  onTestFinished(() => {
    player.accelTime = was;
  });
}

function handled(accelTime: number): Rig {
  pinAccelTime(accelTime);
  const rig = setup();
  rig.gate.updateBudgets(rig.sim.threatHost().reversal);
  return rig;
}

function firstHit(
  rig: Rig,
  c: Creature,
  from: number,
  until: number,
  zones: ReadonlyArray<ViewZone> = [],
): number {
  for (let t = from; t < until; t += dt) {
    const host = { ...hostAt(rig.sim, t), zones };
    rig.gate.update(host, rig.board);
    if (rig.gate.allowHit(c, host, rig.board)) {
      return t;
    }
  }
  return -1;
}

function railFor(
  rig: Rig,
  bodies: ReadonlyArray<Creature>,
  from: number,
  until: number,
  zones: ReadonlyArray<ViewZone> = [],
): void {
  for (const c of bodies) {
    rig.board.sights.set(c.id, "hidden");
    rig.board.rails.add(c.id);
  }
  for (let t = from; t < until; t += dt) {
    rig.gate.update({ ...hostAt(rig.sim, t), zones }, rig.board);
  }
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
    const blind = body(sim, 0);
    gate.adopt(blind.id, 99);
    expect(gate.seen.has(blind.id)).toBe(false);
    expect(gate.age(blind.id, 3)).toBe(0);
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

  for (const { name, accelTime, budget } of HANDLINGS) {
    it(`count at most .35 s of clear rail toward a seen body's budget, with ${name}`, () => {
      const rig = handled(accelTime);
      expect(rig.gate.budget).toBeCloseTo(budget, 3);
      expect(RAIL_CREDIT.cap).toBe(0.35);
      const c = body(rig.sim);
      railFor(rig, [c], 0, 2);
      rig.board.sights.set(c.id, "seen");
      const at = firstHit(rig, c, 2, 4);
      expect(at - 2).toBeGreaterThanOrEqual(budget - RAIL_CREDIT.cap - 1e-9);
      expect(at - 2).toBeLessThan(budget - RAIL_CREDIT.cap + dt + 1e-9);
      const credit = rig.gate.credit(c, at);
      expect(credit.cue).toBe("visible");
      expect(credit.needMs).toBe(Math.round(budget * 1000));
      expect(credit.creditMs).toBeGreaterThanOrEqual(credit.needMs);
      expect(credit.visibleMs).toBeGreaterThanOrEqual(Math.round((budget - 0.35) * 1000) - 1);
      expect(credit.railMs).toBeGreaterThan(1900);
    });

    it(`count no rail under a control or from a mark that merges with another, with ${name}`, () => {
      const covered = handled(accelTime);
      const a = body(covered.sim);
      const thumb: Array<ViewZone> = [
        { x: (a.x - VIEW.x) / VIEW.w, y: (a.y - VIEW.y) / VIEW.h, r: 10 / VIEW.w },
      ];
      railFor(covered, [a], 0, 2, thumb);
      covered.board.sights.set(a.id, "seen");
      const coveredAt = firstHit(covered, a, 2, 4, thumb);
      expect(coveredAt - 2).toBeGreaterThanOrEqual(budget - 1e-9);

      const crowded = handled(accelTime);
      const b = body(crowded.sim);
      const twin = body(crowded.sim);
      twin.y = b.y + RAIL_CREDIT.gap * Math.min(VIEW.w, VIEW.h) * 0.5;
      railFor(crowded, [b, twin], 0, 2);
      crowded.board.sights.set(b.id, "seen");
      const crowdedAt = firstHit(crowded, b, 2, 4);
      expect(crowdedAt - 2).toBeGreaterThanOrEqual(budget - 1e-9);

      const apart = handled(accelTime);
      const d = body(apart.sim);
      const far = body(apart.sim);
      far.x = -d.x;
      railFor(apart, [d, far], 0, 2);
      apart.board.sights.set(d.id, "seen");
      const apartAt = firstHit(apart, d, 2, 4);
      expect(apartAt - 2).toBeGreaterThanOrEqual(budget - RAIL_CREDIT.cap - 1e-9);
      expect(apartAt - 2).toBeLessThan(budget - RAIL_CREDIT.cap + dt + 1e-9);
    });

    it(`restart the visible streak when sight is lost, with ${name}`, () => {
      const rig = handled(accelTime);
      const c = body(rig.sim);
      rig.board.sights.set(c.id, "seen");
      expect(firstHit(rig, c, 0, 1)).toBe(-1);
      railFor(rig, [c], 1, 1.2);
      rig.board.sights.set(c.id, "seen");
      const at = firstHit(rig, c, 1.2, 4);
      expect(at - 1.2).toBeGreaterThanOrEqual(budget - RAIL_CREDIT.cap - 1e-9);
      expect(at - 1.2).toBeLessThan(budget - RAIL_CREDIT.cap + dt + 1e-9);
      expect(rig.gate.credit(c, at).railMs).toBeGreaterThan(1150);
    });
  }

  it("drop the seen flag on cover, at the end of an approach, and on re-cue", () => {
    const { sim, gate, board } = setup();
    const c = body(sim);
    board.sights.set(c.id, "seen");
    gate.update(hostAt(sim, 0), board);
    expect(gate.seen.has(c.id)).toBe(true);
    board.sights.set(c.id, "covered");
    gate.update(hostAt(sim, 0.1), board);
    expect(gate.seen.has(c.id)).toBe(false);
    board.sights.set(c.id, "seen");
    gate.update(hostAt(sim, 0.2), board);
    board.sights.set(c.id, "hidden");
    board.rails.add(c.id);
    gate.update(hostAt(sim, 0.3), board);
    expect(gate.seen.has(c.id)).toBe(true);
    board.rails.delete(c.id);
    gate.update(hostAt(sim, 0.4), board);
    expect(gate.seen.has(c.id)).toBe(false);
    board.sights.set(c.id, "seen");
    gate.update(hostAt(sim, 0.5), board);
    gate.recue(0.6);
    expect(gate.seen.has(c.id)).toBe(false);
    expect(gate.credit(c, 0.6)).toMatchObject({ cue: "edge", creditMs: 0, visibleMs: 0 });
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
