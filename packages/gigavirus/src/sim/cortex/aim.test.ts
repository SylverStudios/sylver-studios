import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "../events.ts";
import { len } from "../math.ts";
import { Sim } from "../sim.ts";
import type { SimInput } from "../types.ts";
import { CORTEX_AIM, INTERCEPT_TELL, linkCrossing } from "./aim.ts";
import type { AimMetrics } from "./aim.ts";
import { cortexArenaOf } from "./arena.ts";
import { cortexThreatsOf } from "./threats.ts";

const dt = 1 / 60;
const right: SimInput = { moveX: 1, moveY: 0, lunge: false };

function openSim(seed = 4): Sim {
  const sim = new Sim({ seed, stageId: "cortex", view: { x: -450, y: -350, w: 900, h: 700 } });
  sim.drainEvents();
  sim.graceEnabled = false;
  sim.clearCreatures();
  return sim;
}

function follow(sim: Sim): void {
  const p = sim.player;
  sim.setView({ x: p.x - 450, y: p.y - 350, w: 900, h: 700 });
}

function rimRun(walled: boolean): AimMetrics {
  const sim = openSim();
  sim.setPlayerRadius(24);
  const arena = cortexArenaOf(sim.twist)!;
  arena.previewDone = true;
  const p = sim.player;
  const R = sim.arenaR;
  p.x = R - p.r - 2;
  p.y = -200;
  for (const y of walled ? [-330, -200, -70, 60] : []) {
    sim.debugSpawn("neuron", R - 120, y, 64).noCull = true;
  }
  const mg = sim.debugSpawn("microglia", R - 130, 170, 30);
  mg.noCull = true;
  const down: SimInput = { moveX: 0, moveY: 1, lunge: false };
  for (let i = 0; i < 60 * 1.2; i++) {
    follow(sim);
    if (!cortexThreatsOf(sim.stageThreats)!.aim.intercepting(mg.id)) {
      mg.x = R - 130;
      mg.y = 170;
      mg.vx = 0;
      mg.vy = 0;
    }
    sim.step(dt, down);
    sim.drainEvents();
  }
  return cortexThreatsOf(sim.stageThreats)!.aim.metrics;
}

interface DenyRun {
  tells: Array<string>;
  charge: number;
  budget: number;
  hurt: boolean;
}

/** A neuron pair level with her route at height y while she swims right under a fixed view. */
function deny(y: number, thumb: boolean): DenyRun {
  const sim = openSim();
  sim.setControlZones(thumb ? [{ x: 550 / 900, y: (y + 380) / 700, r: 0.2 }] : []);
  sim.setPlayerRadius(18);
  const arena = cortexArenaOf(sim.twist)!;
  arena.previewDone = true;
  const p = sim.player;
  p.x = -350;
  p.y = 0;
  sim.debugSpawn("neuron", -60, y, 40).noCull = true;
  sim.debugSpawn("neuron", 260, y, 40).noCull = true;
  const tells: Array<string> = [];
  let charge = 0;
  let hurt = false;
  for (let i = 0; i < 60 * 2.5; i++) {
    sim.step(dt, right);
    for (const e of sim.drainEvents()) {
      if (e.type === "linkTell") {
        tells.push(e.target ?? "scheduled");
        charge = arena.arcs.arcs.find((x) => x.id === e.arc)!.charge;
      } else if (e.type === "hit") {
        hurt = true;
      }
    }
  }
  return { tells, charge, budget: arena.linkTiming().charge, hurt };
}

