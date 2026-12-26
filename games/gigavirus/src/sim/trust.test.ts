import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { viewFor } from "./bot.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { OPENING } from "./opening.ts";
import { defaultSave, parseSave, serializeSave } from "./save.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function quietSim(seed = 1): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.drainEvents();
  sim.graceEnabled = false;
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

function warned(sim: Sim, c: Creature): Creature {
  const gate = sim.stageThreats!.gate;
  gate.cue.start(c.id, sim.time - gate.hidden);
  gate.seen.add(c.id);
  return c;
}

function shellOuter(sim: Sim, r: number): number {
  const p = sim.player;
  return p.r + r + TUNING.graze.gapBase + TUNING.graze.gapPerRadius * p.r;
}

interface Pass {
  events: Array<SimEvent>;
  inShell: Array<number>;
  big: Creature;
}

function spill(sim: Sim, x: number): number {
  const m = sim.debugSpawn("spill", x, 0, 3);
  m.age = 1;
  return m.id;
}

function openingSnapshot(s: Sim): Array<Array<number>> {
  return s.openingIds.map((id) => s.creatureById(id)!).map((c) => [c.x, c.y, c.r]);
}

function pass(sim: Sim, offset: number): Pass {
  const big = sim.debugSpawn("amoeba", offset, 0, 30);
  big.stun = 999;
  const p = sim.player;
  p.x = 0;
  p.y = -160;
  const events: Array<SimEvent> = [];
  const inShell: Array<number> = [];
  for (let i = 0; i < 150; i++) {
    sim.step(dt, { moveX: 0, moveY: 1, lunge: false });
    const d = len(big.x - p.x, big.y - p.y);
    if (d < shellOuter(sim, big.r)) {
      inShell.push(i);
    }
    for (const e of sim.drainEvents()) {
      events.push(e);
      if (e.type === "graze" && e.id === big.id) {
        inShell.push(-i);
      }
    }
  }
  return { events, inShell, big };
}

describe("graze settles on exit", () => {
  it("pays once, only after the player leaves the near-miss shell", () => {
    const sim = quietSim();
    const { events, inShell, big } = pass(sim, 38);
    const grazes = events.filter((e) => e.type === "graze" && e.id === big.id);
    expect(grazes).toHaveLength(1);
    const paidAt = -inShell.find((i) => i < 0)!;
    const inside = inShell.filter((i) => i > 0);
    expect(inside.length).toBeGreaterThan(3);
    expect(paidAt).toBeGreaterThan(Math.max(...inside));
    expect(events.some((e) => e.type === "hit")).toBe(false);
  });

  it("cancels unpaid when the same creature hits you (SLOP-19 +7 then damage)", () => {
    const sim = quietSim();
    const { events } = pass(sim, 28);
    expect(events.some((e) => e.type === "hit")).toBe(true);
    expect(events.filter((e) => e.type === "graze")).toHaveLength(0);
    expect(sim.run.grazes).toBe(0);
  });

  it("holds the Frenzy clock while armed and refreshes it on a clean exit", () => {
    const sim = quietSim();
    const p = sim.player;
    const big = sim.debugSpawn("amoeba", 0, 0, 30);
    big.stun = 999;
    p.x = 38;
    p.y = 0;
    p.vx = 0;
    p.vy = sim.topSpeed();
    p.frenzy = 4;
    p.frenzyT = 0.8;
    stepN(sim, 1);
    expect(big.grazeArmed).toBe(true);
    const held = p.frenzyT;
    for (let i = 0; i < 40; i++) {
      p.x = 38;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
      stepN(sim, 1);
    }
    expect(p.frenzyT).toBeCloseTo(held, 5);
    p.x = 80;
    const events = stepN(sim, 1);
    expect(events.filter((e) => e.type === "graze")).toHaveLength(1);
    expect(p.frenzyT).toBeGreaterThan(held);
    expect(p.frenzy).toBe(4);
  });

  it("cancels unpaid when you end up eating that creature", () => {
    const sim = quietSim();
    const p = sim.player;
    const big = sim.debugSpawn("amoeba", 0, 0, 30);
    big.stun = 999;
    p.x = 38;
    p.y = 0;
    p.vy = sim.topSpeed();
    stepN(sim, 1);
    expect(big.grazeArmed).toBe(true);
    sim.setPlayerRadius(36);
    p.x = 20;
    p.y = 0;
    const events = stepN(sim, 3);
    expect(events.some((e) => e.type === "eat" && e.id === big.id)).toBe(true);
    expect(events.filter((e) => e.type === "graze")).toHaveLength(0);
  });
});

