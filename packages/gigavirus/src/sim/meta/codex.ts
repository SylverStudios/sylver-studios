import { speciesById } from "../species.ts";
import { STAGES } from "../stages.ts";
import type { SpeciesDef, StageDef } from "../types.ts";

export interface CodexCreature {
  def: SpeciesDef;
  stage: StageDef;
  apex: boolean;
}

const BLURBS = new Map<string, string>([
  ["mote", "an inert nutrient speck"],
  ["coccus", "an erratic drifter, the original prey"],
  ["bacillus", "skittish: bursts away when you come close"],
  ["vibrio", "travels in schools of three to five"],
  ["paramecium", "a fast patroller that sweeps in wide arcs"],
  ["amoeba", "a slow, relentless hunter"],
  ["rotifer", "a vortex that pulls smaller things into its mouth"],
  ["colony", "a mother biofilm ringed by nodules; strip them and it splits"],
]);

const BEHAVIOR_BLURBS = new Map<string, string>([
  ["inert", "drifts with the medium"],
  ["drift", "wanders erratically"],
  ["skittish", "bursts away from danger"],
  ["school", "moves in schools"],
  ["patrol", "patrols in wide arcs"],
  ["hunt", "hunts anything smaller"],
  ["vortex", "pulls smaller things toward it"],
  ["apex", "an Apex: outgrow it, then devour it"],
  ["colony", "an Apex: outgrow it, then devour it"],
]);

export function codexCreatures(): Array<CodexCreature> {
  const out: Array<CodexCreature> = [];
  const seen = new Set<string>();
  for (const stage of STAGES) {
    for (const id of [...stage.ladder, stage.bossSpecies]) {
      const def = speciesById(id);
      if (!def || seen.has(def.id)) {
        continue;
      }
      seen.add(def.id);
      out.push({ def, stage, apex: id === stage.bossSpecies });
    }
  }
  return out;
}

export function creatureBlurb(def: SpeciesDef): string {
  return (
    BLURBS.get(def.id) ??
    BEHAVIOR_BLURBS.get(def.behavior) ??
    (def.hazard ? "a hazard: never edible" : "")
  );
}
