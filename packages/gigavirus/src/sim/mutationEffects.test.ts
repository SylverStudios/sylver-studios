import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { CALM } from "./behaviors.ts";
import { botInput, viewFor } from "./bot.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const right: SimInput = { moveX: 1, moveY: 0, lunge: false };

function quietSim(seed = 1): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.drainEvents();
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

function freeze(sim: Sim, id: number): void {
  sim.creatureById(id)!.stun = 999;
}

function warned(sim: Sim, c: Creature): Creature {
  const gate = sim.stageThreats!.gate;
  gate.cue.start(c.id, sim.time - gate.hidden);
  gate.seen.add(c.id);
  return c;
}

function feedAtPlayer(sim: Sim, species = "mote", r = 3): Array<SimEvent> {
  const m = sim.debugSpawn(species, sim.player.x, sim.player.y, r);
  freeze(sim, m.id);
  return stepN(sim, 1);
}

describe("Chain Lysis", () => {
  it("bursts a big meal into 3 homing virions that shrink a target 8%, inside the secondary-shrink cap", () => {
    const sim = quietSim(5);
    sim.godMode = true;
    for (let i = 0; i < 2; i++) {
      sim.applyMutation("chain");
    }
    expect(sim.stats.chainChance).toBeCloseTo(0.45);
    const big = sim.debugSpawn("amoeba", 110, 0, 30);
    freeze(sim, big.id);
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 30 && !events.some((e) => e.type === "chainBurst"); i++) {
      events.push(...feedAtPlayer(sim, "coccus", sim.player.r * 0.65));
    }
    const burst = events.find((e) => e.type === "chainBurst");
    expect(burst).toMatchObject({ count: 3 });
    expect(sim.virions.length).toBeGreaterThanOrEqual(3);
    const mass: Array<number> = [];
    let hits = 0;
    for (let f = 0; f < 120; f++) {
      const before = big.r;
      const hit = stepN(sim, 1).some((e) => e.type === "virionHit" && e.id === big.id);
      if (hit && hits++ === 0) {
        expect(big.r).toBeCloseTo(before * 0.92, 5);
      }
      mass.push(big.r * big.r);
      const windowStart = mass[Math.max(0, mass.length - 61)];
      expect(big.r * big.r).toBeGreaterThanOrEqual(windowStart * 0.75 - 1e-9);
    }
    expect(hits).toBeGreaterThanOrEqual(1);
  });

  it("never bursts from motes or spilled mass", () => {
    const sim = quietSim(5);
    for (let i = 0; i < 3; i++) {
      sim.applyMutation("chain");
    }
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 20; i++) {
      events.push(...feedAtPlayer(sim, "mote", 3));
    }
    expect(events.filter((e) => e.type === "eat")).toHaveLength(20);
    expect(events.some((e) => e.type === "chainBurst")).toBe(false);
  });
});

describe("Predator Sense", () => {
  it("adds 15% speed while closing on prey, and none while moving away", () => {
    const toward = quietSim();
    const away = quietSim();
    for (const sim of [toward, away]) {
      sim.setView({ x: -600, y: -400, w: 1200, h: 800 });
      sim.applyMutation("sense");
      const prey = sim.debugSpawn("coccus", 260, 0, 5);
      freeze(sim, prey.id);
    }
    const base = toward.topSpeed();
    toward.player.vx = base;
    away.player.vx = -base;
    stepN(toward, 40, right);
    stepN(away, 40, { moveX: -1, moveY: 0, lunge: false });
    expect(toward.mut.senseClosing).toBe(true);
    expect(toward.speedBoost).toBeCloseTo(1.15, 2);
    expect(len(toward.player.vx, toward.player.vy)).toBeGreaterThan(base * 1.12);
    expect(away.mut.senseClosing).toBe(false);
    expect(away.speedBoost).toBe(1);
  });

  it("scales the bonus with stacks", () => {
    const sim = quietSim();
    for (let i = 0; i < 3; i++) {
      sim.applyMutation("sense");
    }
    expect(sim.stats.senseStacks).toBe(3);
    expect(sim.stats.senseSpeed).toBeCloseTo(0.25);
  });
});

