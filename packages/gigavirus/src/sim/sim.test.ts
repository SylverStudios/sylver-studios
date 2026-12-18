import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { CALM } from "./behaviors.ts";
import { botInput, viewFor } from "./bot.ts";
import { GIANT_ROUTE, STAGED } from "./director.ts";
import { DISPATCH, DishThreats, HELD_STICK } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { CAUGHT_PICKS, takeAsCaught } from "./caughtCards.fixture.ts";
import { Sim } from "./sim.ts";
import { SPECIES, bodyRadius } from "./species.ts";
import { STAGES, stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput, ViewZone } from "./types.ts";

const SLOP19_DISH_GAINS = [0.43, 0.55, 0.603, 0.81, 0.32];

const dt = 1 / 60;

function run(seed: number): Array<string | number> {
  const sim = new Sim({ seed });
  for (let i = 0; i < 900; i++) {
    sim.setView(viewFor(sim));
    sim.step(dt, botInput(sim));
    while (sim.pendingLevels > 0) {
      sim.applyMutation(sim.rollDraft()[0].id);
      sim.consumeLevel();
    }
    sim.drainEvents();
  }
  return [
    sim.player.r,
    sim.score,
    sim.creatures.length,
    sim.creatures.map((c) => c.species.id).join(),
  ];
}
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function abandonedRoute() {
  const sim = new Sim({ seed: 1 });
  sim.setView(viewFor(sim, 0.46));
  sim.step(dt, idle);
  for (const c of sim.creatures) {
    c.noCull = true;
  }
  sim.time = graceOf("dish") + 1;
  const far = { x: 5000, y: 5000, w: 240, h: 522 };
  const move = { moveX: 1, moveY: 0, lunge: false };
  let rot: Creature | undefined;
  for (let i = 0; i < 120 && !rot; i++) {
    sim.setView(far);
    sim.step(dt, move);
    rot = sim.creatures.find((c) => c.alive && sim.giantRoute(c) && sim.patrolling(c));
  }
  for (let t = 0; t < 3 && sim.giantRoute(rot!); t += dt) {
    sim.setView(far);
    sim.step(dt, idle);
  }
  expect(sim.giantRoute(rot!)).toBeUndefined();
  expect(sim.threatHost().unannounced?.(rot!.species.id)).toBe(true);
  return { sim, rot: rot!, far };
}

function sitOn(sim: Sim, c: Creature, overlap: number): void {
  const p = sim.player;
  c.x = p.x + c.r + p.r - overlap;
  c.y = p.y;
  c.vx = 0;
  c.vy = 0;
}

function watch(sim: Sim, c: Creature) {
  const p = sim.player;
  return { x: (c.x + p.x) / 2 - 300, y: p.y - 300, w: 600, h: 600 };
}

function armsClear(sim: Sim, c: Creature, gap: number) {
  const p = sim.player;
  let swell = Number.NaN;
  for (let t = 0; t < 2 && sim.giantCalm(c); t += dt) {
    c.x = p.x + c.r + p.r + gap;
    c.y = p.y;
    c.vx = 0;
    c.vy = 0;
    sim.setView(watch(sim, c));
    sim.step(dt, idle);
    if (sim.giantArming(c) && Number.isNaN(swell)) {
      swell = sim.time;
      expect(sim.giantQuiet(c)).toBe(false);
    }
    expect(sim.drainEvents().filter((e) => e.type === "hit" && e.byId === c.id)).toEqual([]);
  }
  expect(sim.giantCalm(c)).toBe(false);
  expect(sim.time - swell).toBeGreaterThanOrEqual(0.65 - dt);
}

function graceOf(stageId: string): number {
  const d = STAGES.find((s) => s.id === stageId)?.director;
  return (
    (d?.graceTime ?? TUNING.director.graceTime) +
    (d?.graceFadeTime ?? TUNING.director.graceFadeTime)
  );
}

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