describe("spilled motes are self-recovery", () => {
  it("holds the Frenzy window without adding stacks, pounces or eat progress", () => {
    const sim = quietSim();
    const p = sim.player;
    p.frenzy = 6;
    p.frenzyT = 0.2;
    p.lungeActive = 0.1;
    const id = spill(sim, 0);
    sim.creatureById(id)!.stun = 999;
    const eaten = sim.run.eaten;
    const pounces = sim.run.pounces;
    const events = stepN(sim, 1);
    const eat = events.find((e) => e.type === "eat");
    expect(eat?.type === "eat" && eat.species).toBe("spill");
    expect(eat?.type === "eat" && eat.pounce).toBe(false);
    expect(p.frenzy).toBe(6);
    expect(p.frenzyT).toBeGreaterThan(0.2);
    expect(sim.run.eaten).toBe(eaten);
    expect(sim.run.pounces).toBe(pounces);
    expect(events.some((e) => e.type === "frenzyCallout" || e.type === "frenzy")).toBe(false);
  });

  it("does not start a chain on its own", () => {
    const sim = quietSim();
    const id = spill(sim, 0);
    sim.creatureById(id)!.stun = 999;
    stepN(sim, 1);
    expect(sim.player.frenzy).toBe(0);
    expect(sim.player.frenzyT).toBe(0);
  });

  it("drifts back to the player", () => {
    const sim = quietSim();
    const id = spill(sim, 120);
    stepN(sim, 60);
    const m = sim.creatureById(id);
    expect(m === undefined || len(m.x, m.y) < 60).toBe(true);
  });

  it("leaves ordinary shed prey counting toward the chain", () => {
    const sim = quietSim();
    const p = sim.player;
    p.frenzy = 2;
    p.frenzyT = 1;
    const mote = sim.debugSpawn("mote", 0, 0, 3);
    mote.stun = 999;
    stepN(sim, 1);
    expect(p.frenzy).toBe(3);
  });
});

describe("lunge aim", () => {
  it("fires along the last deliberate steer, not the drift (SLOP-19 phone case)", () => {
    const sim = quietSim();
    stepN(sim, 40, { moveX: -1, moveY: 0, lunge: false });
    stepN(sim, 4, { moveX: 0, moveY: -1, lunge: false });
    stepN(sim, 7);
    const p = sim.player;
    expect(p.vx).toBeLessThan(0);
    expect(Math.abs(p.vx)).toBeGreaterThan(Math.abs(p.vy));
    const events = stepN(sim, 1, { moveX: 0, moveY: 0, lunge: true });
    const lunge = events.find((e) => e.type === "lunge");
    expect(lunge).toBeDefined();
    expect(p.lungeDirY).toBeLessThan(-0.99);
  });

  it("an explicit aim (the desktop cursor) wins over the steer, at any angle", () => {
    const sim = quietSim();
    stepN(sim, 40, { moveX: 1, moveY: 0, lunge: false });
    const p = sim.player;
    const speed = TUNING.lunge.speedMult;
    stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true, aimX: -3, aimY: 4 });
    expect(p.lungeDirX).toBeCloseTo(-0.6, 6);
    expect(p.lungeDirY).toBeCloseTo(0.8, 6);
    expect(TUNING.lunge.speedMult).toBe(speed);
    expect(len(p.vx, p.vy)).toBeCloseTo(sim.topSpeed() * speed, 3);
  });

  it("falls back to velocity once the steer is older than the aim memory", () => {
    const sim = quietSim();
    stepN(sim, 40, { moveX: 0, moveY: -1, lunge: false });
    const p = sim.player;
    stepN(sim, Math.ceil((TUNING.lunge.aimMemory + 0.05) / dt));
    p.vx = 120;
    p.vy = 0;
    stepN(sim, 1, { moveX: 0, moveY: 0, lunge: true });
    expect(p.lungeDirX).toBeGreaterThan(0.99);
  });
});

