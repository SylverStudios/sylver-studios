import type { Rng } from "./rng.ts";

export type Rarity = "common" | "rare" | "epic" | "legendary" | "evolution";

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
  m("flagella", "Flagella", "common", 3, "+6% top speed per stack", true, true),
  m("cilia", "Cilia", "common", 3, "+20% acceleration and grip per stack", true, true),
  m("enzymes", "Digestive Enzymes", "common", 3, "+5% biomass from everything per stack", true),
  m("capsid", "Thick Capsid", "common", 3, "+1 max Capsid and heal 1", true, true),
  m("twitch", "Twitch Fibers", "common", 3, "DASH cooldown -8% per stack", true),
  m(
    "chemotaxis",
    "Chemotaxis",
    "common",
    5,
    "Prey under 40% of your size drifts toward you; +35% pull range per stack",
    true,
  ),
  m("metabolism", "Metabolism", "common", 3, "Frenzy window +0.4 s per stack", true),
  m(
    "rush",
    "Outgrowth Rush",
    "common",
    1,
    "Steer at a cell on screen just after it turns edible: +12% speed toward it for up to 1 s",
    true,
    true,
  ),
  m(
    "receptor",
    "Wide Receptor",
    "rare",
    2,
    "Eat things up to 104/108% of your size (not the Colony)",
    true,
  ),
  m(
    "lysis",
    "Lysis Wake",
    "rare",
    1,
    "DASH through one bigger cell when the far side is clear; if not, bounce off it unhurt. Not bosses",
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
  m(
    "tail",
    "Phage Tail",
    "rare",
    2,
    "A DASH that eats forks into the 2 nearest red cells within 5 radii, shrinking each 5% of its mass (8% at rank 2)",
    true,
    true,
  ),
  m(
    "pup",
    "Phagocyte Pup",
    "rare",
    1,
    "Your pup marks a nearby cell that turned edible. You get a 0.8 s head start. Your catch pays full; your pup's pays 60%.",
    true,
    true,
  ),
  m(
    "budding",
    "Budding",
    "rare",
    1,
    "A DASH that eats leaves a bud where you took off: it catches up to 3 calm food cells and brings them back at 60%",
    true,
    true,
  ),
  m(
    "payload",
    "Lytic Payload",
    "rare",
    2,
    "Eat a big cell and a ripple flips the 2 nearest calm red cells your size into food (3 at rank 2)",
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
    "legendary",
    2,
    "Your first DASH meal, or one 60%+ your size, may burst into 3 virions that shrink radius 8%: 30% (45% at 2)",
    true,
  ),
  m("second_wind", "Second Wind", "rare", 2, "+1 DASH charge", true),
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
    "weave",
    "Weave",
    "rare",
    1,
    "Slip close past an attack untouched: +1 Frenzy and reset its timer. Twice between your meals.",
    true,
  ),
  m(
    "mitosis",
    "Mitosis",
    "epic",
    2,
    "A small clone hunts and feeds you 60% of its catch; +1 clone per stack",
    true,
    true,
  ),
  m(
    "gigantism",
    "Big Game",
    "epic",
    1,
    "A small meal primes your mouth: the next big meal pays +12% biomass",
    true,
    true,
  ),
  m(
    "parasite",
    "DASH Bond",
    "epic",
    1,
    "DASH onto a bigger cell to latch on and drain up to 20% of its mass. Steer away to let go. Ready 12 s after release. Not bosses",
    true,
    true,
  ),
  m(
    "singularity",
    "Singularity Gut",
    "legendary",
    1,
    "Every 12th meal you eat yourself pulls in all edible cells on screen. Virion-hit cells pay but don't count. Pulled meals pay 60%.",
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
    "At Frenzy 10+: +20% top speed; prey under 40% of your size drifts to you",
    true,
    true,
  ),
  m(
    "apex",
    "Apex Predator",
    "evolution",
    1,
    "Your DASH devours creatures up to 130% of your size",
    true,
    true,
  ),
  m(
    "swarm",
    "Hive",
    "evolution",
    1,
    "Aim through a big meal. Hive fetches up to 3 calm cells ahead for 60%, farther on a pounce.",
    true,
    true,
  ),
  m(
    "fever",
    "Fever",
    "evolution",
    1,
    "Each DASH that eats lights a pore; with 5 lit, your next one vents: nearby ordinary threats shrink 30% in radius",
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
  m(
    "lysogeny",
    "Lysogeny",
    "evolution",
    1,
    "DASH a mid-size cell for half. Eat again. Swim back to the flower for 2x total.",
    true,
  ),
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

/** Partner cards: each enters a draft's eligible pool only once one of its partners is held. */
export const PARTNERS: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  ["weave", ["metabolism", "hunger", "overdrive"]],
]);