const PHONE_CONTROLS: ReadonlyArray<ViewZone> = [
  { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
  { x: 97 / 390, y: 730 / 844, r: 68 / 390 },
];

/**
 * The skill-1 bot on a touch phone, first card each level (or the cards it was caught with), until
 * `until`: when the creature `id` was alerted.
 */
function phoneFlight(
  sim: Sim,
  until: number,
  id: number,
  each?: () => void,
  caught?: Array<string>,
): Array<number> {
  sim.setTouchInput(true);
  const alerts: Array<number> = [];
  while (sim.time < until && sim.phase !== "dead") {
    while (sim.pendingLevels > 0) {
      if (caught) {
        takeAsCaught(sim, caught);
      } else {
        sim.applyMutation(sim.rollDraft()[0].id);
      }
      sim.consumeLevel();
    }
    sim.setView(viewFor(sim, 0.46));
    sim.setControlZones(PHONE_CONTROLS);
    each?.();
    sim.step(dt, botInput(sim, { skill: 1 }));
    for (const e of sim.drainEvents()) {
      if (e.type === "alert" && e.id === id) {
        alerts.push(sim.time);
      }
    }
  }
  return alerts;
}

function freeze(sim: Sim, id: number): void {
  const c = sim.creatureById(id)!;
  c.stun = 999;
}

function warned(sim: Sim, c: Creature): Creature {
  const gate = sim.stageThreats!.gate;
  gate.cue.start(c.id, sim.time - gate.hidden);
  gate.seen.add(c.id);
  return c;
}

function atDecision(t: number): boolean {
  return Math.abs(t - 104.833333) < dt / 2;
}

function seed3Replay(scaled: boolean) {
  HELD_STICK.on = false;
  const sim = new Sim({ seed: 3, stageId: "dish" });
  const sizeSpeed = sim.sizeSpeed.bind(sim);
  let k = 1;
  vi.spyOn(sim, "sizeSpeed").mockImplementation((c) => {
    if (c.id === 200 && k === 1 && atDecision(sim.time)) {
      expect([c.vx, c.vy]).toEqual([expect.closeTo(-11.09794, 4), expect.closeTo(46.80528, 4)]);
      c.x = -416.4071825985864;
      c.y = -92.67654114876596;
      k = sizeSpeed(c);
    }
    return sizeSpeed(c);
  });
  if (scaled) {
    const admit = DishThreats.prototype.admitAlert;
    const spy = vi.spyOn(DishThreats.prototype, "admitAlert").mockImplementation(function (
      this: DishThreats,
      c,
      host,
    ) {
      if (c.id !== 200 || !atDecision(sim.time)) {
        return admit.call(this, c, host);
      }
      const [vx, vy] = [c.vx, c.vy];
      c.vx = vx / k;
      c.vy = vy / k;
      const out = admit.call(this, c, host);
      c.vx = vx;
      c.vy = vy;
      return out;
    });
    onTestFinished(() => spy.mockRestore());
  }
  const alerts = phoneFlight(
    sim,
    104.85,
    200,
    () => {
      HELD_STICK.on = sim.time >= 104.833333 - 2 * dt;
    },
    [...CAUGHT_PICKS.seed3],
  );
  return { k, alerts: alerts.filter(atDecision) };
}

describe("size rule", () => {
  it("eats strictly smaller creatures and grows by area", () => {
    const sim = quietSim();
    const prey = sim.debugSpawn("coccus", 14, 0, 6);
    freeze(sim, prey.id);
    const before = sim.player.mass;
    const events = stepN(sim, 2);
    const eat = events.find((e) => e.type === "eat");
    expect(eat).toBeDefined();
    expect(sim.player.mass).toBeGreaterThan(before);
    expect(sim.player.mass - before).toBeCloseTo(36 * sim.efficiency() * 1, 0);
    expect(sim.creatureById(prey.id)).toBeUndefined();
  });

  it("treats an equal-radius creature as dangerous", () => {
    const sim = quietSim();
    const c = warned(sim, sim.debugSpawn("coccus", 15, 0, sim.player.r));
    freeze(sim, c.id);
    const events = stepN(sim, 2);
    expect(c.edible).toBe(false);
    expect(events.some((e) => e.type === "hit")).toBe(true);
    expect(sim.player.capsid).toBe(TUNING.capsid.start - 1);
  });

  it("spills 8% of mass on the Dish feed (12% elsewhere) as recollectable motes and grants invulnerability", () => {
    const sim = quietSim();
    const mass = sim.player.mass;
    const big = warned(sim, sim.debugSpawn("amoeba", 30, 0, 30));
    freeze(sim, big.id);
    const events = stepN(sim, 2);
    const hit = events.find((e) => e.type === "hit");
    expect(hit).toBeDefined();
    expect(TUNING.capsid.spillFraction).toBe(0.12);
    expect(sim.stage.feedSpill).toBe(0.08);
    expect(new Sim({ seed: 1, stageId: "vein" }).stage.feedSpill).toBeUndefined();
    expect(new Sim({ seed: 1, stageId: "cortex" }).stage.feedSpill).toBeUndefined();
    expect(sim.player.mass).toBeCloseTo(mass * (1 - 0.08), 5);
    expect(sim.creatures.filter((c) => c.species.id === "spill").length).toBeGreaterThanOrEqual(4);
    expect(sim.player.invuln).toBeGreaterThan(1);
    const second = stepN(sim, 10);
    expect(second.filter((e) => e.type === "hit")).toHaveLength(0);
  });

  it("names the species that hit the player", () => {
    const sim = quietSim();
    const big = warned(sim, sim.debugSpawn("amoeba", 30, 0, 30));
    freeze(sim, big.id);
    const hit = stepN(sim, 2).find((e) => e.type === "hit");
    expect(hit?.type === "hit" ? hit.bySpecies : undefined).toBe("amoeba");
  });

  it("dies at zero capsid", () => {
    const sim = quietSim();
    sim.player.capsid = 1;
    const big = warned(sim, sim.debugSpawn("amoeba", 30, 0, 30));
    freeze(sim, big.id);
    const events = stepN(sim, 2);
    expect(events.some((e) => e.type === "death")).toBe(true);
    expect(sim.phase).toBe("dead");
  });

  it("flips outlines when growth makes something edible and ripples on many flips", () => {
    const sim = quietSim();
    const ids = [0, 1, 2, 3].map((i) => sim.debugSpawn("coccus", 200 + i * 30, 200, 10.5).id);
    for (const id of ids) {
      freeze(sim, id);
    }
    stepN(sim, 6);
    for (const id of ids) {
      expect(sim.creatureById(id)!.edible).toBe(false);
    }
    sim.setPlayerRadius(12);
    const events = stepN(sim, 1);
    expect(events.filter((e) => e.type === "flip" && e.edible && ids.includes(e.id)).length).toBe(
      4,
    );
    expect(events.some((e) => e.type === "ripple")).toBe(true);
  });

  it("widens the edible threshold with Wide Receptor", () => {
    const sim = quietSim();
    const c = sim.debugSpawn("coccus", 200, 200, sim.player.r * 1.02);
    stepN(sim, 1);
    expect(c.edible).toBe(false);
    sim.applyMutation("receptor");
    expect(c.edible).toBe(true);
  });
});

describe("frenzy and score", () => {
  it("chains eats within the window and multiplies score", () => {
    const sim = quietSim();
    for (let i = 0; i < 4; i++) {
      const m = sim.debugSpawn("mote", 0, 0, 4);
      freeze(sim, m.id);
      stepN(sim, 6);
    }
    expect(sim.player.frenzy).toBe(3);
    expect(sim.scoreMultiplier()).toBeCloseTo(1.3);
    stepN(sim, Math.ceil((TUNING.frenzy.window + 0.1) / dt));
    expect(sim.player.frenzy).toBe(0);
  });

  it("awards graze bonus once per creature per cooldown", () => {
    const sim = quietSim();
    const big = sim.debugSpawn("amoeba", 0, 0, 20);
    freeze(sim, big.id);
    sim.player.x = -40;
    sim.player.y = 32;
    sim.player.vx = sim.topSpeed();
    const events = stepN(sim, 30, { moveX: 1, moveY: 0, lunge: false });
    expect(events.filter((e) => e.type === "graze")).toHaveLength(1);
    expect(events.some((e) => e.type === "hit")).toBe(false);
  });
});

describe("lunge", () => {
  it("bursts at 2.6x top speed, then recharges after the cooldown", () => {
    const sim = quietSim();
    const events = stepN(sim, 2, { moveX: 1, moveY: 0, lunge: true });
    expect(events.some((e) => e.type === "lunge")).toBe(true);
    expect(len(sim.player.vx, sim.player.vy)).toBeCloseTo(
      sim.topSpeed() * TUNING.lunge.speedMult,
      3,
    );
    expect(sim.player.lungeCharges).toBe(0);
    const later = stepN(sim, Math.ceil(TUNING.lunge.cooldown / dt) + 2);
    expect(later.some((e) => e.type === "lungeReady")).toBe(true);
    expect(sim.player.lungeCharges).toBe(1);
  });

  it("gives pounce bonus biomass on eats during the burst", () => {
    const a = quietSim();
    const b = quietSim();
    for (const sim of [a, b]) {
      const m = sim.debugSpawn("coccus", 30, 0, 6);
      freeze(sim, m.id);
    }
    stepN(a, 20, { moveX: 1, moveY: 0, lunge: true });
    b.player.vx = b.topSpeed();
    stepN(b, 40, { moveX: 1, moveY: 0, lunge: false });
    const gainA = a.player.mass - 100;
    const gainB = b.player.mass - 100;
    expect(gainA / gainB).toBeCloseTo(1 + TUNING.lunge.pounceBonus, 2);
  });
});

describe("mutations in play", () => {
  it("Lysis Lunge bites bigger creatures instead of hurting", () => {
    const sim = quietSim();
    sim.applyMutation("lysis");
    const big = sim.debugSpawn("amoeba", 40, 0, 20);
    freeze(sim, big.id);
    const events = stepN(sim, 20, { moveX: 1, moveY: 0, lunge: true });
    expect(events.some((e) => e.type === "lysisBite")).toBe(true);
    expect(events.some((e) => e.type === "hit")).toBe(false);
    expect(big.r).toBeLessThan(20);
  });

  it("Titan Membrane shrinks and repels attackers", () => {
    const sim = quietSim();
    sim.applyMutation("titan");
    expect(sim.player.maxCapsid).toBe(TUNING.capsid.start + 2);
    const big = warned(sim, sim.debugSpawn("amoeba", 25, 0, 20));
    freeze(sim, big.id);
    stepN(sim, 2);
    expect(big.r).toBeCloseTo(14, 5);
  });

  it("Dormant Spore revives once with a clearing blast", () => {
    const sim = quietSim();
    sim.applyMutation("dormant");
    sim.player.capsid = 1;
    const big = warned(sim, sim.debugSpawn("amoeba", 25, 0, 20));
    freeze(sim, big.id);
    const events = stepN(sim, 2);
    expect(events.some((e) => e.type === "revive")).toBe(true);
    expect(sim.player.alive).toBe(true);
    expect(sim.player.capsid).toBe(1);
  });

  it("Mitosis clones eat and feed the player", () => {
    const sim = quietSim();
    sim.applyMutation("mitosis");
    const m = sim.debugSpawn("mote", 0, 60, 3);
    freeze(sim, m.id);
    const before = sim.player.mass;
    const events = stepN(sim, 90);
    expect(events.some((e) => e.type === "cloneEat")).toBe(true);
    expect(sim.player.mass).toBeGreaterThan(before);
  });

  it("Toxin Aura drains nearby creatures", () => {
    const sim = quietSim();
    sim.applyMutation("aura");
    const c = sim.debugSpawn("amoeba", 21, 0, 15);
    freeze(sim, c.id);
    sim.godMode = true;
    stepN(sim, 60);
    expect(c.r).toBeLessThan(15 * Math.sqrt(1 - 0.035));
  });

  it("Cytokine Storm shrinks on-screen creatures every 20 s", () => {
    const sim = quietSim();
    sim.applyMutation("storm");
    sim.godMode = true;
    const c = sim.debugSpawn("amoeba", 100, 0, 30);
    freeze(sim, c.id);
    const events = stepN(sim, Math.ceil(20.05 / dt));
    expect(events.some((e) => e.type === "nova")).toBe(true);
    expect(c.r).toBeCloseTo(24, 3);
  });
});

describe("stage flow", () => {
  it("freezes Growth XP once critical mass is reached", () => {
    const sim = quietSim();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    stepN(sim, 2);
    expect(sim.growthLocked()).toBe(true);
    const xp = sim.player.xp;
    const mass = sim.player.mass;
    const prey = sim.debugSpawn("coccus", sim.player.r + 4, 0, 8);
    freeze(sim, prey.id);
    const events = stepN(sim, 3);
    expect(events.some((e) => e.type === "eat")).toBe(true);
    expect(sim.player.mass).toBeGreaterThan(mass);
    expect(sim.player.xp).toBe(xp);
    expect(events.some((e) => e.type === "level")).toBe(false);
  });

  it("keeps larger creatures from closing in during the opening grace", () => {
    const sim = quietSim();
    expect(sim.graceRadius()).toBeGreaterThan(0);
    const hunter = sim.debugSpawn("amoeba", 140, 0, 24);
    const drifter = sim.debugSpawn("coccus", -130, 0, 20);
    hunter.vx = -120;
    drifter.vx = 120;
    let closest = Infinity;
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 600; i++) {
      events.push(...stepN(sim, 1));
      const p = sim.player;
      closest = Math.min(
        closest,
        len(hunter.x - p.x, hunter.y - p.y) - hunter.r,
        len(drifter.x - p.x, drifter.y - p.y) - drifter.r,
      );
    }
    expect(closest).toBeGreaterThan(sim.player.r + 20);
    expect(events.some((e) => e.type === "alert" || e.type === "hit")).toBe(false);
  });

  it("refills the view from the edges when it runs empty", () => {
    const sim = quietSim();
    for (let i = 0; i < 180; i++) {
      sim.setView(viewFor(sim));
      sim.step(dt, idle);
      sim.drainEvents();
    }
    const v = sim.view;
    const inView = sim.creatures.filter(
      (c) =>
        c.alive &&
        c.species.spawnWeight > 0 &&
        c.species.id !== "mote" &&
        c.x + c.r > v.x &&
        c.x - c.r < v.x + v.w &&
        c.y + c.r > v.y &&
        c.y - c.r < v.y + v.h,
    );
    expect(inView.length).toBeGreaterThanOrEqual(4);
  });

  it("reaches critical mass, spawns The Colony, and devours it", () => {
    const sim = quietSim();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    let events = stepN(sim, 2);
    expect(events.some((e) => e.type === "criticalMass")).toBe(true);
    events = stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
    expect(events.some((e) => e.type === "bossSpawn")).toBe(true);
    expect(sim.phase).toBe("boss");
    const boss = sim.bossCreature()!;
    expect(boss.r).toBeGreaterThan(sim.player.r);
    expect(boss.edible).toBe(false);
    sim.godMode = true;
    const r0 = boss.r;
    let split = false;
    let caught = 0;
    for (let i = 0; i < 60 * 240 && !boss.edible; i++) {
      const seed = sim.creatures.find(
        (c) => c.alive && c.parentId === boss.id && c.species.id === "nodule",
      );
      if (seed) {
        sim.player.x = seed.x;
        sim.player.y = seed.y;
      }
      for (const e of stepN(sim, 1)) {
        split ||= e.type === "bossSplit";
        caught += e.type === "eat" && e.species === "nodule" ? 1 : 0;
      }
    }
    expect(split).toBe(true);
    expect(caught).toBeGreaterThan(8);
    expect(boss.r).toBeLessThan(r0 * 0.6);
    expect(boss.edible).toBe(true);
    sim.player.x = boss.x;
    sim.player.y = boss.y;
    events = stepN(sim, 1);
    expect(events.some((e) => e.type === "bossDevour")).toBe(true);
    expect(sim.phase).toBe("outbreak");
    const evo = sim.beginEvolution();
    expect(evo).toHaveLength(3);
    const capsid = sim.player.capsid;
    sim.applyEvolution(evo[0].id);
    expect(sim.phase).toBe("complete");
    expect(sim.player.capsid).toBeGreaterThanOrEqual(Math.min(capsid + 1, sim.player.maxCapsid));
  });
});

