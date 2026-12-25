import { describe, expect, it } from "vite-plus/test";
import { BoardPilot } from "./boardPilot.ts";
import { viewFor } from "./bot.ts";
import type { SimEvent } from "./events.ts";
import { featForMutation } from "./meta/feats.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { MUTATIONS } from "./mutations.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const R = 16;

function quietSim(cards: Array<string>, view = { x: -400, y: -400, w: 800, h: 800 }): Sim {
  const sim = new Sim({ seed: 1, view });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of ["swarm", ...cards]) {
    sim.applyMutation(id);
  }
  sim.player.x = 0;
  sim.player.y = 0;
  sim.setPlayerRadius(R);
  stepN(sim, 2);
  return sim;
}

/** Steps with only the cells this test placed on the board: the stage's own spawns are taken off first. */
function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    for (const c of sim.creatures) {
      if (c.alive && !placed.has(c) && !sim.bossCreature()) {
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

/** You swim along (dirX, dirY) and eat a cell of `share` of your radius; returns the meal's events. */
function meal(sim: Sim, share: number, dirX = 1, dirY = 0, lunge = false): Array<SimEvent> {
  const p = sim.player;
  p.vx = dirX * sim.topSpeed();
  p.vy = dirY * sim.topSpeed();
  const r = p.r * share;
  held(sim.debugSpawn("amoeba", p.x + dirX * (p.r * 0.2), p.y + dirY * (p.r * 0.2), r));
  const events = stepN(sim, 1, { moveX: dirX, moveY: dirY, lunge });
  p.vx = 0;
  p.vy = 0;
  return events;
}

/** Calm small food at an offset in your radii from where you eat; returns its id (bodies are pooled, ids are not). */
function at(
  sim: Sim,
  dx: number,
  dy: number,
  sp = "coccus",
  r = 3,
  setup?: (c: Creature) => void,
): number {
  const c = held(sim.debugSpawn(sp, dx * R, dy * R, r));
  setup?.(c);
  return c.id;
}

function alive(sim: Sim, id: number): boolean {
  return sim.creatureById(id)?.alive === true;
}

function hiveProcs(sim: Sim): Record<string, number> {
  return sim.procs.snapshot().cards.hive ?? {};
}

function untilHome(sim: Sim, cap = 600): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < cap && (i === 0 || sim.hive.state !== "home"); i++) {
    events.push(...stepN(sim, 1));
  }
  return events;
}

describe("Hive", () => {
  it("replaces Viral Swarm in the pool, the Codex and old saves: the same id, still on the Pandemic feat", () => {
    const def = MUTATIONS.find((m) => m.id === "swarm");
    expect(def?.name).toBe("Hive");
    expect(def?.rarity).toBe("evolution");
    expect(MUTATIONS.some((m) => m.name === "Viral Swarm")).toBe(false);
    expect(featForMutation("swarm")?.id).toBe("pandemic");
  });

  it("a big personal meal sends the swarm ahead along your heading; it hunts that patch and pays once, home", () => {
    const sim = quietSim([]);
    const ahead = at(sim, MT.hive.fan, 0.5);
    const ahead2 = at(sim, MT.hive.fan + 1, -0.8);
    const behind = at(sim, -MT.hive.fan, 0);
    const sent = meal(sim, 0.7);
    const send = sent.find((e) => e.type === "hiveSend");
    expect(send).toBeDefined();
    if (send?.type === "hiveSend") {
      expect(send.cx).toBeGreaterThan(sim.player.x + R * (MT.hive.fan - 1));
      expect(Math.abs(send.cy - sim.player.y)).toBeLessThan(R);
    }
    const mass = sim.player.mass;
    const events = untilHome(sim);
    const catches = events.flatMap((e) => (e.type === "hiveCatch" ? [e.id] : []));
    expect(new Set(catches)).toEqual(new Set([ahead, ahead2]));
    expect(alive(sim, behind)).toBe(true);
    const home = events.filter((e) => e.type === "hiveReturn");
    expect(home).toHaveLength(1);
    const gain = home[0].type === "hiveReturn" ? home[0].gain : 0;
    expect(gain).toBeGreaterThan(0);
    expect(sim.player.mass).toBeCloseTo(mass + gain, 6);
    expect(events.some((e) => e.type === "eat")).toBe(false);
    expect(hiveProcs(sim)).toMatchObject({ sends: 1, catches: 2, paid: 1, paidCatches: 2 });
  });

  it("a small meal sends nothing, and the swarm stays home eating nothing", () => {
    const sim = quietSim([]);
    const mote = at(sim, 1.6, 1.6, "mote", 2);
    const events = meal(sim, 0.4).concat(stepN(sim, 120));
    expect(events.some((e) => e.type === "hiveSend")).toBe(false);
    expect(alive(sim, mote)).toBe(true);
  });

  it("a pounce sends it farther, but a meal without one still sends it", () => {
    const walk = quietSim([]);
    const a = meal(walk, 0.7).find((e) => e.type === "hiveSend");
    const dash = quietSim([]);
    const b = meal(dash, 0.7, 1, 0, true).find((e) => e.type === "hiveSend");
    expect(a?.type === "hiveSend" && b?.type === "hiveSend").toBe(true);
    if (a?.type === "hiveSend" && b?.type === "hiveSend") {
      expect(b.pounce && !a.pounce).toBe(true);
      expect(b.cx - b.x).toBeGreaterThan(a.cx - a.x + R);
    }
  });

  it("turns back after its catch cap, and a second big meal while out sends nothing", () => {
    const sim = quietSim([]);
    for (let i = 0; i < 5; i++) {
      at(sim, MT.hive.fan + (i % 2), -2 + i);
    }
    meal(sim, 0.7);
    const again = meal(sim, 0.7);
    expect(again.some((e) => e.type === "hiveSend")).toBe(false);
    const events = untilHome(sim);
    expect(events.filter((e) => e.type === "hiveCatch")).toHaveLength(MT.hive.catches);
    expect(hiveProcs(sim)["back:full"]).toBe(1);
  });
});

