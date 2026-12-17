import { VEIN_BRACKET } from "./veinBracket.ts";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { reactionBudget } from "./camera/reaction.ts";
import type { SimEvent } from "./events.ts";
import type { MacrophageBoss } from "./macrophage.ts";
import { MACROPHAGE, macrophageOf } from "./macrophage.ts";
import { DEBUT } from "./director.ts";
import { Sim } from "./sim.ts";
import { SPECIES } from "./species.ts";
import { stageById } from "./stages.ts";
import type { StageThreats } from "./threatGate.ts";
import { TUNING } from "./tuning.ts";
import { botInput, viewFor } from "./bot.ts";
import type { SimInput, SpeciesDef, ViewRect } from "./types.ts";
import { VEIN_LOCK, veinAttack, veinCommitted, veinTelling } from "./veinBehaviors.ts";
import { VEIN_TELEGRAPH } from "./veinTelegraph.ts";
import { VEIN_SLOTS, VEIN_STEADY, VEIN_THREAT, VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const WIDE: ViewRect = { x: -450, y: -300, w: 900, h: 600 };
const PHONE_ZONES = [
  { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
  { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
];

function veinSim(view: ViewRect = WIDE): Sim {
  const sim = new Sim({ seed: 5, stageId: "vein", view });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  return sim;
}

/** Pins a replay staged before the Vein ladder: no debut examples and the old class gates. */
function oldLadder(): void {
  const gates: Array<[SpeciesDef, number | undefined]> = [
    [SPECIES.lymphocyte, 0.08],
    [SPECIES.neutrophil, 0.17],
    [SPECIES.monocyte, 0.27],
    [SPECIES.bcell, 0.39],
  ];
  const was = gates.map(([def]) => def.minProgress);
  const pace = stageById("vein").feedPace!;
  const gains = pace.gains;
  pace.gains = [0.95, 0.82, 1.6, 1.9, 0.68];
  DEBUT.on = false;
  for (const [def, g] of gates) {
    def.minProgress = g;
  }
  onTestFinished(() => {
    DEBUT.on = true;
    pace.gains = gains;
    gates.forEach(([def], i) => {
      def.minProgress = was[i];
    });
  });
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

function alertStarts(progress: number) {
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
  let most = 0;
  for (let i = 0; i < 60 * 2.6; i++) {
    for (const e of stepN(sim, 1)) {
      if (e.type === "alert" && ids.has(e.id)) {
        at.push(sim.time);
      }
    }
    let open = 0;
    for (const c of sim.creatures) {
      if (ids.has(c.id)) {
        const a = veinAttack(c);
        if (a && (a.telling || a.kind === "chase")) {
          open++;
        }
        c.x = Math.max(-300, Math.min(300, c.x));
        c.y = Math.max(-200, Math.min(200, c.y));
      }
    }
    most = Math.max(most, open);
  }
  return { at, most };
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

  for (const [name, accelTime, budget] of [
    ["accelTime 0.4", 0.4, 1.14],
    ["accelTime 0.4/0.85", 0.4 / 0.85, 0.55 + 0.6583],
  ] as const) {
    it(`reports the gate's credit on a body hit, with ${name}`, () => {
      const player = TUNING.player as { accelTime: number };
      const was = player.accelTime;
      player.accelTime = accelTime;
      onTestFinished(() => {
        player.accelTime = was;
      });
      const sim = veinSim();
      sim.setPlayerRadius(14);
      const m = sim.debugSpawn("monocyte", sim.player.x + 30, sim.player.y, 40);
      m.age = 10;
      m.stun = 999;
      let hit: Extract<SimEvent, { type: "hit" }> | undefined;
      for (let i = 0; i < 60 * 3 && !hit; i++) {
        for (const e of stepN(sim, 1, idle, () => around(sim))) {
          if (e.type === "hit" && e.byId === m.id) {
            hit = e;
          }
        }
      }
      expect(hit).toMatchObject({
        attackId: 0,
        cue: "visible",
        needMs: Math.round(budget * 1000),
        railMs: 0,
      });
      expect(hit!.creditMs).toBeGreaterThanOrEqual(hit!.needMs!);
      expect(hit!.visibleMs).toBe(hit!.creditMs);
      expect(hit!.reversalS).toBeCloseTo(budget - 0.55 > 0.59 ? 0.6583 : 0.5625, 3);
    });
  }

  it.each([
    [1, "monocyte", 25, 48, 90, 45],
    [4, "redcell", 14, 15, 38, 40],
  ] as const)(
    "holds an idle player's drift into a fresh body until its full read (seed %i, %s)",
    (seed, kind, pr, cr, d, deg) => {
      oldLadder();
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

  it.each([
    [0.05, 1],
    [0.2, 2],
    [0.6, 2],
    [0.9, 3],
  ] as const)(
    "at progress %s keeps to the band's %i unresolved reads, each start at least .3 s apart",
    (progress, reads) => {
      DEBUT.on = false;
      onTestFinished(() => {
        DEBUT.on = true;
      });
      const r = radiusAt(progress);
      const band = VEIN_THREAT.readEdges.filter((e) => r >= e).length;
      expect(VEIN_THREAT.reads[band]).toBe(reads);
      const { at, most } = alertStarts(progress);
      expect(most).toBe(reads);
      expect(at[0]).toBeGreaterThanOrEqual(VEIN_THREAT.seenBefore);
      for (let i = 1; i < at.length; i++) {
        expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(VEIN_SLOTS.alertGap - 1e-9);
      }
    },
  );

  it("defers a wind-up until the attacker has been fully in view and clear of the controls", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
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
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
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
      VEIN_BRACKET.on = false;
      onTestFinished(() => {
        VEIN_BRACKET.on = true;
      });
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

  it("holds one volley group per shooter until its last antibody is gone and credits each antibody with its read charge", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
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
        if (e.type === "enemyWindup" && e.kind === "charge") {
          const own = sim.creatures.filter(
            (c) => c.alive && c.species.id === "antibody" && c.parentId === e.id,
          );
          expect(own).toHaveLength(0);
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
    expect(new Set(fired.map(([id]) => id)).size).toBe(2);
    for (const id of [a.id, b.id]) {
      const own = fired.flatMap(([f, t]) => (f === id ? [t] : []));
      for (let i = 1; i < own.length; i++) {
        expect(own[i] - own[i - 1]).toBeGreaterThan((a.species.params.windup ?? 0.8) - dt);
      }
    }
    expect(credit).toBeGreaterThanOrEqual((a.species.params.windup ?? 0.8) - dt);
    expect(windAt).toBeGreaterThan(0);
  });

  it("never has more than three volley groups reserved or live, even when their shooters die", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    const sim = veinSim({ x: -700, y: -500, w: 1400, h: 1000 });
    sim.godMode = true;
    sim.setPlayerRadius(30);
    const shooters = [
      [320, 0],
      [-320, 0],
      [0, 300],
      [0, -300],
      [260, 220],
    ].map(([x, y]) => {
      const c = sim.debugSpawn("bcell", x, y, 38);
      c.age = 10;
      return c;
    });
    let most = 0;
    let killed = 0;
    for (let i = 0; i < 60 * 10; i++) {
      for (const e of stepN(sim, 1)) {
        if (e.type === "antibodyFire" && killed < 2) {
          const c = shooters.find((s) => s.id === e.id);
          if (c) {
            c.alive = false;
            killed++;
          }
        }
      }
      const groups = new Set<number>();
      for (const c of sim.creatures) {
        if (c.alive && c.species.id === "antibody") {
          groups.add(c.parentId);
        }
      }
      for (const s of shooters) {
        if (s.alive && veinTelling(s)) {
          expect(groups.has(s.id)).toBe(false);
          groups.add(s.id);
        }
      }
      expect(groups.size).toBeLessThanOrEqual(VEIN_THREAT.volleys);
      most = Math.max(most, groups.size);
    }
    expect(killed).toBe(2);
    expect(most).toBe(VEIN_THREAT.volleys);
  });

  it.each([
    ["before the older tell's lock", 0],
    ["after the older tell locked", 0.15],
  ] as const)(
    "retimes the newer of two close lunges when a wall closes %s (and, before it, the older too: it then locks over the live dams)",
    (_label, delay) => {
      const sim = veinSim();
      sim.godMode = true;
      sim.setPlayerRadius(16);
      const a = sim.debugSpawn("neutrophil", 110, 0, 26);
      const b = sim.debugSpawn("neutrophil", -110, 20, 26);
      a.age = 10;
      b.age = 10;
      const starts = new Map<number, number>();
      const events: Array<SimEvent> = [];
      for (let i = 0; i < 90 && starts.size < 2; i++) {
        for (const e of stepN(sim, 1)) {
          events.push(e);
          if (e.type === "enemyWindup") {
            starts.set(e.id, sim.time);
          }
        }
      }
      expect(starts.size).toBe(2);
      const [first, second] = [...starts.entries()].sort((x, y) => x[1] - y[1]);
      expect(second[1] - first[1]).toBeLessThan(VEIN_THREAT.pairGap);
      events.push(...stepN(sim, Math.round(delay / dt)));
      for (let k = 0; k < 8; k++) {
        const t = (k / 8) * Math.PI * 2;
        const wall = sim.debugSpawn("monocyte", Math.cos(t) * 54, Math.sin(t) * 54, 30);
        wall.age = 10;
      }
      events.push(...stepN(sim, 60));
      const cancels = events.filter((e) => e.type === "tellCancel");
      expect(cancels[0]).toEqual({ type: "tellCancel", id: second[0], reason: "blocked" });
      expect(events.some((e) => e.type === "enemyLunge" && e.id === second[0])).toBe(false);
      if (delay > 0) {
        expect(cancels).toHaveLength(1);
        expect(events.some((e) => e.type === "attackLock" && e.id === first[0])).toBe(true);
        expect(events.some((e) => e.type === "enemyLunge" && e.id === first[0])).toBe(true);
      } else {
        expect(cancels).toEqual([
          { type: "tellCancel", id: second[0], reason: "blocked" },
          { type: "tellCancel", id: first[0], reason: "blocked" },
        ]);
        expect(events.some((e) => e.type === "enemyLunge" && e.id === first[0])).toBe(false);
      }
    },
  );

  it.each([false, true])(
    "retimes the newer of two close lymphocyte alerts when a wall closes after the second (touch %s)",
    (touch) => {
      const sim = veinSim();
      sim.setTouchInput(touch);
      sim.godMode = true;
      sim.setPlayerRadius(16);
      const a = sim.debugSpawn("lymphocyte", 95, 0, 22);
      const b = sim.debugSpawn("lymphocyte", -95, 20, 22);
      a.age = 10;
      b.age = 10;
      const starts = new Map<number, number>();
      const events: Array<SimEvent> = [];
      for (let i = 0; i < 90 && starts.size < 2; i++) {
        for (const e of stepN(sim, 1)) {
          events.push(e);
          if (e.type === "alert") {
            starts.set(e.id, sim.time);
          }
        }
      }
      expect(starts.size).toBe(2);
      const [first, second] = [...starts.entries()].sort((x, y) => x[1] - y[1]);
      expect(second[1] - first[1]).toBeLessThan(VEIN_THREAT.pairGap);
      events.push(...stepN(sim, 9));
      for (let k = 0; k < 8; k++) {
        const t = (k / 8) * Math.PI * 2;
        const wall = sim.debugSpawn("monocyte", Math.cos(t) * 54, Math.sin(t) * 54, 30);
        wall.age = 10;
      }
      events.push(...stepN(sim, 60));
      const cancels = events.filter((e) => e.type === "tellCancel");
      expect(cancels).toEqual([{ type: "tellCancel", id: second[0], reason: "blocked" }]);
      expect(events.some((e) => e.type === "attackLock" && e.id === first[0])).toBe(true);
      expect(events.some((e) => e.type === "huntChase" && e.id === first[0])).toBe(true);
      expect(events.some((e) => e.type === "huntChase" && e.id === second[0])).toBe(false);
    },
  );

  it("re-proves every tell, pursuits included, before it releases (bot, touch, phone controls)", () => {
    const sim = new Sim({ seed: 424, stageId: "vein", view: WIDE });
    sim.setTouchInput(true);
    sim.setControlZones(PHONE_ZONES);
    sim.godMode = true;
    const r = radiusAt(0.18);
    const opened = new Map<number, number>();
    const locked = new Map<number, number>();
    const released: Array<[number, number]> = [];
    const kinds = new Set<string>();
    for (let i = 0; i < 60 * 60; i++) {
      sim.setPlayerRadius(r);
      sim.setView(viewFor(sim, 0.46));
      sim.step(dt, botInput(sim, { skill: 1 }));
      for (const e of sim.drainEvents()) {
        if (e.type === "alert" || e.type === "enemyWindup") {
          opened.set(e.id, sim.time);
        } else if (e.type === "attackLock") {
          locked.set(e.id, sim.time);
        } else if (e.type === "huntChase" || e.type === "enemyLunge" || e.type === "antibodyFire") {
          kinds.add(e.type);
          released.push([e.id, sim.time]);
          expect(locked.get(e.id) ?? -1).toBeGreaterThanOrEqual(opened.get(e.id) ?? 0);
          expect(sim.time - (locked.get(e.id) ?? 0)).toBeGreaterThan(VEIN_LOCK - 2 * dt);
        }
      }
    }
    expect(kinds).toEqual(new Set(["huntChase", "enemyLunge"]));
    expect(released.length).toBeGreaterThan(10);
  });

  it("leads a moving swimmer, then freezes a lunge's aim for its last .40 s", () => {
    const sim = veinSim();
    sim.godMode = true;
    sim.setPlayerRadius(16);
    const n = sim.debugSpawn("neutrophil", 120, -40, 26);
    n.age = 10;
    const move: SimInput = { moveX: 0, moveY: 1, lunge: false };
    let lockAt = -1;
    let lockHeading = 0;
    let released = false;
    let aimed = 0;
    for (let i = 0; i < 120 && !released; i++) {
      for (const e of stepN(sim, 1, move)) {
        if (e.type === "attackLock" && e.id === n.id) {
          lockAt = sim.time;
          lockHeading = n.heading;
          const p = sim.player;
          aimed = Math.atan2(p.y - n.y, p.x - n.x);
        }
        if (e.type === "enemyLunge" && e.id === n.id) {
          released = true;
          expect(sim.time - lockAt).toBeGreaterThan(VEIN_LOCK - 2 * dt);
          expect(n.heading).toBeCloseTo(lockHeading, 9);
        }
      }
      if (lockAt > 0 && !released) {
        expect(n.heading).toBeCloseTo(lockHeading, 9);
      }
    }
    expect(released).toBe(true);
    expect(Math.sin(lockHeading - aimed)).toBeLessThan(0);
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
    const credit = gate.credit(shot, sim.threatHost());
    expect(credit.inheritMs).toBeGreaterThanOrEqual(780);
    expect(
      Math.abs(credit.creditMs - credit.visibleMs - credit.railMs - credit.inheritMs),
    ).toBeLessThanOrEqual(2);
    sim.setControlZones([{ x: (shot.x - WIDE.x) / WIDE.w, y: (shot.y - WIDE.y) / WIDE.h, r: 0.1 }]);
    stepN(sim, 1);
    expect(gate.age(shot.id, sim.time)).toBe(0);
  });
});

const ARENA: ViewRect = { x: -1200, y: -1200, w: 2400, h: 2400 };

function critical(view: ViewRect = ARENA): Sim {
  const sim = veinSim(view);
  sim.godMode = true;
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  stepN(sim, 2);
  return sim;
}

function fight(view: ViewRect = ARENA): Sim {
  const sim = critical(view);
  stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
  return sim;
}

function macrophage(sim: Sim): MacrophageBoss {
  const boss = macrophageOf(sim.boss);
  if (!boss) {
    throw new Error("the Macrophage is not in the Vein");
  }
  return boss;
}

function hold(sim: Sim, gap: number): void {
  const boss = sim.bossCreature()!;
  sim.player.x = boss.x + boss.r + sim.player.r + gap;
  sim.player.y = boss.y;
  sim.player.vx = 0;
  sim.player.vy = 0;
}

/** Her next Burst at a swimmer held in its range, her paying attacks held back. */
function volley(sim: Sim) {
  const boss = sim.bossCreature()!;
  const mac = macrophage(sim);
  let tellAt = -1;
  for (let i = 0; i < 60 * 20; i++) {
    hold(sim, BURST_GAP);
    mac["lungeTimer"] = 99;
    const before = new Set(sim.creatures.map((c) => c.id));
    for (const e of stepN(sim, 1)) {
      if (e.type === "enemyWindup" && e.id === boss.id && e.kind === "burst") {
        tellAt = sim.time;
      }
      if (e.type === "antibodyFire" && e.boss) {
        const shots = sim.creatures.filter(
          (c) => c.alive && c.species.id === "burstDrop" && !before.has(c.id),
        );
        return { tellAt, firedAt: sim.time, shots };
      }
    }
  }
  return { tellAt, firedAt: -1, shots: [] };
}

const CLOSE = 60;
const RECUE = 30;
const BURST_GAP = 150;

const HANDLINGS = [
  { name: "today's handling", accelTime: 0.4, reversal: 0.5625 },
  { name: "the heavy-start trial's handling", accelTime: 0.4 / 0.85, reversal: 0.6583 },
];

function withAccelTime(accelTime: number, run: () => void): void {
  const player = TUNING.player as { accelTime: number };
  const was = player.accelTime;
  player.accelTime = accelTime;
  try {
    run();
  } finally {
    player.accelTime = was;
  }
}

/** Covers her front, or for a Burst the first lip of its bare sector. */
function coverLip(sim: Sim): void {
  const boss = sim.bossCreature()!;
  const lip = macrophage(sim).burstPose(sim)?.bearings[0] ?? boss.heading;
  const x = boss.x + Math.cos(lip) * boss.r;
  const y = boss.y + Math.sin(lip) * boss.r;
  sim.setControlZones([
    { x: (x - ARENA.x) / ARENA.w, y: (y - ARENA.y) / ARENA.h, r: (boss.r * 0.3) / ARENA.w },
  ]);
}

function tellOutcome(kind: "burst" | "lunge", gap: number, coverStep: number, recueStep = -1) {
  const sim = fight();
  const boss = sim.bossCreature()!;
  const mac = macrophage(sim);
  const release = kind === "burst" ? "antibodyFire" : "bossSurge";
  let tell = -1;
  let tellAt = -1;
  let released = -1;
  let cancelled = -1;
  for (let i = 0; i < 60 * 20 && released < 0 && cancelled < 0; i++) {
    boss.x = -300;
    boss.y = 0;
    hold(sim, i === 0 ? 100 : gap);
    if (kind === "burst") {
      mac["lungeTimer"] = 99;
    }
    const covered = tell >= 0 && i - tell === coverStep;
    if (covered) {
      coverLip(sim);
    }
    if (tell >= 0 && i - tell === recueStep) {
      sim.recueThreats();
    }
    const events = stepN(sim, 1);
    if (covered) {
      sim.setControlZones([]);
    }
    for (const e of events) {
      if (e.type === "enemyWindup" && e.id === boss.id && e.kind === kind && tell < 0) {
        tell = i;
        tellAt = sim.time;
      } else if (tell >= 0 && e.type === "tellCancel" && e.id === boss.id) {
        cancelled = i - tell;
      } else if (tell >= 0 && e.type === release && e.id === boss.id) {
        released = i - tell;
      }
    }
  }
  return { sim, tellAt, released, cancelled };
}

describe("Vein feed proofs hold the stick she holds", () => {
  const PHONE_CONTROLS = [
    { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
    { x: 97 / 390, y: 730 / 844, r: 68 / 390 },
  ];

  it("refuses lymphocyte 129's paired alert when she pushes into it (SLOP-19's seed 8, tick 2336, 38.950 s)", () => {
    const vein = stageById("vein");
    const scale = vein.feedGrowthScale;
    vein.feedGrowthScale = 0.51;
    onTestFinished(() => {
      vein.feedGrowthScale = scale;
    });
    oldLadder();
    const sim = new Sim({ seed: 8, stageId: "vein" });
    sim.setTouchInput(true);
    const push: SimInput = { moveX: Math.cos(-0.65), moveY: Math.sin(-0.65), lunge: false };
    const t = host(sim);
    if (!isVein(t)) {
      throw new Error("not the Vein");
    }
    const metrics = t.metrics;
    let refusedAt = -1;
    let alertAt = -1;
    for (let i = 0; i < 2400; i++) {
      while (sim.pendingLevels > 0) {
        sim.applyMutation(sim.rollDraft()[0].id);
        sim.consumeLevel();
      }
      sim.setView(viewFor(sim, 0.46));
      sim.setControlZones(PHONE_CONTROLS);
      const refused = metrics.pairRefused;
      sim.step(dt, i >= 2336 ? push : { ...botInput(sim, { skill: 1 }), lunge: false });
      if (i === 2336 && metrics.pairRefused > refused) {
        refusedAt = i;
      }
      for (const e of sim.drainEvents()) {
        if (e.type === "alert" && e.id === 129 && alertAt < 0) {
          alertAt = i;
        }
      }
    }
    expect(refusedAt).toBe(2336);
    expect(alertAt).toBeGreaterThan(2336);
  });

  it("proves 129's lone re-admission too while her stick carries her into its body, and its plain body still touches", () => {
    const vein = stageById("vein");
    const scale = vein.feedGrowthScale;
    vein.feedGrowthScale = 0.51;
    onTestFinished(() => {
      vein.feedGrowthScale = scale;
    });
    oldLadder();
    const sim = new Sim({ seed: 8, stageId: "vein" });
    sim.setTouchInput(true);
    const push: SimInput = { moveX: Math.cos(-0.65), moveY: Math.sin(-0.65), lunge: false };
    const t = host(sim);
    if (!isVein(t)) {
      throw new Error("not the Vein");
    }
    const metrics = t.metrics;
    let soloRefused = 0;
    let alertAt = -1;
    let contactAt = -1;
    let contactMode = -1;
    for (let i = 0; i < 2400; i++) {
      while (sim.pendingLevels > 0) {
        sim.applyMutation(sim.rollDraft()[0].id);
        sim.consumeLevel();
      }
      sim.setView(viewFor(sim, 0.46));
      sim.setControlZones(PHONE_CONTROLS);
      const before = metrics.soloRefused;
      sim.step(dt, i >= 2336 ? push : { ...botInput(sim, { skill: 1 }), lunge: false });
      if (i > 2336 && metrics.soloRefused > before) {
        soloRefused++;
      }
      for (const e of sim.drainEvents()) {
        if (e.type === "alert" && e.id === 129 && i > 2336 && alertAt < 0) {
          alertAt = i;
        } else if (e.type === "hit" && e.byId === 129 && contactAt < 0) {
          contactAt = i;
          contactMode = e.byMode ?? -1;
        }
      }
    }
    expect(soloRefused).toBeGreaterThan(0);
    expect(contactAt).toBeGreaterThan(2336);
    expect(alertAt).toBeGreaterThan(contactAt);
    expect(contactMode).toBe(0);
  });
  it("proves a lone tell her committed DASH runs her into, and keeps that body's plain contact (SLOP-19's seed 1)", () => {
    const sim = new Sim({ seed: 1, stageId: "vein" });
    sim.setTouchInput(true);
    sim.graceEnabled = false;
    sim.clearCreatures();
    sim.setPlayerRadius(16);
    sim.drainEvents();
    const c = sim.debugSpawn("lymphocyte", sim.player.x - 125, sim.player.y, 20);
    c.mode = 3;
    c.timer = 1.5;
    c.age = 10;
    const t = host(sim);
    if (!isVein(t)) {
      throw new Error("not the Vein");
    }
    const metrics = t.metrics;
    let soloRefused = 0;
    let alertAt = -1;
    let hitAt = -1;
    let hitMode = -1;
    for (let i = 0; i < 150 && hitAt < 0; i++) {
      sim.setView(viewFor(sim, 0.46));
      sim.setControlZones(PHONE_CONTROLS);
      let input = idle;
      if (i === 90) {
        const a = Math.atan2(c.y - sim.player.y, c.x - sim.player.x);
        input = { moveX: Math.cos(a), moveY: Math.sin(a), lunge: true };
      }
      const before = metrics.soloRefused;
      sim.step(dt, input);
      soloRefused += metrics.soloRefused - before;
      for (const e of sim.drainEvents()) {
        if (e.type === "alert" && e.id === c.id && alertAt < 0) {
          alertAt = i;
        } else if (e.type === "hit" && e.byId === c.id && hitAt < 0) {
          hitAt = i;
          hitMode = e.byMode ?? -1;
        }
      }
    }
    expect(soloRefused).toBeGreaterThan(0);
    expect(hitAt).toBeGreaterThan(90);
    expect(hitMode).toBe(0);
    expect(alertAt < 0 || alertAt > hitAt).toBe(true);
  });
});

describe("through critical and the Macrophage fight", () => {
  it("keeps an ambient body on the stage's clock through critical and the boss", () => {
    const sim = critical();
    expect(sim.phase).toBe("critical");
    const r = sim.player.r * 1.4;
    const gap = sim.player.r + r + 30;
    const a = sim.debugSpawn("monocyte", sim.player.x + gap, sim.player.y, r);
    a.age = 10;
    stepN(sim, 1);
    expect(host(sim).allowHit(a, sim.threatHost())).toBe(false);
    stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
    expect(sim.phase).toBe("boss");
    const b = sim.debugSpawn("monocyte", sim.player.x - gap, sim.player.y, r);
    b.age = 10;
    stepN(sim, 2);
    expect(host(sim).gate.age(b.id, sim.time)).toBeGreaterThan(0);
    expect(host(sim).allowHit(b, sim.threatHost())).toBe(false);
    stepN(sim, Math.ceil(host(sim).gate.budget / dt) + 1);
    expect(b.alive).toBe(true);
    expect(host(sim).allowHit(b, sim.threatHost())).toBe(true);
  });

  it("starts no ambient wind-up once the feed has ended", () => {
    const sim = fight();
    const n = sim.debugSpawn("neutrophil", sim.player.x + 110, sim.player.y, 26);
    n.age = 10;
    const events = stepN(sim, 60 * 3);
    expect(events.some((e) => e.type === "enemyWindup" && e.id === n.id)).toBe(false);
  });

  it("hands her antibodies to her own clock, credited from her readable tell through the hit", () => {
    const sim = fight();
    const mac = macrophage(sim);
    const { tellAt, firedAt, shots } = volley(sim);
    expect(shots).toHaveLength(MACROPHAGE.burstShots);
    expect(firedAt - tellAt).toBeGreaterThanOrEqual(MACROPHAGE.burstTell - dt);
    const budget = Math.max(MACROPHAGE.visibleBudget, reactionBudget(sim.bossHost().reversal));
    const shot = shots[0];
    expect(mac.owns(shot.id)).toBe(true);
    expect(host(sim).gate.age(shot.id, sim.time)).toBe(0);
    expect(mac.allowHit(shot, sim.bossHost())).toBe(firedAt - tellAt >= budget);
    while (sim.time - tellAt < budget - 1e-9) {
      stepN(sim, 1);
    }
    expect(shot.alive).toBe(true);
    expect(mac.allowHit(shot, sim.bossHost())).toBe(true);
    sim.recueThreats();
    expect(mac.allowHit(shot, sim.bossHost())).toBe(false);
  });

  it("puts the warning she credited on the record of a body contact she lets land", () => {
    const sim = fight();
    const boss = sim.bossCreature()!;
    sim.godMode = false;
    sim.player.capsid = 9;
    let hit: Extract<SimEvent, { type: "hit" }> | undefined;
    for (let i = 0; i < 60 * 6 && !hit; i++) {
      hold(sim, -sim.player.r);
      hit = stepN(sim, 1).find(
        (e): e is Extract<SimEvent, { type: "hit" }> => e.type === "hit" && e.byId === boss.id,
      );
    }
    expect(hit).toBeDefined();
    expect(hit?.cue).toBe("visible");
    expect(hit?.needMs).toBeGreaterThanOrEqual(Math.round(MACROPHAGE.visibleBudget * 1000));
    expect(hit?.creditMs).toBeGreaterThanOrEqual(hit?.needMs ?? Infinity);
  });

  it("holds a close lunge until its read covers the reaction budget", () => {
    const sim = fight();
    const gap = 160;
    const boss = sim.bossCreature()!;
    let tellAt = -1;
    let resumedAt = -1;
    let releasedAt = -1;
    for (let i = 0; i < 60 * 12 && releasedAt < 0; i++) {
      hold(sim, gap);
      if (tellAt >= 0 && resumedAt < 0 && sim.time - tellAt >= RECUE * dt - 1e-9) {
        sim.recueThreats();
        resumedAt = sim.time;
      }
      for (const e of stepN(sim, 1)) {
        if (e.type === "enemyWindup" && e.id === boss.id && e.kind === "lunge") {
          tellAt = sim.time;
        }
        if (e.type === "bossSurge" && e.id === boss.id && tellAt >= 0) {
          releasedAt = sim.time;
        }
      }
    }
    const budget = Math.max(MACROPHAGE.visibleBudget, reactionBudget(sim.bossHost().reversal));
    expect(releasedAt).toBeGreaterThan(0);
    expect(releasedAt - tellAt).toBeGreaterThan(MACROPHAGE.lungeTelegraph + 0.1);
    expect(releasedAt - resumedAt + gap / MACROPHAGE.lungeSpeed).toBeGreaterThanOrEqual(
      budget - dt,
    );
  });

  it("cancels a lunge whose front leaves the screen, with no release", () => {
    const sim = fight();
    const boss = sim.bossCreature()!;
    let wound = false;
    for (let i = 0; i < 60 * 12 && !wound; i++) {
      hold(sim, 120);
      wound = stepN(sim, 1).some(
        (e) => e.type === "enemyWindup" && e.id === boss.id && e.kind === "lunge",
      );
    }
    expect(wound).toBe(true);
    sim.setView({ x: boss.x + 3000, y: boss.y + 3000, w: 300, h: 200 });
    const events = stepN(sim, Math.ceil(1.5 / dt));
    expect(events.some((e) => e.type === "tellCancel" && e.id === boss.id)).toBe(true);
    expect(events.some((e) => e.type === "bossSurge")).toBe(false);
  });

  for (const { name, accelTime, reversal } of HANDLINGS) {
    for (const [kind, attack, gap, recue] of [
      ["burst", "burst", BURST_GAP, -1],
      ["lunge", "lunge", 200, -1],
      ["lunge", "held lunge", CLOSE, RECUE],
    ] as const) {
      it(`reads her front on the release step itself before a ${attack}, with ${name}`, () => {
        withAccelTime(accelTime, () => {
          const clear = tellOutcome(kind, gap, -1, recue);
          expect(clear.sim.bossHost().reversal).toBeCloseTo(reversal, 3);
          expect(clear.cancelled).toBe(-1);
          expect(clear.released).toBeGreaterThan(0);
          const k = clear.released;
          const held = Math.round(
            (MACROPHAGE[kind === "burst" ? "burstTell" : "lungeTelegraph"] + 0.05) / dt,
          );
          expect(k > held).toBe(attack === "held lunge");
          for (const step of attack === "held lunge" ? [k] : [k - 1, k]) {
            const covered = tellOutcome(kind, gap, step, recue);
            expect(covered.released).toBe(-1);
            expect(covered.cancelled).toBe(k);
          }
        });
      });
    }

    it(`credits a retried burst only from its own tell, with ${name}`, () => {
      withAccelTime(accelTime, () => {
        const first = tellOutcome("burst", BURST_GAP, -1);
        const { sim, cancelled } = tellOutcome("burst", BURST_GAP, first.released);
        expect(cancelled).toBe(first.released);
        const mac = macrophage(sim);
        expect(
          sim.creatures.some((c) => c.alive && mac.owns(c.id) && c.species.id === "burstDrop"),
        ).toBe(false);
        const { tellAt, firedAt, shots } = volley(sim);
        expect(shots).toHaveLength(MACROPHAGE.burstShots);
        expect(tellAt).toBeGreaterThan(0);
        const budget = Math.max(MACROPHAGE.visibleBudget, reactionBudget(sim.bossHost().reversal));
        for (const shot of shots) {
          expect(mac.allowHit(shot, sim.bossHost())).toBe(firedAt - tellAt >= budget);
        }
      });
    });
  }

  it("starts no tell while her front is off screen or under a thumb", () => {
    const sim = fight();
    const boss = sim.bossCreature()!;
    sim.setView({ x: boss.x + 3000, y: boss.y + 3000, w: 300, h: 200 });
    const off = stepN(sim, 60 * 10);
    expect(off.some((e) => e.type === "enemyWindup" && e.id === boss.id)).toBe(false);
    sim.setView(ARENA);
    const fx = (boss.x - ARENA.x) / ARENA.w;
    const fy = (boss.y - ARENA.y) / ARENA.h;
    sim.setControlZones([{ x: fx, y: fy, r: (boss.r * 2.5) / ARENA.w }]);
    let covered = false;
    for (let i = 0; i < 60 * 10; i++) {
      hold(sim, 120);
      covered ||= stepN(sim, 1).some((e) => e.type === "enemyWindup" && e.id === boss.id);
      sim.setControlZones([
        {
          x: (boss.x - ARENA.x) / ARENA.w,
          y: (boss.y - ARENA.y) / ARENA.h,
          r: (boss.r * 2.5) / ARENA.w,
        },
      ]);
    }
    expect(covered).toBe(false);
  });

  it("disarms and fades her antibodies the moment she turns edible", () => {
    const sim = fight();
    const mac = macrophage(sim);
    const boss = sim.bossCreature()!;
    const { shots } = volley(sim);
    expect(shots.length).toBeGreaterThan(0);
    boss.r = sim.edibleRadius() * 0.9;
    const events = stepN(sim, 1);
    expect(events.some((e) => e.type === "bossEdible" && e.edible)).toBe(true);
    expect(shots.every((s) => !s.alive)).toBe(true);
    expect(shots.some((s) => mac.owns(s.id))).toBe(false);
  });
});

function isVein(t: StageThreats | null): t is VeinThreats {
  return t !== null && "dispatch" in t && "lanes" in t;
}

interface LockRun {
  told: number;
  locked: number;
  lunged: number;
  cancels: number;
  /** Frames between the tell and the lunge with no tell showing, or another kind of tell. */
  gaps: number;
  /** The heading's largest swing from its locked lane over the last .40 s before the lock. */
  swing: number;
  holds: number;
  /** How far the heading turned while the tell was held past its due lock. */
  heldTurn: number;
}

/** One aimed attack at her on touch, a neutrophil's lunge or a B-cell's volley, her swim from its tell on given by `move`. */
function lockRun(kind: "lunge" | "volley", move: (t: number) => SimInput): LockRun {
  const sim = veinSim();
  sim.setTouchInput(true);
  sim.godMode = true;
  const volley = kind === "volley";
  sim.setPlayerRadius(volley ? 30 : 16);
  const c = volley ? sim.debugSpawn("bcell", 240, 0, 38) : sim.debugSpawn("neutrophil", 110, 0, 26);
  c.age = 10;
  c.heading = Math.PI;
  const run: LockRun = {
    told: -1,
    locked: -1,
    lunged: -1,
    cancels: 0,
    gaps: 0,
    swing: 0,
    holds: 0,
    heldTurn: 0,
  };
  const aims: Array<[number, number, number]> = [];
  for (let i = 0; i < 60 * 6 && run.lunged < 0; i++) {
    const input = run.told < 0 ? idle : move(sim.time - run.told);
    for (const e of stepN(sim, 1, input)) {
      if (e.type === "enemyWindup" && e.id === c.id && run.told < 0) {
        run.told = sim.time;
      } else if (e.type === "attackLock" && e.id === c.id && run.locked < 0) {
        run.locked = sim.time;
        for (const [t, h] of aims) {
          if (sim.time - t <= VEIN_LOCK + 1e-6) {
            run.swing = Math.max(
              run.swing,
              Math.abs(Math.atan2(Math.sin(h - c.heading), Math.cos(h - c.heading))),
            );
          }
        }
      } else if ((e.type === "enemyLunge" || e.type === "antibodyFire") && e.id === c.id) {
        run.lunged = sim.time;
      } else if (e.type === "tellCancel" && e.id === c.id) {
        run.cancels++;
      }
    }
    if (run.told >= 0 && run.lunged < 0) {
      const prev = aims.at(-1);
      if (prev && run.locked < 0 && c.telegraph > 0 && c.telegraph === prev[2]) {
        run.heldTurn = Math.max(run.heldTurn, Math.abs(c.heading - prev[1]));
      }
      aims.push([sim.time, c.heading, c.telegraph]);
      if (
        sim.time > run.told &&
        (!(c.telegraph > 0) ||
          c.telegraphKind !== (volley ? VEIN_TELEGRAPH.charge : VEIN_TELEGRAPH.lunge))
      ) {
        run.gaps++;
      }
    }
  }
  const t = sim.stageThreats;
  run.holds = isVein(t) ? t.metrics.lockHolds : -1;
  return run;
}

describe.each(["lunge", "volley"] as const)("Vein %s lock on a steady lane", (kind) => {
  const windup =
    (kind === "volley" ? SPECIES.bcell.params.windup : SPECIES.neutrophil.params.windup) ?? 0.75;

  it("locks on time while its lane holds steady", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    const run = lockRun(kind, () => idle);
    expect(run.told).toBeGreaterThan(0);
    expect(run.holds).toBe(0);
    expect(run.locked - run.told).toBeCloseTo(windup - VEIN_LOCK, 1);
    expect(run.lunged - run.locked).toBeCloseTo(VEIN_LOCK, 1);
  });

  it("keeps the same tell going while the lane swings, and locks only once it has held steady for a fresh .40 s", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    const run = lockRun(kind, (t) => (t < 0.45 ? { moveX: 0, moveY: 1, lunge: false } : idle));
    expect(run.told).toBeGreaterThan(0);
    expect(run.holds).toBe(1);
    expect(run.cancels).toBe(0);
    expect(run.gaps).toBe(0);
    expect(run.locked - run.told).toBeGreaterThan(windup - VEIN_LOCK + 2 * dt);
    expect(run.locked - run.told).toBeLessThanOrEqual(windup - VEIN_LOCK + VEIN_LOCK + 2 * dt);
    expect(run.heldTurn).toBe(0);
    expect(run.swing).toBeLessThanOrEqual(VEIN_STEADY.swing);
    expect(run.lunged - run.locked).toBeCloseTo(VEIN_LOCK, 1);
  });

  it("holds its aim still at once, so even a lane that never settles locks one reaction later", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    const run = lockRun(kind, (t) => ({
      moveX: Math.cos(t * 6),
      moveY: Math.sin(t * 6),
      lunge: false,
    }));
    expect(run.told).toBeGreaterThan(0);
    expect(run.holds).toBe(1);
    expect(run.cancels).toBe(0);
    expect(run.gaps).toBe(0);
    expect(run.locked - run.told).toBeGreaterThan(windup - VEIN_LOCK + 2 * dt);
    expect(run.locked - run.told).toBeLessThanOrEqual(windup - VEIN_LOCK + VEIN_LOCK + 2 * dt);
    expect(run.heldTurn).toBe(0);
    expect(run.swing).toBeLessThanOrEqual(VEIN_STEADY.swing);
  });
});