describe("spawn director", () => {
  it("keeps the target population off-screen with edible prey nearby", () => {
    const sim = new Sim({ seed: 42 });
    for (let i = 0; i < 600; i++) {
      sim.setView(viewFor(sim));
      sim.step(dt, idle);
      sim.drainEvents();
    }
    const v = sim.view;
    const p = sim.player;
    const pop = sim.creatures.filter((c) => c.species.spawnWeight > 0).length;
    expect(pop).toBeGreaterThanOrEqual(TUNING.director.basePopulation * 0.85);
    const nearEdible = sim.creatures.filter(
      (c) => c.r < sim.edibleRadius() && len(c.x - p.x, c.y - p.y) < Math.max(v.w, v.h),
    );
    expect(nearEdible.length).toBeGreaterThanOrEqual(3);
  });

  it("starts with most creatures larger than the player, the Cortex's laddered classes held for their cards", () => {
    for (const stageId of ["vein", "cortex"]) {
      const sim = new Sim({ seed: 9, stageId });
      const pop = sim.creatures.filter(
        (c) => c.species.spawnWeight > 0 && c.species.id !== sim.stage.moteSpecies,
      );
      if (stageId === "cortex") {
        expect(pop.filter((c) => sim.stage.debuts?.[c.species.id] !== undefined)).toEqual([]);
        continue;
      }
      const larger = pop.filter((c) => c.r >= sim.player.r).length;
      expect(larger / pop.length).toBeGreaterThan(0.5);
    }
    for (const stageId of ["dish", "vein", "cortex"]) {
      const sim = new Sim({ seed: 9, stageId });
      for (const c of sim.creatures) {
        expect(len(c.x, c.y)).toBeLessThanOrEqual(sim.arenaR - c.r + 1e-6);
      }
    }
  });

  it("keeps the last of each resident giant species alive until its centre has been seen clearly", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const zones = [
      { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
      { x: 97 / 390, y: 730 / 844, r: 68 / 390 },
    ];
    const sim = new Sim({ seed: 1 });
    sim.setControlZones(zones);
    sim.setTouchInput(true);
    const seen = new Set<string>();
    let checked = 0;
    while (sim.time < 20 && sim.phase === "feed" && sim.player.alive) {
      sim.setView(viewFor(sim, 0.46));
      sim.step(dt, botInput(sim, { skill: 1 }));
      while (sim.pendingLevels > 0) {
        sim.applyMutation(sim.rollDraft()[0].id);
        sim.consumeLevel();
      }
      sim.drainEvents();
      const v = sim.view;
      for (const id of ["amoeba", "rotifer"]) {
        const alive = sim.creatures.filter((c) => c.alive && c.species.id === id);
        const clear = alive.some(
          (c) =>
            c.x > v.x &&
            c.x < v.x + v.w &&
            c.y > v.y &&
            c.y < v.y + v.h &&
            zones.every((z) => len(c.x - v.x - z.x * v.w, c.y - v.y - z.y * v.h) >= z.r * v.w),
        );
        if (clear) {
          seen.add(id);
        }
        if (!seen.has(id)) {
          expect(alive.length).toBeGreaterThan(0);
          checked++;
        }
      }
    }
    expect(sim.time).toBeGreaterThan(6.5);
    expect(checked).toBeGreaterThan(600);
  });

  it("routes one unseen resident giant at a time beside the swimmer's line after the pocket, in its own gait, with a lane left open and no pop-in", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const zones = [
      { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
      { x: 97 / 390, y: 730 / 844, r: 68 / 390 },
    ];
    let routed = 0;
    const walk = { n: 0, sum: 0 };
    for (const seed of [1, 2, 3]) {
      const sim = new Sim({ seed });
      sim.setControlZones(zones);
      sim.setTouchInput(true);
      const known = new Set(sim.creatures.map((c) => c.id));
      const last = new Map<number, { x: number; y: number }>();
      const pocket = graceOf("dish");
      while (sim.time < 40 && sim.phase === "feed" && sim.player.alive) {
        sim.setView(viewFor(sim, 0.46));
        sim.step(dt, botInput(sim, { skill: 1 }));
        while (sim.pendingLevels > 0) {
          sim.applyMutation(sim.rollDraft()[0].id);
          sim.consumeLevel();
        }
        sim.drainEvents();
        const v = sim.view;
        const p = sim.player;
        const giants = sim.creatures.filter(
          (c) => c.alive && (c.species.id === "amoeba" || c.species.id === "rotifer"),
        );
        const walked = giants.filter((c) => sim.giantRoute(c));
        expect(walked.length).toBeLessThanOrEqual(1);
        if (sim.time < pocket) {
          expect(walked.length).toBe(0);
        }
        for (const c of giants) {
          if (!known.has(c.id)) {
            known.add(c.id);
            const touches =
              c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
            expect(touches, `seed ${seed} giant ${c.id} born in view`).toBe(false);
          }
          const was = last.get(c.id);
          if (was && sim.patrolling(c)) {
            const step = len(c.x - was.x, c.y - was.y);
            const top = c.species.params.speed * sim.mods.creatureSpeedMult * dt;
            expect(step).toBeLessThanOrEqual(top * 1.15 + 1e-6);
            walk.n++;
            walk.sum += step / top;
          }
          last.set(c.id, { x: c.x, y: c.y });
        }
        for (const c of walked) {
          routed++;
          const to = sim.giantRoute(c)!;
          const sp = len(p.vx, p.vy);
          const shown =
            c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
          const rim = len(to.x, to.y) >= sim.arenaR - c.r - 8 - 1e-6;
          if (sp > 20 && !shown && !rim) {
            const off = Math.abs(((to.x - p.x) * p.vy - (to.y - p.y) * p.vx) / sp);
            expect(off).toBeGreaterThanOrEqual(c.r + p.r * 2 - 1e-6);
          }
        }
      }
    }
    expect(routed).toBeGreaterThan(0);
    expect(walk.n).toBeGreaterThan(60);
    expect(walk.sum / walk.n).toBeLessThanOrEqual(1);
  });

  it("keeps a giant species protected and routed until a sustained 1 s clear look; one clear frame is not enough", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const sim = new Sim({ seed: 1 });
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, idle);
    for (const c of sim.creatures) {
      c.noCull = true;
    }
    sim.time = graceOf("dish") + 1;
    const far = { x: 5000, y: 5000, w: 240, h: 522 };
    const move = { moveX: 1, moveY: 0, lunge: false };
    let rot: (typeof sim.creatures)[number] | undefined;
    for (let i = 0; i < 120 && !rot; i++) {
      sim.setView(far);
      sim.step(dt, move);
      rot = sim.creatures.find((c) => c.alive && sim.giantRoute(c) && sim.patrolling(c));
    }
    expect(rot).toBeDefined();
    const id = rot!.species.id;
    const host = () => sim.threatHost();
    expect(host().unannounced?.(id)).toBe(true);
    const onIt = () => ({ x: rot!.x - 120, y: rot!.y - 261, w: 240, h: 522 });
    sim.setView(onIt());
    sim.step(dt, idle);
    sim.setView(far);
    sim.step(dt, idle);
    expect(host().unannounced?.(id)).toBe(true);
    expect(sim.creatures.some((c) => c.alive && c.species.id === id && sim.patrolling(c))).toBe(
      true,
    );
    for (let t = 0; t < 1.1; t += dt) {
      sim.setView(onIt());
      sim.step(dt, idle);
    }
    sim.setView(far);
    sim.step(dt, idle);
    expect(host().unannounced?.(id)).toBe(false);
    for (const c of sim.creatures) {
      if (c.alive && c.species.id === id) {
        expect(sim.giantRoute(c)).toBeUndefined();
      }
    }
    const p = sim.player;
    for (let t = 0; t < 0.5; t += dt) {
      sim.setView(far);
      sim.step(dt, idle);
    }
    if (sim.patrolling(rot!)) {
      expect((rot!.x - p.x) * rot!.vx + (rot!.y - p.y) * rot!.vy).toBeGreaterThan(0);
    }
    for (let t = 0.5; t < 3.2; t += dt) {
      sim.setView(far);
      sim.step(dt, idle);
    }
    for (const c of sim.creatures) {
      if (c.alive && c.species.id === id) {
        expect(sim.patrolling(c)).toBe(false);
      }
    }
  });

  for (const [seed, overlap] of [
    [291, 14.24],
    [40, 20.04],
  ] as const) {
    it(`never arms a giant under the swimmer after its route was abandoned before the look: SLOP-19's mortal seed ${seed}, ${overlap} units deep`, () => {
      STAGED.on = false;
      onTestFinished(() => {
        STAGED.on = true;
      });
      const { sim, rot } = abandonedRoute();
      const p = sim.player;
      const struck: Array<SimEvent> = [];
      for (let t = 0; t < 1.1 + 4; t += dt) {
        sitOn(sim, rot, overlap);
        sim.setView(watch(sim, rot));
        sim.step(dt, idle);
        for (const e of sim.drainEvents()) {
          if (("id" in e && e.id === rot.id) || (e.type === "hit" && e.byId === rot.id)) {
            struck.push(e);
          }
        }
        expect(sim.giantCalm(rot)).toBe(true);
      }
      expect(sim.threatHost().unannounced?.(rot.species.id)).toBe(false);
      expect(
        struck.filter((e) => e.type === "hit" || e.type === "dishTell" || e.type === "alert"),
      ).toEqual([]);
      armsClear(sim, rot, 40);
      expect(p.alive).toBe(true);
    });
  }

  it("lets a rotifer that met its look exert no pull and start no inhale through its 3 s leave: SLOP-19's mortal seed 21", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const sim = new Sim({ seed: 1 });
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, idle);
    for (const c of sim.creatures) {
      c.noCull = true;
    }
    sim.time = graceOf("dish") + 1;
    const rot = sim.creatures.find((c) => c.alive && c.species.id === "rotifer")!;
    expect(sim.threatHost().unannounced?.("rotifer")).toBe(true);
    const p = sim.player;
    const beside = () => {
      rot.x = p.x + rot.r + p.r + 30;
      rot.y = p.y;
      rot.vx = 0;
      rot.vy = 0;
    };
    for (let t = 0; t < 1.1; t += dt) {
      beside();
      sim.setView(watch(sim, rot));
      sim.step(dt, idle);
    }
    expect(sim.threatHost().unannounced?.("rotifer")).toBe(false);
    const own: Array<SimEvent> = [];
    for (let t = 0; t < 2.8; t += dt) {
      beside();
      rot.heading = Math.PI;
      rot.vortex = 1;
      sim.setView(watch(sim, rot));
      sim.step(dt, idle);
      own.push(...sim.drainEvents().filter((e) => "id" in e && e.id === rot.id));
      expect(sim.giantCalm(rot)).toBe(true);
      expect(sim.threats?.pull(rot, sim.time)).toBeUndefined();
      expect(sim.pulledBy()).not.toBe(rot.id);
    }
    expect(own.filter((e) => e.type === "dishTell")).toEqual([]);
    armsClear(sim, rot, 30);
  });

  it("keeps a met giant harmless while it leaves the view and comes back on top of the swimmer, until it is clear of him", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const { sim, rot, far } = abandonedRoute();
    const p = sim.player;
    rot.x = p.x + rot.r + p.r + 30;
    rot.y = p.y;
    for (let t = 0; t < 1.1; t += dt) {
      rot.vx = 0;
      rot.vy = 0;
      sim.setView(watch(sim, rot));
      sim.step(dt, idle);
    }
    for (let t = 0; t < 1.5; t += dt) {
      sim.setView(far);
      sim.step(dt, idle);
    }
    expect(sim.giantCalm(rot)).toBe(true);
    for (let t = 0; t < 3; t += dt) {
      sitOn(sim, rot, 12);
      sim.setView(watch(sim, rot));
      sim.step(dt, idle);
      expect(sim.giantCalm(rot)).toBe(true);
      expect(sim.drainEvents().filter((e) => e.type === "hit" && e.byId === rot.id)).toEqual([]);
    }
    armsClear(sim, rot, 40);
  });

  it("swells first and stays harmless for a fresh touch reaction, so a swimmer who reverses on the swell escapes: SLOP-19's mortal seed 210", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const sim = new Sim({ seed: 1 });
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, idle);
    for (const c of sim.creatures) {
      c.noCull = true;
    }
    sim.time = graceOf("dish") + 1;
    const rot = sim.creatures.find((c) => c.alive && c.species.id === "rotifer")!;
    const p = sim.player;
    const near = () => {
      rot.x = p.x + rot.r + p.r + 30;
      rot.y = p.y;
      rot.vx = 0;
      rot.vy = 0;
    };
    for (let t = 0; t < 1.1 + 3; t += dt) {
      near();
      sim.setView(watch(sim, rot));
      sim.step(dt, idle);
    }
    for (let t = 0; t < 0.5 && !sim.giantArming(rot); t += dt) {
      rot.x = p.x + rot.r + p.r + 6.165;
      rot.y = p.y;
      sim.setView(watch(sim, rot));
      sim.step(dt, idle);
    }
    expect(sim.giantArming(rot)).toBe(true);
    expect(sim.giantCalm(rot)).toBe(true);
    const swell = sim.time;
    const toward = { moveX: 1, moveY: 0, lunge: false };
    const away = { moveX: -1, moveY: 0, lunge: false };
    let armed = Number.NaN;
    for (let t = 0; t < 3; t += dt) {
      sim.setView(watch(sim, rot));
      sim.step(dt, sim.time - swell < 0.4 ? toward : away);
      const struck = sim.drainEvents().filter((e) => e.type === "hit" && e.byId === rot.id);
      expect(struck).toEqual([]);
      if (!sim.giantCalm(rot) && Number.isNaN(armed)) {
        armed = sim.time;
        expect(len(rot.x - p.x, rot.y - p.y) - rot.r - p.r).toBeGreaterThanOrEqual(p.r);
      }
    }
    expect(armed - swell).toBeGreaterThanOrEqual(0.65 - dt);
    expect(p.alive).toBe(true);
  });

  it("scales a Dish creature's ordinary speed by (r/nominal)^.35, held to .9-1.1", () => {
    const sim = new Sim({ seed: 1 });
    sim.step(dt, idle);
    const nominal = bodyRadius(SPECIES.paramecium);
    const at = (k: number) => sim.sizeSpeed(sim.debugSpawn("paramecium", 0, 900, nominal * k));
    expect(at(1)).toBeCloseTo(1);
    expect(at(0.8)).toBeCloseTo(0.8 ** 0.35);
    expect(at(1.25)).toBeCloseTo(1.25 ** 0.35);
    expect(at(0.5)).toBeCloseTo(0.9);
    expect(at(2)).toBeCloseTo(1.1);
    for (const stageId of ["vein", "cortex"]) {
      const other = new Sim({ seed: 1, stageId });
      other.step(dt, idle);
      const c = other.creatures.find((o) => o.alive && o.species.spawnWeight > 0)!;
      c.r = bodyRadius(c.species) * 1.25;
      expect(other.sizeSpeed(c)).toBe(1);
    }
  });

  it("moves a larger paramecium faster and a smaller one slower in its own patrol", () => {
    const nominal = bodyRadius(SPECIES.paramecium);
    const run = () => {
      const sim = new Sim({ seed: 1 });
      sim.step(dt, idle);
      const big = sim.debugSpawn("paramecium", 500, 500, nominal * 1.25);
      const small = sim.debugSpawn("paramecium", -500, 500, nominal * 0.8);
      const mean = { big: 0, small: 0 };
      for (let i = 0; i < 180; i++) {
        big.noCull = true;
        small.noCull = true;
        sim.setView({ x: 5000, y: 5000, w: 240, h: 522 });
        sim.step(dt, idle);
        sim.drainEvents();
        mean.big += len(big.vx, big.vy) / 180;
        mean.small += len(small.vx, small.vy) / 180;
      }
      return mean;
    };
    const scaled = run();
    const size = STAGES[0].sizeSpeed!;
    const pow = size.pow;
    size.pow = 0;
    let plain = scaled;
    try {
      plain = run();
    } finally {
      size.pow = pow;
    }
    expect(scaled.big / plain.big).toBeCloseTo(1.25 ** 0.35, 1);
    expect(scaled.small / plain.small).toBeCloseTo(0.8 ** 0.35, 1);
  });

  it("never scales a committed chase, a hazard or an unseen resident giant", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const sim = new Sim({ seed: 1 });
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, idle);
    const amoebas = sim.creatures.filter((c) => c.alive && c.species.id === "amoeba");
    for (const c of amoebas) {
      c.r = bodyRadius(c.species) * 1.25;
      expect(sim.sizeSpeed(c)).toBe(1);
    }
    const seen = amoebas[0];
    for (let t = 0; t <= 1 + dt; t += dt) {
      sim.setView({ x: seen.x - 120, y: seen.y - 261, w: 240, h: 522 });
      sim.step(dt, idle);
    }
    seen.mode = 0;
    expect(sim.sizeSpeed(seen)).toBeCloseTo(1.25 ** 0.35);
    seen.mode = 1;
    expect(sim.sizeSpeed(seen)).toBe(1);
    seen.mode = 2;
    expect(sim.sizeSpeed(seen)).toBe(1);
    const needle = sim.debugSpawn("needle", 0, 900, bodyRadius(SPECIES.needle) * 1.25);
    expect(sim.sizeSpeed(needle)).toBe(1);
  });

  it("shows the alert gate a hunter's world velocity, not its scaled one: SLOP-19's natural seed 326", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    CALM.on = false;
    onTestFinished(() => {
      CALM.on = true;
    });
    DISPATCH.on = false;
    GIANT_ROUTE.on = false;
    const dishStage = stageById("dish");
    const pace = dishStage.feedPace!;
    const gains = pace.gains;
    const scale = dishStage.feedGrowthScale;
    pace.gains = SLOP19_DISH_GAINS;
    dishStage.feedGrowthScale = undefined;
    onTestFinished(() => {
      DISPATCH.on = true;
      GIANT_ROUTE.on = true;
      pace.gains = gains;
      dishStage.feedGrowthScale = scale;
    });
    const sim = new Sim({ seed: 326, stageId: "dish" });
    let k = 1;
    HELD_STICK.on = false;
    onTestFinished(() => {
      HELD_STICK.on = true;
    });
    const alerts = phoneFlight(sim, 103.65, 336, () => {
      HELD_STICK.on = sim.time >= 103.6 - 2 * dt;
      const c = sim.creatureById(336);
      if (c && Math.abs(sim.time - (103.6 - dt)) < dt / 2) {
        k = sim.sizeSpeed(c);
      }
    });
    expect(k).toBeLessThan(0.93);
    expect(alerts[0]).toBeCloseTo(103.6, 3);
  });

  it("refuses an alert the exit proof fails at world velocity: SLOP-19's staged seed 3", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    CALM.on = false;
    onTestFinished(() => {
      CALM.on = true;
    });
    DISPATCH.on = false;
    GIANT_ROUTE.on = false;
    const dishStage = stageById("dish");
    const pace = dishStage.feedPace!;
    const gains = pace.gains;
    const scale = dishStage.feedGrowthScale;
    pace.gains = SLOP19_DISH_GAINS;
    dishStage.feedGrowthScale = undefined;
    HELD_STICK.on = false;
    onTestFinished(() => {
      DISPATCH.on = true;
      GIANT_ROUTE.on = true;
      HELD_STICK.on = true;
      pace.gains = gains;
      dishStage.feedGrowthScale = scale;
    });
    const world = seed3Replay(false);
    expect(world.k).toBeCloseTo(1.077195, 5);
    expect(world.alerts).toEqual([]);
    const scaled = seed3Replay(true);
    expect(scaled.k).toBeCloseTo(1.077195, 5);
    expect(scaled.alerts).toHaveLength(1);
  });

  it("opens the Dish with its resident giants placed off screen and apart", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new Sim({ seed });
      sim.setView(viewFor(sim, 0.46));
      sim.step(dt, idle);
      const v = sim.view;
      const p = sim.player;
      const giants = sim.creatures.filter(
        (c) => c.alive && (c.species.id === "amoeba" || c.species.id === "rotifer"),
      );
      for (const id of ["amoeba", "rotifer"]) {
        const own = giants.filter((c) => c.species.id === id);
        expect(own.length).toBeGreaterThanOrEqual(1);
        expect(own.length).toBeLessThanOrEqual(2);
        const near = Math.min(...own.map((c) => len(c.x - p.x, c.y - p.y)));
        expect(near).toBeGreaterThanOrEqual(380);
        expect(near).toBeLessThanOrEqual(520);
      }
      for (const [i, c] of giants.entries()) {
        expect(len(c.x, c.y)).toBeLessThanOrEqual(sim.arenaR - c.r + 1e-6);
        const seen =
          c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
        expect(seen).toBe(false);
        for (const o of giants.slice(i + 1)) {
          expect(len(c.x - o.x, c.y - o.y)).toBeGreaterThanOrEqual(850);
        }
      }
    }
  });

  it("is deterministic under the run seed", () => {
    expect(run(77)).toEqual(run(77));
    expect(run(77)).not.toEqual(run(78));
  });
});