describe("Hive: SLOP-19's #208 cases", () => {
  it("banks its growth on the return: a paid trip that fills the meter opens a level at once", () => {
    const sim = quietSim([]);
    at(sim, MT.hive.fan, -1.4);
    at(sim, MT.hive.fan, 0);
    at(sim, MT.hive.fan, 1.4);
    meal(sim, 0.7);
    const level = sim.player.level;
    const pending = sim.pendingLevels;
    sim.player.xp = sim.xpForNextLevel() - 0.1;
    const events = untilHome(sim);
    expect(events.some((e) => e.type === "hiveReturn" && e.catches > 0)).toBe(true);
    expect(sim.player.level).toBe(level + 1);
    expect(sim.pendingLevels).toBe(pending + 1);
  });

  it("is cleared, unpaid and logged, the tick you die, even when the death comes after the mutation pass", async () => {
    const { cortexArenaOf } = await import("./cortex/arena.ts");
    const sim = new Sim({ seed: 1, stageId: "cortex", view: { x: -240, y: -350, w: 480, h: 700 } });
    sim.graceEnabled = false;
    sim.clearCreatures();
    sim.drainEvents();
    sim.applyMutation("swarm");
    sim.player.x = 0;
    sim.player.y = 0;
    sim.setPlayerRadius(R);
    stepN(sim, 2);
    at(sim, 6.75, 0, "amoeba", 9);
    meal(sim, 0.7);
    expect(sim.hive.state).toBe("out");
    sim.player.capsid = 1;
    sim.player.invuln = 0;
    cortexArenaOf(sim.twist)!.arcs.add({
      shape: 0,
      ax: 0,
      ay: -80,
      bx: 0,
      by: 80,
      width: 10,
      charge: 1.35,
      fire: 0.45,
      fade: 0.1,
      residue: 0,
    });
    const events: Array<SimEvent> = [];
    for (let f = 0; f < 300 && sim.player.alive; f++) {
      events.push(...stepN(sim, 1));
    }
    expect(sim.player.alive).toBe(false);
    const died = events.findIndex((e) => e.type === "death");
    const abort = events.findIndex((e) => e.type === "hiveAbort" && e.why === "dead");
    expect(abort).toBeGreaterThanOrEqual(0);
    expect(abort).toBeLessThan(died);
    expect(sim.hive.state).toBe("home");
    expect(sim.hive.cargo).toBe(0);
    expect(hiveProcs(sim)["aborted:dead"]).toBe(1);
    expect(hiveProcs(sim).lostCatches).toBe(1);
    expect(sim.swarm.some((u) => u.loaded)).toBe(false);
  });

  it("counts a catch of the cell a pilot is going for, for the watch item", () => {
    const sim = quietSim([]);
    const tracked = at(sim, MT.hive.fan, 0);
    at(sim, MT.hive.fan, 1.5);
    meal(sim, 0.7);
    sim.pilotTargetId = tracked;
    const events = untilHome(sim);
    expect(events.some((e) => e.type === "hiveCatch" && e.id === tracked)).toBe(true);
    expect(hiveProcs(sim)).toMatchObject({ catches: 2, "catches:pilotTarget": 1 });
  });

  it("gathers ahead of you while you swim, leaves together, and shows a loaded unit until it docks", () => {
    const sim = quietSim([]);
    const p = sim.player;
    for (let i = 0; i < 60; i++) {
      p.vx = sim.topSpeed();
      p.vy = 0;
      stepN(sim, 1, { moveX: 1, moveY: 0, lunge: false });
    }
    for (const u of sim.swarm) {
      expect(u.x - p.x).toBeGreaterThan(p.r);
    }
    held(sim.debugSpawn("coccus", p.x + MT.hive.fan * R, p.y, 3));
    const send = meal(sim, 0.7);
    expect(send.some((e) => e.type === "hiveSend")).toBe(true);
    for (const u of sim.swarm) {
      expect(u.vx).toBeGreaterThan(sim.topSpeed());
    }
    let loadedSeen = false;
    let docked = false;
    for (let i = 0; i < 400 && !docked; i++) {
      const ev = stepN(sim, 1);
      if (sim.swarm.some((u) => u.loaded)) {
        loadedSeen = true;
        expect(sim.hive.state === "home").toBe(false);
      }
      docked = ev.some((e) => e.type === "hiveReturn");
    }
    expect(loadedSeen && docked).toBe(true);
    expect(sim.swarm.some((u) => u.loaded)).toBe(false);
  });
});

