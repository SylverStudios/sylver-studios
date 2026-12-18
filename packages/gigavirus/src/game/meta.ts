import { featById } from "../sim/meta/feats.ts";
import { beginRun, selectedConfig } from "../sim/meta/run.ts";
import type { RunConfig, RunContext, RunEnding, RunResult, Unlock } from "../sim/meta/run.ts";
import { strainById } from "../sim/meta/strains.ts";
import { mutationById } from "../sim/mutations.ts";
import { RUN_STAGES } from "../sim/progression.ts";
import type { Sim } from "../sim/sim.ts";
import { run } from "./run.ts";
import { services } from "./services.ts";
import { telemetry } from "./telemetry/index.ts";

export function stagesToWin(): number {
  return services.runStages > 0 ? services.runStages : RUN_STAGES;
}

export function startRun(): RunContext {
  const save = services.save.data;
  const config: RunConfig = { ...selectedConfig(save.meta), agility: services.agilityParam };
  if (services.unlockAll) {
    config.unlockAll = true;
  }
  const ctx = beginRun(save, config);
  services.save.save();
  run.ctx = ctx;
  run.result = null;
  return ctx;
}

export function currentRun(): RunContext {
  return run.ctx && !run.ctx.settled ? run.ctx : startRun();
}

export function runStrain(): string {
  return run.ctx?.config.strain ?? "classic";
}

export function runColors(): ReadonlyArray<number> {
  return strainById(runStrain()).colors;
}

export function settleRun(sim: Sim, ending: RunEnding): RunResult | null {
  const ctx = run.ctx;
  if (!ctx) {
    return null;
  }
  const result = ctx.settle(services.save.data, {
    ending,
    score: sim.score,
    seed: sim.seed,
    totalStages: stagesToWin(),
    stagesCleared: sim.run.stagesCleared,
    apexes: sim.run.bossesDevoured,
  });
  services.save.save();
  run.result = result;
  telemetry.endRun(sim, result);
  return result;
}

export interface UnlockText {
  kind: string;
  name: string;
  detail: string;
  icon: string;
  color: number;
}

export function describeUnlock(u: Unlock): UnlockText {
  switch (u.kind) {
    case "mutation": {
      const def = mutationById(u.mutation);
      const feat = featById(u.feat);
      return {
        kind: "NEW MUTATION",
        name: def.name,
        detail: feat ? `${feat.name}: ${feat.desc}` : "",
        icon: `icon.mut.${def.id}`,
        color: 0xff_d3_6b,
      };
    }
    case "strain": {
      const def = strainById(u.strain);
      return {
        kind: "NEW STRAIN",
        name: def.name,
        detail: def.rules.join(". "),
        icon: `player.${def.id}.t2`,
        color: def.colors[1] ?? 0xff_ff_ff,
      };
    }
    case "resistance":
      return {
        kind: "RESISTANCE",
        name: `LEVEL ${u.level} UNLOCKED`,
        detail: "Choose it before a run for more DNA",
        icon: "",
        color: 0xff_4b_2b,
      };
  }
}

export function unlockKey(u: Unlock): string {
  switch (u.kind) {
    case "mutation":
      return `mut:${u.mutation}`;
    case "strain":
      return `strain:${u.strain}`;
    case "resistance":
      return `res:${u.level}`;
  }
}
