import { afterEach, describe, expect, it } from "vite-plus/test";
import { DISH_PRESSURE } from "./dishPressure.ts";
import { DISH_THREAT_RULES, THREAT } from "./dishThreats.ts";
import type { ThreatHost } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import type { ThreatRules, ViewRect } from "./types.ts";

const dt = 1 / 60;
const VIEW: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
const FAR: ViewRect = { x: 5000, y: 5000, w: 300, h: 200 };
const SLOTS = { huntersEarly: 1, huntersLate: 2, huntersLateAt: 0.65, alertGap: 1.5 };
const ALL_ON: ThreatRules = {
  attacks: false,
  gate: { visible: THREAT.visibleBudget, edge: THREAT.edgeBudget },
  cover: true,
  rail: true,
  slots: SLOTS,
};

function withRules<T>(stageId: string, rules: ThreatRules | undefined, run: () => T): T {
  const stage = stageById(stageId);
  const saved = stage.threats;
  stage.threats = rules;
  try {
    return run();
  } finally {
    stage.threats = saved;
  }
}

function quiet(stageId: string, rules: ThreatRules): Sim {
  return withRules(stageId, rules, () => {
    const sim = new Sim({ seed: 7, stageId, view: VIEW });
    sim.clearCreatures();
    sim.graceEnabled = false;
    return sim;
  });
}

function hostAt(sim: Sim, time: number, view: ViewRect): ThreatHost {
  return { ...sim.threatHost(), time, view };
}

function fingerprint(sim: Sim): string {
  const p = sim.player;
  const bodies = sim.creatures
    .filter((c) => c.alive)
    .map((c) => `${c.species.id}:${c.x.toFixed(3)},${c.y.toFixed(3)},${c.r.toFixed(3)}`);
  return `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.r.toFixed(4)},${sim.run.hitsTaken}|${bodies.join(";")}`;
}

function playVein(rules: ThreatRules | undefined): string {
  return withRules("vein", rules, () => {
    const sim = new Sim({ seed: 11, stageId: "vein" });
    for (let t = 0; t < 20; t += dt) {
      sim.step(dt, { moveX: Math.cos(t), moveY: Math.sin(t * 0.7), lunge: t % 3 < dt });
      sim.drainEvents();
    }
    return fingerprint(sim);
  });
}

function placedAlerts(rules: ThreatRules): number {
  const sim = quiet("vein", rules);
  sim.godMode = true;
  sim.setPlayerRadius(16);
  const placed = new Set<number>();
  for (const [x, y] of [
    [70, 0],
    [-70, 0],
    [0, 70],
  ]) {
    const c = sim.debugSpawn("lymphocyte", x, y, 22);
    c.age = 10;
    placed.add(c.id);
  }
  let n = 0;
  for (let t = 0; t < 1.2; t += dt) {
    sim.setView(VIEW);
    sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
    n += sim.drainEvents().filter((e: SimEvent) => e.type === "alert" && placed.has(e.id)).length;
  }
  return n;
}

