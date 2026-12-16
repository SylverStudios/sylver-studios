import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import type { StageThreats } from "./threatGate.ts";
import { TUNING } from "./tuning.ts";
import { viewFor } from "./bot.ts";
import type { SimInput, ViewRect } from "./types.ts";
import { veinCommitted } from "./veinBehaviors.ts";
import { VEIN_SLOTS, VEIN_THREAT, VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const WIDE: ViewRect = { x: -450, y: -300, w: 900, h: 600 };

function veinSim(view: ViewRect = WIDE): Sim {
  const sim = new Sim({ seed: 5, stageId: "vein", view });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  return sim;
}

function host(sim: Sim): StageThreats {
  return sim.stageThreats!;
}

function stepN(
  sim: Sim,
  n: number,
  input: SimInput = idle,
  view?: () => ViewRect,
): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    if (view) {
      sim.setView(view());
    }
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function around(sim: Sim): ViewRect {
  return { x: sim.player.x - 150, y: sim.player.y - 100, w: 300, h: 200 };
}

function radiusAt(progress: number): number {
  return TUNING.startRadius + progress * (TUNING.criticalRadius - TUNING.startRadius);
}

function alertStarts(progress: number): Array<number> {
  const sim = veinSim();
  sim.godMode = true;
  sim.setPlayerRadius(radiusAt(progress));
  const r = sim.player.r * 1.4;
  const ids = new Set<number>();
  for (const [x, y] of [
    [r + 90, 0],
    [-r - 90, 0],
    [0, r + 90],
  ]) {
    const c = sim.debugSpawn("lymphocyte", x, y, r);
    c.age = 10;
    ids.add(c.id);
  }
  const at: Array<number> = [];
  for (let i = 0; i < 60 * 2.6; i++) {
    for (const e of stepN(sim, 1)) {
      if (e.type === "alert" && ids.has(e.id)) {
        at.push(sim.time);
      }
    }
    for (const c of sim.creatures) {
      if (ids.has(c.id)) {
        c.x = Math.max(-300, Math.min(300, c.x));
        c.y = Math.max(-200, Math.min(200, c.y));
      }
    }
  }
  return at;
}

describe("Vein threat host", () => {
  it("never switches on the Dish's attacks, pursuit or caps", () => {
    const sim = new Sim({ seed: 3, stageId: "vein" });
    expect(sim.threats).toBeNull();
    expect(sim.stageThreats).toBeInstanceOf(VeinThreats);
    const events = stepN(sim, 60 * 20, { moveX: 1, moveY: 0.3, lunge: false }, () => around(sim));
    expect(events.some((e) => e.type === "dishTell" || e.type === "dishFire")).toBe(false);
  });

  it("holds a body the current carries an idle player into until it has had a full read", () => {
    const sim = veinSim();
    sim.setPlayerRadius(14);
    const R = sim.arenaR * 0.6;
    sim.player.x = R;
    sim.player.y = 0;
    const flow = sim.flowAt(R, 0, { x: 0, y: 0 });
    const ux = flow.x / Math.hypot(flow.x, flow.y);
    const uy = flow.y / Math.hypot(flow.x, flow.y);
    const m = sim.debugSpawn("monocyte", R + ux * 75, uy * 75, 40);
    m.age = 10;
    let firstHit = -1;
    let held = 0;
    for (let i = 0; i < 60 * 2.5 && firstHit < 0; i++) {
      for (const e of stepN(sim, 1, idle, () => around(sim))) {
        if (e.type === "hit" && e.byId === m.id) {
          firstHit = sim.time;
        }
        if (e.type === "heldBack" && e.id === m.id) {
          held++;
        }
      }
    }
    expect(held).toBeGreaterThan(0);
    expect(firstHit).toBeGreaterThanOrEqual(VEIN_THREAT.visibleBudget);
  });

  it.each([
    [1, "monocyte", 25, 48, 90, 45],
    [4, "redcell", 14, 15, 38, 40],
  ] as const)(
    "holds an idle player's drift into a fresh body until its full read (seed %i, %s)",
    (seed, kind, pr, cr, d, deg) => {
      const sim = new Sim({ seed, stageId: "vein" });
      sim.graceEnabled = false;
      sim.clearCreatures();
      sim.setPlayerRadius(pr);
      sim.drainEvents();
      sim.player.x = 600;
      sim.player.y = 0;
      const a = (deg * Math.PI) / 180;
      const c = sim.debugSpawn(kind, 600 + d * Math.cos(a), d * Math.sin(a), cr);
      let firstHit = -1;
      let held = 0;
      for (let i = 0; i < 92 && firstHit < 0; i++) {
        for (const e of stepN(sim, 1, idle, () => viewFor(sim, 0.46))) {
          if (e.type === "hit" && e.byId === c.id) {
            firstHit = sim.time;
          }
          if (e.type === "heldBack" && e.id === c.id) {
            held++;
          }
        }
      }
      expect(held).toBeGreaterThan(0);
      if (firstHit >= 0) {
        expect(firstHit).toBeGreaterThanOrEqual(host(sim).gate.budget);
      }
    },
  );

  it("lets a red body that has had its full read hit the player who swims into it", () => {
    const sim = veinSim();
    sim.setPlayerRadius(14);
    const c = sim.debugSpawn("redcell", 70, 0, 26);
    c.age = 10;
    stepN(sim, Math.ceil((VEIN_THREAT.visibleBudget + 0.1) / dt), idle, () => around(sim));
    c.x = sim.player.x + 70;
    c.y = sim.player.y;
    c.vx = 0;
    c.vy = 0;
    let hitAt = -1;
    const start = sim.time;
    for (let i = 0; i < 60 && hitAt < 0; i++) {
      const ev = stepN(sim, 1, { moveX: 1, moveY: 0, lunge: false }, () => around(sim));
      if (ev.some((e) => e.type === "hit" && e.byId === c.id)) {
        hitAt = sim.time - start;
      }
    }
    expect(hitAt).toBeGreaterThan(0);
    expect(hitAt).toBeLessThan(0.5);
  });

  it("gives a newborn red body no free contact", () => {
    const sim = veinSim();
    sim.setPlayerRadius(14);
    const c = sim.debugSpawn("redcell", 30, 0, 26);
    c.age = 0;
    const events = stepN(sim, 10, idle, () => around(sim));
    expect(events.some((e) => e.type === "hit")).toBe(false);
    expect(events.some((e) => e.type === "heldBack" && e.id === c.id)).toBe(true);
  });

  it("starts one commitment early, at least 1.4 s apart, and two after 45%", () => {
    const early = alertStarts(0.2);
    expect(early).toHaveLength(1);
    expect(early[0]).toBeGreaterThanOrEqual(VEIN_THREAT.seenBefore);
    const late = alertStarts(VEIN_SLOTS.huntersLateAt + 0.02);
    expect(late).toHaveLength(2);
    expect(late[1] - late[0]).toBeGreaterThanOrEqual(VEIN_SLOTS.alertGap - 1e-9);
  });

  it("defers a wind-up until the attacker has been fully in view and clear of the controls", () => {
    const sim = veinSim({ x: -150, y: -100, w: 300, h: 200 });
    sim.godMode = true;
    sim.setPlayerRadius(16);
    const n = sim.debugSpawn("neutrophil", 170, 0, 26);
    n.age = 10;
    const events = stepN(sim, 60);
    const view: ViewRect = { x: -100, y: -100, w: 300, h: 200 };
    sim.setView(view);
    for (let i = 0; i < 60; i++) {
      sim.setControlZones([{ x: (n.x - view.x) / view.w, y: (n.y - view.y) / view.h, r: 0.05 }]);
      events.push(...stepN(sim, 1));
    }
    expect(events.some((e) => e.type === "enemyWindup" && e.id === n.id)).toBe(false);
    sim.setControlZones([]);
    const shown = sim.time;
    let windAt = -1;
    for (let i = 0; i < 120 && windAt < 0; i++) {
      if (stepN(sim, 1).some((e) => e.type === "enemyWindup" && e.id === n.id)) {
        windAt = sim.time;
      }
    }
    expect(windAt - shown).toBeGreaterThanOrEqual(VEIN_THREAT.seenBefore);
  });

  it("cancels a wind-up that leaves the screen and clears its mark, with no release", () => {
    const sim = veinSim();
    sim.godMode = true;
    sim.setPlayerRadius(16);
    const n = sim.debugSpawn("neutrophil", 110, 0, 26);
    n.age = 10;
    let wound = false;
    for (let i = 0; i < 120 && !wound; i++) {
      wound = stepN(sim, 1).some((e) => e.type === "enemyWindup" && e.id === n.id);
    }
    expect(wound).toBe(true);
    sim.setView({ x: 2000, y: 2000, w: 900, h: 600 });
    const events = stepN(sim, 60);
    expect(events.some((e) => e.type === "tellCancel" && e.id === n.id)).toBe(true);
    expect(events.some((e) => e.type === "enemyLunge" && e.id === n.id)).toBe(false);
    expect(n.telegraph).toBe(0);
    expect(events.filter((e) => e.type === "tellCancel")).toHaveLength(1);
  });

  it("counts the lead-in only while the whole body is clear of the controls", () => {
    const sim = veinSim({ x: -150, y: -100, w: 300, h: 200 });
    sim.godMode = true;
    sim.setPlayerRadius(16);
    const n = sim.debugSpawn("neutrophil", 170, 0, 26);
    n.age = 10;
    const events = stepN(sim, 60);
    const view: ViewRect = { x: -100, y: -100, w: 300, h: 200 };
    sim.setView(view);
    for (let i = 0; i < 60; i++) {
      const y = (n.y + 26 - view.y) / view.h;
      sim.setControlZones([{ x: (n.x - view.x) / view.w, y, r: 0.05 }]);
      events.push(...stepN(sim, 1));
    }
    expect(events.some((e) => e.type === "enemyWindup" && e.id === n.id)).toBe(false);
    sim.setControlZones([]);
    const shown = sim.time;
    let windAt = -1;
    for (let i = 0; i < 120 && windAt < 0; i++) {
      if (stepN(sim, 1).some((e) => e.type === "enemyWindup" && e.id === n.id)) {
        windAt = sim.time;
      }
    }
    expect(windAt - shown).toBeGreaterThanOrEqual(VEIN_THREAT.seenBefore);
  });

  it.each([
    ["lymphocyte", 16, 90, 22, "alert", 30],
    ["neutrophil", 16, 110, 26, "enemyWindup", 34],
    ["bcell", 30, 300, 38, "enemyWindup", 50],
  ] as const)(
    "cancels a %s tell and clears its mark when it becomes edible",
    (kind, pr, x, cr, start, grown) => {
      const sim = veinSim();
      sim.godMode = true;
      sim.setPlayerRadius(pr);
      const c = sim.debugSpawn(kind, x, 0, cr);
      c.age = 10;
      let told = false;
      for (let i = 0; i < 60 * 3 && !told; i++) {
        told = stepN(sim, 1).some((e) => e.type === start && e.id === c.id);
      }
      expect(told).toBe(true);
      expect(c.alert).toBeGreaterThan(0);
      sim.setPlayerRadius(grown);
      expect(c.r).toBeLessThan(sim.edibleRadius());
      const events = stepN(sim, 2);
      expect(events.filter((e) => e.type === "tellCancel" && e.id === c.id)).toHaveLength(1);
      expect(c.alert).toBe(0);
      expect(c.telegraph).toBe(0);
      expect(veinCommitted(c)).toBe(false);
      const later = stepN(sim, 90);
      expect(
        later.some((e) => (e.type === "enemyLunge" || e.type === "antibodyFire") && e.id === c.id),
      ).toBe(false);
      expect(later.some((e) => e.type === "tellCancel" && e.id === c.id)).toBe(false);
    },
  );

  it("cancels a wind-up that a pause or draft interrupted", () => {
    const sim = veinSim();
    sim.godMode = true;
    sim.setPlayerRadius(16);
    const n = sim.debugSpawn("neutrophil", 110, 0, 26);
    n.age = 10;
    let wound = false;
    for (let i = 0; i < 120 && !wound; i++) {
      wound = stepN(sim, 1).some((e) => e.type === "enemyWindup" && e.id === n.id);
    }
    expect(wound).toBe(true);
    sim.recueThreats();
    const events = stepN(sim, 2);
    expect(events.some((e) => e.type === "tellCancel" && e.id === n.id)).toBe(true);
    expect(events.some((e) => e.type === "enemyLunge")).toBe(false);
  });

  it("keeps one homing volley live at a time and credits each antibody with its read charge", () => {
    const sim = veinSim({ x: -700, y: -500, w: 1400, h: 1000 });
    sim.godMode = true;
    sim.setPlayerRadius(30);
    const a = sim.debugSpawn("bcell", 300, 0, 38);
    const b = sim.debugSpawn("bcell", -300, 0, 38);
    a.age = 10;
    b.age = 10;
    const gate = host(sim).gate;
    const fired: Array<[number, number]> = [];
    let windAt = -1;
    let credit = -1;
    for (let i = 0; i < 60 * 8; i++) {
      for (const e of stepN(sim, 1)) {
        if (e.type === "enemyWindup" && windAt < 0) {
          windAt = sim.time;
        }
        if (e.type === "antibodyFire") {
          fired.push([e.id, sim.time]);
          if (credit < 0) {
            const shot = sim.creatures.find(
              (c) => c.species.id === "antibody" && c.parentId === e.id,
            );
            credit = shot ? gate.age(shot.id, sim.time) : -1;
          }
        }
      }
    }
    expect(fired.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < fired.length; i++) {
      expect(fired[i][1] - fired[i - 1][1]).toBeGreaterThan(2.6);
    }
    expect(credit).toBeGreaterThanOrEqual((a.species.params.windup ?? 0.8) - dt);
    expect(windAt).toBeGreaterThan(0);
  });

  it("takes an antibody's credit away while it flies under a thumb", () => {
    const sim = veinSim();
    sim.setPlayerRadius(30);
    const gate = host(sim).gate;
    const shot = sim.debugSpawn("antibody", 120, 0, 5);
    shot.parentId = 999;
    shot.lifetime = 3;
    shot.noCull = true;
    gate.adopt(shot.id, 999, sim.time - 0.8);
    sim.godMode = true;
    stepN(sim, 1);
    expect(gate.age(shot.id, sim.time)).toBeGreaterThan(0.8);
    sim.setControlZones([{ x: (shot.x - WIDE.x) / WIDE.w, y: (shot.y - WIDE.y) / WIDE.h, r: 0.1 }]);
    stepN(sim, 1);
    expect(gate.age(shot.id, sim.time)).toBe(0);
  });

  it("leaves the Macrophage fight ungated", () => {
    const sim = veinSim();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    stepN(sim, 2);
    stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
    expect(sim.phase).toBe("boss");
    const shot = sim.debugSpawn("antibody", sim.player.x + 5, sim.player.y, 5);
    shot.age = 0;
    expect(host(sim).allowHit(shot, sim.threatHost())).toBe(true);
  });
});
