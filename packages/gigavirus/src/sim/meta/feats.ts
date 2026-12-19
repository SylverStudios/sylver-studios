export interface FeatRun {
  maxFrenzy: number;
  eaten: number;
  grazes: number;
  pounces: number;
  drafts: number;
  apexes: number;
  apexLunge: number;
  clearedUnhit: number;
  clearedAtOne: number;
  dead: boolean;
}

export interface FeatLife {
  deaths: number;
  bossesDevoured: number;
}

export interface FeatDef {
  id: string;
  name: string;
  desc: string;
  unlocks: string;
  /** Further cards this feat opens alongside `unlocks`. */
  alsoUnlocks?: ReadonlyArray<string>;
  target: number;
  scope: "run" | "life";
  metric: (run: FeatRun, life: FeatLife) => number;
}

export const FEATS: ReadonlyArray<FeatDef> = [
  {
    id: "frenzy_fiend",
    name: "Frenzy Fiend",
    desc: "Reach Frenzy x20",
    unlocks: "overdrive",
    target: 20,
    scope: "run",
    metric: (r) => r.maxFrenzy,
  },
  {
    id: "untouchable",
    name: "Untouchable",
    desc: "Clear a stage unhit",
    unlocks: "adrenaline",
    target: 1,
    scope: "run",
    metric: (r) => r.clearedUnhit,
  },
  {
    id: "killing_leap",
    name: "Killing Leap",
    desc: "Devour an Apex mid-lunge",
    unlocks: "apex",
    alsoUnlocks: ["lysogeny"],
    target: 1,
    scope: "run",
    metric: (r) => r.apexLunge,
  },
  {
    id: "stubborn",
    name: "Stubborn Strain",
    desc: "Be absorbed 3 times",
    unlocks: "dormant",
    target: 3,
    scope: "life",
    metric: (r, l) => l.deaths + (r.dead ? 1 : 0),
  },
  {
    id: "glutton",
    name: "Glutton",
    desc: "Eat 200 in one run",
    unlocks: "chain",
    target: 200,
    scope: "run",
    metric: (r) => r.eaten,
  },
  {
    id: "close_shave",
    name: "Close Shave",
    desc: "Graze 12 in one run",
    unlocks: "sense",
    target: 12,
    scope: "run",
    metric: (r) => r.grazes,
  },
  {
    id: "pouncer",
    name: "Pouncer",
    desc: "30 pounces in one run",
    unlocks: "second_wind",
    alsoUnlocks: ["budding"],
    target: 30,
    scope: "run",
    metric: (r) => r.pounces,
  },
  {
    id: "clinging_on",
    name: "Clinging On",
    desc: "Clear on 1 Capsid",
    unlocks: "parasite",
    target: 1,
    scope: "run",
    metric: (r) => r.clearedAtOne,
  },
  {
    id: "mutagenic",
    name: "Mutagenic",
    desc: "Draft 12 in one run",
    unlocks: "hypermutation",
    target: 12,
    scope: "run",
    metric: (r) => r.drafts,
  },
  {
    id: "pandemic",
    name: "Pandemic",
    desc: "Devour 5 Apexes",
    unlocks: "swarm",
    target: 5,
    scope: "life",
    metric: (r, l) => l.bossesDevoured + r.apexes,
  },
];

const BY_ID = new Map(FEATS.map((f) => [f.id, f]));
const BY_MUTATION = new Map(FEATS.flatMap((f) => featMutations(f).map((id) => [id, f] as const)));

/** Every card a feat opens: its own and any it opens alongside. */
export function featMutations(f: FeatDef): Array<string> {
  return [f.unlocks, ...(f.alsoUnlocks ?? [])];
}

export function featById(id: string): FeatDef | undefined {
  return BY_ID.get(id);
}

export function featForMutation(mutationId: string): FeatDef | undefined {
  return BY_MUTATION.get(mutationId);
}

/** Cards that open with depth rather than a feat: the stages a save must have cleared or the species it must have met, and how the Codex says it. */
export interface DepthUnlock {
  id: string;
  stages: number;
  species?: string;
  label: string;
}

export const DEPTH_UNLOCKS: ReadonlyArray<DepthUnlock> = [
  { id: "singularity", stages: 1, label: "Clear the Dish" },
  { id: "tail", stages: 0, species: "colony", label: "Meet the Colony" },
  { id: "pup", stages: 0, species: "colony", label: "Meet the Colony" },
];

export function depthUnlock(mutationId: string): DepthUnlock | undefined {
  return DEPTH_UNLOCKS.find((d) => d.id === mutationId);
}

/** Whether a save that cleared `stagesCleared` stages and met `seen` has opened this depth unlock. */
export function depthOpen(
  d: DepthUnlock,
  stagesCleared: number,
  seen: ReadonlyArray<string>,
): boolean {
  return stagesCleared >= d.stages && (d.species === undefined || seen.includes(d.species));
}

/** Cards still closed by depth for a save that has cleared `stagesCleared` stages and met `seen`. */
export function depthLocked(
  stagesCleared: number,
  seen: ReadonlyArray<string> = [],
): Array<string> {
  return DEPTH_UNLOCKS.flatMap((d) => (depthOpen(d, stagesCleared, seen) ? [] : [d.id]));
}

export function lockedMutations(completed: ReadonlyArray<string>): Set<string> {
  const done = new Set(completed);
  const locked = new Set<string>();
  for (const f of FEATS) {
    if (!done.has(f.id)) {
      for (const id of featMutations(f)) {
        locked.add(id);
      }
    }
  }
  return locked;
}

export function newlyCompleted(
  run: FeatRun,
  life: FeatLife,
  completed: ReadonlyArray<string>,
): Array<FeatDef> {
  const done = new Set(completed);
  return FEATS.filter((f) => !done.has(f.id) && f.metric(run, life) >= f.target);
}

export const EMPTY_FEAT_RUN: FeatRun = {
  maxFrenzy: 0,
  eaten: 0,
  grazes: 0,
  pounces: 0,
  drafts: 0,
  apexes: 0,
  apexLunge: 0,
  clearedUnhit: 0,
  clearedAtOne: 0,
  dead: false,
};

export function featProgress(
  def: FeatDef,
  best: Readonly<Record<string, number>>,
  life: FeatLife,
): number {
  const value = def.scope === "run" ? (best[def.id] ?? 0) : def.metric(EMPTY_FEAT_RUN, life);
  return Math.max(0, Math.min(def.target, value));
}