describe("the Cortex aim", () => {
  it("finds where a straight route crosses a link, inset into both ends", () => {
    const a = { x: -200, y: 100, r: 20 };
    const b = { x: 200, y: 100, r: 20 };
    const x = linkCrossing(0, 0, 0, 100, a, b, 0.08);
    expect(x?.tau).toBeCloseTo(1, 6);
    expect(x?.x).toBeCloseTo(0, 6);
    expect(x?.y).toBeCloseTo(100, 6);
    expect(linkCrossing(0, 0, 100, 0, a, b, 0.08)).toBeNull();
    expect(linkCrossing(0, 0, 0, -100, a, b, 0.08)).toBeNull();
    expect(linkCrossing(-185, 0, 0, 100, a, b, 0.08)).toBeNull();
  });

  it("brings a red microglia in as a cut-off: bunch .75 s, lock the last .40, dart at .9 plain for .65 s, brake", () => {
    const sim = openSim();
    sim.setPlayerRadius(24);
    const p = sim.player;
    p.x = -250;
    p.y = 0;
    const mg = sim.debugSpawn("microglia", 60, 150, 30);
    const meal = sim.debugSpawn("vesicle", 120, 0, 9);
    mg.noCull = true;
    meal.noCull = true;
    const plain = sim.baseTopSpeed();
    const at = new Map<string, number>();
    const speeds: Array<{ t: number; v: number; kind: number }> = [];
    for (let i = 0; i < 60 * 3; i++) {
      follow(sim);
      if (!at.has("alert")) {
        mg.x = 60;
        mg.y = 150;
        mg.vx = 0;
        mg.vy = 0;
        meal.x = 120;
        meal.y = 0;
      }
      sim.step(dt, right);
      for (const e of sim.drainEvents()) {
        if (
          e.type === "alert" ||
          e.type === "attackLock" ||
          e.type === "huntChase" ||
          e.type === "tellCancel"
        ) {
          expect(at.has(e.type)).toBe(false);
          at.set(e.type, sim.time);
        }
      }
      speeds.push({ t: sim.time, v: len(mg.vx, mg.vy), kind: mg.telegraphKind });
    }
    const alert = at.get("alert")!;
    expect(alert).toBeGreaterThan(0);
    expect(at.has("tellCancel")).toBe(false);
    expect(at.get("attackLock")! - alert).toBeCloseTo(CORTEX_AIM.bunch - CORTEX_AIM.lock, 1);
    expect(at.get("huntChase")! - alert).toBeCloseTo(CORTEX_AIM.bunch, 1);
    const go = at.get("huntChase")!;
    const bunch = speeds.filter((s) => s.t > alert + 0.1 && s.t < go - dt);
    expect(bunch.every((s) => s.kind === INTERCEPT_TELL && s.v < 20)).toBe(true);
    const dash = speeds.filter((s) => s.t > go + 0.15 && s.t < go + CORTEX_AIM.dash - dt);
    for (const s of dash) {
      expect(s.v / (plain * CORTEX_AIM.dashPlain)).toBeGreaterThan(0.9);
      expect(s.v / (plain * CORTEX_AIM.dashPlain)).toBeLessThan(1.1);
    }
    const braked = speeds.find((s) => s.t > go + CORTEX_AIM.dash + CORTEX_AIM.brake - dt);
    expect(braked!.v).toBeLessThan(plain * CORTEX_AIM.dashPlain * 0.1);
    expect(speeds.some((s) => s.kind === 1)).toBe(false);
  });

  it("cancels a cut-off whose bunch leaves the screen", () => {
    const sim = openSim();
    sim.setPlayerRadius(24);
    const p = sim.player;
    p.x = -250;
    p.y = 0;
    const mg = sim.debugSpawn("microglia", 60, 150, 30);
    const meal = sim.debugSpawn("vesicle", 120, 0, 9);
    mg.noCull = true;
    meal.noCull = true;
    const events: Array<SimEvent> = [];
    let alert = -1;
    for (let i = 0; i < 60 * 2; i++) {
      if (alert >= 0 && sim.time > alert + 0.2) {
        sim.setView({ x: p.x - 450, y: p.y - 1200, w: 900, h: 700 });
      } else {
        follow(sim);
      }
      if (alert < 0) {
        mg.x = 60;
        mg.y = 150;
        mg.vx = 0;
        mg.vy = 0;
      }
      sim.step(dt, right);
      for (const e of sim.drainEvents()) {
        events.push(e);
        if (e.type === "alert") {
          alert = sim.time;
        }
      }
    }
    expect(alert).toBeGreaterThan(0);
    expect(events).toContainEqual({ type: "tellCancel", id: mg.id, reason: "interrupted" });
    expect(events.some((e) => e.type === "huntChase")).toBe(false);
    expect(mg.telegraph).toBe(0);
  });

  it("charges a linked pair across her route for at least the budget, so it fires as she gets there", () => {
    const sim = openSim();
    const arena = cortexArenaOf(sim.twist)!;
    const p = sim.player;
    p.x = -350;
    p.y = 0;
    const a = sim.debugSpawn("neuron", 100, -220, 60);
    const b = sim.debugSpawn("neuron", 100, 220, 60);
    a.noCull = true;
    b.noCull = true;
    const run = (steps: number): Array<SimEvent> => {
      const out: Array<SimEvent> = [];
      for (let i = 0; i < steps; i++) {
        follow(sim);
        sim.step(dt, right);
        out.push(...sim.drainEvents());
      }
      return out;
    };
    expect(run(60 * 2).some((e) => e.type === "linkTell")).toBe(false);
    p.x = -350;
    arena.previewDone = true;
    const budget = arena.linkTiming().charge;
    let tellAt = -1;
    let charge = 0;
    let fireAt = -1;
    let crossAt = -1;
    for (let i = 0; i < 60 * 4 && (fireAt < 0 || crossAt < 0); i++) {
      for (const e of run(1)) {
        if (e.type === "linkTell") {
          expect(e.target).toBe("cross");
          expect(tellAt).toBe(-1);
          tellAt = sim.time;
          charge = arena.arcs.arcs.find((x) => x.id === e.arc)!.charge;
        } else if (e.type === "linkFire") {
          fireAt = sim.time;
        }
      }
      if (crossAt < 0 && p.x + p.r >= 100 - 6) {
        crossAt = sim.time;
      }
    }
    expect(tellAt).toBeGreaterThan(0);
    expect(charge).toBeGreaterThanOrEqual(budget - 1e-9);
    expect(charge).toBeLessThanOrEqual(budget + CORTEX_AIM.crossHold + 1e-9);
    expect(fireAt - tellAt).toBeCloseTo(charge, 1);
    expect(Math.abs(crossAt - fireAt)).toBeLessThan(0.5);
  });

  it("gives an idle slot a second-choice denial beside her projected travel, only where she can read it", () => {
    const beside = deny(100, false);
    expect(beside.tells[0]).toBe("deny");
    expect(beside.charge).toBeGreaterThanOrEqual(beside.budget - 1e-9);
    expect(beside.hurt).toBe(false);
    expect(deny(100, true).tells).not.toContain("deny");
    expect(deny(250, false).tells).not.toContain("deny");
  });

  it("keeps one unresolved read at a time in the first band", () => {
    const sim = openSim();
    const arena = cortexArenaOf(sim.twist)!;
    arena.previewDone = true;
    const p = sim.player;
    p.x = -350;
    p.y = 0;
    for (const x of [40, 160]) {
      for (const y of [-220, 220]) {
        sim.debugSpawn("neuron", x, y, 40).noCull = true;
      }
    }
    const aim = cortexThreatsOf(sim.stageThreats)!.aim;
    let most = 0;
    let tells = 0;
    for (let i = 0; i < 60 * 4; i++) {
      follow(sim);
      sim.step(dt, right);
      tells += sim.drainEvents().filter((e) => e.type === "linkTell").length;
      most = Math.max(most, aim.openReads(sim.threatHost()));
    }
    expect(tells).toBeGreaterThan(0);
    expect(most).toBe(CORTEX_AIM.reads[0]);
  });

  it("commits nothing while red bodies close every inward way off the rim", () => {
    const walled = rimRun(true);
    expect(walled.intercepts + walled.chases + walled.crosses).toBe(0);
    expect(walled.refused).toBeGreaterThan(0);
    expect(rimRun(false).intercepts).toBe(1);
  });

  it("sends an interneuron ahead of a rim rider to the wall and links it inward across her lane", () => {
    const sim = openSim();
    sim.setPlayerRadius(28);
    const arena = cortexArenaOf(sim.twist)!;
    arena.previewDone = true;
    const p = sim.player;
    const R = sim.arenaR;
    p.x = Math.cos(-0.9) * (R - p.r - 4);
    p.y = Math.sin(-0.9) * (R - p.r - 4);
    const inter = sim.debugSpawn("interneuron", p.x - 250, p.y, 40);
    follow(sim);
    sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
    expect(sim.drainEvents()).toContainEqual(
      expect.objectContaining({ type: "threatDebut", species: "interneuron" }),
    );
    inter.x = Math.cos(0.45) * 870;
    inter.y = Math.sin(0.45) * 870;
    inter.vx = 0;
    inter.vy = 0;
    const node = sim.debugSpawn("neuron", Math.cos(0.5) * 620, Math.sin(0.5) * 620, 60);
    inter.noCull = true;
    node.noCull = true;
    const budget = arena.linkTiming().charge;
    let rim: Extract<SimEvent, { type: "linkTell" }> | undefined;
    let charge = 0;
    let wall = 0;
    for (let i = 0; i < 60 * 6 && !rim; i++) {
      follow(sim);
      const a = Math.atan2(p.y, p.x);
      sim.step(dt, {
        moveX: -Math.sin(a) + Math.cos(a) * 0.3,
        moveY: Math.cos(a) + Math.sin(a) * 0.3,
        lunge: false,
      });
      for (const e of sim.drainEvents()) {
        if (e.type === "linkTell") {
          rim = e;
          charge = arena.arcs.arcs.find((x) => x.id === e.arc)!.charge;
          wall = R - len(inter.x, inter.y) - inter.r;
        }
      }
    }
    expect(rim).toMatchObject({ target: "rim", actor: inter.id, harmless: false });
    expect(charge).toBeGreaterThanOrEqual(budget - 1e-9);
    expect(wall).toBeLessThan(p.r * 2);
    expect(cortexThreatsOf(sim.stageThreats)!.aim.metrics.rims).toBe(1);
  });

  it("lets a red microglia chase only from r20, on a free read with a way out", () => {
    const sim = openSim();
    sim.setPlayerRadius(18);
    const p = sim.player;
    const mg = sim.debugSpawn("microglia", 200, 60, 30);
    mg.noCull = true;
    const threats = cortexThreatsOf(sim.stageThreats)!;
    for (let i = 0; i < 30; i++) {
      follow(sim);
      mg.x = 200;
      mg.y = 60;
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      sim.drainEvents();
    }
    expect(threats.admitAlert(mg, sim.threatHost())).toBe(false);
    sim.setPlayerRadius(24);
    p.invuln = 0;
    expect(threats.admitAlert(mg, sim.threatHost())).toBe(true);
    expect(threats.aim.metrics.chases).toBe(1);
    expect(threats.admitAlert(mg, sim.threatHost())).toBe(false);
  });
});