describe("Adrenaline", () => {
  it("warns before a larger creature touches you, then cools down for 6 s", () => {
    const sim = quietSim();
    sim.applyMutation("adrenaline");
    const big = warned(sim, sim.debugSpawn("amoeba", 60, 0, 20));
    freeze(sim, big.id);
    sim.player.vx = sim.topSpeed();
    const events = stepN(sim, 40, right);
    const ai = events.findIndex((e) => e.type === "adrenaline");
    const hi = events.findIndex((e) => e.type === "hit");
    expect(ai).toBeGreaterThanOrEqual(0);
    expect(hi).toBeGreaterThan(ai);
    expect(events[ai]).toMatchObject({ id: big.id, slow: 0.35, duration: 0.6 });
    expect(events.filter((e) => e.type === "adrenaline")).toHaveLength(1);
    expect(sim.mut.adrenalineCd).toBeGreaterThan(5);
    expect(sim.mut.adrenalineCd).toBeLessThanOrEqual(6);
  });

  it("lasts longer and recharges faster at 2 stacks", () => {
    const sim = quietSim();
    sim.applyMutation("adrenaline");
    sim.applyMutation("adrenaline");
    expect(sim.stats.adrenalineDuration).toBeCloseTo(0.9);
    expect(sim.stats.adrenalineCooldown).toBeCloseTo(5);
  });
});

describe("Singularity Gut", () => {
  it("every 12th eat pulls in everything edible on screen", () => {
    const sim = quietSim();
    sim.applyMutation("singularity");
    const field = [
      [110, 60],
      [-120, 70],
      [130, -80],
      [-100, -75],
      [60, 90],
      [-140, 10],
    ].map(([x, y]) => {
      const m = sim.debugSpawn("mote", x, y, 3);
      freeze(sim, m.id);
      return m.id;
    });
    const offscreen = sim.debugSpawn("mote", 400, 0, 3);
    freeze(sim, offscreen.id);
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 11; i++) {
      events.push(...feedAtPlayer(sim));
    }
    expect(events.some((e) => e.type === "singularity")).toBe(false);
    expect(sim.mut.singularityCount).toBe(11);
    const twelfth = feedAtPlayer(sim);
    const imp = twelfth.find((e) => e.type === "singularity");
    expect(imp).toBeDefined();
    expect(imp?.type === "singularity" && imp.count).toBeGreaterThanOrEqual(field.length);
    stepN(sim, 60);
    for (const id of field) {
      expect(sim.creatureById(id), `mote ${id}`).toBeUndefined();
    }
    expect(sim.creatureById(offscreen.id)).toBeDefined();
    expect(sim.mut.singularityCount).toBe(0);
  });
});

function hitByVirion(sim: Sim, c: Creature): Array<SimEvent> {
  freeze(sim, c.id);
  sim["chainBurst"](sim.player.x, sim.player.y);
  const events: Array<SimEvent> = [];
  for (let f = 0; f < 240 && sim.virions.length > 0; f++) {
    events.push(...stepN(sim, 1));
  }
  expect(events.some((e) => e.type === "virionHit" && e.id === c.id)).toBe(true);
  return events;
}

function eatNow(sim: Sim, c: Creature): Array<SimEvent> {
  c.x = sim.player.x;
  c.y = sim.player.y;
  const events = stepN(sim, 1);
  expect(events.some((e) => e.type === "eat" && e.id === c.id)).toBe(true);
  return events;
}