describe("stage threat rules", () => {
  afterEach(() => {
    stageById("vein").threats = undefined;
    stageById("cortex").threats = undefined;
  });

  it("switch every fairness rule on in the Dish with today's numbers", () => {
    const rules = stageById("dish").threats;
    expect(rules).toBe(DISH_THREAT_RULES);
    expect(rules?.attacks).toBe(true);
    expect(rules?.gate).toEqual({ visible: 1.14, edge: 1.25 });
    expect(rules?.cover).toBe(true);
    expect(rules?.rail).toBe(true);
    expect(rules?.slots).toBe(DISH_PRESSURE);
  });

  it("leave the Vein and Cortex with no threat rules", () => {
    expect(stageById("vein").threats).toBeUndefined();
    expect(stageById("cortex").threats).toBeUndefined();
    expect(new Sim({ seed: 1, stageId: "vein" }).threats).toBeNull();
    expect(new Sim({ seed: 1, stageId: "cortex" }).threats).toBeNull();
  });

  it("leave a Vein run exactly as today when every rule is present but off", () => {
    expect(playVein({ attacks: false, cover: false, rail: false })).toBe(playVein(undefined));
  });

  it("hold a chasing lymphocyte's hit in the Vein until it has been on screen for the budget", () => {
    const sim = quiet("vein", ALL_ON);
    const threats = sim.threats!;
    const lym = sim.debugSpawn("lymphocyte", 60, 0, sim.player.r * 3);
    lym.age = 10;
    lym.vx = -sim.topSpeed();
    lym.vy = 0;
    for (let t = 0; t < 2; t += dt) {
      threats.update(hostAt(sim, t, VIEW), dt);
      expect(threats.allowHit(lym, hostAt(sim, t, VIEW))).toBe(t >= threats.budget);
    }
  });

  it("let the gate hold a dashing neutrophil from off screen and re-cue it after a pause", () => {
    const sim = quiet("vein", ALL_ON);
    const threats = sim.threats!;
    const neu = sim.debugSpawn("neutrophil", 60, 0, sim.player.r * 3);
    neu.age = 10;
    neu.vx = -410;
    neu.vy = 0;
    for (let t = 0; t < 2; t += dt) {
      threats.update(hostAt(sim, t, FAR), dt);
      expect(threats.allowHit(neu, hostAt(sim, t, FAR))).toBe(false);
    }
    let t = 2;
    for (; t < 4; t += dt) {
      threats.update(hostAt(sim, t, VIEW), dt);
    }
    expect(threats.allowHit(neu, hostAt(sim, t, VIEW))).toBe(true);
    sim.recueThreats();
    threats.update(hostAt(sim, t, VIEW), dt);
    expect(threats.allowHit(neu, hostAt(sim, t, VIEW))).toBe(false);
  });

  it("let Vein bodies the player drives into hit as before with the gate on", () => {
    const sim = quiet("vein", ALL_ON);
    const threats = sim.threats!;
    threats.update(hostAt(sim, 0, VIEW), dt);
    for (const id of ["monocyte", "redcell", "bcell"]) {
      const c = sim.debugSpawn(id, 60, 0, sim.player.r * 3);
      c.age = 10;
      c.vx = 0;
      c.vy = 0;
      threats.update(hostAt(sim, 0, VIEW), dt);
      expect(threats.allowHit(c, hostAt(sim, 0, VIEW)), id).toBe(true);
    }
  });

  it("treat a homing antibody fired in view as born there and one entering from off screen as incoming", () => {
    const sim = quiet("vein", ALL_ON);
    const threats = sim.threats!;
    const born = sim.debugSpawn("antibody", 40, 0, 4);
    born.vx = -200;
    threats.update(hostAt(sim, 0, VIEW), dt);
    expect(threats.allowHit(born, hostAt(sim, 0, VIEW))).toBe(true);
    const late = sim.debugSpawn("antibody", 40, 20, 4);
    late.vx = -200;
    for (let t = 0; t < 0.5; t += dt) {
      threats.update(hostAt(sim, t, FAR), dt);
    }
    late.age = 10;
    threats.update(hostAt(sim, 0.5, VIEW), dt);
    expect(threats.allowHit(late, hostAt(sim, 0.5, VIEW))).toBe(false);
  });

  it("let a static Cortex neuron hit with the gate on, since the player drives into it", () => {
    const sim = quiet("cortex", ALL_ON);
    const threats = sim.threats!;
    const neuron = sim.debugSpawn("neuron", 60, 0, 60);
    neuron.age = 10;
    threats.update(hostAt(sim, 0, VIEW), dt);
    expect(threats.allowHit(neuron, hostAt(sim, 0, VIEW))).toBe(true);
  });

  it("give no cue credit under a control zone only while the Vein's cover rule is on", () => {
    for (const cover of [true, false]) {
      const sim = quiet("vein", { ...ALL_ON, cover });
      sim.setControlZones([{ x: 0.7, y: 0.5, r: 0.15 }]);
      const threats = sim.threats!;
      const lym = sim.debugSpawn("lymphocyte", 60, 0, sim.player.r * 3);
      lym.age = 10;
      lym.vx = -sim.topSpeed();
      let t = 0;
      for (; t < 2; t += dt) {
        threats.update(hostAt(sim, t, VIEW), dt);
      }
      expect(threats.allowHit(lym, hostAt(sim, t, VIEW))).toBe(!cover);
    }
  });

  it("draw the edge rail for an incoming Vein body only while the rail rule is on", () => {
    for (const rail of [true, false]) {
      const sim = quiet("vein", { ...ALL_ON, rail });
      const neu = sim.debugSpawn("neutrophil", 260, 0, sim.player.r * 3);
      neu.age = 10;
      neu.vx = -410;
      const sources = sim.threats!.railSources(hostAt(sim, 0, VIEW));
      expect(sources.some((s) => s.id === neu.id)).toBe(rail);
    }
  });

  it("stagger Vein alerts and cap pursuers with hunter slots", () => {
    expect(placedAlerts({ ...ALL_ON, slots: undefined })).toBe(3);
    expect(placedAlerts(ALL_ON)).toBe(1);
  });
});
