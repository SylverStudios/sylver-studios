import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { BoardPilot } from "./boardPilot.ts";
import { lockedMutations } from "./meta/feats.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { DASH_LED, MUTATIONS, rollEvolutions } from "./mutations.ts";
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

const count = (events: Array<SimEvent>, type: SimEvent["type"]) =>
  events.filter((e) => e.type === type).length;

describe("Weave", () => {
  it("a close pass at pace past a needle flying at her earns one bridge, marked where it passed", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const events = weavePast(sim, needle(sim, 0.5));
    const w = events.filter((e) => e.type === "weave");
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: "shot", stacks: 1 });
    expect(count(events, "hit")).toBe(0);
    expect(sim.weaveState()).toBe("ready");
  });

  it("the bridge holds a streak whose window ran out until her next meal, which keeps the streak going", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    weavePast(sim, needle(sim, 0.5));
    const held = stepN(sim, Math.ceil((sim.frenzyWindow() + 0.5) / dt));
    expect(held.filter((e) => e.type === "weaveHold").map((e) => e.state)).toEqual(["start"]);
    expect(count(held, "frenzyEnd")).toBe(0);
    expect(sim.weaveState()).toBe("holding");
    expect(sim.player.frenzy).toBe(1);
    const after = meal(sim);
    expect(after.filter((e) => e.type === "weaveHold").map((e) => e.state)).toEqual(["meal"]);
    expect(sim.player.frenzy).toBe(2);
    expect(sim.weaveState()).toBe("none");
    expect(sim.procs.snapshot().cards.weave).toMatchObject({
      bridges: 1,
      holds: 1,
      "kept:meal": 1,
    });
  });

  it("without Weave the same pass leaves the streak to end with its window", () => {
    const sim = quietSim([]);
    streak(sim);
    weavePast(sim, needle(sim, 0.5));
    const later = stepN(sim, Math.ceil((sim.frenzyWindow() + 0.5) / dt));
    expect(count(later, "frenzyEnd")).toBe(1);
    expect(sim.player.frenzy).toBe(0);
  });

  it("a hold never outlasts the cap: with no meal the streak ends", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    weavePast(sim, needle(sim, 0.5));
    const events = stepN(sim, Math.ceil((sim.frenzyWindow() + MT.weave.hold + 0.5) / dt));
    expect(events.filter((e) => e.type === "weaveHold").map((e) => e.state)).toEqual([
      "start",
      "cap",
    ]);
    expect(count(events, "frenzyEnd")).toBe(1);
    expect(sim.player.frenzy).toBe(0);
  });

  it("one bridge per meal: a second close pass before the next meal earns nothing", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const a = weavePast(sim, needle(sim, 0.5));
    const b = weavePast(sim, needle(sim, 0.5, 140, -1));
    expect(count(a, "weave")).toBe(1);
    expect(count(b, "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:bridged": 1 });
    meal(sim);
    expect(count(weavePast(sim, needle(sim, 0.5)), "weave")).toBe(1);
  });

  it("no bridge without a streak already running", () => {
    const sim = quietSim(["weave"]);
    expect(count(weavePast(sim, needle(sim, 0.5)), "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:noStreak": 1 });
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

  it("a threat counts once: the same needle passed twice bridges once", () => {
    const sim = quietSim(["weave"]);
    streak(sim);
    const n = needle(sim, 0.5);
    expect(count(weavePast(sim, n), "weave")).toBe(1);
    meal(sim);
    n.x = sim.player.x + 140;
    expect(count(weavePast(sim, n), "weave")).toBe(0);
    expect(sim.procs.snapshot().cards.weave).toMatchObject({ "rejected:threatUsed": 1 });
  });

  it("at most once per attack: two needles of one volley bridge once", () => {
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

  it("the tracker never settles a pass that has not left the band; an arc that stops firing ends its pass, a vanished shot does not count", () => {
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
    t.step([], 5, false, true, out);
    expect(out.map((s) => s.reject)).toEqual([undefined]);
    t.step([{ ...q, threat: "shot", kind: "shot" }], 5, false, true, out);
    t.step([], 5, false, true, out);
    expect(out.map((s) => s.reject)).toEqual([undefined, "lost"]);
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

  it("is a steering-led Evolution open on a fresh save, and Hive still fills a menu that would run short", () => {
    expect(DASH_LED.has("weave")).toBe(false);
    expect(lockedMutations([]).has("weave")).toBe(false);
    let offered = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const menu = new Sim({ seed, blocked: lockedMutations([]) })
        .beginEvolution()
        .map((m) => m.id);
      expect(menu).toHaveLength(3);
      expect(menu.some((id) => !DASH_LED.has(id))).toBe(true);
      offered += menu.includes("weave") ? 1 : 0;
    }
    expect(offered).toBeGreaterThan(60);
    const blocked = new Set(
      MUTATIONS.filter((m) => m.rarity === "evolution" && !DASH_LED.has(m.id)).map((m) => m.id),
    );
    for (let seed = 1; seed <= 50; seed++) {
      const menu = rollEvolutions(new Rng(seed), new Map(), 3, blocked, new Set(["swarm"])).map(
        (m) => m.id,
      );
      expect(menu).toContain("swarm");
      expect(menu).toHaveLength(3);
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
      let bridged = false;
      for (let i = 0; i < 60 * 60 && !bridged; i++) {
        frame(sim);
        sim.step(dt, sim.phase === "boss" ? pilot.input(sim) : idle);
        for (const e of sim.drainEvents()) {
          bridged ||= e.type === "weave";
          if (!bridged && TELLS.has(e.type)) {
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
});
