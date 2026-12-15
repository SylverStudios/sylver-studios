import { mutationById } from "../mutations.ts";
import { RUN_STAGES, stageIndexOf } from "../progression.ts";
import type { SaveData } from "../save.ts";
import { speciesById } from "../species.ts";
import { FEATS, featProgress } from "./feats.ts";
import { GENES, geneLevel, nextCost } from "./genes.ts";
import { STRAINS } from "./strains.ts";

export interface RunReach {
  stage: string;
  progress: number;
}

export interface NextGoal {
  kind: "strain" | "feat" | "gene";
  id: string;
  text: string;
  progress: number;
}

const PASSIVE_FEATS: ReadonlySet<string> = new Set(["stubborn"]);

function reachedStages(reach: RunReach | null): number {
  if (!reach) {
    return 0;
  }
  const index = stageIndexOf(reach.stage);
  return index < 0 ? 0 : index + Math.max(0, Math.min(1, reach.progress));
}

function featValue(id: string, value: number): string {
  return id === "frenzy_fiend" ? `x${value}` : `${value}`;
}

export function goalCandidates(save: SaveData, reach: RunReach | null): Array<NextGoal> {
  const meta = save.meta;
  const reached = reachedStages(reach);
  const goals: Array<NextGoal> = [];
  for (const strain of STRAINS) {
    if (meta.strains.includes(strain.id)) {
      continue;
    }
    if (strain.unlock.kind === "clearStage") {
      const need = stageIndexOf(strain.unlock.stage) + 1;
      goals.push({
        kind: "strain",
        id: strain.id,
        text: `${strain.unlock.label} to unlock the ${strain.name} strain`,
        progress: Math.min(0.95, reached / need),
      });
    } else if (strain.unlock.kind === "win") {
      goals.push({
        kind: "strain",
        id: strain.id,
        text: `Win a run to unlock the ${strain.name} strain`,
        progress: Math.min(0.95, reached / RUN_STAGES),
      });
    }
  }
  const life = { deaths: save.stats.deaths, bossesDevoured: save.stats.bossesDevoured };
  for (const feat of FEATS) {
    if (meta.feats.includes(feat.id) || PASSIVE_FEATS.has(feat.id)) {
      continue;
    }
    const value = featProgress(feat, meta.featBest, life);
    const best = feat.target > 1 ? ` (best ${featValue(feat.id, value)})` : "";
    goals.push({
      kind: "feat",
      id: feat.id,
      text: `${feat.desc}${best} to unlock ${mutationById(feat.unlocks).name}`,
      progress: Math.min(0.95, value / feat.target),
    });
  }
  let gene: { name: string; cost: number } | null = null;
  for (const g of GENES) {
    const cost = nextCost(g, geneLevel(meta.genes, g.id));
    if (cost !== null && cost > meta.dna && (!gene || cost < gene.cost)) {
      gene = { name: g.name, cost };
    }
  }
  if (gene) {
    goals.push({
      kind: "gene",
      id: gene.name,
      text: `${gene.cost - meta.dna} more DNA buys ${gene.name} (${gene.cost})`,
      progress: Math.min(0.95, meta.dna / gene.cost),
    });
  }
  return goals;
}

export function nextGoal(save: SaveData, reach: RunReach | null): NextGoal | null {
  let best: NextGoal | null = null;
  for (const goal of goalCandidates(save, reach)) {
    if (!best || goal.progress > best.progress) {
      best = goal;
    }
  }
  return best;
}

function named(name: string): string {
  if (name.startsWith("The ")) {
    return name;
  }
  return /^[AEIOU]/.test(name) ? `An ${name}` : `A ${name}`;
}

export function causeOfDeath(killer: string): string {
  const arc = killer === "arc" || killer.startsWith("arc:");
  const def = speciesById(arc ? killer.slice(4) : killer);
  if (arc) {
    return def
      ? `${named(def.name)}'s arc burned through you.`
      : "A neural arc burned through you.";
  }
  if (!def) {
    return "Something bigger found you.";
  }
  return def.hazard
    ? `${named(def.name)} burst your last Capsid.`
    : `${named(def.name)} absorbed you.`;
}
