import { mutationById } from "../mutations.ts";
import { RUN_STAGES, stageIndexOf } from "../progression.ts";
import type { SaveData } from "../save.ts";
import { speciesById } from "../species.ts";
import { FEATS, featProgress } from "./feats.ts";
import { GENES, defaultGene, geneLevel } from "./genes.ts";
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
  const pick = defaultGene(meta);
  const gene = GENES[pick.index];
  if (gene && pick.cost !== null) {
    const level = geneLevel(meta.genes, gene.id) + 1;
    const does = `${gene.name} ${level}: ${gene.short.replace(/ per level/, "")}`;
    const ready = pick.cost <= meta.dna;
    goals.push({
      kind: "gene",
      id: gene.id,
      text: ready
        ? `Ready in the Gene Bank (${pick.cost} DNA). ${does}`
        : `${pick.cost - meta.dna} more DNA buys ${does}`,
      progress: ready ? 1 : Math.min(0.95, meta.dna / pick.cost),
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
  if (killer === "arc") {
    return "A neural arc burned through you.";
  }
  const def = speciesById(killer);
  if (!def) {
    return "Something bigger found you.";
  }
  return def.hazard
    ? `${named(def.name)} burst your last Capsid.`
    : `${named(def.name)} absorbed you.`;
}
