import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { ARC_HITBOX, arcContact } from "./arcs.ts";
import type { Arc } from "./arcs.ts";
import { BoardPilot } from "./boardPilot.ts";
import { cortexArenaOf } from "./cortex/arena.ts";
import { lockedMutations } from "./meta/feats.ts";
import { RunTracker } from "./meta/run.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { MUTATIONS, rollDraft } from "./mutations.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";
import { WeaveTracker } from "./weave.ts";
import type { WeaveProbe, WeaveSettle } from "./weave.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const east: SimInput = { moveX: 1, moveY: 0, lunge: false };
const R = 16;

function quietSim(cards: Array<string>): Sim {
  const sim = new Sim({ seed: 1, view: { x: -600, y: -600, w: 1200, h: 1200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
  sim.player.x = 0;
  sim.player.y = 0;
  sim.setPlayerRadius(R);
  stepN(sim, 2);
  return sim;
}

const placed = new WeakSet<Creature>();

function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    for (const c of sim.creatures) {
      if (c.alive && !placed.has(c)) {
        sim["despawn"](c);
      }
    }
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

/** A small cell right in front of her mouth: one personal meal. */
function meal(sim: Sim): Array<SimEvent> {
  const p = sim.player;
  const c = sim.debugSpawn("amoeba", p.x + p.r * 0.2, p.y, p.r * 0.2);
  c.stun = 999;
  placed.add(c);
  return stepN(sim, 1, east);
}

/** Two meals: a streak at Frenzy 1. */
function streak(sim: Sim): void {
  meal(sim);
  meal(sim);
  expect(sim.player.frenzy).toBe(1);
}

/** A needle flying west at her along a line that misses her damage boundary by `share` of the Weave band. */
function needle(sim: Sim, share: number, ahead = 140, dy = 1): Creature {
  const p = sim.player;
  const r = 4;
  const miss = (p.r + r) * TUNING.capsid.damageHitboxScale + share * MT.weave.band * p.r;
  const n = sim.debugSpawn("needle", p.x + ahead, p.y + dy * miss, r);
  n.vx = -260;
  n.vy = 0;
  n.heading = Math.PI;
  n.timer2 = 260;
  n.turn = 0;
  n.lifetime = 30;
  n.noCull = true;
  n.age = 1;
  placed.add(n);
  return n;
}

/** Swims east at pace until `n` is past and clear, returning the events. */
function weavePast(sim: Sim, n: Creature): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < 90 && n.alive && n.x > sim.player.x - sim.player.r * 6; i++) {
    sim.player.y = 0;
    sim.player.vy = 0;
    events.push(...stepN(sim, 1, east));
  }
  return events;
}

const volley = (threat: string, clearance: number): WeaveProbe => ({
  threat,
  attack: "shot:7:100",
  kind: "shot",
  clearance,
  committed: true,
  verdict: false,
  x: 0,
  y: 0,
});

/** A phone camera that keeps her and the boss in view, as the board's boss runs do. */
function frame(sim: Sim): void {
  const p = sim.player;
  const c = sim.bossCreature();
  let x = p.x;
  let y = p.y;
  let z = 393 / (p.r * 10);
  if (c) {
    const fit = Math.min(
      393 / (2 * (Math.abs(c.x - p.x) + c.r + 30)),
      681 / (2 * (Math.abs(c.y - p.y) + c.r + 30)),
    );
    if (fit < z) {
      z = Math.max(z * 0.62, fit);
      x = (p.x + c.x) / 2;
      y = (p.y + c.y) / 2;
    }
  }
  const w = 393 / z;
  const h = 681 / z;
  sim.setView({ x: x - w / 2, y: y - h / 2, w, h });
}

/** The board's boss camera, frame for frame: the four false steps replay only under it. */
function phoneCam(): (sim: Sim, layout: "right" | "left") => void {
  const cam = { x: 0, y: 0, z: 0, set: false };
  const zones = {
    right: [
      { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
      { x: 92 / 393, y: 552 / 681, r: 68 / 393 },
    ],
    left: [
      { x: 73 / 393, y: 608 / 681, r: 75 / 393 },
      { x: 301 / 393, y: 552 / 681, r: 68 / 393 },
    ],
  };
  return (sim, layout) => {
    const p = sim.player;
    const c = sim.bossCreature();
    let tx = p.x + p.vx * 0.18;
    let ty = p.y + p.vy * 0.18;
    let zt = 393 / (p.r * 10);
    if (c) {
      const fit =
        Math.min(
          393 / (2 * (Math.abs(c.x - p.x) + c.r + 30)),
          681 / (2 * (Math.abs(c.y - p.y) + c.r + 30)),
        ) * 1.05;
      if (fit < zt) {
        zt = Math.max(zt * 0.62, fit);
        const k = 0.5 - Math.min(0.35, Math.max(0, (zt - fit) / zt));
        tx += ((p.x + c.x - 2 * tx) * k) / 2;
        ty += ((p.y + c.y - 2 * ty) * k) / 2;
      }
    }
    if (!cam.set) {
      cam.x = tx;
      cam.y = ty;
      cam.z = zt;
      cam.set = true;
    }
    cam.x += (tx - cam.x) * (1 - Math.exp(-7 * dt));
    cam.y += (ty - cam.y) * (1 - Math.exp(-7 * dt));
    cam.z *= Math.exp(Math.log(zt / cam.z) * (1 - Math.exp(-2.4 * dt)));
    const w = 393 / cam.z;
    const h = 681 / cam.z;
    sim.setView({
      x: cam.x - w / 2,
      y: cam.y - h / 2,
      w,
      h,
      screen: { w: 786, h: 1362, dpr: 2, safe: { top: 0, bottom: 0, left: 0, right: 0 } },
    });
    sim.setControlZones(zones[layout]);
  };
}

const count = (events: Array<SimEvent>, type: SimEvent["type"]) =>
  events.filter((e) => e.type === type).length;

describe("Weave", () => {
  it("a close pass at pace past a needle flying at her is a streak step: +1 Frenzy and a fresh window", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    stepN(sim, 40);
    const events = weavePast(sim, needle(sim, 0.5));
    const w = events.filter((e) => e.type === "weave");
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: "shot", stacks: 2 });
    expect(sim.player.frenzy).toBe(2);
    expect(sim.player.frenzyT).toBeGreaterThan(sim.frenzyWindow() - 0.5);
    expect(count(events, "hit")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ steps: 1, added: 1, step1: 1 });
  });

  it("with no streak running, a pass starts one at Frenzy 1", () => {
    const sim = quietSim(["weave"]);
    expect(sim.player.frenzyT).toBe(0);
    expect(count(weavePast(sim, needle(sim, 0.5)), "weave")).toBe(1);
    expect(sim.player.frenzy).toBe(1);
    expect(sim.player.frenzyT).toBeGreaterThan(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ started: 1 });
  });

  it("a step is not a meal: no eat, no mass, no meal count, and only the ordinary graze points", () => {
    const sim = quietSim(["weave"]);
    const control = quietSim([]);
    streak(sim);
    streak(control);
    const r = sim.player.r;
    const eaten = sim.run.eaten;
    const a = weavePast(sim, needle(sim, 0.5));
    const b = weavePast(control, needle(control, 0.5));
    expect(count(a, "eat")).toBe(0);
    expect(sim.player.r).toBe(r);
    expect(sim.run.eaten).toBe(eaten);
    expect(sim.score - control.score).toBe(0);
    expect(sim.procs.snapshot().meals).toEqual(control.procs.snapshot().meals);
    expect(count(a, "graze")).toBe(count(b, "graze"));
  });

  it("at most two steps between personal meals; a meal opens two more", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const a = weavePast(sim, needle(sim, 0.5));
    const b = weavePast(sim, needle(sim, 0.5, 140, -1));
    const c = weavePast(sim, needle(sim, 0.5));
    expect([count(a, "weave"), count(b, "weave"), count(c, "weave")]).toEqual([1, 1, 0]);
    expect(sim.player.frenzy).toBe(3);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:capped": 1 });
    meal(sim);
    expect(count(weavePast(sim, needle(sim, 0.5)), "weave")).toBe(1);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ mealAfterStep: 1 });
  });

  it("a peak reached only by a step counts in the run tracker", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const tracker = new RunTracker();
    for (const e of weavePast(sim, needle(sim, 0.5))) {
      tracker.onEvent(e, sim);
    }
    expect(sim.player.frenzy).toBe(2);
    expect(tracker.maxFrenzy).toBe(2);
  });

  it("without Weave the same pass leaves the streak as it was", () => {
    const sim = quietSim([]);
    streak(sim);
    weavePast(sim, needle(sim, 0.5));
    expect(sim.player.frenzy).toBe(1);
  });

  it("never from a touch or a hit: a needle that reaches her body earns nothing", () => {
    const sim = quietSim(["weave"]);
    sim.player.capsid = sim.player.maxCapsid = 5;
    streak(sim);
    const events = weavePast(sim, needle(sim, -0.6));
    expect(count(events, "weave")).toBe(0);
    const w = sim.procs.snapshot().cards.weave ?? {};
    expect((w["rejected:touched"] ?? 0) + (w["rejected:hit"] ?? 0)).toBe(1);
  });

  it("never in i-frames: a pass while a hit's grace protects her earns nothing", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const n = needle(sim, 0.5);
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 90 && n.x > sim.player.x - sim.player.r * 6; i++) {
      sim.player.invuln = 1;
      sim.player.y = 0;
      events.push(...stepN(sim, 1, east));
    }
    expect(count(events, "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:immune": 1 });
  });

  it("a pass wider than the band, or one she only stood beside, earns nothing", () => {
    const wide = quietSim(["weave"]);
    streak(wide);
    expect(count(weavePast(wide, needle(wide, 1.6)), "weave")).toBe(0);
    const still = quietSim(["weave"]);
    streak(still);
    const n = needle(still, 0.5);
    const events: Array<SimEvent> = [];
    for (let i = 0; i < 90 && n.x > still.player.x - still.player.r * 6; i++) {
      still.player.vx = 0;
      still.player.vy = 0;
      events.push(...stepN(still, 1));
    }
    expect(count(events, "weave")).toBe(0);
    expect(still.procs.snapshot().cards.weave).toMatchObject({ "rejected:still": 1 });
  });

  it("a shot flying away from her, and a drifting spark, are not committed to her", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const n = needle(sim, 0.5, -8);
    n.vx = 600;
    n.heading = 0;
    n.timer2 = 600;
    const ev = weavePast(sim, n);
    expect(count(ev, "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:uncommitted": 1 });
    const p = sim.player;
    const miss = (p.r + 4) * TUNING.capsid.damageHitboxScale + 0.5 * MT.weave.band * p.r;
    const spark = sim.debugSpawn("spark", p.x + 140, p.y + miss, 4);
    placed.add(spark);
    spark.vx = -260;
    spark.vy = 0;
    spark.age = 1;
    spark.lifetime = 30;
    expect(count(weavePast(sim, spark), "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:uncommitted": 2 });
  });

  it("a threat counts once: the same needle passed twice steps once", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const n = needle(sim, 0.5);
    expect(count(weavePast(sim, n), "weave")).toBe(1);
    meal(sim);
    n.x = sim.player.x + 140;
    expect(count(weavePast(sim, n), "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:threatUsed": 1 });
  });

  it("at most once per attack: two needles of one volley step once", () => {
    const t = new WeaveTracker();
    const out: Array<WeaveSettle> = [];
    t.step([volley("a", 3), volley("b", 3)], 5, false, true, out);
    t.step([volley("a", 9), volley("b", 9)], 5, false, true, out);
    expect(out.map((s) => s.reject)).toEqual([undefined, undefined]);
    const sim = quietSim(["weave"]);
    streak(sim);
    const a = needle(sim, 0.5);
    const b = needle(sim, 0.5, 140, -1);
    b.parentId = a.parentId = 77;
    const events = weavePast(sim, a);
    expect(b.alive).toBe(true);
    expect(count(events, "weave")).toBe(1);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:attackUsed": 1 });
  });

  it("the tracker never settles a pass that has not left the band; an arc's end settles on its verdict, a vanished shot never counts", () => {
    const t = new WeaveTracker();
    const out: Array<WeaveSettle> = [];
    const q: WeaveProbe = {
      threat: "x",
      attack: "x",
      kind: "arc",
      clearance: 2,
      committed: true,
      verdict: false,
      x: 0,
      y: 0,
    };
    for (let i = 0; i < 100; i++) {
      t.step([{ ...q, clearance: 2 + (i % 3) }], 5, false, true, out);
    }
    expect(out).toHaveLength(0);
    t.verdict("x", true, out);
    expect(out.map((s) => s.reject)).toEqual([undefined]);
    t.step([{ ...q, threat: "y" }], 5, false, true, out);
    t.verdict("y", false, out);
    t.step([{ ...q, threat: "shot", kind: "shot" }], 5, false, true, out);
    t.step([], 5, false, true, out);
    expect(out.map((s) => s.reject)).toEqual([undefined, "verdict", "lost"]);
  });

  it("a boss attack counts only on the boss's own clean-miss verdict", () => {
    const t = new WeaveTracker();
    const out: Array<WeaveSettle> = [];
    const q: WeaveProbe = {
      threat: "engulf:1:3",
      attack: "engulf:1:3",
      kind: "engulf",
      clearance: 2,
      committed: true,
      verdict: true,
      x: 0,
      y: 0,
    };
    t.step([q], 5, false, true, out);
    t.step([{ ...q, clearance: 40 }], 5, false, true, out);
    expect(out).toHaveLength(0);
    t.verdict("engulf:1:3", true, out);
    expect(out.map((s) => s.reject)).toEqual([undefined]);
    t.step([{ ...q, threat: "reach:1:4" }], 5, false, true, out);
    t.verdict("reach:1:4", false, out);
    expect(out.map((s) => s.reject)).toEqual([undefined, "verdict"]);
  });

  it("is a one-rank partner Rare: never offered without Metabolism, Endless Hunger or Overdrive held", () => {
    const def = MUTATIONS.find((m) => m.id === "weave")!;
    expect(def).toMatchObject({ rarity: "rare", maxStacks: 1 });
    expect(lockedMutations([]).has("weave")).toBe(false);
    const open = new Set<string>();
    const offered = (stacks: Map<string, number>, stage: number) => {
      let n = 0;
      for (let seed = 1; seed <= 3000; seed++) {
        n += rollDraft(new Rng(seed), stacks, stage, 3, open).some((m) => m.id === "weave") ? 1 : 0;
      }
      return n;
    };
    for (const stage of [1, 2, 3]) {
      expect(offered(new Map(), stage)).toBe(0);
      expect(
        offered(
          new Map([
            ["capsid", 3],
            ["chain", 1],
            ["flagella", 2],
          ]),
          stage,
        ),
      ).toBe(0);
    }
    for (const partner of ["metabolism", "hunger", "overdrive"]) {
      for (const stage of [1, 2, 3]) {
        const held = new Map([[partner, 1]]);
        let molt = 0;
        for (let seed = 1; seed <= 3000; seed++) {
          molt += rollDraft(new Rng(seed), held, stage, 3, open).some((m) => m.id === "molt")
            ? 1
            : 0;
        }
        const weave = offered(held, stage);
        expect(weave, `${partner} ${stage}`).toBeGreaterThan(molt * 0.8);
        expect(weave, `${partner} ${stage}`).toBeLessThan(molt * 1.2);
      }
    }
    expect(
      rollDraft(
        new Rng(1),
        new Map([
          ["metabolism", 1],
          ["weave", 1],
        ]),
        1,
        40,
        open,
      ).some((m) => m.id === "weave"),
    ).toBe(false);
    for (let seed = 1; seed <= 100; seed++) {
      expect(
        new Sim({ seed, blocked: lockedMutations([]) }).beginEvolution().map((m) => m.id),
      ).not.toContain("weave");
    }
  });

  it("never alters a tell: a boss fight with Weave owned casts the same attacks at the same times", () => {
    const TELLS = new Set([
      "bossTelegraph",
      "bossSurge",
      "bossCast",
      "bossRush",
      "colonyAttack",
      "enemyWindup",
      "antibodyFire",
      "tellCancel",
    ]);
    const fight = (stage: string, cards: Array<string>) => {
      const sim = new Sim({ seed: 3, stageId: stage, view: { x: -200, y: -340, w: 400, h: 680 } });
      sim.setTouchInput(true);
      sim.clearCreatures();
      sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
      for (const c of cards) {
        sim.applyMutation(c);
      }
      sim.player.maxCapsid = sim.player.capsid = 60;
      const pilot = new BoardPilot(true);
      const log: Array<string> = [];
      let stepped = false;
      for (let i = 0; i < 60 * 60 && !stepped; i++) {
        frame(sim);
        sim.step(dt, sim.phase === "boss" ? pilot.input(sim) : idle);
        for (const e of sim.drainEvents()) {
          stepped ||= e.type === "weave";
          if (!stepped && TELLS.has(e.type)) {
            log.push(`${sim.time.toFixed(3)} ${JSON.stringify(e)}`);
          }
        }
      }
      return log;
    };
    for (const stage of ["dish", "vein", "cortex"]) {
      const base = fight(stage, []);
      const woven = fight(stage, ["weave"]);
      expect(woven.length, stage).toBeGreaterThan(5);
      expect(woven, stage).toEqual(base.slice(0, woven.length));
    }
  });

  it("a Warden arc pays only on its final clean verdict: never before its fire ends, never touched, vetoed or slow", () => {
    const cases: Array<[number, "right" | "left", boolean]> = [
      [9, "right", true],
      [3, "left", true],
      [5, "right", false],
      [5, "left", true],
      [9, "left", true],
    ];
    const denied = new Set(["5 left a20", "9 left a8", "9 right a8"]);
    let clean = 0;
    for (const [seed, layout, aim] of cases) {
      const sim = new Sim({ seed, stageId: "cortex", view: { x: -200, y: -340, w: 400, h: 680 } });
      sim.setTouchInput(true);
      sim.clearCreatures();
      sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
      sim.applyMutation("weave");
      sim.player.maxCapsid = sim.player.capsid = 60;
      const arena = cortexArenaOf(sim.twist)!;
      const field = arena.arcs;
      const seen = new Map<string, { touched: boolean; vetoed: boolean; pace: number }>();
      const collide = field["collide"].bind(field);
      field["collide"] = (host: Parameters<typeof collide>[0], q: Arc) => {
        const p = sim.player;
        const gap = arcContact(q, p.x, p.y).d - q.width - p.r * ARC_HITBOX.player;
        const r = seen.get(`a${q.id}`) ?? { touched: false, vetoed: false, pace: 0 };
        r.touched ||= gap <= 0;
        r.vetoed ||= arena.target?.vetoesArc?.(q) ?? false;
        if (gap <= MT.weave.band * p.r) {
          r.pace = Math.max(r.pace, Math.hypot(p.vx, p.vy) / sim.topSpeed());
        }
        seen.set(`a${q.id}`, r);
        collide(host, q);
      };
      const pilot = new BoardPilot(aim);
      const cam = phoneCam();
      let start = -1;
      for (let i = 0; i < 200 * 60; i++) {
        if (start >= 0 && (sim.time - start > 150 || sim.phase !== "boss")) {
          break;
        }
        cam(sim, layout);
        sim.step(dt, sim.phase === "boss" ? pilot.input(sim) : idle);
        for (const e of sim.drainEvents()) {
          if (e.type === "bossSpawn" && start < 0) {
            start = sim.time;
          }
          if (e.type === "weave" && e.kind === "arc") {
            const id = Number(e.threat.slice(1));
            const arc = field.arcs.find((q) => q.id === id);
            const r = seen.get(e.threat)!;
            const at = `${seed} ${layout} ${e.threat} ${sim.time}`;
            expect(denied.has(`${seed} ${layout} ${e.threat}`), at).toBe(false);
            expect(arc?.fireDone ?? true, at).toBe(true);
            expect(r.touched, at).toBe(false);
            expect(r.vetoed, at).toBe(false);
            expect(r.pace, at).toBeGreaterThan(MT.weave.pace);
            clean++;
          }
        }
      }
    }
    expect(clean).toBeGreaterThan(0);
  });
});
