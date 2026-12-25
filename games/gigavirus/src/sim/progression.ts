import { rollDraft } from "./mutations.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import type { RunStats } from "./sim.ts";
import { STAGES } from "./stages.ts";
import type { StageDef } from "./types.ts";

export const RUN_STAGES = 3;

export const DRAFTS_PER_STAGE = 5;

export interface RunCarry {
  seed: number;
  stacks: Array<[string, number]>;
  picked: Array<string>;
  score: number;
  run: RunStats;
  capsid: number;
  maxCapsid: number;
  dormantUsed: boolean;
  level: number;
}

export function stageIndexOf(id: string): number {
  return STAGES.findIndex((s) => s.id === id);
}

export function nextStage(id: string): StageDef | undefined {
  const i = stageIndexOf(id);
  return i >= 0 ? STAGES[i + 1] : undefined;
}

export function isRunComplete(stagesCleared: number): boolean {
  return stagesCleared >= RUN_STAGES;
}

export function syntheticCarry(seed: number, stageId: string): RunCarry | undefined {
  const target = stageIndexOf(stageId);
  if (target <= 0) {
    return undefined;
  }
  const rng = new Rng(seed).fork("synthetic-carry");
  let carry: RunCarry | undefined;
  for (let i = 0; i < target; i++) {
    const sim = new Sim({ seed, stageId: STAGES[i].id, carry });
    for (let d = 0; d < DRAFTS_PER_STAGE; d++) {
      const offers = rollDraft(rng, sim.stacks, STAGES[i].index, 3);
      if (offers.length > 0) {
        sim.applyMutation(rng.pick(offers).id);
        sim.player.level++;
      }
    }
    const evo = sim.beginEvolution();
    if (evo.length > 0) {
      sim.applyEvolution(rng.pick(evo).id);
    } else {
      sim.run.stagesCleared++;
    }
    sim.run.bossesDevoured++;
    sim.score += 4000 * STAGES[i].index;
    carry = sim.carryOut();
  }
  return carry;
}