/** The Codex line that names a partner card's condition. */
export const PARTNER_NOTE: ReadonlyMap<string, string> = new Map([
  ["weave", "Offered with Metabolism, Endless Hunger or Overdrive"],
]);

/** Whether a card's partner condition, if it has one, is met by what is held. */
export function partnerHeld(stacks: Stacks, id: string): boolean {
  const partners = PARTNERS.get(id);
  return !partners || partners.some((p) => stackOf(stacks, p) > 0);
}

export type DraftRarity = "common" | "rare" | "epic" | "legendary";

const DRAFT_RARITIES: ReadonlyArray<DraftRarity> = ["common", "rare", "epic", "legendary"];

/** Per-slot tier odds by stage (Dish, Vein, Cortex); later stages hold the Cortex row. */
const RARITY_TABLE: ReadonlyArray<Record<DraftRarity, number>> = [
  { common: 0.63, rare: 0.28, epic: 0.07, legendary: 0.02 },
  { common: 0.53, rare: 0.33, epic: 0.1, legendary: 0.04 },
  { common: 0.43, rare: 0.37, epic: 0.14, legendary: 0.06 },
];

export function rarityWeights(stageIndex: number): Record<DraftRarity, number> {
  const row = Math.min(RARITY_TABLE.length - 1, Math.max(0, stageIndex - 1));
  return RARITY_TABLE[row];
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
  "tail",
  "pup",
  "payload",
  "rush",
  "budding",
]);

const RARITY_ORDER: ReadonlyArray<Rarity> = ["common", "rare", "epic", "legendary", "evolution"];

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
      stackOf(stacks, def.id) < def.maxStacks &&
      partnerHeld(stacks, def.id),
  );
  const perRarity = new Map<Rarity, number>();
  for (const def of pool) {
    perRarity.set(def.rarity, (perRarity.get(def.rarity) ?? 0) + 1);
  }
  const picks: Array<MutationDef> = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const available = new Set(pool.map((def) => def.rarity));
    const rarity = rng.weighted(
      DRAFT_RARITIES.filter((r) => available.has(r)),
      (r) => weights[r],
    );
    const candidates = pool.filter((def) => def.rarity === rarity);
    const pick = rng.pick(candidates);
    picks.push(pick);
    pool.splice(pool.indexOf(pick), 1);
    if (pick.rarity === "legendary") {
      for (let j = pool.length - 1; j >= 0; j--) {
        if (pool[j].rarity === "legendary") {
          pool.splice(j, 1);
        }
      }
    }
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
  reserve: ReadonlySet<string> = new Set(),
): Array<MutationDef> {
  const open = (def: MutationDef) =>
    def.implemented && def.rarity === "evolution" && stackOf(stacks, def.id) === 0;
  const base = MUTATIONS.filter((def) => open(def) && !blocked.has(def.id));
  const short = base.length < count || !base.some((def) => !DASH_LED.has(def.id));
  const pool = short
    ? MUTATIONS.filter((def) => open(def) && (!blocked.has(def.id) || reserve.has(def.id)))
    : base;
  if (!pool.some((def) => !DASH_LED.has(def.id))) {
    const lyso = pool.findIndex((def) => def.id === "lysogeny");
    if (lyso >= 0) {
      pool.splice(lyso, 1);
    }
  }
  const picks: Array<MutationDef> = [];
  while (picks.length < count && pool.length > 0) {
    const idx = Math.floor(rng.next() * pool.length);
    picks.push(pool[idx]);
    pool.splice(idx, 1);
  }
  const other = pool.filter((def) => !DASH_LED.has(def.id));
  if (picks.length > 1 && picks.every((def) => DASH_LED.has(def.id)) && other.length > 0) {
    picks[picks.length - 1] = other[Math.floor(rng.next() * other.length)];
  }
  return picks;
}

/**
 * Evolutions that pay only through a DASH. A menu keeps one that does not whenever any is eligible, and Lysogeny is
 * never offered when none is, so it never makes a menu all DASH. A reserve card (Hive before its feat) joins the pool
 * only when the pool would otherwise have no card outside this set or fewer cards than the menu shows.
 */
export const DASH_LED: ReadonlySet<string> = new Set(["apex", "fever", "lysogeny"]);