describe("the fatal hit", () => {
  it("names and holds the killer", () => {
    const sim = quietSim();
    sim.player.capsid = 1;
    const big = warned(sim, sim.debugSpawn("amoeba", 25, 0, 30));
    const events = stepN(sim, 2);
    const death = events.find((e) => e.type === "death");
    expect(death?.type === "death" && death.killer).toBe("amoeba");
    expect(death?.type === "death" && death.killerId).toBe(big.id);
    expect(big.stun).toBeGreaterThan(TUNING.capsid.killerHold - 0.1);
  });

  it("flags the hit fatal only when Dormant cannot save the player", () => {
    const sim = quietSim();
    sim.applyMutation("dormant");
    sim.player.capsid = 1;
    sim.hurtPlayer(12, 0);
    const saved = sim.drainEvents();
    expect(saved.find((e) => e.type === "hit")).toMatchObject({ fatal: false });
    expect(saved.some((e) => e.type === "death")).toBe(false);
    sim.player.invuln = 0;
    sim.player.capsid = 1;
    sim.hurtPlayer(12, 0);
    const spent = sim.drainEvents();
    expect(spent.find((e) => e.type === "hit")).toMatchObject({ fatal: true });
    expect(spent.some((e) => e.type === "death")).toBe(true);
  });

  it("keeps where a spent hazard killed the player", () => {
    const sim = quietSim();
    sim.player.capsid = 1;
    const ab = warned(sim, sim.debugSpawn("antibody", sim.player.r * 0.5, 0));
    ab.lifetime = 5;
    const at = { x: ab.x, y: ab.y, r: ab.r };
    const death = stepN(sim, 2).find((e) => e.type === "death");
    expect(death).toMatchObject({ killer: "antibody", killerId: ab.id, killerR: at.r });
    expect(death?.type === "death" && Math.abs(death.killerX - at.x)).toBeLessThan(2);
    expect(sim.creatureById(ab.id)?.alive ?? false).toBe(false);
  });

  it("names lightning when no creature is the source", () => {
    const sim = quietSim();
    sim.player.capsid = 1;
    sim.hurtPlayer(12, 0);
    const death = sim.drainEvents().find((e) => e.type === "death");
    expect(death?.type === "death" && death.killer).toBe("arc");
    expect(death).toMatchObject({ killerId: 0, killerX: 12, killerY: 0, killerR: 0 });
  });
});

