import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { eventProblem } from "../game/telemetry/schema.ts";
import { ProcLog, TrailingLoss } from "./procLog.ts";
import { Sim } from "./sim.ts";

const dt = 1 / 60;

/** Every card that sheds, shrinks, pulls or launches something, so each proc path runs. */
const LOADOUT = {
  chain: 3,
  singularity: 1,
  mitosis: 2,
  spores: 3,
  aura: 3,
  molt: 1,
  enzymes: 3,
  storm: 1,
  swarm: 1,
};

function loaded(seed: number, stageId: string, procLog: boolean): Sim {
  const sim = new Sim({ seed, stageId, procLog });
  for (const [id, n] of Object.entries(LOADOUT)) {
    for (let i = 0; i < n; i++) {
      sim.applyMutation(id);
    }
  }
  return sim;
}

/** The sim's whole moving state as text: player, bodies, virions, mutation timers and score. */
function state(sim: Sim): string {
  return JSON.stringify(
    {
      t: sim.time,
      phase: sim.phase,
      score: sim.score,
      player: sim.player,
      creatures: sim.creatures,
      virions: sim.virions,
      mut: sim.mut,
      pullIds: sim.pullIds,
    },
    (key, value: unknown) =>
      key === "species" && value !== null && typeof value === "object" && "id" in value
        ? value.id
        : value,
  );
}

function step(sim: Sim): void {
  sim.setView(viewFor(sim, 0.46));
  sim.player.invuln = Math.max(sim.player.invuln, 1);
  sim.step(dt, botInput(sim, { skill: 1 }));
  sim.drainEvents();
}

describe("proc log", () => {
  it("changes nothing: the sim state matches frame for frame with the log off", () => {
    for (const [seed, stageId] of [
      [3, "dish"],
      [11, "vein"],
      [29, "cortex"],
    ] as const) {
      const on = loaded(seed, stageId, true);
      const off = loaded(seed, stageId, false);
      for (let f = 0; f < 30 * 60; f++) {
        step(on);
        step(off);
        if (f % 15 === 0) {
          expect(state(on)).toBe(state(off));
        }
      }
      expect(state(on)).toBe(state(off));
      expect(on.procs.snapshot().meals.player ?? 0).toBeGreaterThan(0);
      expect(off.procs.snapshot()).toEqual({
        cards: {},
        chainRule: {},
        meals: {},
        depth: {},
        shadow: {},
      });
    }
  });

  it("tells each chain roll what the proposed rule would have done, and traces virion parentage", () => {
    const sim = loaded(7, "vein", true);
    for (let f = 0; f < 45 * 60; f++) {
      step(sim);
    }
    const snap = sim.procs.snapshot();
    const chain = snap.cards.chain;
    expect(chain.rolls).toBeGreaterThan(0);
    const rule = snap.chainRule;
    const ruled =
      (rule.noHelper ?? 0) +
      (rule.noKid ?? 0) +
      (rule.notEligible ?? 0) +
      (rule.firstPounce ?? 0) +
      (rule.big ?? 0);
    expect(ruled).toBe(chain.rolls);
    expect(rule.noKid).toBeGreaterThan(0);
    expect(rule.won ?? 0).toBeLessThanOrEqual(chain.won ?? 0);
    expect(chain.won).toBe((chain.launched ?? 0) + (chain["blocked:maxLive"] ?? 0));
    expect(chain.virions).toBeGreaterThan(0);
    expect(Object.keys(snap.depth).some((k) => k.startsWith("chain:"))).toBe(true);
    expect(snap.meals.helper).toBeGreaterThan(0);
  });

  it("keeps a body's chain ancestry when a later effect shrinks it", () => {
    const log = new ProcLog();
    const body = { id: 9, r: 10 };
    const player = { id: 1, r: 30 };
    log.beginMeal(player, false, false, true, 1, 30);
    const virion = { x: 0, y: 0, vx: 0, vy: 0, r: 2, targetId: 9, life: 1 };
    log.burst([virion], 3);
    log.endMeal();
    log.virionHit(virion);
    log.shrink(body, "chain", 100, 84.64, 0.5);
    log.shrink(body, "spore", 84.64, 68.56, 0.7);
    expect(log.ancestryOf(9)?.families).toEqual(new Set(["chain", "spore"]));
    expect(log.ancestryOf(9)?.firstRoot).toBe("player");
    log.beginMeal(body, false, false, true, 2, 12);
    log.chainRoll(false);
    log.endMeal();
    expect(log.snapshot().chainRule.noKid).toBe(1);
  });

  it("separates a won roll from a launched burst and a blocked one", () => {
    const log = new ProcLog();
    const prey = { id: 4, r: 20 };
    log.beginMeal(prey, false, false, true, 1, 25);
    log.chainRoll(true);
    log.burstBlocked("maxLive");
    log.endMeal();
    log.beginMeal({ id: 5, r: 20 }, false, false, true, 2, 25);
    log.chainRoll(true);
    const v = { x: 0, y: 0, vx: 0, vy: 0, r: 2, targetId: 0, life: 1 };
    log.burst([v, { ...v }], 3);
    log.endMeal();
    const chain = log.snapshot().cards.chain;
    expect(chain.won).toBe(2);
    expect(chain.launched).toBe(1);
    expect(chain["blocked:maxLive"]).toBe(1);
    expect(chain["trimmed:maxLive"]).toBe(1);
    expect(chain.virions).toBe(2);
  });

  it("measures secondary shrink over a true trailing second: two 8% hits .10 s apart across the old reset", () => {
    const w = new TrailingLoss(1);
    expect(w.add(0, 400, 399)).toBeLessThan(0.25);
    expect(w.add(0.95, 399, 399 * 0.92 * 0.92)).toBeLessThan(0.25);
    const share = w.add(1.05, 399 * 0.92 * 0.92, 399 * 0.92 ** 4);
    expect(share).toBeCloseTo(1 - 0.92 ** 4, 4);
    expect(share).toBeGreaterThan(0.25);
    const log = new ProcLog();
    const body = { id: 3, r: 20 };
    log.shrink(body, "spore", 400, 399, 0);
    log.shrink(body, "chain", 399, 399 * 0.92 * 0.92, 0.95);
    log.shrink(body, "chain", 399 * 0.92 * 0.92, 399 * 0.92 ** 4, 1.05);
    expect(log.snapshot().shadow.overShrink).toBe(1);
  });

  it("splits the feed from the boss phase", () => {
    const log = new ProcLog();
    log.beginMeal({ id: 1, r: 5 }, false, false, false, 0, 20);
    log.endMeal();
    log.feed = false;
    log.beginMeal({ id: 2, r: 5 }, true, false, false, 0, 20);
    log.endMeal();
    expect(log.snapshot().meals).toEqual({ player: 1, helper: 1 });
    expect(log.feedSnapshot().meals).toEqual({ player: 1 });
  });

  it("fits the telemetry schema as a procs event", () => {
    const sim = loaded(5, "dish", true);
    for (let f = 0; f < 20 * 60; f++) {
      step(sim);
    }
    const e = {
      type: "procs",
      at: 1,
      run: "run-abcdef",
      stage: "dish",
      t: 1,
      ...sim.procs.snapshot(),
    };
    expect(eventProblem(e)).toBeNull();
  });
});
