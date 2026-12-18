import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { eventProblem } from "../game/telemetry/schema.ts";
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
      expect(off.procs.snapshot()).toEqual({ cards: {}, meals: {}, depth: {}, shadow: {} });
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
    const ruled =
      (chain.ruleNoHelper ?? 0) +
      (chain.ruleNoKid ?? 0) +
      (chain.ruleNotEligible ?? 0) +
      (chain.ruleFirstPounce ?? 0) +
      (chain.ruleBig ?? 0);
    expect(ruled).toBe(chain.rolls);
    expect(chain.ruleFired ?? 0).toBeLessThanOrEqual(chain.fired ?? 0);
    expect(chain.virions).toBeGreaterThan(0);
    expect(snap.depth["chain:1"]).toBeGreaterThan(0);
    expect(snap.meals.helper).toBeGreaterThan(0);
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