describe("Hive safety pins", () => {
  it("never takes a body in any attack state, a boss body, part, seed, sac or bud, or a hazard", () => {
    const sim = quietSim([]);
    const x = MT.hive.fan;
    const telling = at(sim, x, -2, "coccus", 3, (c) => (c.telegraph = 5));
    const alerted = at(sim, x, -1, "coccus", 3, (c) => (c.alert = 999));
    const hunting = at(sim, x, 0, "lymphocyte", 3, (c) => (c.mode = 1));
    ["nodule", "pod", "lysosome", "bud", "needle", "antibody", "spill"].map((sp, i) =>
      at(sim, x + 1 + (i % 2), -3 + i, sp, 2.5),
    );
    const control = at(sim, x - 1.5, 2.5);
    meal(sim, 0.7);
    const events = untilHome(sim);
    const ids = events.flatMap((e) => (e.type === "hiveCatch" ? [e.id] : []));
    expect(ids).toEqual([control]);
    for (const id of [telling, alerted, hunting]) {
      expect(alive(sim, id)).toBe(true);
    }
  });

  it("never takes a body mid-attack that is edible: a released Neutrophil lunge", async () => {
    const { veinAttack } = await import("./veinBehaviors.ts");
    const sim = new Sim({ seed: 7, stageId: "vein" });
    const pilot = new BoardPilot(false);
    const step = (input?: SimInput): Array<SimEvent> => {
      sim.setView(viewFor(sim, 0.5));
      sim.step(dt, input ?? pilot.input(sim));
      return sim.drainEvents();
    };
    let ev: Array<SimEvent> = [];
    for (let f = 1; f <= 1800 && !ev.some((e) => e.type === "enemyLunge"); f++) {
      ev = step();
    }
    const lunge = ev.find((e) => e.type === "enemyLunge");
    expect(lunge).toBeDefined();
    const c = sim.creatureById(lunge!.type === "enemyLunge" ? lunge!.id : 0)!;
    sim.applyMutation("swarm");
    step(idle);
    sim.setPlayerRadius(c.r * 1.2);
    sim["sendHive"](false);
    let attacking = 0;
    for (let n = 0; n < 24; n++) {
      sim.hive.cx = c.x;
      sim.hive.cy = c.y;
      sim.hive.t = 0;
      if (sim.swarm[0]) {
        sim.swarm[0].x = c.x;
        sim.swarm[0].y = c.y;
      }
      const after = step(idle);
      if (veinAttack(c) !== undefined) {
        attacking++;
        expect(after.some((e) => e.type === "hiveCatch" && e.id === c.id)).toBe(false);
      }
    }
    expect(attacking).toBeGreaterThan(10);
  });

  it("never steals a payment: not the Pup's claim, not a pulled cell, not the cell you steer at", () => {
    const sim = quietSim(["pup"]);
    const reserved = at(sim, MT.hive.fan, -1);
    const pulled = at(sim, MT.hive.fan, 1);
    meal(sim, 0.7);
    stepN(sim, 1);
    const unit = sim.swarm[0];
    for (const u of sim.swarm) {
      u.targetId = 0;
    }
    const ok = (id: number): boolean => sim["hivePrey"](sim.creatureById(id)!, unit);
    expect(ok(reserved) && ok(pulled)).toBe(true);
    sim.mut.pupClaim = reserved;
    sim.pullIds.push(pulled);
    expect(ok(reserved) || ok(pulled)).toBe(false);

    const mine = quietSim([]);
    const near = at(mine, 3.2, 0);
    meal(mine, 0.7);
    stepN(mine, 1);
    const p = mine.player;
    const c = mine.creatureById(near)!;
    const free = mine["hivePrey"](c, mine.swarm[0]);
    p.moveX = 1;
    p.moveY = 0;
    const steered = mine["hivePrey"](c, mine.swarm[0]);
    expect(free).toBe(true);
    expect(steered).toBe(false);
  });

  it("never hunts off screen", () => {
    const sim = quietSim([], { x: -60, y: -200, w: 200, h: 400 });
    const off = at(sim, MT.hive.fan + 3, 0);
    meal(sim, 0.7);
    if (sim.hive.state === "out") {
      expect(sim.hive.cx).toBeLessThan(140);
    }
    const events = untilHome(sim);
    expect(events.some((e) => e.type === "hiveCatch" && e.id === off)).toBe(false);
  });

  it("never tanks contact: a hostile on a unit is never touched or stopped by it", () => {
    const sim = quietSim([]);
    meal(sim, 0.7);
    stepN(sim, 20);
    const u = sim.swarm[0];
    const red = held(sim.debugSpawn("amoeba", u.x, u.y, R * 1.5));
    const events = stepN(sim, 30);
    expect(sim.creatureById(red.id)).toBe(red);
    expect(red.r).toBeCloseTo(R * 1.5, 6);
    expect(
      events.some((e) => (e.type === "hit" || e.type === "shrink") && "id" in e && e.id === red.id),
    ).toBe(false);
  });

  it("starts no helper chain: a catch and its pay fire no Pup, Rush, Payload, Singularity count, Chain or Bud", () => {
    const sim = quietSim(["pup", "rush", "payload", "singularity", "chain", "chain", "budding"]);
    at(sim, MT.hive.fan, -1, "amoeba", 8);
    at(sim, MT.hive.fan, 1, "amoeba", 8);
    meal(sim, 0.7);
    const big = at(sim, 0, 4, "amoeba", sim.edibleRadius() + 0.1);
    const count = sim.mut.singularityCount;
    const before = sim.procs.snapshot();
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 600 && sim.hive.state !== "home"; i++) {
      const c = sim.creatureById(big);
      if (c) {
        c.r = sim.edibleRadius() + 0.02;
      }
      events.push(...stepN(sim, 1));
    }
    expect(events.filter((e) => e.type === "hiveCatch").length).toBeGreaterThan(0);
    for (const t of ["pupClaim", "rushPrime", "payload", "chainBurst", "budSpawn", "singularity"]) {
      expect(events.some((e) => e.type === t)).toBe(false);
    }
    expect(sim.mut.singularityCount).toBe(count);
    const after = sim.procs.snapshot();
    expect(after.cards.chain).toEqual(before.cards.chain);
    expect(after.cards.singularity).toEqual(before.cards.singularity);
    expect(alive(sim, big)).toBe(true);
    expect(sim.creatureById(big)?.edible).toBe(true);
  });

  it("a trip out when the feed ends is aborted, unpaid, and logged with its reason", () => {
    const sim = quietSim([]);
    at(sim, MT.hive.fan, 0);
    meal(sim, 0.7);
    const caught = stepN(sim, 90);
    expect(caught.some((e) => e.type === "hiveCatch")).toBe(true);
    const mass = sim.player.mass;
    sim.setPlayerRadius(sim.stage.criticalRadius + 1);
    const after = stepN(sim, 3);
    expect(after.some((e) => e.type === "hiveAbort" && e.why === "phase")).toBe(true);
    expect(after.some((e) => e.type === "hiveReturn")).toBe(false);
    expect(sim.hive.state).toBe("home");
    expect(hiveProcs(sim)["aborted:phase"]).toBe(1);
    expect(sim.player.mass).toBeCloseTo(
      sim.stage.criticalRadius ** 2 + 2 * sim.stage.criticalRadius + 1,
      0,
    );
    expect(mass).toBeGreaterThan(0);
  });
});
