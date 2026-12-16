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
  m("flagella", "Flagella", "common", 5, "+12% top speed per stack", true, true),
  m("cilia", "Cilia", "common", 5, "+20% acceleration and grip per stack", true, true),
  m("enzymes", "Digestive Enzymes", "common", 5, "+12% biomass from everything per stack", true),
  m("capsid", "Thick Capsid", "common", 3, "+1 max Capsid and heal 1", true, true),
  m("twitch", "Twitch Fibers", "common", 5, "Lunge cooldown -15% per stack", true),
  m(
    "chemotaxis",
    "Chemotaxis",
    "common",
    5,
    "Prey under 40% of your size drifts toward you; +35% pull range per stack",
    true,
  ),
  m("metabolism", "Metabolism", "common", 5, "Frenzy window +0.5 s per stack", true),
  m(
    "receptor",
    "Wide Receptor",
    "rare",
    3,
    "Eat things up to 108/116/124% of your size (not the Colony)",
    true,
  ),
  m(
    "lysis",
    "Lysis Lunge",
    "rare",
    1,
    "Lunge into a bigger creature: bite off 15% of its mass and bounce away unhurt",
    true,
  ),
  m(
    "aura",
    "Toxin Aura",
    "rare",
    3,
    "Creatures within 2.2 radii lose 4% of their mass per second, per stack",
    true,
    true,
  ),
  m(
    "spores",
    "Spore Satellites",
    "rare",
    3,
    "+1 orbiting spore that knocks creatures back and shrinks their radius 10%",
    true,
    true,
  ),
  m("regen", "Regeneration", "rare", 3, "Heal 1 Capsid every 40 eats (8 fewer per stack)", true),
  m(
    "molt",
    "Molting Shock",
    "rare",
    1,
    "When hit: stuns nearby creatures 1.5 s and shrinks their radius 25%",
    true,
  ),
  m(
    "chain",
    "Chain Lysis",
    "rare",
    3,
    "30% chance (+15% per stack) a meal bursts into 3 homing virions that shrink radius 8%",
    true,
  ),
  m("second_wind", "Second Wind", "rare", 2, "+1 Lunge charge", true),
  m(
    "sense",
    "Predator Sense",
    "rare",
    3,
    "Arrows to off-screen prey; +15% speed while closing on prey (+5% per stack)",
    true,
  ),
  m(
    "adrenaline",
    "Adrenaline",
    "rare",
    2,
    "Time slows 35% for 0.6 s before a bigger creature hits you; 6 s cooldown",
    true,
  ),
  m(
    "mitosis",
    "Mitosis",
    "epic",
    2,
    "A half-size clone hunts and feeds you; +1 clone per stack",
    true,
    true,
  ),
  m("gigantism", "Gigantism", "epic", 2, "+20% biomass and -8% top speed per stack", true, true),
  m(
    "parasite",
    "Parasitic Bond",
    "epic",
    1,
    "Every 12 s: touch a bigger creature to latch on and drain 20% of its mass, unhurt",
    true,
    true,
  ),
  m(
    "singularity",
    "Singularity Gut",
    "epic",
    1,
    "Every 10th eat pulls everything edible on screen into you",
    true,
    true,
  ),
  m(
    "dormant",
    "Dormant Spore",
    "epic",
    1,
    "Once per run, when your last Capsid breaks, revive at 1 with a clearing blast",
    true,
    true,
  ),
  m(
    "hypermutation",
    "Hypermutation",
    "epic",
    1,
    "Drafts offer +1 choice, on top of other choice bonuses; -1 max Capsid",
    true,
    true,
  ),
  m(
    "overdrive",
    "Feeding Overdrive",
    "epic",
    1,
    "At Frenzy 10+: +25% top speed; prey under 40% of your size drifts to you",
    true,
    true,
  ),
  m(
    "apex",
    "Apex Predator",
    "evolution",
    1,
    "Your Lunge devours creatures up to 130% of your size",
    true,
    true,
  ),
  m(
    "swarm",
    "Viral Swarm",
    "evolution",
    1,
    "Three small clones orbit you and eat motes and small prey",
    true,
    true,
  ),
  m(
    "storm",
    "Cytokine Storm",
    "evolution",
    1,
    "Every 20 s a nova shrinks on-screen threats' radius 20%; edible prey is spared",
    true,
    true,
  ),
  m(
    "titan",
    "Titan Membrane",
    "evolution",
    1,
    "+2 max Capsid; whatever hits you is knocked away and shrinks 30% in radius",
    true,
    true,
  ),
  m(
    "hunger",
    "Endless Hunger",
    "evolution",
    1,
    "Moving above 60% of top speed, Frenzy loses 1 stack per second instead of ending",
    true,
  ),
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

export const CHANGES_PLAY: ReadonlySet<string> = new Set([
  "chemotaxis",
  "receptor",
  "lysis",
  "aura",
  "spores",
  "chain",
  "sense",
  "mitosis",
  "parasite",
  "singularity",
  "overdrive",
]);

const RARITY_ORDER: ReadonlyArray<Rarity> = ["common", "rare", "epic", "evolution"];

export function rollDraft(
  rng: Rng,
  stacks: Stacks,
  stageIndex: number,
  count: number,
  blocked: ReadonlySet<string> = new Set(),
  guaranteePlay = false,
): Array<MutationDef> {
  const weights = rarityWeights(stageIndex);
  const pool = MUTATIONS.filter(
    (def) =>
      def.implemented &&
      def.rarity !== "evolution" &&
      !blocked.has(def.id) &&
      stackOf(stacks, def.id) < def.maxStacks,
  );
  const perRarity = new Map<Rarity, number>();
  for (const def of pool) {
    perRarity.set(def.rarity, (perRarity.get(def.rarity) ?? 0) + 1);
  }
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
  if (guaranteePlay && picks.length > 0 && !picks.some((def) => CHANGES_PLAY.has(def.id))) {
    const options = pool.filter((def) => CHANGES_PLAY.has(def.id));
    const swap = rng.weighted(options, (def) => {
      const w = def.rarity === "evolution" ? 0 : weights[def.rarity];
      return w / (perRarity.get(def.rarity) ?? 1);
    });
    if (swap) {
      let at = 0;
      for (const [i, def] of picks.entries()) {
        if (RARITY_ORDER.indexOf(def.rarity) <= RARITY_ORDER.indexOf(picks[at].rarity)) {
          at = i;
        }
      }
      picks[at] = swap;
    }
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
