import { speciesById } from "../species.ts";
import { STAGES } from "../stages.ts";
import type { SpeciesDef, StageDef } from "../types.ts";

export interface CodexCreature {
  def: SpeciesDef;
  stage: StageDef;
  apex: boolean;
}

const BLURBS = new Map<string, string>([
  ["mote", "An inert nutrient speck"],
  ["coccus", "An erratic drifter, the original prey"],
  ["bacillus", "Skittish: bursts away when you come close"],
  ["vibrio", "Travels in schools of three to five"],
  ["paramecium", "A fast patroller that sweeps in wide arcs"],
  ["amoeba", "A slow, relentless hunter"],
  ["rotifer", "A vortex that pulls smaller things into its mouth"],
  ["colony", "Eat the cells she sends out to outgrow her. Touch her once she flees"],
]);

const BEHAVIOR_BLURBS = new Map<string, string>([
  ["inert", "Drifts with the medium"],
  ["drift", "Wanders erratically"],
  ["skittish", "Bursts away from danger"],
  ["school", "Moves in schools"],
  ["patrol", "Patrols in wide arcs"],
  ["hunt", "Hunts anything smaller"],
  ["vortex", "Pulls smaller things toward it"],
  ["apex", "An Apex: outgrow it, then devour it"],
  ["colony", "An Apex: outgrow it, then devour it"],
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
    (def.hazard ? "A hazard: never edible" : "")
  );
}