describe("opening composition", () => {
  it("composes 2-3 edible cells and a red foil on screen in both orientations", () => {
    const gate = SPECIES.bacillus.minProgress;
    SPECIES.bacillus.minProgress = undefined;
    onTestFinished(() => {
      SPECIES.bacillus.minProgress = gate;
    });
    for (let seed = 1; seed <= 300; seed++) {
      const sim = new Sim({ seed });
      const pieces = sim.openingIds.map((id) => sim.creatureById(id)!);
      expect(pieces.length === 3 || pieces.length === 4, `seed ${seed}`).toBe(true);
      const food = pieces.slice(0, -1);
      const foil = pieces.at(-1)!;
      expect(food.every((c) => c.edible)).toBe(true);
      expect(foil.edible).toBe(false);
      const p = sim.player;
      const d0 = len(food[0].x - p.x, food[0].y - p.y);
      expect(d0).toBeGreaterThanOrEqual(45);
      expect(d0).toBeLessThanOrEqual(65);
      const toFirst = Math.atan2(food[0].y - p.y, food[0].x - p.x);
      const toSecond = Math.atan2(food[1].y - food[0].y, food[1].x - food[0].x);
      const turn = Math.abs(Math.atan2(Math.sin(toSecond - toFirst), Math.cos(toSecond - toFirst)));
      expect(turn).toBeLessThan(Math.PI / 4);
      const far = Math.max(...food.map((c) => len(c.x - p.x, c.y - p.y)));
      expect(len(foil.x - p.x, foil.y - p.y)).toBeGreaterThan(far);
      for (const c of pieces) {
        expect(c.y - c.r - p.y, `seed ${seed} rises under the stage card`).toBeGreaterThanOrEqual(
          -OPENING.ceiling,
        );
      }
      for (const aspect of [390 / 844, 844 / 390, 16 / 10]) {
        const v = viewFor(sim, aspect);
        const hudBand = v.h * 0.15;
        for (const c of pieces) {
          expect(c.x - c.r > v.x && c.x + c.r < v.x + v.w, `seed ${seed} x`).toBe(true);
          expect(c.y - c.r > v.y + hudBand && c.y + c.r < v.y + v.h, `seed ${seed} y`).toBe(true);
        }
      }
    }
  });

  it("leaves a gated foil out of the Dish opening: only the 2-3 edible cells, on the same spots", () => {
    const gate = SPECIES.bacillus.minProgress;
    for (let seed = 1; seed <= 60; seed++) {
      const staged = new Sim({ seed });
      SPECIES.bacillus.minProgress = undefined;
      const plain = new Sim({ seed });
      SPECIES.bacillus.minProgress = gate;
      const pieces = staged.openingIds.map((id) => staged.creatureById(id)!);
      const before = plain.openingIds.map((id) => plain.creatureById(id)!).slice(0, -1);
      expect(pieces.map((c) => [c.x, c.y, c.r])).toEqual(before.map((c) => [c.x, c.y, c.r]));
      expect(pieces.every((c) => c.edible && c.species.id === "coccus")).toBe(true);
      expect(staged.creatures.some((c) => c.alive && c.species.id === "bacillus")).toBe(false);
    }
  });

  it("is deterministic under the run seed and leaves later stages alone", () => {
    const a = new Sim({ seed: 9 });
    const b = new Sim({ seed: 9 });
    expect(openingSnapshot(a)).toEqual(openingSnapshot(b));
    expect(new Sim({ seed: 9, stageId: "vein" }).openingIds).toHaveLength(0);
  });

  it("holds through the stage card: nothing moves before the first step", () => {
    const sim = new Sim({ seed: 4 });
    const before = sim.openingIds.map((id) => sim.creatureById(id)!).map((c) => [c.x, c.y]);
    sim.step(0, idle);
    const after = sim.openingIds.map((id) => sim.creatureById(id)!).map((c) => [c.x, c.y]);
    expect(after).toEqual(before);
    expect(OPENING.reach).toBeLessThan(sim.player.r * 12);
  });
});

describe("touch control settings", () => {
  it("defaults to the stick with lift-and-tap off, and the DASH lesson not yet passed", () => {
    const d = defaultSave();
    expect(d.settings.touchSteer).toBe("stick");
    expect(d.settings.liftTap).toBe(false);
    expect(d.meta.dashed).toBe(false);
    d.settings.touchSteer = "drag";
    d.settings.liftTap = true;
    d.meta.dashed = true;
    const back = parseSave(serializeSave(d));
    expect([back.settings.touchSteer, back.settings.liftTap, back.meta.dashed]).toEqual([
      "drag",
      true,
      true,
    ]);
    const junk = parseSave(JSON.stringify({ settings: { touchSteer: "tilt", liftTap: "yes" } }));
    expect([junk.settings.touchSteer, junk.settings.liftTap]).toEqual(["stick", false]);
  });

  it("keeps the Fixed stick choice across a save round trip", () => {
    const d = defaultSave();
    d.settings.touchSteer = "fixed";
    expect(parseSave(serializeSave(d)).settings.touchSteer).toBe("fixed");
  });

  it("an existing save that finished onboarding still has to dash once", () => {
    const old = parseSave(JSON.stringify({ version: 2, meta: { onboardingDone: true } }));
    expect(old.meta.onboardingDone).toBe(true);
    expect(old.meta.dashed).toBe(false);
  });
});

describe("handed lunge button setting", () => {
  it("defaults to auto, keeps a chosen side and rejects junk", () => {
    expect(defaultSave().settings.lungeButton).toBe("auto");
    const data = defaultSave();
    data.settings.lungeButton = "left";
    expect(parseSave(serializeSave(data)).settings.lungeButton).toBe("left");
    expect(
      parseSave(JSON.stringify({ settings: { lungeButton: "middle" } })).settings.lungeButton,
    ).toBe("auto");
  });
});