describe("Singularity Gut with Chain Lysis", () => {
  it("a meal a virion turned edible does not charge the next Singularity", () => {
    const sim = quietSim();
    sim.godMode = true;
    sim.applyMutation("singularity");
    sim.applyMutation("chain");
    const cell = sim.debugSpawn("amoeba", 80, 0, sim.edibleRadius() * 1.03);
    const hits = hitByVirion(sim, cell);
    expect(hits.some((e) => e.type === "flip" && e.id === cell.id && e.edible)).toBe(true);
    const before = sim.mut.singularityCount;
    eatNow(sim, cell);
    expect(sim.mut.singularityCount).toBe(before);
    expect(sim.procs.snapshot().cards.singularity?.chainSkip).toBe(1);
  });

  it("a meal a virion only hit does not charge it either; any other meal does", () => {
    const sim = quietSim();
    sim.godMode = true;
    sim.applyMutation("singularity");
    sim.applyMutation("chain");
    const cell = sim.debugSpawn("amoeba", 80, 0, sim.edibleRadius() * 1.5);
    hitByVirion(sim, cell);
    expect(cell.edible).toBe(false);
    sim.setPlayerRadius(cell.r * 1.2);
    stepN(sim, 1);
    expect(cell.edible).toBe(true);
    const before = sim.mut.singularityCount;
    eatNow(sim, cell);
    expect(sim.mut.singularityCount).toBe(before);
    feedAtPlayer(sim);
    expect(sim.mut.singularityCount).toBe(before + 1);
    expect(sim.procs.snapshot().cards.singularity?.chainSkip).toBeUndefined();
    expect(sim.procs.snapshot().cards.singularity?.chainHit).toBe(1);
  });

  it("a hit on a cell your same-tick growth already made edible logs chainHit, not chainSkip, and still skips the charge", () => {
    const sim = quietSim();
    sim.godMode = true;
    sim.applyMutation("singularity");
    sim.applyMutation("chain");
    const cell = sim.debugSpawn("amoeba", 80, 0, sim.edibleRadius() * 1.03);
    freeze(sim, cell.id);
    sim["chainBurst"](sim.player.x, sim.player.y);
    sim.setPlayerRadius(sim.player.r * 1.06);
    expect(cell.r).toBeLessThan(sim.edibleRadius());
    expect(cell.edible).toBe(false);
    const hits: Array<SimEvent> = [];
    for (let f = 0; f < 240 && !hits.some((e) => e.type === "virionHit"); f++) {
      sim["stepVirions"](dt);
      hits.push(...sim.drainEvents());
    }
    expect(hits.some((e) => e.type === "virionHit" && e.id === cell.id)).toBe(true);
    stepN(sim, 1);
    const before = sim.mut.singularityCount;
    eatNow(sim, cell);
    expect(sim.mut.singularityCount).toBe(before);
    expect(sim.procs.snapshot().cards.singularity?.chainSkip).toBeUndefined();
    expect(sim.procs.snapshot().cards.singularity?.chainHit).toBe(1);
  });

  it("tags a flip only on a body it also tags as hit, so the skip condition is the hit tag alone", () => {
    const sim = new Sim({ seed: 11, stageId: "vein" });
    sim.godMode = true;
    sim.applyMutation("singularity");
    for (let i = 0; i < 3; i++) {
      sim.applyMutation("chain");
    }
    const flips: Set<number> = sim["chainFlips"];
    const kids: Set<number> = sim["chainKids"];
    let seen = 0;
    for (let f = 0; f < 60 * 60; f++) {
      sim.setView(viewFor(sim));
      sim.step(dt, botInput(sim, { skill: 1 }));
      sim.drainEvents();
      for (const id of flips) {
        expect(kids.has(id)).toBe(true);
      }
      seen = Math.max(seen, flips.size);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe("Hypermutation", () => {
  it("offers 4 draft choices and costs 1 max Capsid", () => {
    const sim = quietSim();
    expect(sim.draftChoiceCount()).toBe(3);
    sim.applyMutation("hypermutation");
    expect(sim.draftChoiceCount()).toBe(4);
    const offer = sim.rollDraft();
    expect(offer).toHaveLength(4);
    expect(new Set(offer.map((m) => m.id)).size).toBe(4);
    expect(sim.player.maxCapsid).toBe(TUNING.capsid.start - 1);
    expect(sim.player.capsid).toBe(TUNING.capsid.start - 1);
    sim.applyMutation("capsid");
    expect(sim.player.maxCapsid).toBe(TUNING.capsid.start);
  });
});

describe("run carry", () => {
  it("keeps Hypermutation's 4 choices and lowered max Capsid in the next stage", () => {
    const a = new Sim({ seed: 3 });
    a.applyMutation("hypermutation");
    const b = new Sim({ seed: 3, carry: a.carryOut() });
    expect(b.draftChoiceCount()).toBe(4);
    expect(b.player.maxCapsid).toBe(TUNING.capsid.start - 1);
    expect(b.rollDraft()).toHaveLength(4);
  });

  it("does not heal on arrival with Symbiosis, only on the next Growth level", () => {
    const a = new Sim({ seed: 3 });
    a.applyMutation("symbiosis");
    a.player.level = 6;
    a.player.capsid = 1;
    const b = new Sim({ seed: 3, carry: a.carryOut() });
    b.clearCreatures();
    b.drainEvents();
    stepN(b, 2);
    expect(b.player.capsid).toBe(1);
    b.grantXp(b.xpForNextLevel() - b.player.xp + 0.01);
    const events = stepN(b, 1);
    expect(b.player.level).toBe(7);
    expect(b.player.capsid).toBe(2);
    expect(events.some((e) => e.type === "symbiosis" && e.healed)).toBe(true);
  });
});

describe("Feeding Overdrive", () => {
  it("at Frenzy 10+ gives +20% speed and doubles Chemotaxis range", () => {
    const on = quietSim();
    const off = quietSim();
    for (const sim of [on, off]) {
      sim.applyMutation("chemotaxis");
      sim.player.frenzy = 10;
      sim.player.frenzyT = 30;
      const m = sim.debugSpawn("mote", -130, 0, 2.5);
      freeze(sim, m.id);
    }
    on.applyMutation("overdrive");
    const events = stepN(on, 40);
    stepN(off, 40);
    expect(events.some((e) => e.type === "overdrive" && e.active)).toBe(true);
    expect(on.mut.overdrive).toBe(true);
    expect(on.speedBoost).toBeCloseTo(1.2, 2);
    expect(off.speedBoost).toBe(1);
    const moteOn = on.creatures.find((c) => c.species.id === "mote");
    const moteOff = off.creatures.find((c) => c.species.id === "mote");
    expect(moteOff?.x).toBeCloseTo(-130, 5);
    expect(moteOn === undefined || moteOn.x > -120).toBe(true);
  });

  it("pulls small prey at base Chemotaxis range without Chemotaxis", () => {
    const on = quietSim();
    const off = quietSim();
    const near: Array<number> = [];
    const far: Array<number> = [];
    for (const sim of [on, off]) {
      sim.player.frenzy = 10;
      sim.player.frenzyT = 30;
      const a = sim.debugSpawn("mote", -70, 0, 2.5);
      const b = sim.debugSpawn("mote", 0, 130, 2.5);
      freeze(sim, a.id);
      freeze(sim, b.id);
      near.push(a.id);
      far.push(b.id);
    }
    on.applyMutation("overdrive");
    stepN(on, 40);
    stepN(off, 40);
    const nearOn = on.creatureById(near[0] ?? 0);
    expect(nearOn === undefined || !nearOn.alive || nearOn.x > -60).toBe(true);
    expect(off.creatureById(near[1] ?? 0)?.x).toBeCloseTo(-70, 5);
    expect(on.creatureById(far[0] ?? 0)?.y).toBeCloseTo(130, 5);
  });

  it("switches off when Frenzy drops below 10", () => {
    const sim = quietSim();
    sim.applyMutation("overdrive");
    sim.player.frenzy = 12;
    sim.player.frenzyT = 0.2;
    const events = stepN(sim, 60);
    expect(events.some((e) => e.type === "overdrive" && e.active)).toBe(true);
    expect(events.some((e) => e.type === "overdrive" && !e.active)).toBe(true);
    expect(sim.mut.overdrive).toBe(false);
    expect(sim.speedBoost).toBeCloseTo(1, 2);
  });
});

describe("Viral Swarm", () => {
  it("three small clones orbit and eat motes and S-class prey only", () => {
    CALM.on = false;
    onTestFinished(() => {
      CALM.on = true;
    });
    const sim = quietSim();
    sim.godMode = true;
    sim.applyMutation("swarm");
    stepN(sim, 1);
    expect(sim.swarm).toHaveLength(3);
    for (const sw of sim.swarm) {
      expect(sw.r).toBeLessThan(sim.player.r * 0.5);
    }
    const [mote, coccus, bacillus] = [
      sim.debugSpawn("mote", 0, 45, 3),
      sim.debugSpawn("coccus", -45, 0, 5),
      sim.debugSpawn("bacillus", 45, 0, 5),
    ].map((c) => {
      freeze(sim, c.id);
      return c.id;
    });
    const events = stepN(sim, 150);
    expect(sim.creatureById(mote)).toBeUndefined();
    expect(sim.creatureById(coccus)).toBeUndefined();
    expect(sim.creatureById(bacillus)?.species.id).toBe("bacillus");
    expect(events.filter((e) => e.type === "cloneEat").length).toBeGreaterThanOrEqual(2);
    for (const sw of sim.swarm) {
      expect(len(sw.x - sim.player.x, sw.y - sim.player.y)).toBeLessThan(sim.player.r * 4);
    }
  });
});

describe("Endless Hunger", () => {
  it("decays Frenzy one stack per second while moving fast instead of expiring", () => {
    const sim = quietSim();
    sim.applyMutation("hunger");
    sim.player.vx = sim.topSpeed();
    sim.player.frenzy = 5;
    sim.player.frenzyT = 0.05;
    const first = stepN(sim, 6, right);
    expect(first.some((e) => e.type === "hungerTick" && e.stacks === 4)).toBe(true);
    expect(first.some((e) => e.type === "frenzyEnd")).toBe(false);
    expect(sim.mut.hungry).toBe(true);
    expect(sim.frenzyRingFill()).toBeGreaterThan(0.85);
    for (let i = 0; i < 60; i++) {
      stepN(sim, 1, right);
      sim.clearCreatures();
    }
    expect(sim.player.frenzy).toBe(3);
    const eat = feedAtPlayer(sim);
    expect(eat.some((e) => e.type === "eat" && e.frenzy === 4)).toBe(true);
    expect(sim.mut.hungry).toBe(false);
  });

  it("still expires when you stop moving", () => {
    const sim = quietSim();
    sim.applyMutation("hunger");
    sim.player.frenzy = 5;
    sim.player.frenzyT = 0.05;
    const events = stepN(sim, 6);
    expect(events.some((e) => e.type === "frenzyEnd")).toBe(true);
    expect(sim.player.frenzy).toBe(0);
  });
});

describe("Symbiosis", () => {
  it("heals 1 Capsid on every Growth level", () => {
    const sim = quietSim();
    sim.applyMutation("symbiosis");
    sim.player.capsid = 1;
    sim.grantXp(sim.xpForNextLevel() - sim.player.xp + 0.01);
    const events = stepN(sim, 1);
    expect(sim.player.capsid).toBe(2);
    expect(events.some((e) => e.type === "symbiosis" && e.healed)).toBe(true);
    expect(events.some((e) => e.type === "heal")).toBe(true);
    sim.grantXp(sim.xpForNextLevel() - sim.player.xp + 0.01);
    stepN(sim, 1);
    expect(sim.player.capsid).toBe(3);
    sim.grantXp(sim.xpForNextLevel() - sim.player.xp + 0.01);
    const full = stepN(sim, 1);
    expect(sim.player.capsid).toBe(3);
    expect(full.some((e) => e.type === "symbiosis" && !e.healed)).toBe(true);
  });

  it("does not heal without the evolution", () => {
    const sim = quietSim();
    sim.player.capsid = 1;
    sim.grantXp(sim.xpForNextLevel() - sim.player.xp + 0.01);
    const events = stepN(sim, 1);
    expect(sim.player.capsid).toBe(1);
    expect(events.some((e) => e.type === "symbiosis")).toBe(false);
  });
});
