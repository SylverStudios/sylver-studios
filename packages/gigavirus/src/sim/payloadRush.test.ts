import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { botInput } from "./bot.ts";
import { cortexArenaOf } from "./cortex/arena.ts";
import { cortexThreatsOf } from "./cortex/threats.ts";
import { DraftPacer } from "./draftPacing.ts";
import type { SimEvent } from "./events.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function quietSim(cards: Array<string>, r = 20, stageId = "dish"): Sim {
  const sim = new Sim({ seed: 1, stageId, view: { x: -300, y: -300, w: 600, h: 600 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
  sim.player.x = 0;
  sim.player.y = 0;
  sim.setPlayerRadius(r);
  return sim;
}

function stepN(sim: Sim, n: number, input: SimInput | (() => SimInput) = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, typeof input === "function" ? input() : input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function held(c: Creature): Creature {
  c.stun = 999;
  c.age = 1;
  return c;
}

/** Eats one big cell (13 against your 20) touching your rim and returns the events and your new radius. */
function bigMeal(sim: Sim): BigMeal {
  const meal = held(sim.debugSpawn("amoeba", 26, 0, 13));
  const id = meal.id;
  const events = stepN(sim, 8, { moveX: 1, moveY: 0, lunge: false });
  expect(events.some((e) => e.type === "eat" && e.id === id)).toBe(true);
  return { events, r: sim.player.r };
}

interface BigMeal {
  events: Array<SimEvent>;
  r: number;
}

/** Your radius after the big meal, from the same meal with nothing else on the board. */
const AFTER = bigMeal(quietSim(["payload"])).r;

function ripples(events: Array<SimEvent>): Array<Array<number>> {
  return events.flatMap((e) => (e.type === "payload" ? [e.targets.map((t) => t.id)] : []));
}

const toward =
  (sim: Sim, c: Creature, stick = 1) =>
  (): SimInput => {
    const p = sim.player;
    const d = Math.hypot(c.x - p.x, c.y - p.y) || 1;
    return { moveX: (stick * (c.x - p.x)) / d, moveY: (stick * (c.y - p.y)) / d, lunge: false };
  };

describe("Lytic Payload", () => {
  it("ripples once from a big meal and flips the 2 nearest red cells near your size into food", () => {
    const sim = quietSim(["payload"]);
    const a = held(sim.debugSpawn("amoeba", 40, 60, AFTER * 1.06));
    const b = held(sim.debugSpawn("amoeba", 40, -64, AFTER * 1.08));
    const c = held(sim.debugSpawn("amoeba", -60, 50, AFTER * 1.05));
    const big = held(sim.debugSpawn("amoeba", 60, 30, AFTER * 1.4));
    const { events } = bigMeal(sim);
    expect(ripples(events)).toEqual([[a.id, b.id]]);
    expect(a.edible && b.edible).toBe(true);
    expect(c.edible).toBe(false);
    expect(big.edible).toBe(false);
    expect(big.r).toBeCloseTo(AFTER * 1.4, 6);
  });

  it("flips 3 at rank 2", () => {
    const sim = quietSim(["payload", "payload"]);
    const ids = [
      held(sim.debugSpawn("amoeba", 40, 60, AFTER * 1.06)).id,
      held(sim.debugSpawn("amoeba", 40, -64, AFTER * 1.08)).id,
      held(sim.debugSpawn("amoeba", -60, 50, AFTER * 1.05)).id,
    ];
    expect(ripples(bigMeal(sim).events)).toEqual([ids]);
  });

  it("adds no growth ripple: three payload flips on one meal never count toward the world ring", () => {
    const sim = quietSim(["payload", "payload"]);
    held(sim.debugSpawn("amoeba", 40, 60, AFTER * 1.06));
    held(sim.debugSpawn("amoeba", 40, -64, AFTER * 1.08));
    held(sim.debugSpawn("amoeba", -60, 50, AFTER * 1.05));
    const { events } = bigMeal(sim);
    expect(ripples(events)[0]).toHaveLength(3);
    expect(events.filter((e) => e.type === "ripple")).toEqual([]);
  });

  it("stays quiet on a small meal, and ripples empty alone or with cells off screen or out of reach", () => {
    const sim = quietSim(["payload"]);
    held(sim.debugSpawn("amoeba", 26, 0, 6));
    const near = held(sim.debugSpawn("amoeba", 40, 60, 22));
    expect(ripples(stepN(sim, 8, { moveX: 1, moveY: 0, lunge: false }))).toEqual([]);
    expect(near.r).toBe(22);

    const alone = quietSim(["payload"]);
    expect(ripples(bigMeal(alone).events)).toEqual([[]]);

    const edge = quietSim(["payload"]);
    edge.setView({ x: -60, y: -60, w: 120, h: 120 });
    const off = held(edge.debugSpawn("amoeba", 40, 140, AFTER * 1.05));
    const far = held(
      edge.debugSpawn("amoeba", 30 + MT.payload.reach * AFTER + 2 * AFTER, 0, AFTER * 1.05),
    );
    expect(ripples(bigMeal(edge).events)).toEqual([[]]);
    expect(off.edible || far.edible).toBe(false);
  });
});

describe("Outgrowth Rush", () => {
  it("primes +12% toward a cell your growth just made edible while you steer at it, once", () => {
    const sim = quietSim(["rush"]);
    const cell = held(sim.debugSpawn("amoeba", 120, 0, 20.5));
    stepN(sim, 1);
    expect(cell.edible).toBe(false);
    sim.setPlayerRadius(21);
    const flip = stepN(sim, 1);
    expect(cell.edible).toBe(true);
    expect(flip.some((e) => e.type === "rushPrime")).toBe(false);
    const go = stepN(sim, 30, toward(sim, cell));
    const prime = go.find((e) => e.type === "rushPrime");
    expect(prime?.type === "rushPrime" && prime.id === cell.id && !prime.assisted).toBe(true);
    expect(sim.speedBoost).toBeCloseTo(1 + MT.rush.boost, 2);
    const away = stepN(sim, 10, { moveX: -1, moveY: 0, lunge: false });
    const end = away.find((e) => e.type === "rushEnd");
    expect(end?.type === "rushEnd" && end.reason).toBe("turned");
    const back = stepN(sim, 30, toward(sim, cell));
    expect(back.some((e) => e.type === "rushPrime")).toBe(false);
  });

  it("never primes without a steer, after its window, or toward a cell off screen", () => {
    const sim = quietSim(["rush"]);
    const cell = held(sim.debugSpawn("amoeba", 120, 0, 20.5));
    stepN(sim, 1);
    sim.setPlayerRadius(21);
    stepN(sim, Math.ceil((MT.rush.window + 0.1) / dt));
    expect(stepN(sim, 30, toward(sim, cell)).some((e) => e.type === "rushPrime")).toBe(false);

    const edge = quietSim(["rush"]);
    edge.setView({ x: -60, y: -60, w: 120, h: 120 });
    const off = held(edge.debugSpawn("amoeba", 200, 0, 20.5));
    stepN(edge, 1);
    edge.setPlayerRadius(21);
    stepN(edge, 1);
    expect(off.edible).toBe(true);
    expect(stepN(edge, 30, toward(edge, off)).some((e) => e.type === "rushPrime")).toBe(false);
  });

  it("ends after a second at most, and tells a Payload flip apart from your own outgrowth", () => {
    const sim = quietSim(["payload", "rush"]);
    const a = held(sim.debugSpawn("amoeba", 26, 100, AFTER * 1.06));
    const events = bigMeal(sim).events;
    expect(ripples(events)).toEqual([[a.id]]);
    const p = sim.player;
    const [x0, y0] = [p.x, p.y];
    const pinned = (): SimInput => {
      p.x = x0;
      p.y = y0;
      p.vx = 0;
      p.vy = 0;
      return toward(sim, a)();
    };
    const run = stepN(sim, Math.ceil((MT.rush.time + 0.2) / dt), pinned);
    const prime = run.find((e) => e.type === "rushPrime");
    expect(prime?.type === "rushPrime" && prime.assisted).toBe(true);
    const end = run.find((e) => e.type === "rushEnd");
    expect(end?.type === "rushEnd" && end.reason).toBe("time");
    expect(sim.procs.snapshot().cards.rush?.primeAssisted).toBe(1);
  });
});

/** What a payload flip may never touch, read from the body and the stage's own tell book. */
function midAttack(sim: Sim, c: Creature): boolean {
  return (
    c.telegraph > 0 ||
    c.mode !== 0 ||
    c.alert > 0 ||
    sim.threats?.tellOf(c, sim.time) !== undefined ||
    cortexThreatsOf(sim.stageThreats)?.aim.intercepting(c.id) === true ||
    cortexArenaOf(sim.twist)?.arcs.busy(c.id) === true
  );
}

interface Replay {
  events: Array<SimEvent>;
  touched: Array<number>;
  midAttack: number;
}

/** SLOP-19's Dish replay (payload-commitments.mjs): the bot plays the seed with Payload, logging every payload shrink. */
function replay(seed: number, until: number, id: number): Replay {
  const sim = new Sim({ seed, stageId: "dish" });
  const p = sim.player;
  const pacer = new DraftPacer();
  sim.applyMutation("payload");
  const touched: Array<number> = [];
  let mid = 0;
  const shrink = sim.shrinkCreature.bind(sim);
  sim.shrinkCreature = (c, f, k) => {
    if (k === "payload") {
      touched.push(c.id);
      if (midAttack(sim, c)) {
        mid++;
      }
    }
    shrink(c, f, k);
  };
  const events: Array<SimEvent> = [];
  while (p.alive && sim.phase === "feed" && sim.time < until) {
    const w = 400 + 7 * p.r;
    sim.setView({ x: p.x - w / 2, y: p.y - (w * 681) / 393 / 2, w, h: (w * 681) / 393 });
    sim.step(dt, botInput(sim, { skill: 1 }));
    for (const e of sim.drainEvents()) {
      if (("id" in e && e.id === id) || ("byId" in e && e.byId === id)) {
        events.push(e);
      }
    }
    pacer.tick(dt);
    if (pacer.ready(sim)) {
      const pick = sim.rollDraft()[0];
      if (pick) {
        sim.applyMutation(pick.id);
      }
      sim.consumeLevel();
      sim.recueThreats();
      sim.shockwave(p.r * 6 + 80, 360);
      pacer.returned();
    }
    sim.setDraftQuiet(pacer.quiet(false));
  }
  return { events, touched, midAttack: mid };
}

describe("Lytic Payload never cancels a commitment", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  for (const [state, set] of [
    ["telling", (c: Creature) => (c.telegraph = 5)],
    ["chasing or locked", (c: Creature) => (c.mode = 1)],
    ["alerted", (c: Creature) => (c.alert = 5)],
  ] as const) {
    it(`skips a red cell that is ${state} and flips a calm one instead`, () => {
      const sim = quietSim(["payload"]);
      const busy = held(sim.debugSpawn("amoeba", 40, 60, AFTER * 1.06));
      const calm = held(sim.debugSpawn("amoeba", 40, -64, AFTER * 1.08));
      set(busy);
      const { events } = bigMeal(sim);
      expect(ripples(events)).toEqual([[calm.id]]);
      expect(busy.r).toBeCloseTo(AFTER * 1.06, 6);
    });
  }

  for (const [state, mark] of [
    ["a Cortex intercept through its dash", "intercept"],
    ["an end of a live Cortex link", "link"],
  ] as const) {
    it(`skips ${state}`, () => {
      const after = bigMeal(quietSim(["payload"], 20, "cortex")).r;
      const sim = quietSim(["payload"], 20, "cortex");
      const busy = held(sim.debugSpawn("bacillus", 40, 60, after * 1.06));
      const calm = held(sim.debugSpawn("bacillus", 40, -64, after * 1.08));
      if (mark === "intercept") {
        const aim = cortexThreatsOf(sim.stageThreats)!.aim;
        aim.intercepting = (id) => id === busy.id;
      } else {
        const arcs = cortexArenaOf(sim.twist)!.arcs;
        arcs.busy = (id) => id === busy.id;
      }
      const { events } = bigMeal(sim);
      expect(ripples(events)).toEqual([[calm.id]]);
      expect(busy.r).toBeCloseTo(after * 1.06, 6);
    });
  }

  it("plays the ripple and flips nothing when every candidate is mid-attack", () => {
    const sim = quietSim(["payload"]);
    const busy = held(sim.debugSpawn("amoeba", 40, 60, AFTER * 1.06));
    busy.telegraph = 5;
    expect(ripples(bigMeal(sim).events)).toEqual([[]]);
    expect(busy.r).toBeCloseTo(AFTER * 1.06, 6);
  });

  it("lets seed 52's chasing Amoeba land its hit (SLOP-19's replay)", () => {
    const run = replay(52, 92.53 + 2, 250);
    expect(run.midAttack).toBe(0);
    expect(run.touched).not.toContain(250);
    expect(run.events.some((e) => e.type === "hit")).toBe(true);
  }, 30_000);

  it("leaves seed 7's telling Rotifer to lock and fire (SLOP-19's replay)", () => {
    const run = replay(7, 160.05 + 1.6, 569);
    expect(run.midAttack).toBe(0);
    expect(run.touched).not.toContain(569);
    expect(run.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(["dishTell", "attackLock", "dishFire"]),
    );
  }, 30_000);

  it("never shrinks seed 8's inhaling cell (SLOP-19's replay)", () => {
    const run = replay(8, 118.7167 + 1.6, 395);
    expect(run.midAttack).toBe(0);
    expect(run.touched).not.toContain(395);
  }, 30_000);
});
