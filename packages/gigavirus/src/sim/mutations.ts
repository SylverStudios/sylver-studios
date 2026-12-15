import type { Rng } from "./rng.ts";

export type Rarity = "common" | "rare" | "epic" | "evolution";

export interface MutationDef {
  id: string;
  name: string;
  rarity: Rarity;
  maxStacks: number;
  short: string;
  implemented: boolean;
  visual: boolean;
}

function m(
  id: string,
  name: string,
  rarity: Rarity,
  maxStacks: number,
  short: string,
  implemented: boolean,
  visual = false,
): MutationDef {
  return { id, name, rarity, maxStacks, short, implemented, visual };
}

export const MUTATIONS: ReadonlyArray<MutationDef> = [
  m("flagella", "Flagella", "common", 5, "+12% top speed", true, true),
  m("cilia", "Cilia", "common", 5, "+20% acceleration and grip", true, true),
  m("enzymes", "Digestive Enzymes", "common", 5, "+12% biomass from everything", true),
  m("capsid", "Thick Capsid", "common", 3, "+1 max Capsid and heal 1", true, true),
  m("twitch", "Twitch Fibers", "common", 5, "Lunge cooldown -15%", true),
  m(
    "chemotaxis",
    "Chemotaxis",
    "common",
    5,
    "Small prey drifts toward you; +35% range per stack",
    true,
  ),
  m("metabolism", "Metabolism", "common", 5, "Frenzy window +0.5 s", true),
  m("receptor", "Wide Receptor", "rare", 3, "Eat things up to 108/116/124% of your size", true),
  m("lysis", "Lysis Lunge", "rare", 1, "Lunging into bigger things bites off 15% of them", true),
  m("aura", "Toxin Aura", "rare", 3, "Nearby creatures lose 4% mass per second", true, true),
  m(
    "spores",
    "Spore Satellites",
    "rare",
    3,
    "+1 orbiting spore that shrinks what it touches",
    true,
    true,
  ),
  m("regen", "Regeneration", "rare", 3, "Heal 1 Capsid every 40 eats (-8 per stack)", true),
  m("molt", "Molting Shock", "rare", 3, "When hit, a shockwave shrinks and stuns nearby", true),
  m("chain", "Chain Lysis", "rare", 3, "Eaten prey may burst into homing virions", true),
  m("second_wind", "Second Wind", "rare", 2, "+1 Lunge charge", true),
  m("sense", "Predator Sense", "rare", 3, "Arrows to off-screen prey; faster when closing", true),
  m("adrenaline", "Adrenaline", "rare", 2, "Time slows before a big hit", true),
  m("mitosis", "Mitosis", "epic", 2, "A half-size clone hunts with you and feeds you", true, true),
  m("gigantism", "Gigantism", "epic", 2, "+20% biomass, -8% speed", true, true),
  m("parasite", "Parasitic Bond", "epic", 1, "Latch onto bigger things and drain them", true, true),
  m(
    "singularity",
    "Singularity Gut",
    "epic",
    1,
    "Every 10th eat pulls in all prey on screen",
    true,
    true,
  ),
  m(
    "dormant",
    "Dormant Spore",
    "epic",
    1,
    "Once per run, revive with a clearing blast",
    true,
    true,
  ),
  m(
    "hypermutation",
    "Hypermutation",
    "epic",
    1,
    "Drafts offer +1 choice; -1 max Capsid",
    true,
    true,
  ),
  m(
    "overdrive",
    "Feeding Overdrive",
    "epic",
    1,
    "At Frenzy 10+, +25% speed and prey drifts toward you",
    true,
    true,
  ),
  m(
    "apex",
    "Apex Predator",
    "evolution",
    1,
    "Lunge devours creatures up to 130% of your size",
    true,
    true,
  ),
  m("swarm", "Viral Swarm", "evolution", 1, "Three small clones orbit and eat for you", true, true),
  m(
    "storm",
    "Cytokine Storm",
    "evolution",
    1,
    "Every 20 s a nova shrinks everything on screen 20%",
    true,
    true,
  ),
  m(
    "titan",
    "Titan Membrane",
    "evolution",
    1,
    "+2 Capsid; attackers are knocked away and shrunk 30%",
    true,
    true,
  ),
  m("hunger", "Endless Hunger", "evolution", 1, "Frenzy decays slowly while you keep moving", true),
  m("symbiosis", "Symbiosis", "evolution", 1, "Heal 1 Capsid on every Growth level", true, true),
];

const BY_ID = new Map(MUTATIONS.map((def) => [def.id, def]));

export function mutationById(id: string): MutationDef {
  const def = BY_ID.get(id);
  if (!def) {
    throw new Error(`Unknown mutation ${id}`);
  }
  return def;
}

export type Stacks = Map<string, number>;

export function stackOf(stacks: Stacks, id: string): number {
  return stacks.get(id) ?? 0;
}

export function rarityWeights(stageIndex: number): Record<"common" | "rare" | "epic", number> {
  const drift = Math.max(0, stageIndex - 1);
  return {
    common: Math.max(0.35, 0.65 - 0.1 * drift),
    rare: 0.28 + 0.06 * drift,
    epic: 0.07 + 0.04 * drift,
  };
}

export function rollDraft(
  rng: Rng,
  stacks: Stacks,
  stageIndex: number,
  count: number,
  blocked: ReadonlySet<string> = new Set(),
): Array<MutationDef> {
  const weights = rarityWeights(stageIndex);
  const pool = MUTATIONS.filter(
    (def) =>
      def.implemented &&
      def.rarity !== "evolution" &&
      !blocked.has(def.id) &&
      stackOf(stacks, def.id) < def.maxStacks,
  );
  const picks: Array<MutationDef> = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const available = new Set(pool.map((def) => def.rarity));
    const rarity = rng.weighted(
      (["common", "rare", "epic"] as const).filter((r) => available.has(r)),
      (r) => weights[r],
    );
    const candidates = pool.filter((def) => def.rarity === rarity);
    const pick = rng.pick(candidates);
    picks.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  return picks;
}

export function rollEvolutions(
  rng: Rng,
  stacks: Stacks,
  count: number,
  blocked: ReadonlySet<string> = new Set(),
): Array<MutationDef> {
  const pool = MUTATIONS.filter(
    (def) =>
      def.implemented &&
      def.rarity === "evolution" &&
      !blocked.has(def.id) &&
      stackOf(stacks, def.id) === 0,
  );
  const picks: Array<MutationDef> = [];
  while (picks.length < count && pool.length > 0) {
    const idx = Math.floor(rng.next() * pool.length);
    picks.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return picks;
}
