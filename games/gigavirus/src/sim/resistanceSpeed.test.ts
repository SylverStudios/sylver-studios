import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { buildModifiers, NEUTRAL_MODS } from "./meta/modifiers.ts";
import type { RunModifiers } from "./meta/modifiers.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const AGILE: RunModifiers = {
  ...NEUTRAL_MODS,
  creatureSpeedMult: buildModifiers({}, "classic", 1).creatureSpeedMult,
};

function stepN(sim: Sim, n: number): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, idle);
    events.push(...sim.drainEvents());
  }
  return events;
}

function stageSim(stageId: string, mods: RunModifiers, seed = 2): Sim {
  const sim = new Sim({ seed, stageId, mods, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.clearCreatures();
  sim.drainEvents();
  return sim;
}

function bossSim(stageId: string, mods: RunModifiers): Sim {
  const sim = stageSim(stageId, mods);
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  stepN(sim, 2);
  stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
  return sim;
}

function bossTopSpeed(stageId: string, mods: RunModifiers, gap = 90): number {
  const sim = bossSim(stageId, mods);
  const boss = sim.bossCreature();
  expect(boss).toBeDefined();
  let top = 0;
  for (let i = 0; i < 60 * 12 && boss; i++) {
    sim.player.x = boss.x + boss.r + sim.player.r + gap;
    sim.player.y = boss.y;
    sim.player.vx = 0;
    sim.player.vy = 0;
    stepN(sim, 1);
    top = Math.max(top, len(boss.vx, boss.vy));
  }
  return top;
}

function dartSpeed(mods: RunModifiers): number {
  const sim = stageSim("dish", mods);
  sim.setPlayerRadius(24);
  const c = sim.debugSpawn("bacillus", sim.player.x + 40, sim.player.y, 5);
  sim.player.vx = sim.topSpeed();
  c.timer = 0;
  stepN(sim, 1);
  expect(c.mode).toBe(1);
  return len(c.vx, c.vy);
}

interface Dash {
  speed: number;
  windup: number;
}

function neutrophilDash(mods: RunModifiers): Dash {
  const sim = stageSim("vein", mods, 1);
  sim.setPlayerRadius(16);
  const c = sim.debugSpawn("neutrophil", 120, 0, 26);
  let windupAt = -1;
  for (let i = 0; i < 240; i++) {
    const ev = stepN(sim, 1);
    if (windupAt < 0 && ev.some((e) => e.type === "enemyWindup" && e.id === c.id)) {
      windupAt = sim.time;
    }
    if (ev.some((e) => e.type === "enemyLunge" && e.id === c.id)) {
      return { speed: len(c.vx, c.vy), windup: sim.time - windupAt };
    }
  }
  throw new Error("no dash");
}

describe("Agile Hosts reaches creatures that set their own speed", () => {
  const k = AGILE.creatureSpeedMult;

  it("speeds up the Dish's skittish dart", () => {
    expect(dartSpeed(AGILE) / dartSpeed(NEUTRAL_MODS)).toBeCloseTo(k, 2);
  });

  it("speeds up the Vein neutrophil's dash without shortening its wind-up", () => {
    const plain = neutrophilDash(NEUTRAL_MODS);
    const agile = neutrophilDash(AGILE);
    expect(agile.speed / plain.speed).toBeCloseTo(k, 2);
    expect(agile.windup).toBeCloseTo(plain.windup, 5);
  });

  it("speeds up The Colony", () => {
    const ratio = bossTopSpeed("dish", AGILE, 900) / bossTopSpeed("dish", NEUTRAL_MODS, 900);
    expect(ratio).toBeGreaterThan(1.1);
    expect(ratio).toBeLessThan(1.2);
  });

  it("speeds up the Macrophage", () => {
    const ratio = bossTopSpeed("vein", AGILE) / bossTopSpeed("vein", NEUTRAL_MODS);
    expect(ratio).toBeGreaterThan(1.1);
    expect(ratio).toBeLessThan(1.2);
  });
});
